// Local verification only. Install Playwright in this folder first: npm install -D playwright && npx playwright install chromium
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:4173";
const out = "/opt/cursor/artifacts";
await mkdir(out, { recursive: true });

const browser = await chromium.launch();
const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };

const pages = [
  ["overview", "overview"],
  ["services", "services"],
  ["ages", "ages"],
  ["volunteers", "volunteers"],
  ["growth", "growth"],
  ["explorer", "explorer"],
  ["anomalies", "anomalies"],
];

async function shoot(viewport, suffix) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  for (const [hash, name] of pages) {
    await page.goto(`${base}/#${hash}`, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-ready='true']");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/${name}-${suffix}.png`, fullPage: true });
    console.log("saved", name, suffix);
  }
  if (suffix === "desktop") {
    await page.goto(`${base}/#overview`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Update data" }).click();
    await page.getByRole("heading", { name: "Update attendance" }).waitFor();
    await page.screenshot({ path: `${out}/update-data-desktop.png` });
    console.log("saved update modal");
  }
  await page.close();
}

await shoot(desktop, "desktop");
await shoot(mobile, "mobile");
await browser.close();
