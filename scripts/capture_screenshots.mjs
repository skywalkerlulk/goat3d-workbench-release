/** Capture the actual interface; local scans remain outside the source distribution. */
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(
  new URL("../frontend/package.json", import.meta.url),
);
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const url = process.env.GOAT3D_TEST_URL ?? process.env.SHEEP3D_TEST_URL ?? "http://127.0.0.1:5173";
const asset = path.join(root, "docs/assets");
await mkdir(asset, { recursive: true });
const options = {
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl"],
};
let browser;
try {
  browser = await chromium.launch({
    ...options,
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
  });
} catch {
  browser = await chromium.launch({ ...options, channel: "chrome" });
}
try {
  const page = await browser.newPage({
    viewport: { width: 1512, height: 982 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const captures = [];
  async function capture(name) {
    if ((await page.locator("html").getAttribute("lang")) !== "en")
      throw new Error(`Screenshot ${name} is not in English`);
    const visible = await page.locator("body").innerText();
    if (/Sheep3D|\bsheep\b/i.test(visible))
      throw new Error(`Legacy branding remains in screenshot ${name}`);
    const chinese = visible.match(/[\u3400-\u9fff]+/g);
    if (chinese) throw new Error(`Non-English screenshot ${name}: ${chinese.join(", ")}`);
    await page.screenshot({ path: path.join(asset, name) });
    captures.push({ file: name, language: "en", visible_han_characters: 0 });
  }
  await page.route("**/api/scenes/*/points?*", (route) => {
    const target = new URL(route.request().url());
    target.searchParams.set("limit", "12000");
    return route.continue({ url: target.toString() });
  });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.locator("canvas").waitFor();
  await page.waitForTimeout(900);
  if ((await page.locator("html").getAttribute("lang")) !== "en")
    await page.getByTestId("locale-toggle").click();
  // Preserve the complete landing interface: navigation, title, actions and viewer.
  await page.waitForTimeout(350);
  await capture("overview.png");
  await page.screenshot({ path: path.join(root, "test-results/homepage-full.png"), fullPage: true });
  await page.setViewportSize({ width: 1512, height: 982 });
  await page.getByTestId("workspace-link").first().click();
  await page.getByTestId("example-select").click();
  const local = page.getByRole("button", { name: /Local scans.*6 goats/ });
  if (await local.count()) await local.click();
  else
    throw new Error(
      "No six-animal real-scan example is installed. Add local scan samples before capturing the interface.",
    );
  await page.getByTestId("run-seg").waitFor();
  for (
    let i = 0;
    i < 100 && !(await page.getByTestId("run-seg").isEnabled());
    i++
  )
    await page.waitForTimeout(150);
  await page.getByTestId("run-seg").click();
  await page.getByTestId("instance-6").waitFor({ timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  await page.waitForTimeout(350);
  if (await page.locator(".toast button").count())
    await page.locator(".toast button").click();
  await page.getByRole("button", { name: "Instance colours", exact: true }).click();
  await page.getByRole("slider").first().fill("0.006");
  await page.waitForTimeout(350);
  await capture("workbench.png");
  // The paper's close-up must be the same first candidate from this scene.
  await page.getByTestId("instance-1").click();
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  await page.getByTestId("tool-display").click();
  await page.getByTestId("background-light").click();
  if (await page.getByTestId("toggle-grid").getAttribute("aria-checked") === "true")
    await page.getByTestId("toggle-grid").click();
  await page.getByRole("button", { name: "Front", exact: true }).click();
  await page.getByRole("button", { name: "Fit view", exact: true }).click();
  await page.waitForTimeout(350);
  const sceneBox = await page.getByTestId("viewport").first().boundingBox();
  const sceneX = sceneBox.x + sceneBox.width / 2;
  const sceneY = sceneBox.y + sceneBox.height / 2;
  await page.mouse.move(sceneX, sceneY);
  await page.mouse.down();
  await page.mouse.move(sceneX - sceneBox.height / 30, sceneY - sceneBox.height / 60, { steps: 8 });
  await page.mouse.up();
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -70);
    await page.waitForTimeout(30);
  }
  await page.getByRole("slider").first().fill("0.005");
  await page.waitForTimeout(500);
  await capture("scene-individual.png");
  await page.getByRole("button", { name: "Whole scene", exact: true }).click();
  if (await page.getByTestId("toggle-grid").getAttribute("aria-checked") !== "true")
    await page.getByTestId("toggle-grid").click();
  await page.getByRole("slider").first().fill("0.006");
  await page.getByTestId("tool-display").click();
  await page.getByTestId("background-dark").click();
  await page.getByTestId("projection-orthographic").click();
  await page.getByTestId("toggle-axes").click();
  await page.getByTestId("toggle-bounds").click();
  await page.getByRole("button", { name: "Fit view", exact: true }).click();
  await page.waitForTimeout(400);
  await capture("display.png");
  await page.getByTestId("background-light").click();
  await page.getByTestId("toggle-axes").click();
  await page.getByTestId("toggle-bounds").click();
  await page.getByTestId("projection-perspective").click();
  await page.getByTestId("tool-instance").click();
  await page.getByTestId("example-select").click();
  const individual = page.getByRole("button", { name: /Local scan.*individual/ });
  if (!(await individual.count())) throw new Error("Install a reviewed individual real scan before capturing.");
  await individual.click();
  // This isolated scan contains no floor; retain every observed surface.
  const groundSwitch = page.locator('.toggle-row [role="switch"]');
  if (await groundSwitch.getAttribute("aria-checked") === "true") await groundSwitch.click();
  await page.waitForFunction(() => {
    const run = document.querySelector('[data-testid="run-seg"]');
    return run && !run.disabled && !document.querySelector(".cloud-loading");
  });
  await page.getByTestId("run-seg").click();
  await page.getByTestId("instance-1").waitFor({ timeout: 30000 });
  await page.getByTestId("instance-1").click();
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  await page.getByTestId("tool-display").click();
  await page.getByTestId("toggle-grid").click();
  await page.getByRole("button", { name: "Front", exact: true }).click();
  await page.waitForTimeout(350);
  const view = page.getByTestId("viewport").first();
  const box = await view.boundingBox();
  // A low side-oblique camera keeps head and all four legs legible.
  const x = box.x + box.width * 0.5, y = box.y + box.height * 0.5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - box.height / 30, y - box.height / 60, { steps: 8 });
  await page.mouse.up();
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, -80);
    await page.waitForTimeout(30);
  }
  await page.getByRole("slider").first().fill("0.005");
  await page.waitForTimeout(650);
  if (await page.locator(".toast button").count()) await page.locator(".toast button").click();
  await capture("individual.png");
  await page.getByTestId("tool-measure").click();
  await page.getByTestId("section-reference-image").waitFor();
  await page.waitForFunction(() => {
    const i = document.querySelector('[data-testid="section-reference-image"]');
    return i?.complete && i.naturalWidth > 0;
  });
  await capture("measurements.png");
  await page.getByTestId("tool-sections").click();
  await page.getByTestId("open-reference-gallery").click();
  await page.getByRole("dialog").waitFor();
  await page.waitForFunction(() =>
    [...document.querySelectorAll('[role="dialog"] img')].every(
      (i) => i.complete && i.naturalWidth > 0,
    ),
  );
  await capture("sections.png");
  await page.getByRole("button", { name: "Close reference gallery", exact: true }).click();
  await page.getByTestId("tool-prediction").click();
  await capture("prediction.png");
  if (errors.length) throw new Error(errors.join("\n"));
  await writeFile(path.join(root, "test-results/screenshot-languages.json"), JSON.stringify({ captures, page_errors: errors }, null, 2));
  console.log(
    "Captured eight English Goat3D interface screenshots, including the same-scene individual: zero visible Chinese text and page errors.",
  );
} finally {
  await browser.close();
}
