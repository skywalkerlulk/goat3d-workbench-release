/** Browser contracts for real viewer tools. No research inference is performed. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(
  new URL("../frontend/package.json", import.meta.url),
);
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const output = path.join(root, "test-results");
const url = process.env.GOAT3D_TEST_URL ?? process.env.SHEEP3D_TEST_URL ?? "http://127.0.0.1:5173";
await mkdir(output, { recursive: true });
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
} catch (error) {
  if (process.env.PLAYWRIGHT_CHANNEL) throw error;
  browser = await chromium.launch({ ...options, channel: "chrome" });
}
const page = await browser.newPage({
  viewport: { width: 1512, height: 982 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
const errors = [];
const checks = [];
page.on("pageerror", (error) => errors.push(error.message));
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.log("PASS", name);
}
async function settle() {
  await page.waitForFunction(
    () => {
      const viewer = document.querySelector('[data-testid="viewport"]');
      return (
        !document.querySelector(".cloud-loading") &&
        Number(viewer?.dataset.renderedPoints || 0) > 0 &&
        viewer?.dataset.interacting === "false"
      );
    },
    null,
    { timeout: 15000 },
  );
}
const viewer = page.getByTestId("viewport").first();
try {
  const response = await page.request.get(`${url}/api/examples`);
  assert.ok(response.ok());
  const { examples } = await response.json();
  assert.ok(
    examples.every((example) => example.kind === "local_scan"),
    "Product API still offers procedural examples",
  );
  const realThree = examples.find((example) => example.count === 3);
  if (!realThree) {
    const reason =
      "Private real-scan3 example is not installed; real-scan-dependent viewer checks were not run.";
    await writeFile(
      path.join(output, "workbench-tools.json"),
      JSON.stringify(
        { status: "skipped", reason, checks: [], page_errors: errors },
        null,
        2,
      ),
    );
    console.log("SKIP", reason);
    await browser.close();
    process.exit(0);
  }
  await page.goto(`${url}/workspace`, { waitUntil: "networkidle" });
  await page.getByTestId("tool-instance").click();
  await page.getByTestId("example-select").click();
  await page.getByText(realThree.name_zh, { exact: true }).click();
  await page.waitForFunction(() => {
    const button = document.querySelector('[data-testid="run-seg"]');
    return (
      button && !button.disabled && !document.querySelector(".cloud-loading")
    );
  });
  await page.getByTestId("run-seg").click();
  await page.getByTestId("instance-3").waitFor({ timeout: 30000 });
  await page.getByTestId("instance-1").click();
  await settle();

  await check("left modules open the matching right-side tools", async () => {
    await page.getByTestId("tool-completion").click();
    assert.ok(await page.getByTestId("complete-button").isVisible());
    await page.getByTestId("tool-parts").click();
    assert.ok(await page.getByTestId("parts-button").isVisible());
    await page.getByTestId("tool-measure").click();
    assert.ok(await page.getByText("截面分析", { exact: true }).isVisible());
    assert.ok(await page.getByText("待接入", { exact: true }).count());
    await page.getByTestId("tool-display").click();
    assert.ok(await page.getByTestId("display-panel").isVisible());
    assert.match(
      await page.getByTestId("tool-display").getAttribute("class"),
      /active/,
    );
  });

  await check(
    "grid, axes, bounds and background update the rendered canvas",
    async () => {
      const before = await viewer.locator("canvas").screenshot();
      await page.getByTestId("toggle-grid").click();
      await page.getByTestId("toggle-axes").click();
      await page.getByTestId("toggle-bounds").click();
      await page.getByTestId("background-dark").click();
      await page.waitForFunction(() => {
        const v = document.querySelector('[data-testid="viewport"]');
        return (
          v?.dataset.grid === "false" &&
          v.dataset.axes === "true" &&
          v.dataset.bounds === "true" &&
          v.dataset.background === "dark"
        );
      });
      await settle();
      assert.notDeepEqual(
        before,
        await viewer.locator("canvas").screenshot(),
        "Display settings did not change the canvas",
      );
      await page.getByTestId("background-light").click();
      await page.getByTestId("toggle-grid").click();
    },
  );

  await check(
    "orthographic camera still supports keyboard navigation",
    async () => {
      const perspective = await viewer.locator("canvas").screenshot();
      await page.getByTestId("projection-orthographic").click();
      await page.waitForFunction(
        () =>
          document.querySelector('[data-testid="viewport"]')?.dataset
            .projection === "orthographic",
      );
      await settle();
      const orthographic = await viewer.locator("canvas").screenshot();
      assert.notDeepEqual(
        perspective,
        orthographic,
        "Projection did not change rendered geometry",
      );
      await viewer.click({ position: { x: 160, y: 180 } });
      await viewer.press("ArrowRight");
      await settle();
      assert.notDeepEqual(
        orthographic,
        await viewer.locator("canvas").screenshot(),
        "Orthographic keyboard navigation had no visible effect",
      );
      await page.getByTestId("projection-perspective").click();
      await settle();
    },
  );

  await check(
    "snapshot downloads a nonblank PNG rendered from the scene",
    async () => {
      const pending = page.waitForEvent("download");
      await page.getByTestId("capture-view").click();
      const download = await pending;
      assert.match(download.suggestedFilename(), /\.png$/i);
      const dest = path.join(output, "viewer-tool-capture.png");
      await download.saveAs(dest);
      const png = await readFile(dest);
      assert.deepEqual(
        [...png.subarray(0, 8)],
        [137, 80, 78, 71, 13, 10, 26, 10],
      );
      assert.ok(png.readUInt32BE(16) > 200 && png.readUInt32BE(20) > 200);
      assert.ok(png.length > 2000, "Snapshot is unexpectedly small");
      const colours = await page.evaluate(
        async (bytes) => {
          const image = await createImageBitmap(
            new Blob([new Uint8Array(bytes)], { type: "image/png" }),
          );
          const c = document.createElement("canvas");
          c.width = image.width;
          c.height = image.height;
          const ctx = c.getContext("2d");
          ctx.drawImage(image, 0, 0);
          const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
          const colours = new Set();
          for (let i = 0; i < pixels.length; i += 28) {
            if (pixels[i + 3] > 0)
              colours.add(`${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`);
            if (colours.size > 8) break;
          }
          image.close();
          return colours.size;
        },
        [...png],
      );
      assert.ok(
        colours > 2,
        "Snapshot contains no visible rendered scene detail",
      );
      const transparentPending = page.waitForEvent("download");
      await page.getByTestId("capture-transparent").click();
      const transparentPath = path.join(output, "viewer-transparent.png");
      await (await transparentPending).saveAs(transparentPath);
      const alpha = await page.evaluate(async (bytes) => {
        const image = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
        const c = document.createElement("canvas");
        c.width = image.width; c.height = image.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
        let clear = 0, opaque = 0;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] === 0) clear++;
          if (pixels[i] > 0) opaque++;
        }
        image.close();
        return { clear, opaque };
      }, [...await readFile(transparentPath)]);
      assert.ok(alpha.clear > 1000 && alpha.opaque > 100, "Transparent export lost its background alpha or point geometry");
    },
  );

  await check(
    "instance search and previous/next navigation preserve selection",
    async () => {
      const search = page.getByTestId("instance-search");
      await search.fill("02");
      assert.equal(await page.locator(".instance-select").count(), 1);
      assert.ok(await page.getByTestId("instance-2").isVisible());
      await search.fill("");
      assert.equal(await page.locator(".instance-select").count(), 3);
      await page.getByTestId("instance-1").click();
      await page.getByTestId("next-instance").click();
      await settle();
      assert.match(
        await page
          .getByTestId("instance-2")
          .locator("..")
          .getAttribute("class"),
        /selected/,
      );
      await page.getByTestId("previous-instance").click();
      await settle();
      assert.match(
        await page
          .getByTestId("instance-1")
          .locator("..")
          .getAttribute("class"),
        /selected/,
      );
    },
  );

  await check(
    "focus mode and fullscreen expand the usable viewport",
    async () => {
      const initial = await viewer.boundingBox();
      await page.getByTestId("focus-mode").click();
      await page.waitForFunction(() =>
        document.querySelector(".workspace")?.classList.contains("focus-mode"),
      );
      assert.equal(await page.locator(".scene-sidebar").isVisible(), false);
      assert.equal(await page.locator(".process-sidebar").isVisible(), false);
      const expanded = await viewer.boundingBox();
      assert.ok(
        expanded.width > initial.width + 200,
        "Focus mode did not enlarge the viewport",
      );
      await page.keyboard.press("Escape");
      assert.equal(await page.locator(".scene-sidebar").isVisible(), true);
      await page.getByTestId("tool-display").click();
      await page.getByTestId("fullscreen-view").click();
      await page.waitForFunction(() =>
        document.fullscreenElement?.classList.contains("canvas-column"),
      );
      assert.ok(await viewer.isVisible());
      await page.evaluate(() => document.exitFullscreen());
      await page.waitForFunction(() => !document.fullscreenElement);
      await settle();
    },
  );

  await check(
    "bilingual tools and narrow layouts remain accessible",
    async () => {
      await page.getByTestId("locale-toggle").click();
      assert.equal(await page.locator("html").getAttribute("lang"), "en");
      await page.getByTestId("tool-display").click();
      assert.ok(await page.getByTestId("display-panel").isVisible());
      assert.match(
        await page.getByTestId("capture-view").innerText(),
        /capture|snapshot|save image/i,
      );
      await page.getByTestId("locale-toggle").click();
      for (const width of [1512, 768, 390]) {
        await page.setViewportSize({ width, height: 982 });
        await page.waitForTimeout(300);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          `Overflow at ${width}px`,
        );
        assert.ok(await page.getByTestId("tool-display").isVisible());
        assert.ok(await page.getByTestId("capture-view").isVisible());
      }
      await page.screenshot({
        path: path.join(output, "workbench-tools-mobile.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1512, height: 982 });
    },
  );
  assert.deepEqual(errors, [], "Unexpected page errors");
  await writeFile(
    path.join(output, "workbench-tools.json"),
    JSON.stringify(
      { checks, page_errors: errors, model_inference_performed: false },
      null,
      2,
    ),
  );
  console.log(`PASS ${checks.length} viewer tool contracts; zero page errors`);
} catch (error) {
  await page
    .screenshot({
      path: path.join(output, "workbench-tools-failure.png"),
      fullPage: true,
    })
    .catch(() => {});
  throw error;
} finally {
  await browser.close();
}
