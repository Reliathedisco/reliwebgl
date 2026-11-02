/**
 * The share image: the perched frame under the title. Reduced motion is the
 * cut — bee on the blossom, film parked, title centred — so the first frame
 * of that layout at 1200×630 is exactly the shot.
 *   node qa/og.mjs [--url http://localhost:8850]
 */
import { chromium } from "playwright";
import sharp from "sharp";

const url = process.argv.includes("--url") ? process.argv[process.argv.indexOf("--url") + 1] : "http://localhost:8850";
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--force-device-scale-factor=2"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
await page.goto(url, { waitUntil: "networkidle" });
// the share image is the world, not the chrome
await page.addStyleTag({ content: "header, nextjs-portal, [data-nextjs-dev-tools-button], #window .meta, #window [class*='bottom-8'] { display: none !important }" });
await page.waitForTimeout(4200);
const png = await page.screenshot({ type: "png" });
await browser.close();
await sharp(png).resize(1200, 630).jpeg({ quality: 86, mozjpeg: true }).toFile("public/og.jpg");
console.log("wrote public/og.jpg");
