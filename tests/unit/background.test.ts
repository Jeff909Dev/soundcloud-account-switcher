import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLIENT_ID_KEY } from "../../src/background/clientId";
import type { UiState } from "../../src/shared/types";
import { browserAs, createHarness, identityForToken, saveAccount, type Harness } from "./harness";

const flush = () => new Promise((r) => setTimeout(r, 0));
const WEB_CLIENT_ID = "webClient0123456789";

/** The service worker entry (src/background/index.ts) wired against the chrome fake and a fake SoundCloud API. */
describe("service worker", () => {
  let h: Harness;
  let fetchMock: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;

  /** api-v2 as the worker's fetch sees it: like the web app's calls, it wants the client_id and the OAuth header. */
  async function fakeApi(input: string, init?: RequestInit): Promise<Response> {
    const url = new URL(input);
    if (`${url.origin}${url.pathname}` !== "https://api-v2.soundcloud.com/me") return new Response("not found", { status: 404 });
    const token = /^OAuth (.+)$/.exec(new Headers(init?.headers).get("authorization") ?? "")?.[1];
    const who = url.searchParams.get("client_id") === WEB_CLIENT_ID ? identityForToken(token) : undefined;
    if (!who) return new Response("", { status: 401 });
    return Response.json({ id: Number(who.userId), username: who.username, permalink: who.permalink, kind: "user" });
  }

  async function startWorker(): Promise<void> {
    vi.resetModules();
    await import("../../src/background/index");
  }

  /** A request the SoundCloud web app makes from a tab (tabId ≥ 0) or one of the extension's own (-1). */
  const apiRequest = (url: string, tabId = 1) =>
    h.fake.api.webRequest.onBeforeRequest.emit({ tabId, url, type: "xmlhttprequest" });
  const learnClientId = () => apiRequest(`https://api-v2.soundcloud.com/me?client_id=${WEB_CLIENT_ID}&app_version=1&app_locale=en`);

  const send = (msg: unknown) => h.fake.api.runtime.sendMessage(msg);
  async function uiState(): Promise<UiState> {
    return ((await send({ type: "getState" })) as { data: UiState }).data;
  }

  beforeEach(async () => {
    h = await createHarness();
    await saveAccount(h, "A");
    await saveAccount(h, "B");
    await browserAs(h, "tok-A");
    await h.store.setActive("1001");
    fetchMock = vi.fn(fakeApi);
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(async () => {
    await flush(); // let the worker's fire-and-forget chains settle before the next test swaps the chrome fake
    vi.unstubAllGlobals();
  });

  it("answers popup requests and leaves other messages alone", async () => {
    await startWorker();
    expect(await send({ type: "getState" })).toMatchObject({ ok: true, data: { activeId: "1001" } });
    expect(await send({ type: "state", state: {} })).toBeUndefined();
    expect(await send({ type: "account:reorder" })).toMatchObject({ ok: false }); // malformed: answered, never left hanging
  });

  it("asks api-v2 who the token belongs to, with the OAuth header and the web app's client_id, sending no cookies", async () => {
    await startWorker();
    learnClientId();
    await send({ type: "switch", accountId: "1002" });
    await vi.waitFor(async () => expect((await uiState()).activeId).toBe("1002"));
    const calls = fetchMock.mock.calls.map(([url, init]) => ({
      url,
      auth: new Headers(init?.headers).get("authorization"),
      credentials: init?.credentials,
    }));
    expect(calls).toContainEqual({ url: `https://api-v2.soundcloud.com/me?client_id=${WEB_CLIENT_ID}`, auth: "OAuth tok-B", credentials: "omit" });
    expect(calls.every((c) => c.credentials === "omit")).toBe(true);
  });

  it("learns the client_id only from SoundCloud's own page requests, and keeps it across restarts", async () => {
    await startWorker();
    apiRequest("https://api-v2.soundcloud.com/me?client_id=fromExtension123", -1);
    apiRequest("https://api-v2.soundcloud.com/me?client_id=bad!", 1);
    await flush();
    expect((await h.fake.chrome.storage.local.get(CLIENT_ID_KEY))[CLIENT_ID_KEY]).toBeUndefined();
    learnClientId();
    await vi.waitFor(async () => expect((await h.fake.chrome.storage.local.get(CLIENT_ID_KEY))[CLIENT_ID_KEY]).toBe(WEB_CLIENT_ID));

    await startWorker(); // the service worker stopped and woke up again
    await send({ type: "switch", accountId: "1002" });
    await vi.waitFor(async () => expect((await uiState()).activeId).toBe("1002"));
  });

  it("without a client_id, a refused identity check is an error, never a sign-out", async () => {
    await startWorker();
    await send({ type: "switch", accountId: "1002" });
    await vi.waitFor(async () => expect((await uiState()).error).toMatch(/open soundcloud\.com/));
    const s = await uiState();
    expect(s.activeId).toBe("1001");
    expect(s.accounts.map((a) => a.status)).toEqual(["ok", "ok"]);
    expect((await h.fake.api.cookies.getAll({ name: "oauth_token" }))[0]!.value).toBe("tok-A");
  });

  describe("switch errors", () => {
    beforeEach(async () => {
      await saveAccount(h, "B", "tok-dead"); // SoundCloud has revoked this session
      await startWorker();
      learnClientId();
      await send({ type: "switch", accountId: "1002" });
      await vi.waitFor(async () => expect((await uiState()).error).toMatch(/signed out/));
    });

    it("mark the account signed out and keep the browser on the previous one", async () => {
      const s = await uiState();
      expect(s.accounts.find((a) => a.id === "1002")!.status).toBe("signedOut");
      expect(s.activeId).toBe("1001");
      expect((await h.fake.api.cookies.getAll({ name: "oauth_token" }))[0]!.value).toBe("tok-A");
    });

    it("clear as soon as a new switch starts", async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      fetchMock.mockImplementation(async (input, init) => {
        if (new Headers(init?.headers).get("authorization") === "OAuth tok-dead") await gate; // hold the second switch while it verifies B
        return fakeApi(input, init);
      });
      await send({ type: "switch", accountId: "1002" });
      expect(await uiState()).toMatchObject({ switchingTo: "1002", error: null });
      release();
      await vi.waitFor(async () => expect((await uiState()).error).toMatch(/signed out/));
    });

    it("clear once the account is signed in again", async () => {
      await send({ type: "addAccount:start", targetAccountId: "1002" });
      await browserAs(h, "tok-B-new"); // SoundCloud sets the new token; the worker's cookie listener completes the flow
      await vi.waitFor(async () => expect((await uiState()).add.phase).toBe("saved"));
      expect((await uiState()).error).toBeNull();
    });
  });
});
