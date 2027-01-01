import { test, expect } from "@playwright/test";
import { attachErrorMonitors, loadQaState, loginViaUi } from "./helpers";

test.describe("Flow 5, 6 & 7: Tournaments, Wallet, Leaderboard, Profile & Settings", () => {
  test("Tournaments Hub loads tabs and opens Create Tournament modal", async ({ page }) => {
    const qa = loadQaState();
    const errors = attachErrorMonitors(page);
    await loginViaUi(page, qa.playerA);

    await page.goto("/tournaments");
    await expect(page.getByRole("heading", { name: /tournaments|knockout/i }).first()).toBeVisible({
      timeout: 15_000,
    });

    // Open Create Tournament modal
    const hostBtn = page.getByRole("button", { name: /host|create tournament/i }).first();
    await expect(hostBtn).toBeVisible();
    await hostBtn.click();
    await expect(page.getByText(/single-elimination|tournament name|entry fee/i).first()).toBeVisible({
      timeout: 10_000,
    });

    errors.assertClean();
  });

  test("Wallet shows 2,000 Crowns, Buy Crowns bundles, Transaction History, and KYC Withdraw gate", async ({
    page,
  }) => {
    const qa = loadQaState();
    const errors = attachErrorMonitors(page);
    await loginViaUi(page, qa.playerA);

    await page.goto("/wallet");
    await expect(page.getByText(/2,000/).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /pay with flutterwave/i })).toBeVisible();

    // Switch to Transaction History tab
    await page.getByRole("tab", { name: /transaction history/i }).click();
    await expect(page.getByText(/no transactions yet|page 1/i).first()).toBeVisible({
      timeout: 15_000,
    });

    // Open Withdraw Modal -> should show KYC required for unverified QA user
    await page.getByRole("button", { name: /withdraw to bank/i }).click();
    await expect(page.getByText(/identity verification required/i)).toBeVisible({
      timeout: 10_000,
    });

    errors.assertClean();
  });

  test("Leaderboard, Profile & Settings BankAccountForm work end-to-end", async ({ page }) => {
    const qa = loadQaState();
    const errors = attachErrorMonitors(page);
    await loginViaUi(page, qa.playerA);

    // Leaderboard
    await page.goto("/leaderboard");
    await expect(page.getByRole("heading", { name: /leaderboard/i }).first()).toBeVisible({
      timeout: 15_000,
    });

    // Profile
    await page.goto("/profile/me");
    await expect(page.getByText(qa.playerA.displayName).first()).toBeVisible({ timeout: 15_000 });

    // Settings + BankAccountForm
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: /settings/i })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/bank account/i).first()).toBeVisible();
    await expect(page.getByPlaceholder("Account number")).toBeVisible({ timeout: 15_000 });

    errors.assertClean();
  });
});
