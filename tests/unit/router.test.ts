import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddAccountFlow } from "../../src/background/addAccount";
import { broadcastPush, buildUiState, createRouter, isRequest, type RouterDeps } from "../../src/background/router";
import { Switcher } from "../../src/background/switcher";
import type { Request } from "../../src/shared/messages";
import type { UiState } from "../../src/shared/types";
import { browserAs, createHarness, currentSession, saveAccount, type Harness } from "./harness";

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("router", () => {
  let h: Harness;
  let deps: RouterDeps;
  let handle: ReturnType<typeof createRouter>;
  let broadcast: ReturnType<typeof vi.fn<() => Promise<void>>>;

  /** Holds the identity check while the browser holds `token`, so a switch stays mid-verification. */
  function holdIdentityCheck(token: string): () => void {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const real = h.whoAmI.getMockImplementation()!;
    h.whoAmI.mockImplementation(async () => {
      if ((await currentSession(h)) === token) await gate;
      return real();
    });
    return release;
  }

  beforeEach(async () => {
    h = await createHarness();
    await saveAccount(h, "A");
    await saveAccount(h, "B");
    await browserAs(h, "tok-A-live");
    await h.store.setActive("1001");
    h.fake.addTab("https://soundcloud.com/discover"); // tab 1
    broadcast = vi.fn<() => Promise<void>>(async () => undefined);
    const switcher = new Switcher(h.deps, () => void broadcast());
    const addFlow = new AddAccountFlow({
      ...h.deps,
      session: h.fake.chrome.storage.session,
      openLoginTab: async (url) => h.fake.addTab(url, 1, true).id,
      closeTab: (id) => h.fake.api.tabs.remove(id),
    });
    deps = { store: h.store, switcher, addFlow, broadcast, lastSwitch: () => null, lastError: () => null };
    handle = createRouter(deps);
  });

  it("getState never exposes cookies", async () => {
    const r = await handle({ type: "getState" });
    expect(r.ok).toBe(true);
    const state = (r as { data: UiState }).data;
    expect(state.accounts.map((a) => a.id)).toEqual(["1001", "1002"]);
    expect(JSON.stringify(state)).not.toMatch(/tok-A|tok-B|auth-|cookies/);
  });

  it("answers every failure with { ok: false } instead of leaving the sender waiting", async () => {
    vi.spyOn(h.store, "rename").mockRejectedValue(new Error("Storage is full"));
    expect(await handle({ type: "account:update", accountId: "1002", patch: { label: "Home" } })).toEqual({
      ok: false,
      error: "Storage is full",
    });
    expect(await handle({ type: "account:reorder" } as unknown as Request)).toMatchObject({ ok: false });
  });

  it("switch returns at once and finishes in the background (popup may close)", async () => {
    expect(await handle({ type: "switch", accountId: "1002" })).toEqual({ ok: true, data: null });
    await deps.switcher.idle();
    expect((await h.store.load()).activeId).toBe("1002");
    expect(broadcast).toHaveBeenCalled();
  });

  it("switch cancels a pending add flow first", async () => {
    await handle({ type: "addAccount:start" });
    expect(await deps.addFlow.isWaiting()).toBe(true);
    await handle({ type: "switch", accountId: "1002" });
    await deps.switcher.idle();
    expect(await deps.addFlow.isWaiting()).toBe(false);
    expect(await currentSession(h)).toBe("tok-B");
  });

  it("account and pref mutations persist and broadcast", async () => {
    await handle({ type: "account:update", accountId: "1002", patch: { label: "Label", color: 3 } });
    await handle({ type: "account:reorder", order: ["1002", "1001"] });
    await handle({ type: "prefs:update", patch: { theme: "light" } });
    await handle({ type: "account:remove", accountId: "1001" });
    const s = await h.store.load();
    expect(s.accounts["1002"]).toMatchObject({ label: "Label", color: 3 });
    expect(s.order).toEqual(["1002"]);
    expect(s.prefs.theme).toBe("light");
    expect(broadcast).toHaveBeenCalledTimes(4);
    expect(await currentSession(h)).toBe("tok-A-live"); // removing only forgets: the browser keeps its login
  });

  describe("add-flow requests wait for a running switch before touching cookies", () => {
    const cases: [string, () => Promise<void>, Request][] = [
      ["start", async () => undefined, { type: "addAccount:start" }],
      [
        "cancel",
        async () => {
          await handle({ type: "addAccount:start" });
        },
        { type: "addAccount:cancel" },
      ],
      [
        "resolveMismatch",
        async () => {
          await handle({ type: "addAccount:start", targetAccountId: "1002" });
          await browserAs(h, "tok-C");
          await deps.addFlow.onCookieChanged({ removed: false, cookie: { name: "oauth_token", domain: "soundcloud.com" } });
          expect((await deps.addFlow.state()).phase).toBe("mismatch");
        },
        { type: "addAccount:resolveMismatch", addAsNew: false },
      ],
    ];

    it.each(cases)("%s", async (_name, setUp, req) => {
      await setUp();
      const release = holdIdentityCheck("tok-B");
      const switched = deps.switcher.switchTo("1002");
      await vi.waitFor(async () => expect(await currentSession(h)).toBe("tok-B")); // restored, not yet verified
      await flush();

      const reply = handle(req);
      await flush();
      expect(await currentSession(h)).toBe("tok-B");

      release();
      expect(await switched).toMatchObject({ status: "switched", accountId: "1002" });
      expect(await reply).toEqual({ ok: true, data: null });
    });
  });

  it("isRequest ignores pushes and junk", () => {
    expect(isRequest({ type: "getState" })).toBe(true);
    expect(isRequest({ type: "state", state: {} })).toBe(false);
    expect(isRequest({ type: "rescue:get" })).toBe(false);
    expect(isRequest(null)).toBe(false);
    expect(isRequest("switch")).toBe(false);
  });

  it("buildUiState reports the add flow and switching target", async () => {
    const s = await buildUiState(deps);
    expect(s.add.phase).toBe("idle");
    expect(s.switchingTo).toBeNull();
  });
});

describe("broadcastPush", () => {
  it("tolerates a closed popup and never messages tabs", async () => {
    const h = await createHarness();
    h.fake.addTab("https://soundcloud.com/discover");
    await expect(broadcastPush({ type: "state", state: {} as UiState })).resolves.toBeUndefined();
    expect(h.fake.sentToTabs).toEqual([]);
  });
});
