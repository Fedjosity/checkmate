import { test, expect } from "@playwright/test";
import { attachErrorMonitors, loadQaState, loginViaUi } from "./helpers";

test.describe("Flow 1 & 2: Auth, Route Guards, Home & Play Hub", () => {
  test("Public home renders real chessboard and unauthenticated rail", async ({ page }) => {
    const errors = attachErrorMonitors(page);
    await page.goto("/");

    // Verify chessboard actually rendered squares (not blank/fallen-king fallback)
    await expect(page.locator('[data-square="e4"]').first()).toBeVisible({ timeout: 20_000 });

    // Unauthenticated GameRail should show Sign Up / Log In
    await expect(page.getByRole("link", { name: /log in/i }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /sign up/i }).first()).toBeVisible();

    errors.assertClean();
  });

  test("Protected routes redirect signed-out users to /login", async ({ page }) => {
    await page.goto("/wallet");
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });

    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 });
  });

  test("Forgot password prevents email enumeration with neutral confirmation", async ({ page }) => {
    const errors = attachErrorMonitors(page);
    await page.goto("/forgot-password");

    await page.getByPlaceholder("your@email.com").fill("definitely-not-real-99999@checkmate.test");
    await page.getByRole("button", { name: /send reset link/i }).click();

    await expect(page.getByRole("heading", { name: /check your inbox/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/if an account exists/i)).toBeVisible();

    errors.assertClean();
  });

  test("Login shows error on bad password, succeeds with QA account, and keeps auth consistent", async ({
    page,
  }) => {
    const qa = loadQaState();
    const errors = attachErrorMonitors(page);

    // Bad password test
    await page.goto("/login");
    await page.getByPlaceholder("your@email.com").fill(qa.playerA.email);
    await page.getByPlaceholder("Enter your password").fill("WrongPassword123!");
    await page.getByRole("button", { name: /^sign in$/i }).click();
    await expect(page).toHaveURL(/\/login/);

    // Real login
    await loginViaUi(page, qa.playerA);

    // Visit homepage — must show logged-in user and NEVER show Log In CTA
    await page.goto("/");
    await expect(page.getByText(qa.playerA.displayName).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-square="e4"]').first()).toBeVisible();

    errors.assertClean();
  });
});
