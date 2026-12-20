import { vi } from "vitest";
import { AccountStore } from "../../src/background/accounts";
import * as jar from "../../src/background/cookieJar";
import { AuthError } from "../../src/background/soundcloudApi";
import { reloadSoundcloudTabs, type SwitchDeps } from "../../src/background/switcher";
import type { Identity, StoredCookie } from "../../src/shared/types";
import { installChromeFake, seedCookie, type ChromeFake } from "../fakes/chrome";

export const IDENTITIES: Record<"A" | "B" | "C", Identity> = {
  A: { userId: "1001", username: "Ana Beats", permalink: "ana-beats" },
  B: { userId: "1002", username: "Bea Label", permalink: "bea-label" },
  C: { userId: "1003", username: "Cai", permalink: "cai-mixes" },
};

/** Token values look like "tok-A", "tok-A-rotated"; anything else (e.g. "tok-dead") is revoked. */
export function identityForToken(value: string | undefined): Identity | undefined {
  const m = /^tok-([ABC])(?:-|$)/.exec(value ?? "");
  return m ? IDENTITIES[m[1] as "A" | "B" | "C"] : undefined;
}

export function sessionCookie(value: string, extra: Partial<StoredCookie> = {}): StoredCookie {
  return {
    name: "oauth_token", value, domain: "soundcloud.com", path: "/", secure: true, httpOnly: false, sameSite: "lax", hostOnly: true,
    expirationDate: Date.now() / 1000 + 86_400, ...extra,
  };
}

/** A per-login cookie on a subdomain, like the sign-in UI's own session. */
export function secureCookie(value: string): StoredCookie {
  return {
    name: "_session_auth_key", value, domain: "secure.soundcloud.com", path: "/", secure: true, httpOnly: true, sameSite: "lax", hostOnly: true,
    expirationDate: Date.now() / 1000 + 86_400,
  };
}

export interface Harness {
  fake: ChromeFake;
  store: AccountStore;
  deps: SwitchDeps;
  whoAmI: ReturnType<typeof vi.fn<() => Promise<Identity>>>;
  now: { value: number };
}

export async function createHarness(): Promise<Harness> {
  const fake = installChromeFake();
  const store = new AccountStore(fake.chrome.storage.local);
  const now = { value: Date.now() };
  const whoAmI = vi.fn(async (): Promise<Identity> => {
    const [c] = await fake.api.cookies.getAll({ name: "oauth_token" });
    const identity = identityForToken(c?.value);
    if (!identity) throw new AuthError(401);
    return identity;
  });
  const deps: SwitchDeps = { jar, store, api: { whoAmI }, tabs: { reloadSoundcloudTabs }, now: () => now.value };
  await seedCookie(fake, { name: "datadome", value: "dd-1", domain: ".soundcloud.com" });
  return { fake, store, deps, whoAmI, now };
}

/** Saves account `letter` with a session cookie (as if added earlier). Does not touch the browser. */
export async function saveAccount(h: Harness, letter: "A" | "B" | "C", value = `tok-${letter}`): Promise<void> {
  await h.store.upsert(IDENTITIES[letter], [sessionCookie(value), secureCookie(`auth-${letter}`)], h.now.value);
}

/** Puts an access token in the browser, as SoundCloud's sign-in would. */
export async function browserAs(h: Harness, value: string): Promise<void> {
  await seedCookie(h.fake, { name: "oauth_token", value, expirationDate: Date.now() / 1000 + 86_400 });
}

export async function currentSession(h: Harness): Promise<string | undefined> {
  return (await h.fake.api.cookies.getAll({ name: "oauth_token" }))[0]?.value;
}
