// Renders the Ч-Банк app icons from the mark (same paths as AppLogo.vue and index.html):
//   node scripts/make-icons.mjs        (needs Playwright; writes public/favicon.svg, apple-touch-icon.png, icon-512.png)
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const glyph = (fill) => `<path transform="translate(22 23)" fill="${fill}" d="M0 0H9V10.5Q9 16 15.5 16H31V0H40V36H31V25H13Q0 25 0 13Z"/>`;
// Browser tab: the yellow tile. Home-screen icon: the same mark inverted (yellow Ч on ink). iOS "Dark" and "Tinted"
// icon styles darken the background and keep the glyph's luminance, so a dark Ч on yellow turned into dark on dark.
const svg = (rx, bg = "#FFCF3F", fg = "#111114") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84"><rect width="84" height="84" rx="${rx}" fill="${bg}"/>${glyph(fg)}</svg>`;

writeFileSync(new URL("../public/favicon.svg", import.meta.url), svg(20));

const browser = await chromium.launch();
// The -v3 names are what index.html and the manifest link to: iOS keeps a home-screen icon per URL, so a new
// picture needs a new name. The old names stay for pages and installs that still point at them.
for (const [file, size] of [["apple-touch-icon.png", 180], ["icon-512.png", 512], ["apple-touch-icon-v3.png", 180], ["icon-512-v3.png", 512]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  // iOS rounds the corners itself, so the PNGs are full-bleed squares (yellow background, ink Ч).
  await page.setContent(`<body style="margin:0">${svg(0, "#FFCF3F", "#111114").replace("<svg ", `<svg width="${size}" height="${size}" `)}</body>`);
  await page.screenshot({ path: new URL(`../public/${file}`, import.meta.url).pathname });
  await page.close();
}
await browser.close();
