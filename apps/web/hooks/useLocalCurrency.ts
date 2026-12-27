import { useQuery } from '@tanstack/react-query';
import { getExchangeRate } from '@/lib/api/wallet';

const CACHE_KEY_CURRENCY = 'cm_local_currency';
const CACHE_KEY_RATES = 'cm_exchange_rates';
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 hours
const ISO_CURRENCY_RE = /^[A-Z]{3}$/;

interface CachedRates {
  timestamp: number;
  rates: Record<string, number>;
}

interface LocalCurrencyResult {
  currency: string;
  rate: number;
}

function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

function readCachedRates(): CachedRates | null {
  const raw = safeStorageGet(CACHE_KEY_RATES);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedRates>;
    if (typeof parsed.timestamp === 'number' && parsed.rates && typeof parsed.rates === 'object') {
      return { timestamp: parsed.timestamp, rates: parsed.rates };
    }
  } catch {
    try {
      window.localStorage.removeItem(CACHE_KEY_RATES);
    } catch {
      // Ignore
    }
  }
  return null;
}

async function resolveLocalCurrency(): Promise<LocalCurrencyResult> {
  const cachedCode = safeStorageGet(CACHE_KEY_CURRENCY);
  let localCurrency = cachedCode && ISO_CURRENCY_RE.test(cachedCode) ? cachedCode : null;

  if (!localCurrency) {
    try {
      const ipRes = await fetch('https://ipapi.co/currency/', {
        signal: AbortSignal.timeout(5_000),
      });
      const code = (await ipRes.text()).trim();
      if (ISO_CURRENCY_RE.test(code)) {
        localCurrency = code;
        safeStorageSet(CACHE_KEY_CURRENCY, localCurrency);
      } else {
        localCurrency = 'USD';
      }
    } catch {
      localCurrency = 'USD';
    }
  }

  let currentRate = 1;

  if (localCurrency !== 'USD') {
    const cachedRates = readCachedRates();
    const isCacheValid =
      cachedRates !== null && Date.now() - cachedRates.timestamp < CACHE_DURATION;

    if (isCacheValid && cachedRates.rates[localCurrency]) {
      currentRate = cachedRates.rates[localCurrency];
    } else {
      try {
        const rateRes = await getExchangeRate(localCurrency);
        if (rateRes.data?.rate) {
          currentRate = rateRes.data.rate;
          safeStorageSet(
            CACHE_KEY_RATES,
            JSON.stringify({
              timestamp: Date.now(),
              rates: {
                ...(cachedRates?.rates || {}),
                [localCurrency]: currentRate,
              },
            })
          );
        }
      } catch {
        if (cachedRates?.rates[localCurrency]) {
          currentRate = cachedRates.rates[localCurrency];
        }
      }
    }
  }

  return { currency: localCurrency, rate: currentRate };
}

export function useLocalCurrency() {
  const { data, isLoading } = useQuery<LocalCurrencyResult>({
    queryKey: ['local-currency'],
    queryFn: resolveLocalCurrency,
    staleTime: CACHE_DURATION,
    gcTime: CACHE_DURATION,
    retry: 1,
  });

  const currency = data?.currency ?? 'USD';
  const rate = data?.rate ?? 1;

  const convertToLocal = (usdAmount: number) => usdAmount * rate;

  const formatLocal = (usdAmount: number) => {
    const localVal = convertToLocal(usdAmount);
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        maximumFractionDigits: currency === 'NGN' ? 0 : 2,
      }).format(localVal);
    } catch {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: 2,
      }).format(usdAmount);
    }
  };

  return {
    currency,
    rate,
    isLoading,
    convertToLocal,
    formatLocal,
  };
}
