/** UI-only prediction and section contracts; these controls must not run inference. */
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
const output = path.join(root, "test-results");
const url = process.env.GOAT3D_TEST_URL ?? process.env.SHEEP3D_TEST_URL ?? "http://127.0.0.1:5173";
const referencePath = "/reference/girth/girth-overview.png";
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
});
const errors = [],
  forbiddenRequests = [],
  checks = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("request", (request) => {
  const pathname = new URL(request.url()).pathname;
  if (
    pathname.startsWith("/api/") &&
    request.method() !== "GET" &&
    /weight|prediction|predict|section|measure/i.test(pathname)
  )
    forbiddenRequests.push({ method: request.method(), pathname });
});
async function check(name, fn) {
  await fn();
  checks.push(name);
  console.log("PASS", name);
}
async function imageSource() {
  const img = page.getByTestId("section-reference-image");
  await img.waitFor();
  await img.evaluate((element) => element.decode());
  const size = await img.evaluate((element) => ({
    width: element.naturalWidth,
    height: element.naturalHeight,
  }));
  assert.ok(
    size.width === 4000 && size.height === 813,
    "Combined contour reference image failed to load at its original dimensions",
  );
  return await img.getAttribute("src");
}
async function waitForCloud() {
  await page.waitForFunction(
    () => !document.querySelector(".cloud-loading"),
    null,
    { timeout: 15000 },
  );
}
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
      path.join(output, "reserved-ui.json"),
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
  await waitForCloud();

  await check(
    "weight prediction is visible, unconfigured and never fabricates a result",
    async () => {
      await page.getByTestId("tool-prediction").click();
      const panel = page.getByTestId("prediction-panel");
      assert.ok(await panel.isVisible());
      assert.match(
        await page.getByTestId("prediction-value").innerText(),
        /^\s*—\s*(?:kg)?\s*$/i,
      );
      assert.ok(await page.getByTestId("predict-weight").isDisabled());
      assert.match(await panel.innerText(), /checkpoint|检查点|权重/i);
      assert.match(
        await panel.innerText(),
        /未配置|待配置|未执行|尚未|等待|待接入/,
      );
      assert.deepEqual(forbiddenRequests, []);
    },
  );

  await check(
    "Reference body-measurement fields retain all six empty values",
    async () => {
      await page.getByTestId("tool-measure").click();
      const grid = page.locator(".measurement-empty-grid");
      assert.equal(await grid.locator(":scope > div").count(), 6);
      const names = await grid.innerText();
      for (const label of ["体高", "体长", "胸围", "腹围", "胸宽", "臀宽"])
        assert.ok(names.includes(label), `Missing ${label}`);
      for (const value of await grid.locator("strong").allInnerTexts())
        assert.match(value, /^\s*—\s*(?:cm)?\s*$/i);
      assert.deepEqual(forbiddenRequests, []);
    },
  );

  await check(
    "one original combined contour reference illustration is shared by the card and gallery",
    async () => {
      await page.getByTestId("tool-sections").click();
      const panel = page.getByTestId("section-panel"),
        card = page.getByTestId("section-reference-card");
      assert.ok(await panel.isVisible());
      assert.ok(await card.isVisible());
      assert.match(
        await card.innerText(),
        /胸围与腹围截面轮廓|Chest and abdomen cross-sectional contours/i,
      );
      assert.equal(await imageSource(), referencePath);
      assert.equal(await card.locator("img").count(), 1);
      assert.equal(await card.locator("select").count(), 0);
      assert.equal(await page.getByTestId("reference-sample").count(), 0);
      assert.equal(
        await page.locator('[data-testid^="section-mode-"]').count(),
        0,
      );
      await page.getByTestId("section-kind-ag").click();
      assert.equal(await imageSource(), referencePath);
      await page.getByTestId("instance-2").click();
      await waitForCloud();
      assert.equal(await imageSource(), referencePath);
      await page.getByTestId("open-reference-gallery").click();
      const gallery = page.getByRole("dialog");
      await gallery.waitFor();
      const image = gallery.getByTestId("girth-overview-image");
      assert.equal(await gallery.locator("img").count(), 1);
      assert.equal(await gallery.locator("select").count(), 0);
      assert.equal(
        await page.locator('[data-testid^="gallery-sample-"]').count(),
        0,
      );
      await image.evaluate((element) => element.decode());
      assert.equal(await image.getAttribute("src"), referencePath);
      assert.deepEqual(
        await image.evaluate((element) => ({
          width: element.naturalWidth,
          height: element.naturalHeight,
        })),
        { width: 4000, height: 813 },
      );
      const imageBox = await image.boundingBox(),
        galleryBox = await gallery.boundingBox();
      assert.ok(
        imageBox.width >= galleryBox.width - 52,
        "Combined contour reference image is not using the gallery width",
      );
      assert.match(
        await gallery.innerText(),
        /观测点与拟合轮廓|section points and fitted contours/i,
      );
      assert.doesNotMatch(
        await gallery.innerText(),
        /NURBS|样例0[12]|Sample0[12]/i,
      );
      const originals = gallery.locator('a[href$=".png"]');
      assert.equal(await originals.count(), 2);
      for (const link of await originals.all()) {
        const href = await link.getAttribute("href");
        assert.equal(href, referencePath);
        const response = await page.request.get(new URL(href, url).toString());
        assert.ok(response.ok());
        assert.match(response.headers()["content-type"], /image\/png/);
      }
      const popupPromise = page.waitForEvent("popup");
      await image.click();
      const original = await popupPromise;
      await original.waitForLoadState("domcontentloaded");
      assert.equal(new URL(original.url()).pathname, referencePath);
      await original.close();
      await page.screenshot({
        path: path.join(output, "girth-combined-contour-gallery.png"),
      });
      await gallery
        .getByRole("button", { name: /关闭|close/i })
        .first()
        .click();
      assert.equal(await gallery.isVisible(), false);
      assert.deepEqual(forbiddenRequests, []);
    },
  );

  await check(
    "section settings and reference visibility remain UI-only",
    async () => {
      const position = page.getByTestId("section-position");
      const before = await imageSource();
      const old = await position.inputValue();
      await position.focus();
      await position.press("ArrowRight");
      assert.notEqual(
        await position.inputValue(),
        old,
        "Reserved section parameter did not update",
      );
      assert.equal(
        await imageSource(),
        before,
        "Changing a reserved parameter pretended to recompute the image",
      );
      await page.locator("#section-thickness").fill("15");
      assert.equal(await imageSource(), before);
      await page.getByTestId("section-kind-cg").click();
      assert.equal(await imageSource(), before);
      assert.ok(await page.getByTestId("run-section").isDisabled());
      assert.match(
        await page.getByTestId("section-panel").innerText(),
        /预留|仅.*展示|尚未|未执行/,
      );
      const visibility = page.getByTestId("show-section-reference");
      await visibility.click();
      assert.equal(
        await page.getByTestId("section-reference-card").isVisible(),
        false,
      );
      await visibility.click();
      assert.ok(await page.getByTestId("section-reference-card").isVisible());
      assert.deepEqual(forbiddenRequests, []);
    },
  );

  await check(
    "the full reference and reserved tools remain accessible in both languages at390px",
    async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      for (const language of ["zh-CN", "en"]) {
        if ((await page.locator("html").getAttribute("lang")) !== language)
          await page.getByTestId("locale-toggle").click();
        await page.getByTestId("tool-sections").click();
        assert.ok(await page.getByTestId("section-panel").isVisible());
        assert.equal(await imageSource(), referencePath);
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Section tools overflow narrow screens",
        );
        const cardBox = await page
          .getByTestId("section-reference-card")
          .boundingBox();
        assert.ok(
          cardBox.width <= 390,
          "Reference card overflows narrow screens",
        );
        await page.getByTestId("open-reference-gallery").click();
        const gallery = page.getByRole("dialog"),
          image = gallery.getByTestId("girth-overview-image");
        await image.evaluate((element) => element.decode());
        assert.equal(await image.getAttribute("src"), referencePath);
        assert.equal(await gallery.locator("img").count(), 1);
        const box = await gallery.boundingBox();
        assert.ok(
          box.x >= 0 && box.x + box.width <= 391,
          "Gallery exceeds the mobile viewport",
        );
        const imageBox = await image.boundingBox();
        assert.ok(
          Math.abs(imageBox.width / imageBox.height - 4000 / 813) < 0.02,
          "Combined contour reference figure was cropped or distorted",
        );
        await page.screenshot({
          path: path.join(
            output,
            `girth-combined-contour-mobile-${language}.png`,
          ),
          fullPage: true,
        });
        await gallery.getByRole("button", { name: /关闭|close/i }).click();
        await page.getByTestId("tool-prediction").click();
        assert.ok(await page.getByTestId("prediction-panel").isVisible());
        assert.ok(await page.getByTestId("predict-weight").isDisabled());
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          "Prediction tools overflow narrow screens",
        );
      }
      await page.setViewportSize({ width: 1512, height: 982 });
      await page.screenshot({
        path: path.join(output, "prediction-preview.png"),
      });
      assert.deepEqual(forbiddenRequests, []);
    },
  );
  assert.deepEqual(errors, []);
  await writeFile(
    path.join(output, "reserved-ui.json"),
    JSON.stringify(
      {
        checks,
        page_errors: errors,
        forbidden_requests: forbiddenRequests,
        actual_prediction_or_slicing: false,
      },
      null,
      2,
    ),
  );
  console.log(
    `PASS ${checks.length} reserved UI contracts; zero inference requests and page errors`,
  );
} catch (error) {
  await page
    .screenshot({
      path: path.join(output, "reserved-ui-failure.png"),
      fullPage: true,
    })
    .catch(() => {});
  throw error;
} finally {
  await browser.close();
}
