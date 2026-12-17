const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");
const root = path.resolve(__dirname, "..");
const { chromium } = require(
  path.join(root, "frontend/node_modules/playwright"),
);
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-webgl"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1.5,
  });
  await page.addInitScript(() => {
    window.__pc = {
      draws: 0,
      lastCount: 0,
      maxCount: 0,
      frames: [],
      moves: [],
    };
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (...args) {
      const gl = original.apply(this, args);
      if (
        gl &&
        (args[0] === "webgl2" || args[0] === "webgl") &&
        !gl.__pcMeasured
      ) {
        gl.__pcMeasured = true;
        const draw = gl.drawArrays.bind(gl);
        gl.drawArrays = function (mode, first, count) {
          if (mode === 0) {
            const s = window.__pc;
            s.draws++;
            s.lastCount = count;
            s.maxCount = Math.max(s.maxCount, count);
            s.frames.push(performance.now());
          }
          return draw(mode, first, count);
        };
      }
      return gl;
    };
    window.addEventListener(
      "pointermove",
      (e) => {
        e.__pcStart = performance.now();
      },
      true,
    );
    window.addEventListener("pointermove", (e) => {
      if (e.__pcStart) window.__pc.moves.push(performance.now() - e.__pcStart);
    });
  });
  const errors = [];
  const pointRequests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url().includes("/points?")) pointRequests.push(r.url());
  });
  const url = process.env.GOAT3D_TEST_URL ?? process.env.SHEEP3D_TEST_URL ?? "http://127.0.0.1:5173";
  const response = await page.request.get(`${url}/api/examples`);
  assert.ok(response.ok());
  const { examples } = await response.json();
  assert.ok(
    examples.every((example) => example.kind === "local_scan"),
    "Product API still offers procedural examples",
  );
  const realSix = examples.find((example) => example.count === 6);
  if (!realSix) {
    const reason =
      "Private real-scan6 example is not installed; no procedural scene was substituted.";
    const dest =
      process.argv[2] || path.join(root, "test-results/performance-after.json");
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(
      dest,
      JSON.stringify({ status: "skipped", reason }, null, 2),
    );
    console.log("SKIP", reason);
    await browser.close();
    return;
  }
  await page.goto(`${url}/workspace`, {
    waitUntil: "networkidle",
  });
  await page.getByTestId("example-select").click();
  await page.getByText(realSix.name_zh, { exact: true }).click();
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  await page.getByTestId("run-seg").click();
  await page.getByTestId("instance-6").waitFor({ timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  assert.equal(
    pointRequests.filter((u) => u.includes("instance_id=")).length,
    0,
    "Scene loading eagerly downloaded individual clouds",
  );
  const viewer = page.getByTestId("viewport").first();
  await viewer.waitFor();
  await page.waitForTimeout(700);
  const start = await page.evaluate(() => ({
    draws: window.__pc.draws,
    count: window.__pc.lastCount,
  }));
  await page.waitForTimeout(1000);
  const idle = await page.evaluate(() => ({
    draws: window.__pc.draws,
    count: window.__pc.lastCount,
  }));
  const box = await viewer.boundingBox();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.waitForFunction(() => window.__pc.lastCount <= 12000, null, {
    timeout: 5000,
  });
  const movingInstances = await viewer.getAttribute(
    "data-rendered-instance-ids",
  );
  const time = Date.now();
  let counts = [];
  for (let i = 0; i < 16; i++) {
    await page.mouse.move(
      box.x + box.width * (0.4 + 0.18 * Math.sin(i * 0.25)),
      box.y + box.height * (0.5 + 0.12 * Math.cos(i * 0.25)),
      { steps: 2 },
    );
    counts.push(await page.evaluate(() => window.__pc.lastCount));
  }
  await page.mouse.up();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="viewport"]')?.dataset
        .interacting === "false" && window.__pc.lastCount > 12000,
    null,
    { timeout: 8000 },
  );
  const result = await page.evaluate(() => {
    const s = window.__pc;
    const p = [...s.moves].sort((a, b) => a - b);
    return {
      final_points: s.lastCount,
      max_points: s.maxCount,
      pointer_move_p95_ms: p[Math.floor(p.length * 0.95)] || 0,
      frames: s.frames.length,
      points_responses: performance
        .getEntriesByType("resource")
        .filter((r) => r.name.includes("/points?"))
        .map((r) => ({ bytes: r.decodedBodySize, duration_ms: r.duration })),
    };
  });
  result.idle_draws = idle.draws - start.draws;
  result.drag_points = counts;
  result.drag_wall_ms = Date.now() - time;
  result.errors = errors;
  result.environment =
    "headless Chrome, SwiftShader, 1440x900, DPR1.5; diagnostic only";
  result.point_requests = pointRequests;
  result.source =
    "local_scan6: rigidly assembled real single-animal scans, not synchronized group capture";
  result.rest_budget = 40000;
  result.moving_instance_ids = movingInstances;
  assert.equal(
    movingInstances,
    "1,2,3,4,5,6",
    "Low-density view dropped an animal",
  );
  result.interaction_budget = 12000;
  assert.ok(
    result.final_points <= 40000 && result.final_points > 12000,
    "Static detail did not recover",
  );
  assert.ok(
    result.drag_points.every((n) => n <= 12000),
    "Interaction exceeded its point budget",
  );
  assert.ok(
    result.idle_draws <= 1,
    "Viewer still renders continuously while idle",
  );
  assert.deepEqual(result.errors, []);
  // Density changes fetch scene data; individual previews load only on demand.
  await page.getByTestId("preview-density").selectOption("80000");
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="viewport"]')?.dataset
        .renderedPoints === "80000" &&
      !document.querySelector(".cloud-loading"),
  );
  await page.getByTestId("preview-density").selectOption("40000");
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="viewport"]')?.dataset
        .renderedPoints === "40000" &&
      !document.querySelector(".cloud-loading"),
  );
  await page.getByTestId("instance-1").click();
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  await page.getByTestId("instance-2").click();
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  await page.getByTestId("instance-1").click();
  await page.waitForFunction(() => !document.querySelector(".cloud-loading"));
  assert.equal(
    pointRequests.filter((u) => u.includes("instance_id=1")).length,
    1,
    "Selected cloud cache was not reused",
  );
  assert.equal(
    pointRequests.filter((u) => u.includes("instance_id=2")).length,
    1,
  );
  result.density_switch_and_lazy_cache = "passed";
  const dest =
    process.argv[2] || path.join(root, "test-results/performance-after.json");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
