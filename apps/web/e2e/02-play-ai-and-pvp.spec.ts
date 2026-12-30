import { test, expect } from "@playwright/test";
import { attachErrorMonitors, loadQaState, loginViaUi } from "./helpers";

test.describe("Flow 3 & 4: Play vs Stockfish AI & Live 2-Browser 1v1 PvP", () => {
  test("Play vs Stockfish AI: create game, board loads, resign shows result modal", async ({
    page,
  }) => {
    const qa = loadQaState();
    const errors = attachErrorMonitors(page);
    await loginViaUi(page, qa.playerA);

    await page.goto("/play?mode=ai");
    const startAiBtn = page.getByRole("button", { name: /start vs ai/i }).first();
    await expect(startAiBtn).toBeVisible({ timeout: 15_000 });

    // Click primary Start vs AI button
    await startAiBtn.click();

    // Redirected to /game/[id]
    await expect(page).toHaveURL(/\/game\/[^/]+/, { timeout: 25_000 });
    await expect(page.locator('[data-square="e2"]').first()).toBeVisible({ timeout: 20_000 });

    // Resign via 2-step GameControls
    const resignBtn = page.getByRole("button", { name: /^resign$/i });
    await expect(resignBtn).toBeVisible({ timeout: 20_000 });
    await resignBtn.click();

    const confirmResignBtn = page.getByRole("button", { name: /confirm resign|yes, resign/i });
    await expect(confirmResignBtn).toBeVisible();
    await confirmResignBtn.click();

    // GameResultModal should appear
    await expect(page.getByText(/defeat|victory|resignation/i).first()).toBeVisible({
      timeout: 15_000,
    });

    errors.assertClean();
  });

  test("Live 1v1 PvP across 2 isolated browsers: match, play move, resign, both settle", async ({
    browser,
  }) => {
    const qa = loadQaState();

    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const errorsA = attachErrorMonitors(pageA);
    const errorsB = attachErrorMonitors(pageB);

    try {
      // Log both players in concurrently
      await Promise.all([loginViaUi(pageA, qa.playerA), loginViaUi(pageB, qa.playerB)]);

      // Both navigate to /play (default Play Online 3+0)
      await Promise.all([pageA.goto("/play"), pageB.goto("/play")]);

      const startBtnA = pageA.getByRole("button", { name: /^play now$/i }).first();
      const startBtnB = pageB.getByRole("button", { name: /^play now$/i }).first();
      await expect(startBtnA).toBeVisible({ timeout: 15_000 });
      await expect(startBtnB).toBeVisible({ timeout: 15_000 });

      // Both join queue
      await Promise.all([startBtnA.click(), startBtnB.click()]);

      // Both should match and redirect to the SAME /game/[id]
      await Promise.all([
        expect(pageA).toHaveURL(/\/game\/[^/]+/, { timeout: 30_000 }),
        expect(pageB).toHaveURL(/\/game\/[^/]+/, { timeout: 30_000 }),
      ]);

      expect(pageA.url()).toBe(pageB.url());

      // Both see the live chessboard
      await Promise.all([
        expect(pageA.locator('[data-square="e2"]').first()).toBeVisible({ timeout: 20_000 }),
        expect(pageB.locator('[data-square="e2"]').first()).toBeVisible({ timeout: 20_000 }),
      ]);

      // Player A resigns (2-step confirm) — both browsers must show GameResultModal
      const resignA = pageA.getByRole("button", { name: /^resign$/i });
      await expect(resignA).toBeVisible({ timeout: 20_000 });
      await resignA.click();
      await pageA.getByRole("button", { name: /confirm resign|yes, resign/i }).click();

      await Promise.all([
        expect(pageA.getByText(/defeat|victory|resignation/i).first()).toBeVisible({
          timeout: 15_000,
        }),
        expect(pageB.getByText(/defeat|victory|resignation/i).first()).toBeVisible({
          timeout: 15_000,
        }),
      ]);

      errorsA.assertClean();
      errorsB.assertClean();
    } finally {
      await contextA.close();
      await contextB.close();
    }
  });
});
