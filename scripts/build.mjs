#!/usr/bin/env node
// Bundles the extension. `--origin` and `--api` exist only for the e2e build, which points both at a local fake
// SoundCloud; real builds use soundcloud.com and api-v2.soundcloud.com.
import { build } from "esbuild";
import { access, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.length ? v.join("=") : "true"];
  }),
);
const origin = new URL(args.origin ?? "https://soundcloud.com");
const api = new URL(args.api ?? "https://api-v2.soundcloud.com");
const out = args.out ?? "dist";
// soundcloud.com and every subdomain (api-v2., secure., api-auth.…); a local fake is a single host.
const hostPattern = origin.hostname === "localhost" ? `${origin.protocol}//localhost/*` : `${origin.protocol}//*.${origin.hostname}/*`;

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const common = {
  bundle: true,
  target: "chrome120",
  define: {
    __SC_ORIGIN__: JSON.stringify(origin.origin),
    __SC_API__: JSON.stringify(api.href.replace(/\/$/, "")),
  },
  logLevel: "warning",
  legalComments: "none",
  sourcemap: args.dev === "true" ? "inline" : false,
};
await Promise.all([
  build({ ...common, entryPoints: ["src/background/index.ts"], outfile: `${out}/background.js`, format: "esm" }),
  build({ ...common, entryPoints: ["src/popup/main.ts"], outfile: `${out}/popup.js`, format: "iife" }),
]);

const manifest = JSON.parse(await readFile("src/manifest.json", "utf8"));
manifest.host_permissions = [hostPattern];
await writeFile(`${out}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);

await cp("src/popup/popup.html", `${out}/popup.html`);
await cp("src/popup/popup.css", `${out}/popup.css`);
await cp("src/shared/tokens.css", `${out}/tokens.css`);
const exists = (p) => access(p).then(() => true, () => false);
if (await exists("src/icons")) await cp("src/icons", `${out}/icons`, { recursive: true });
