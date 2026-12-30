import { test, expect } from "@playwright/test";
import { attachErrorMonitors, loadQaState, loginViaUi } from "./helpers";

const API_URL = process.env.E2E_API_URL || "http://localhost:4000";

test.describe("Flow 8: Mobile 360px Layout & Security Boundary Checks", () => {
  test("Zero horizontal overflow at 360x640 across core routes", async ({ page }) => {
    const qa = loadQaState();
    const errors = attachErrorMonitors(page);

    await page.setViewportSize({ width: 360, height: 640 });
    await loginViaUi(page, qa.playerA);

    const routes = ["/", "/play", "/tournaments", "/leaderboard", "/wallet", "/settings", "/profile/me"];
    for (const route of routes) {
      await page.goto(route);
      await page.waitForTimeout(800);

      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - document.documentElement.clientWidth;
      });
      expect(
        overflow,
        `Horizontal overflow of ${overflow}px detected on ${route} at 360px viewport`
      ).toBeLessThanOrEqual(2);
    }

    errors.assertClean();
  });

  test("API security boundaries reject unauthenticated and forged webhook/financial requests", async ({
    request,
  }) => {
    // 1. Unauthenticated withdrawal -> 401
    const withdrawRes = await request.post(`${API_URL}/v1/wallet/withdraw`, {
      data: { crowns: 500 },
    });
    expect(withdrawRes.status()).toBe(401);

    // 2. Didit webhook missing signature/timestamp -> 401 (fail-closed)
    const diditRes = await request.post(`${API_URL}/webhooks/didit`, {
      data: { webhook_type: "status.updated", status: "Approved", vendor_data: "fake_uid" },
    });
    expect(diditRes.status()).toBe(401);

    // 3. Flutterwave webhook with wrong verif-hash -> 401 (fail-closed)
    const flwRes = await request.post(`${API_URL}/webhooks/flutterwave`, {
      headers: { "verif-hash": "forged_secret_hash" },
      data: { event: "charge.completed", data: { status: "successful", tx_ref: "fake" } },
    });
    expect(flwRes.status()).toBe(401);

    // 4. Health endpoint -> 200
    const healthRes = await request.get(`${API_URL}/health`);
    expect(healthRes.status()).toBe(200);
  });
});
