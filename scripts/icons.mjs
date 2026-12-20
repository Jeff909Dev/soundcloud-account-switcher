#!/usr/bin/env node
// Renders scripts/icon.svg to the extension's PNG icons in headless Chromium, then copies the 128 px one to the
// landing page and the store listing. At 16 px the switch badge is a smudge, so that size leaves it out.
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const svg = await readFile(new URL("icon.svg", import.meta.url), "utf8");
const browser = await chromium.launch();
const page = await browser.newPage();
await mkdir("src/icons", { recursive: true });
for (const size of [16, 32, 48, 128]) {
  const badge = size < 32 ? ".badge { display: none; }" : "";
  await page.setContent(`<style>body { margin: 0; } svg { display: block; width: ${size}px; height: ${size}px; } ${badge}</style>${svg}`);
  await page.locator("svg").screenshot({ path: `src/icons/icon-${size}.png`, omitBackground: true });
}
await browser.close();
for (const copy of ["site/icon-128.png", "store/icon-128.png"]) await copyFile("src/icons/icon-128.png", copy);
