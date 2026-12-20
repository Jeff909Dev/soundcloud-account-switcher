import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Page } from "@playwright/test";
import { FAKE_ORIGIN, startFakeSoundcloud } from "./fakeSoundcloud";
import { expect, test } from "./fixtures";
import { addAccount } from "./flows";

// Chrome Web Store assets: `CAPTURE_STORE=1 pnpm test:e2e` renders store/screenshots/*.png (1280×800) from the real
// extension against the fake SoundCloud (demo accounts only), store/promo-440x280.png from store/promo-440x280.html
// when that local file exists (store/ isn't committed),
// and the popup pictures of the landing page (site/screenshot.png) and the README (docs/images/switch-accounts.png).
if (process.env.CAPTURE_STORE) {
  const RAW = path.resolve("test-results/store");
  const SHOTS = path.resolve("store/screenshots");
  const ICON = pathToFileURL(path.resolve("src/icons/icon-128.png")).href;
  const PROMO = path.resolve("store/promo-440x280.html");
  const TOKENS = fs.readFileSync("site/tokens.css", "utf8");
  const UNOFFICIAL = "Unofficial — not affiliated with SoundCloud.";

  /** Width and height of a PNG, from its IHDR chunk. */
  const pngSize = (file: string) => {
    const b = fs.readFileSync(file);
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  };

  /** One 1280×800 store screenshot: a caption beside a real capture of the popup, in the landing page's look. */
  async function frame(page: Page, name: string, o: { title: string; sub: string; shot: string }) {
    const html = `<!doctype html><html data-theme="light"><head><meta charset="utf-8"><style>${TOKENS}
      html, body { width: 1280px; height: 800px; overflow: hidden; }
      body { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 72px; padding: 0 110px;
        background: radial-gradient(90% 120% at 100% 100%, #ffe6d9 0%, #fff6f1 45%, #ffffff 80%); font-family: var(--font-sans); }
      .eyebrow { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; font-size: 15px; font-weight: 600; }
      .eyebrow img { width: 26px; height: 26px; }
      h1 { font-weight: 700; font-size: 44px; line-height: 1.12; margin: 0 0 12px; letter-spacing: -0.02em; }
      p { margin: 0; color: var(--text-2); font-size: 19px; line-height: 1.5; }
      .fine { margin-top: 28px; font-size: 13px; color: var(--muted); }
      .shot { display: block; width: 520px; border-radius: 14px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.14), 0 0 0 0.5px rgba(0, 0, 0, 0.2); }
    </style></head><body>
      <div><div class="eyebrow"><img src="${ICON}" alt=""><span>Account Switcher for SoundCloud</span></div>
      <h1>${o.title}</h1><p>${o.sub}</p><p class="fine">${UNOFFICIAL}</p></div>
      <img class="shot" src="${pathToFileURL(o.shot).href}" alt="">
    </body></html>`;
    const file = path.join(RAW, `${name}.html`);
    fs.writeFileSync(file, html);
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    const out = path.join(SHOTS, `${name}.png`);
    await page.screenshot({ path: out, scale: "css" });
    expect(pngSize(out)).toEqual({ width: 1280, height: 800 });
  }

  let server: http.Server;
  test.beforeAll(async () => {
    server = await startFakeSoundcloud();
    fs.mkdirSync(RAW, { recursive: true });
    fs.mkdirSync(SHOTS, { recursive: true });
  });
  test.afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  test.use({ deviceScaleFactor: 2 });

  test("render the Chrome Web Store screenshots and promo tile", async ({ context, extensionId }) => {
    const raw = (name: string) => path.join(RAW, `raw-${name}.png`);
    const page = await context.newPage();
    await page.goto(`${FAKE_ORIGIN}/discover`);
    const popup = await context.newPage();
    await popup.emulateMedia({ colorScheme: "light" });
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await addAccount(context, popup, "artist");
    await addAccount(context, popup, "label");
    await addAccount(context, popup, "personal");
    await popup.locator('[data-action="switch"]', { hasText: "@your-artist" }).click();
    await expect(popup.locator(".row.active")).toContainText("Artist Project");
    await popup.addStyleTag({ content: ".status { display: none !important; }" }); // the transient "Reloaded N tabs" line
    await popup.mouse.move(0, 0);
    await popup.locator("#app").screenshot({ path: raw("popup") });
    fs.copyFileSync(raw("popup"), "site/screenshot.png"); // the landing page shows it at 320 px: 2x for sharp text
    await popup.locator('[data-action="addIntro"]').click();
    await popup.mouse.move(0, 0);
    await popup.locator("#app").screenshot({ path: raw("add") });
    await popup.locator('[data-action="back"]').click();
    await popup.locator('[data-action="manage"]').click();
    await popup.mouse.move(0, 0);
    await popup.locator("#app").screenshot({ path: raw("manage") });

    const out = await context.newPage();
    await out.setViewportSize({ width: 1280, height: 800 });
    await frame(out, "1-switch-accounts", {
      shot: raw("popup"),
      title: "Every SoundCloud account, one click away.",
      sub: "Your artist profile, your label, your personal account: save each once. Click one, or press 1–9, and every SoundCloud tab reloads signed in as it.",
    });
    fs.copyFileSync(path.join(SHOTS, "1-switch-accounts.png"), "docs/images/switch-accounts.png"); // the README's hero
    await frame(out, "2-add-accounts", {
      shot: raw("add"),
      title: "Add as many accounts as you like.",
      sub: "The account you're in is saved first, then SoundCloud opens signed out for the next one. No account is ever signed out.",
    });
    await frame(out, "3-manage-and-privacy", {
      shot: raw("manage"),
      title: "Yours to arrange. Kept in your browser.",
      sub: "Rename, reorder, colour or remove accounts. Sessions stay in this Chrome profile and the extension only talks to SoundCloud: no servers, no analytics.",
    });

    if (!fs.existsSync(PROMO)) return;
    await out.setViewportSize({ width: 440, height: 280 });
    await out.goto(pathToFileURL(PROMO).href);
    await out.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
    await out.screenshot({ path: "store/promo-440x280.png", scale: "css" });
    expect(pngSize("store/promo-440x280.png")).toEqual({ width: 440, height: 280 });
  });
}
