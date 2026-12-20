import { beforeEach, describe, expect, it } from "vitest";
import {
  AccountStore,
  STORE_KEY,
  UnsupportedStoreVersion,
  defaultLabel,
  emptyState,
  orderedAccounts,
  pickLabel,
  toPublic,
} from "../../src/background/accounts";
import type { Identity, StoredCookie } from "../../src/shared/types";
import { installChromeFake, type ChromeFake } from "../fakes/chrome";

const USER_IDS: Record<string, string> = { a: "1001", b: "1002", c: "1003", d: "1004" };
const id = (n: string, username = `User ${n.toUpperCase()}`, permalink = `user-${n}`): Identity => ({
  userId: USER_IDS[n]!, username, permalink,
});
const cookie = (value: string): StoredCookie => ({
  name: "oauth_token", value, domain: "soundcloud.com", path: "/", secure: true, httpOnly: false, sameSite: "lax", hostOnly: true,
});

describe("labels", () => {
  it("uses the display name, or the permalink when it is blank, capped at 32 characters", () => {
    expect(defaultLabel({ username: "Ana Beats", permalink: "ana-beats" })).toBe("Ana Beats");
    expect(defaultLabel({ username: "  ", permalink: "ana-beats" })).toBe("ana-beats");
    expect(defaultLabel({ username: "x".repeat(40), permalink: "x" })).toBe("x".repeat(32));
  });

  it("avoids duplicate labels: the permalink first, then a number", () => {
    expect(pickLabel({ username: "Ana", permalink: "ana-two" }, new Set(["Ana"]))).toBe("ana-two");
    expect(pickLabel({ username: "Ana", permalink: "Ana" }, new Set(["Ana"]))).toBe("Ana 2");
    expect(pickLabel({ username: "Ana", permalink: "ana-x" }, new Set(["Ana", "ana-x", "Ana 2"]))).toBe("Ana 3");
  });
});

describe("AccountStore", () => {
  let fake: ChromeFake;
  let store: AccountStore;
  beforeEach(() => {
    fake = installChromeFake();
    store = new AccountStore(fake.chrome.storage.local);
  });

  it("starts empty with default prefs", async () => {
    const s = await store.load();
    expect(s).toMatchObject({ version: 1, order: [], activeId: null });
    expect(s.prefs).toEqual({ theme: "system" });
  });

  it("drops unknown prefs and bad values from a stored state", async () => {
    const prefs = { theme: "neon", extra: true };
    await fake.api.storage.local.set({ [STORE_KEY]: { version: 1, accounts: {}, order: [], activeId: null, prefs } });
    expect((await store.load()).prefs).toEqual({ theme: "system" });
  });

  it("adds accounts in order with distinct labels and colours", async () => {
    const a = await store.upsert(id("a", "Same"), [cookie("tok-a")], 1);
    const b = await store.upsert(id("b", "Same"), [cookie("tok-b")], 2);
    expect(a.isNew && b.isNew).toBe(true);
    expect((await store.list()).map((x) => [x.label, x.color])).toEqual([["Same", 0], ["user-b", 1]]);
  });

  it("re-adding an account updates it instead of duplicating (keeps label and colour)", async () => {
    await store.upsert(id("a"), [cookie("tok-a")], 1);
    await store.rename("1001", "Main");
    const again = await store.upsert(id("a", "Renamed on SoundCloud", "new-permalink"), [cookie("tok-a2")], 5);
    expect(again.isNew).toBe(false);
    const s = await store.load();
    expect(s.order).toEqual(["1001"]);
    expect(s.accounts["1001"]).toMatchObject({ label: "Main", color: 0, username: "Renamed on SoundCloud", permalink: "new-permalink", savedAt: 5, status: "ok" });
    expect(s.accounts["1001"]!.cookies[0]!.value).toBe("tok-a2");
  });

  it("remove forgets the account and clears active when it was active", async () => {
    await store.upsert(id("a"), [], 1);
    await store.upsert(id("b"), [], 1);
    await store.setActive("1001");
    await store.remove("1001");
    const s = await store.load();
    expect(s.activeId).toBeNull();
    expect(s.order).toEqual(["1002"]);
    expect(Object.keys(s.accounts)).toEqual(["1002"]);
  });

  it("reorder ignores unknown ids and keeps missing ones", async () => {
    for (const n of ["a", "b", "c"]) await store.upsert(id(n), [], 1);
    await store.reorder(["1003", "ghost", "1001", "1003"]);
    expect((await store.load()).order).toEqual(["1003", "1001", "1002"]);
  });

  it("rename trims, caps at 32 chars and falls back to the default label", async () => {
    await store.upsert(id("a", "Ana Beats"), [], 1);
    await store.rename("1001", `  ${"x".repeat(40)} `);
    expect((await store.get("1001"))!.label).toBe("x".repeat(32));
    await store.rename("1001", "   ");
    expect((await store.get("1001"))!.label).toBe("Ana Beats");
  });

  it("setActive ignores unknown ids, setStatus/setColor/prefs persist", async () => {
    await store.upsert(id("a"), [], 1);
    await store.setActive("ghost");
    expect((await store.load()).activeId).toBeNull();
    await store.setStatus("1001", "signedOut");
    await store.setColor("1001", 13);
    await store.updatePrefs({ theme: "dark" });
    const s = await store.load();
    expect(s.accounts["1001"]).toMatchObject({ status: "signedOut", color: 1 });
    expect(s.prefs).toEqual({ theme: "dark" });
  });

  it("serializes concurrent updates", async () => {
    await Promise.all(["a", "b", "c", "d"].map((n) => store.upsert(id(n), [], 1)));
    expect((await store.load()).order).toHaveLength(4);
  });

  it("refuses an unknown stored version without overwriting it", async () => {
    await fake.api.storage.local.set({ [STORE_KEY]: { version: 99, accounts: {} } });
    await expect(store.upsert(id("a"), [], 1)).rejects.toBeInstanceOf(UnsupportedStoreVersion);
    expect((await fake.api.storage.local.get(STORE_KEY))[STORE_KEY]).toEqual({ version: 99, accounts: {} });
  });

  it("toPublic strips cookies", async () => {
    const { account } = await store.upsert(id("a"), [cookie("secret")], 1);
    expect(JSON.stringify(toPublic(account))).not.toContain("secret");
    expect("cookies" in toPublic(account)).toBe(false);
  });
});

describe("orderedAccounts", () => {
  it("keeps order and ignores ids missing from accounts", async () => {
    const fake = installChromeFake();
    const store = new AccountStore(fake.chrome.storage.local);
    await store.upsert(id("a"), [], 1);
    await store.upsert(id("b"), [], 1);
    const s = await store.load();
    s.order = ["1002", "ghost", "1001"];
    expect(orderedAccounts(s).map((a) => a.id)).toEqual(["1002", "1001"]);
    expect(orderedAccounts(emptyState())).toEqual([]);
  });
});
