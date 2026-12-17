/** Browser state migration; no point-cloud processing or model inference. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(new URL("../frontend/package.json", import.meta.url));
const { chromium } = require("playwright");
const url = process.env.GOAT3D_TEST_URL ?? process.env.SHEEP3D_TEST_URL ?? "http://127.0.0.1:5173";
const browser = await chromium.launch({
  headless: true,
  channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  args: ["--use-angle=swiftshader", "--enable-webgl"],
});
try {
  for (const [legacy, current, expected] of [["en", null, "en"], ["en", "zh", "zh"], ["zh", "en", "en"]]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(({ legacy, current }) => {
      localStorage.clear();
      localStorage.setItem("sheep3d.language", legacy);
      if (current !== null) localStorage.setItem("goat3d.language", current);
    }, { legacy, current });
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(() => document.title.startsWith("Goat3D"));
    assert.equal(await page.locator("html").getAttribute("lang"), expected === "en" ? "en" : "zh-CN");
    assert.equal(await page.evaluate(() => localStorage.getItem("goat3d.language")), expected);
    assert.equal(await page.evaluate(() => localStorage.getItem("sheep3d.language")), legacy);
    assert.doesNotMatch(await page.locator("body").innerText(), /Sheep3D|\bsheep\b/i);
    await context.close();
  }
  console.log("PASS Goat3D branding; legacy language migrates once; the new preference takes precedence.");
} finally {
  await browser.close();
}
