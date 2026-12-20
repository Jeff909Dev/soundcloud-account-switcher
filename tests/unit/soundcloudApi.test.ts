import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { AuthError, NetworkError, clientIdFrom, hostMatchesSoundcloud, loginUrl, parseIdentity, whoAmI } from "../../src/background/soundcloudApi";

const ME = JSON.parse(readFileSync("tests/fixtures/me.json", "utf8")) as unknown;
const reply = (status: number, body: unknown = {}) => async () =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("parseIdentity", () => {
  it("reads the user id, display name and permalink of /me", () => {
    expect(parseIdentity(ME)).toEqual({ userId: "123456789", username: "Example Artist", permalink: "example-artist" });
  });
  it("falls back to the permalink for a blank display name", () => {
    expect(parseIdentity({ id: 7, permalink: "p", username: "" })).toEqual({ userId: "7", username: "p", permalink: "p" });
  });
  it("refuses a body without id or permalink", () => {
    expect(() => parseIdentity({ permalink: "p" })).toThrow(/missing user id/);
    expect(() => parseIdentity({ id: 1 })).toThrow(/permalink/);
    expect(() => parseIdentity(null)).toThrow();
  });
});

describe("whoAmI", () => {
  it("sends the token as an OAuth header with the client_id, and no cookies", async () => {
    const fetchImpl = vi.fn(reply(200, ME));
    expect(await whoAmI({ token: "test-token", clientId: "WEBCLIENT", fetchImpl })).toMatchObject({ userId: "123456789" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api-v2.soundcloud.com/me?client_id=WEBCLIENT");
    expect(new Headers(init.headers).get("authorization")).toBe("OAuth test-token");
    expect(init.credentials).toBe("omit");
  });

  it("no token: signed out, without asking", async () => {
    const fetchImpl = vi.fn(reply(200, ME));
    await expect(whoAmI({ token: null, clientId: "WEBCLIENT", fetchImpl })).rejects.toBeInstanceOf(AuthError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("401 is a dead login only when the call carried the web app's client_id", async () => {
    await expect(whoAmI({ token: "t", clientId: "WEBCLIENT", fetchImpl: reply(401) })).rejects.toBeInstanceOf(AuthError);
    const err = await whoAmI({ token: "t", clientId: null, fetchImpl: reply(401) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect((err as Error).message).toMatch(/open soundcloud\.com/);
  });

  it("403 (DataDome), 5xx, a challenge page and a network failure are never a sign-out", async () => {
    for (const fetchImpl of [reply(403), reply(503), reply(200, "<html>challenge</html>"), async () => Promise.reject(new TypeError("Failed to fetch"))]) {
      await expect(whoAmI({ token: "t", clientId: "WEBCLIENT", fetchImpl })).rejects.toBeInstanceOf(NetworkError);
    }
  });
});

describe("helpers", () => {
  it("clientIdFrom reads a plausible client_id and nothing else", () => {
    expect(clientIdFrom("https://api-v2.soundcloud.com/me?client_id=AbC123xyz789&app_version=1")).toBe("AbC123xyz789");
    expect(clientIdFrom("https://api-v2.soundcloud.com/me")).toBeNull();
    expect(clientIdFrom("https://api-v2.soundcloud.com/me?client_id=short")).toBeNull();
    expect(clientIdFrom("https://api-v2.soundcloud.com/me?client_id=has%20space%20inside")).toBeNull();
    expect(clientIdFrom("not a url")).toBeNull();
  });
  it("hostMatchesSoundcloud: soundcloud.com and its subdomains only", () => {
    expect(hostMatchesSoundcloud("soundcloud.com")).toBe(true);
    expect(hostMatchesSoundcloud(".soundcloud.com")).toBe(true);
    expect(hostMatchesSoundcloud("secure.soundcloud.com")).toBe(true);
    expect(hostMatchesSoundcloud("evilsoundcloud.com")).toBe(false);
    expect(hostMatchesSoundcloud("soundcloud.com.evil.example")).toBe(false);
  });
  it("opens SoundCloud's sign-in page", () => {
    expect(loginUrl()).toBe("https://soundcloud.com/signin");
  });
});
