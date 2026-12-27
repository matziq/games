const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createRequire } = require("node:module");

const root = path.resolve(__dirname, "..");
const { chromium } = createRequire(path.join(root, "fruitpile/package.json"))("playwright");

test("games adapt to window resizing", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 450 } });
    await page.goto(pathToFileURL(path.join(root, "2048/2048.html")).href);
    await page.waitForTimeout(500);
    for (const [width, height] of [[390, 450], [720, 320], [320, 568], [1200, 900]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      const board = await page.locator("#board").boundingBox();
      const cell = await page.locator(".cell").first().boundingBox();
      const tile = await page.locator(".tile").first().boundingBox();
      assert.ok(Math.abs(board.width - board.height) < 1, JSON.stringify(board));
      assert.ok(board.x >= 0 && board.y >= 0 && board.x + board.width <= width + 1 &&
        board.y + board.height <= height + 1, JSON.stringify(board));
      assert.ok(Math.abs(tile.width - cell.width) < 1 && Math.abs(tile.height - cell.height) < 1);
    }

    for (const game of ["20_questions.html", "trivia/index.html"]) {
      await page.setViewportSize({ width: 1200, height: 900 });
      await page.goto(pathToFileURL(path.join(root, game)).href);
      const titleSize = () => page.locator("h1").evaluate(el => parseFloat(getComputedStyle(el).fontSize));
      const largeTitle = await titleSize();
      await page.setViewportSize({ width: 320, height: 568 });
      assert.ok(await titleSize() < largeTitle, game);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), game);
      assert.ok(await page.locator(".panel").first().isVisible(), game);
      await page.setViewportSize({ width: 1200, height: 900 });
      assert.equal(await titleSize(), largeTitle, game);
    }
  } finally {
    await browser.close();
  }
});
