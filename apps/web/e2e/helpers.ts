import fs from "fs";
import path from "path";
import { expect, type Page } from "@playwright/test";

export interface QaAccount {
  uid: string;
  email: string;
  password: string;
  displayName: string;
}

export interface QaState {
  playerA: QaAccount;
  playerB: QaAccount;
  createdAt: string;
}

const STATE_FILE = path.resolve(__dirname, ".qa-state.json");

export function loadQaState(): QaState {
  if (!fs.existsSync(STATE_FILE)) {
    throw new Error(
      `QA state file missing at ${STATE_FILE}. Run qa-accounts.ts setup first.`
    );
  }
  return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as QaState;
}

export interface ErrorCollector {
  pageErrors: string[];
  consoleErrors: string[];
  serverErrors: string[];
  assertClean: () => void;
}

export function attachErrorMonitors(page: Page): ErrorCollector {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      // Ignore expected 401/404 browser resource noise on negative-path tests if needed
      if (!text.includes("Failed to load resource: the server responded with a status of 401")) {
        consoleErrors.push(text);
      }
    }
  });

  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    pageErrors,
    consoleErrors,
    serverErrors,
    assertClean: () => {
      expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
      expect(serverErrors, `HTTP 5xx errors: ${serverErrors.join("; ")}`).toEqual([]);
      expect(consoleErrors, `Console errors: ${consoleErrors.join("; ")}`).toEqual([]);
    },
  };
}

export async function loginViaUi(page: Page, account: QaAccount): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("your@email.com").fill(account.email);
  await page.getByPlaceholder("Enter your password").fill(account.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();

  // Wait until redirected away from /login (to /, /play, or /onboarding)
  await expect(page).not.toHaveURL(/\/login/, { timeout: 25_000 });
  // Mark onboarding complete in localStorage so QA accounts go straight to the arena
  await page.evaluate((uid) => {
    window.localStorage.setItem(`onboarding_complete:${uid}`, "true");
  }, account.uid);
}
