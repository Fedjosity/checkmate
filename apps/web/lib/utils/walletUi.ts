export const FLUTTERWAVE_REDIRECT_HOSTS = ["flutterwave.com", "ravepay.co", "flutterwavego.com"];
export const DIDIT_REDIRECT_HOSTS = ["didit.me"];

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function maskAccountNumber(num: string): string {
  if (!num || num.length <= 4) return "••••";
  return `••••${num.slice(-4)}`;
}

/**
 * Validates that an external checkout/KYC redirect URL uses HTTPS and matches
 * an expected provider domain before navigating.
 */
export function safeExternalRedirect(
  url: string | undefined,
  allowedRootDomains: string[]
): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    const isAllowed = allowedRootDomains.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
    if (!isAllowed) return false;
    window.location.href = parsed.toString();
    return true;
  } catch {
    return false;
  }
}
