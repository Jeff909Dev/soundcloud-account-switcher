import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function buildInto(...args: string[]): string {
  const out = mkdtempSync(join(tmpdir(), "scas-build-"));
  execFileSync(process.execPath, ["scripts/build.mjs", `--out=${out}`, ...args], { stdio: "pipe" });
  return out;
}

describe("build", () => {
  it("production build targets only soundcloud.com and its subdomains, with the exact permissions", () => {
    const out = buildInto();
    const m = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    expect(m.manifest_version).toBe(3);
    expect(m.host_permissions).toEqual(["https://*.soundcloud.com/*"]);
    expect(m.content_scripts).toBeUndefined();
    expect([...m.permissions].sort()).toEqual(["cookies", "storage", "webRequest"]);
    expect(m.commands._execute_action.suggested_key.default).toBe("Alt+Shift+S");
    // Chrome Web Store: a third-party name must not read as official.
    expect(m.name).toBe("Account Switcher for SoundCloud");
    expect(m.short_name).toBe("Account Switcher");
    expect(m.action.default_title).toBe(m.name);
    expect(m.description.length).toBeLessThanOrEqual(132);
    expect(m.description).toContain("Unofficial — not affiliated with SoundCloud.");
    expect(m.version).toBe(JSON.parse(readFileSync("package.json", "utf8")).version);
    const bg = readFileSync(join(out, "background.js"), "utf8");
    expect(bg).toContain("https://soundcloud.com");
    expect(bg).toContain("https://api-v2.soundcloud.com");
    for (const f of ["popup.html", "popup.css", "popup.js", "tokens.css"]) {
      expect(readFileSync(join(out, f), "utf8").length).toBeGreaterThan(0);
    }
  });

  it("e2e build points the site and the API at the local fake", () => {
    const out = buildInto("--origin=http://localhost:4319", "--api=http://localhost:4319/api-v2");
    const m = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    expect(m.host_permissions).toEqual(["http://localhost/*"]);
    const bg = readFileSync(join(out, "background.js"), "utf8");
    expect(bg).toContain("http://localhost:4319/api-v2");
    expect(bg).not.toContain("soundcloud.com/");
  });
});

describe("packaging", () => {
  it("ships PNG icons referenced by the manifest", () => {
    const out = buildInto();
    const m = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    for (const size of ["16", "32", "48", "128"]) {
      expect(m.icons[size]).toBe(`icons/icon-${size}.png`);
      expect(m.action.default_icon[size]).toBe(`icons/icon-${size}.png`);
      const png = readFileSync(join(out, m.icons[size]));
      expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(png.readUInt32BE(16)).toBe(Number(size));
    }
  });

  it("pnpm zip produces soundcloud-account-switcher.zip with the manifest at its root", () => {
    execFileSync("pnpm", ["zip"], { stdio: "pipe" });
    const listing = execFileSync("unzip", ["-l", "soundcloud-account-switcher.zip"], { encoding: "utf8" });
    expect(listing).toMatch(/\smanifest\.json\n/);
    expect(listing).toContain("icons/icon-128.png");
    expect(listing).not.toContain("dist/");
    expect(listing).not.toMatch(/\.map\n|\.ts\n/);
  });
});
