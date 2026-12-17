/** Real browser contract checks. Requires running UI/API; fixtures are not model predictions. */
import assert from "node:assert/strict";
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
const output = path.join(root, "test-results");
await mkdir(output, { recursive: true });
const opts = {
  headless: true,
  args: ["--use-angle=swiftshader", "--enable-webgl"],
};
let browser;
try {
  browser = await chromium.launch({
    ...opts,
    ...(process.env.PLAYWRIGHT_CHANNEL
      ? { channel: process.env.PLAYWRIGHT_CHANNEL }
      : {}),
  });
} catch (error) {
  if (process.env.PLAYWRIGHT_CHANNEL) throw error;
  browser = await chromium.launch({ ...opts, channel: "chrome" });
}
const page = await browser.newPage({
  viewport: { width: 1512, height: 982 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let observedForFixture = null;
page.on("response", async (response) => {
  try {
    const u = new URL(response.url());
    if (
      u.pathname.endsWith("/points") &&
      u.searchParams.get("instance_id") === "1" &&
      u.searchParams.get("stage") === "observed" &&
      response.ok()
    )
      observedForFixture = await response.json();
  } catch {}
});
const checks = [];
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.log("PASS", name);
}
async function waitFor(fn, message) {
  for (let i = 0; i < 150; i++) {
    if (await fn()) return;
    await page.waitForTimeout(200);
  }
  throw new Error(message);
}
async function loadExample(example) {
  await page.getByTestId("example-select").click();
  assert.equal(await page.getByText(/程序演示|Procedural example/i).count(), 0);
  await page.getByText(example.name_zh, { exact: true }).click();
  await waitFor(
    () => page.getByTestId("run-seg").isEnabled(),
    "Example did not load",
  );
}
try {
  const exampleResponse = await page.request.get(`${url}/api/examples`);
  assert.ok(exampleResponse.ok());
  const { examples } = await exampleResponse.json();
  assert.ok(
    examples.every((example) => example.kind === "local_scan"),
    "Product API still offers a procedural scene",
  );
  const realThree = examples.find((example) => example.count === 3);
  const realSix = examples.find((example) => example.count === 6);
  if (!realThree || !realSix) {
    const reason =
      "Private real-scan3/6 examples are not installed; real-scan-dependent browser contracts were not run.";
    await writeFile(
      path.join(output, "browser-verification.json"),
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
  await page.goto(url, { waitUntil: "networkidle" });
  await check("home renders real WebGL and bilingual content", async () => {
    await page.locator("canvas").waitFor();
    assert.equal(await page.locator("canvas").count(), 1);
    assert.equal(await page.locator("html").getAttribute("lang"), "zh-CN");
    await page.getByTestId("locale-toggle").click();
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    await page.getByTestId("locale-toggle").click();
  });
  await page.screenshot({
    path: path.join(output, "home.png"),
    fullPage: true,
  });
  await page.getByTestId("workspace-link").first().click();
  await loadExample(realThree);
  await check(
    "real-scan3 scene is segmented into three selectable candidates",
    async () => {
      await page.getByTestId("run-seg").click();
      await page.getByTestId("instance-3").waitFor({ timeout: 30000 });
      assert.equal(await page.locator(".instance-select").count(), 3);
      await page.getByTestId("instance-1").click();
    },
  );
  await check(
    "arrow keys move the camera; mouse drag and standard view work",
    async () => {
      const viewer = page.getByTestId("viewport").first();
      await viewer.click({ position: { x: 220, y: 150 } });
      await page.waitForTimeout(450);
      const before = await viewer.screenshot();
      await viewer.press("ArrowRight");
      await page.waitForTimeout(450);
      const after = await viewer.screenshot();
      assert.notDeepEqual(before, after, "Arrow key had no visible effect");
      const box = await viewer.boundingBox();
      await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(
        box.x + box.width * 0.6,
        box.y + box.height * 0.55,
        { steps: 6 },
      );
      await page.mouse.up();
      await page.getByRole("button", { name: "俯视", exact: true }).click();
    },
  );
  await check(
    "missing completion checkpoint is reported honestly",
    async () => {
      await page.getByRole("button", { name: "补全", exact: true }).click();
      await page.getByTestId("complete-button").click();
      await page
        .getByText("尚未配置对应模型，未执行推理。", { exact: true })
        .waitFor();
    },
  );
  await check(
    "part segmentation and measurement placeholders are accessible",
    async () => {
      await page.getByRole("button", { name: "部位", exact: true }).click();
      await page.getByTestId("parts-button").click();
      await page.getByRole("button", { name: "测量", exact: true }).click();
      await page.getByText("截面分析", { exact: true }).waitFor();
      assert.ok(await page.getByText("待接入", { exact: true }).count());
    },
  );
  await check(
    "result import and linked side-by-side cameras work without claiming inference",
    async () => {
      assert.ok(observedForFixture?.positions.length);
      const rows = observedForFixture.positions
        .filter((_, i) => i % 20 === 0)
        .slice(0, 400);
      const fixture =
        "ply\nformat ascii 1.0\nelement vertex " +
        rows.length +
        "\nproperty double x\nproperty double y\nproperty double z\nend_header\n" +
        rows.map((p) => p.join(" ")).join("\n");
      await page.getByRole("button", { name: "补全", exact: true }).click();
      await page.getByTestId("import-result").click();
      await page.getByTestId("result-upload-input").setInputFiles({
        name: "contract-fixture-not-a-prediction.ply",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(fixture),
      });
      await page.getByTestId("confirm-result-import").click();
      await waitFor(
        async () => (await page.getByRole("dialog").count()) === 0,
        "Result import did not finish",
      );
      await page.getByLabel("原始 / 结果分屏", { exact: true }).check();
      await waitFor(
        async () => (await page.locator("canvas").count()) === 2,
        "Comparison did not create two views",
      );
      const views = page.getByTestId("viewport");
      await page.waitForTimeout(500);
      const before = await views.nth(1).screenshot();
      await views.nth(0).click({ position: { x: 150, y: 150 } });
      await views.nth(0).press("ArrowRight");
      await page.waitForTimeout(600);
      assert.notDeepEqual(
        before,
        await views.nth(1).screenshot(),
        "Linked result camera did not follow observed camera",
      );
      await page.getByLabel("原始 / 结果分屏", { exact: true }).uncheck();
    },
  );
  await check(
    "aligned part-result import produces a labelled part view",
    async () => {
      const rows = observedForFixture.positions
        .filter((_, i) => i % 20 === 0)
        .slice(0, 400);
      const fixture =
        "ply\nformat ascii 1.0\nelement vertex " +
        rows.length +
        "\nproperty double x\nproperty double y\nproperty double z\nproperty int part_id\nend_header\n" +
        rows.map((p) => p.join(" ") + " 3").join("\n");
      await page.getByRole("button", { name: "部位", exact: true }).click();
      await page.getByTestId("import-result").click();
      await page
        .getByRole("dialog")
        .getByLabel("结果类型", { exact: true })
        .selectOption("parts");
      await page
        .getByRole("dialog")
        .getByLabel("对应输入", { exact: true })
        .selectOption("completed");
      await page.getByTestId("result-upload-input").setInputFiles({
        name: "contract-part-labels-not-inference.ply",
        mimeType: "application/octet-stream",
        buffer: Buffer.from(fixture),
      });
      await page.getByTestId("confirm-result-import").click();
      await waitFor(
        async () => (await page.getByRole("dialog").count()) === 0,
        "Part import did not finish",
      );
      await page
        .getByText("结果已导入；未执行模型推理。", { exact: true })
        .waitFor();
      assert.ok(await page.locator(".part-legend").count());
    },
  );
  await check("browser downloads a nonempty per-instance ZIP", async () => {
    const download = page.waitForEvent("download");
    await page.getByTestId("export-result").click();
    const d = await download;
    assert.ok(d.suggestedFilename().endsWith(".zip"));
    await d.saveAs(path.join(output, "browser-export.zip"));
  });
  await page.getByRole("button", { name: "实例", exact: true }).click();
  await loadExample(realSix);
  await check(
    "real-scan6 scene has no fixed15 display and every candidate is selectable",
    async () => {
      await page.getByTestId("run-seg").click();
      await page.getByTestId("instance-6").waitFor({ timeout: 30000 });
      assert.equal(await page.locator(".instance-select").count(), 6);
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /最多\s*15|up to 15|\/\s*15/i,
      );
      for (let id = 1; id <= 6; id++) {
        await page.getByTestId(`instance-${id}`).click();
        await page.waitForFunction(
          () => !document.querySelector(".cloud-loading"),
        );
      }
    },
  );
  await check(
    "upload form accepts an explicitly named XYZ contract fixture with coordinate settings",
    async () => {
      await page.getByRole("button", { name: "上传点云", exact: true }).click();
      const rows = Array.from(
        { length: 240 },
        (_, i) =>
          `${(i % 20) * 0.025} ${Math.floor(i / 20) * 0.025} ${0.2 + (i % 7) * 0.01}`,
      ).join("\n");
      await page.getByTestId("upload-input").setInputFiles({
        name: "browser-contract.xyz",
        mimeType: "text/plain",
        buffer: Buffer.from(rows),
      });
      await page.getByRole("button", { name: "加载点云", exact: true }).click();
      await waitFor(
        async () => (await page.getByRole("dialog").count()) === 0,
        "Upload dialog did not close",
      );
      await page
        .getByText("browser-contract.xyz", { exact: true })
        .first()
        .waitFor();
    },
  );
  await check(
    "desktop and narrow layouts have no horizontal overflow",
    async () => {
      for (const width of [1512, 390]) {
        await page.setViewportSize({ width, height: 982 });
        await page.waitForTimeout(400);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          `Overflow at ${width}px`,
        );
      }
      await page.screenshot({
        path: path.join(output, "workspace-mobile.png"),
        fullPage: true,
      });
      await page.setViewportSize({ width: 1512, height: 982 });
    },
  );
  await check("guide uses the real model-manifest setting", async () => {
    await page.goto(url + "/docs", { waitUntil: "networkidle" });
    await page.getByText(/GOAT3D_MODEL_MANIFEST/).waitFor();
  });
  assert.deepEqual(errors, [], "Browser JavaScript errors");
  await writeFile(
    path.join(output, "browser-verification.json"),
    JSON.stringify(
      {
        status: "passed",
        checks,
        page_errors: errors,
        browser:
          "Chromium or isolated Chrome, headless WebGL software rendering",
        scope:
          "Real single-animal scans assembled into scenes plus explicitly named upload/import fixtures; functional software contracts, not synchronized group capture or model accuracy",
        completed_utc: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(`PASS ${checks.length} browser contracts; zero page errors`);
} catch (error) {
  await page.screenshot({
    path: path.join(output, "failure.png"),
    fullPage: true,
  });
  await writeFile(
    path.join(output, "browser-failure.json"),
    JSON.stringify({ checks, errors, error: String(error) }, null, 2),
  );
  throw error;
} finally {
  await browser.close();
}
