import { beforeEach, describe, expect, it } from "vitest";
import { createChromeFake, patternToRegExp, type ChromeFake } from "../fakes/chrome";

describe("chrome fake", () => {
  let fake: ChromeFake;
  beforeEach(() => {
    fake = createChromeFake();
  });

  it("stores host-only and domain cookies like Chrome", async () => {
    await fake.api.cookies.set({ url: "https://soundcloud.com/", name: "a", value: "1" });
    await fake.api.cookies.set({ url: "https://soundcloud.com/", name: "b", value: "2", domain: "soundcloud.com" });
    const all = await fake.api.cookies.getAll({ domain: "soundcloud.com" });
    expect(all.find((c) => c.name === "a")).toMatchObject({ domain: "soundcloud.com", hostOnly: true });
    expect(all.find((c) => c.name === "b")).toMatchObject({ domain: ".soundcloud.com", hostOnly: false });
  });

  it("drops a cookie set with a past expiration", async () => {
    await fake.api.cookies.set({ url: "https://soundcloud.com/", name: "old", value: "x", expirationDate: Date.now() / 1000 - 10 });
    expect(await fake.api.cookies.getAll({ name: "old" })).toEqual([]);
  });

  it("removes by url + name and emits onChanged", async () => {
    const events: { removed: boolean; name: string }[] = [];
    fake.api.cookies.onChanged.addListener((i) => events.push({ removed: i.removed, name: i.cookie.name }));
    await fake.api.cookies.set({ url: "https://soundcloud.com/", name: "s", value: "1", domain: ".soundcloud.com" });
    await fake.api.cookies.remove({ url: "https://soundcloud.com/", name: "s" });
    expect(await fake.api.cookies.getAll({ domain: "soundcloud.com" })).toEqual([]);
    expect(events).toEqual([
      { removed: false, name: "s" },
      { removed: true, name: "s" },
    ]);
  });

  it("matches url patterns on any port when the pattern has none", () => {
    expect(patternToRegExp("http://localhost/*").test("http://localhost:4319/new")).toBe(true);
    expect(patternToRegExp("https://soundcloud.com/*").test("https://soundcloud.com/discover")).toBe(true);
    expect(patternToRegExp("https://soundcloud.com/*").test("https://evil.example/soundcloud.com/")).toBe(false);
    expect(patternToRegExp("https://*.soundcloud.com/*").test("https://soundcloud.com/discover")).toBe(true);
    expect(patternToRegExp("https://*.soundcloud.com/*").test("https://secure.soundcloud.com/x")).toBe(true);
    expect(patternToRegExp("https://*.soundcloud.com/*").test("https://evilsoundcloud.com/")).toBe(false);
    expect(patternToRegExp("https://*.soundcloud.com/*").test("https://soundcloud.com.evil.example/")).toBe(false);
  });

  it("queries tabs by pattern across windows", async () => {
    fake.addTab("https://soundcloud.com/new", 1);
    fake.addTab("https://soundcloud.com/discover", 2);
    fake.addTab("https://example.com/", 1);
    const tabs = await fake.api.tabs.query({ url: "https://soundcloud.com/*" });
    expect(tabs.map((t) => t.windowId).sort()).toEqual([1, 2]);
  });

  it("without the tabs permission, only shows the URLs of tabs the host permission covers, like Chrome", async () => {
    const page = fake.addTab("https://soundcloud.com/discover");
    const other = fake.addTab("https://example.com/");
    expect((await fake.api.tabs.get(page.id)).url).toBe("https://soundcloud.com/discover");
    expect((await fake.api.tabs.get(other.id)).url).toBeUndefined();
    expect((await fake.api.tabs.query({})).map((t) => t.url)).toEqual(["https://soundcloud.com/discover", undefined]);
    expect(await fake.api.tabs.query({ url: "https://example.com/*" })).toEqual([]);
    expect((await fake.api.tabs.create({ url: "https://example.com/new" })).url).toBeUndefined();

    const seen: { change: { status?: string; url?: string }; url?: string }[] = [];
    fake.api.tabs.onUpdated.addListener((_id, change, tab) => seen.push({ change, url: tab.url }));
    fake.navigate(page.id, "https://example.com/next");
    fake.navigate(other.id, "https://soundcloud.com/new");
    expect(seen).toEqual([
      { change: { status: "loading" }, url: undefined },
      { change: { status: "loading", url: "https://soundcloud.com/new" }, url: "https://soundcloud.com/new" },
    ]);
  });

  it("runtime.sendMessage rejects when nobody listens, like Chrome", async () => {
    await expect(fake.api.runtime.sendMessage({ type: "x" })).rejects.toThrow(/Receiving end does not exist/);
  });

  it("storage.get supports string, array and defaults", async () => {
    await fake.api.storage.local.set({ a: 1, b: { c: 2 } });
    expect(await fake.api.storage.local.get("a")).toEqual({ a: 1 });
    expect(await fake.api.storage.local.get(["a", "zz"])).toEqual({ a: 1 });
    expect(await fake.api.storage.local.get({ zz: 9 })).toEqual({ zz: 9 });
  });

  it("records badge and alarms", async () => {
    await fake.api.action.setBadgeText({ text: "91%" });
    await fake.api.action.setBadgeBackgroundColor({ color: "#ff6b80" });
    await fake.api.alarms.create("tick", { periodInMinutes: 15 });
    expect(fake.badge).toEqual({ text: "91%", color: "#ff6b80" });
    expect(await fake.api.alarms.get("tick")).toEqual({ name: "tick", periodInMinutes: 15 });
  });
});
