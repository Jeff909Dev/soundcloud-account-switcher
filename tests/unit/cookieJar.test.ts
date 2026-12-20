import { beforeEach, describe, expect, it } from "vitest";
import { clear, cookieUrl, hasLiveSession, restore, sessionToken, snapshot } from "../../src/background/cookieJar";
import type { StoredCookie } from "../../src/shared/types";
import { installChromeFake, seedCookie, type ChromeFake } from "../fakes/chrome";

const future = () => Date.now() / 1000 + 3600;
const PRESERVED = ["OptanonAlertBoxClosed", "OptanonConsent", "datadome"];

describe("cookieJar", () => {
  let fake: ChromeFake;
  beforeEach(async () => {
    fake = installChromeFake();
    await seedCookie(fake, { name: "oauth_token", value: "tok-A", expirationDate: future() }); // host-only, like SoundCloud's
    await seedCookie(fake, { name: "sc_anonymous_id", value: "anon-a", domain: ".soundcloud.com" });
    await seedCookie(fake, { name: "_session_auth_key", value: "auth-a", domain: "secure.soundcloud.com", httpOnly: true });
    for (const name of PRESERVED) await seedCookie(fake, { name, value: `keep-${name}`, domain: ".soundcloud.com" });
    await seedCookie(fake, { name: "other", value: "x", domain: ".example.com" });
  });

  it("snapshots every soundcloud.com cookie, subdomains included, except the browser-bound ones", async () => {
    const names = (await snapshot()).map((c) => c.name).sort();
    expect(names).toEqual(["_session_auth_key", "oauth_token", "sc_anonymous_id"]);
  });

  it("clears everything but the browser-bound cookies and other sites", async () => {
    expect(await clear()).toBe(3);
    const left = (await fake.api.cookies.getAll({})).map((c) => c.name).sort();
    expect(left).toEqual([...PRESERVED, "other"]);
  });

  it("round-trips snapshot → clear → restore, keeping host-only vs domain cookies", async () => {
    const saved = await snapshot();
    await clear();
    expect(await restore(saved)).toBe(3);
    const again = await snapshot();
    expect(again.sort((a, b) => a.name.localeCompare(b.name))).toEqual(saved.sort((a, b) => a.name.localeCompare(b.name)));
    expect(again.find((c) => c.name === "oauth_token")).toMatchObject({ hostOnly: true, domain: "soundcloud.com" });
    expect(again.find((c) => c.name === "sc_anonymous_id")).toMatchObject({ hostOnly: false, domain: ".soundcloud.com" });
    expect(again.find((c) => c.name === "_session_auth_key")).toMatchObject({ domain: ".secure.soundcloud.com", httpOnly: true });
  });

  it("skips expired and browser-bound cookies on restore", async () => {
    await clear();
    const saved: StoredCookie[] = [
      { name: "oauth_token", value: "old", domain: "soundcloud.com", path: "/", secure: true, httpOnly: false, sameSite: "lax", hostOnly: true, expirationDate: Date.now() / 1000 - 5 },
      { name: "datadome", value: "stale", domain: ".soundcloud.com", path: "/", secure: true, httpOnly: false, sameSite: "lax", hostOnly: false },
    ];
    expect(await restore(saved)).toBe(0);
    expect(hasLiveSession(saved, Date.now())).toBe(false);
    expect((await fake.api.cookies.getAll({ name: "datadome" }))[0]!.value).toBe("keep-datadome");
  });

  it("finds the live access token, ignoring empty and expired ones", async () => {
    const now = Date.now();
    const tok = (value: string, expirationDate?: number): StoredCookie => ({
      name: "oauth_token", value, domain: "soundcloud.com", path: "/", secure: true, httpOnly: false, sameSite: "lax", hostOnly: true,
      ...(expirationDate !== undefined ? { expirationDate } : {}),
    });
    expect(sessionToken([tok("")], now)).toBeNull();
    expect(sessionToken([tok("tok-old", now / 1000 - 1)], now)).toBeNull();
    expect(sessionToken([tok("tok-A")], now)).toBe("tok-A");
    expect(sessionToken(await snapshot(), now)).toBe("tok-A");
  });

  it("builds urls", () => {
    expect(cookieUrl({ domain: ".soundcloud.com", path: "/", secure: true })).toBe("https://soundcloud.com/");
    expect(cookieUrl({ domain: "localhost", path: "/api", secure: false })).toBe("http://localhost/api");
  });
});
