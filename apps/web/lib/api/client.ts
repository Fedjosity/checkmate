import axios, { type InternalAxiosRequestConfig } from 'axios';
import { getFirebaseToken } from '@/lib/firebase/auth';
import { auth } from '@/lib/firebase/config';

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let inFlightTokenRefresh: Promise<string | null> | null = null;

function refreshFirebaseTokenOnce(): Promise<string | null> {
  if (!inFlightTokenRefresh) {
    inFlightTokenRefresh = getFirebaseToken(true).finally(() => {
      inFlightTokenRefresh = null;
    });
  }
  return inFlightTokenRefresh;
}

export const apiClient = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL,
  timeout: 15000,
});

apiClient.interceptors.request.use(async (config) => {
  const token = await getFirebaseToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res.data,
  async (err) => {
    const originalRequest = err.config as RetryableRequestConfig | undefined;

    if (
      err.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      auth.currentUser
    ) {
      originalRequest._retry = true;
      try {
        const refreshedToken = await refreshFirebaseTokenOnce();
        if (refreshedToken) {
          originalRequest.headers.Authorization = `Bearer ${refreshedToken}`;
          return apiClient(originalRequest);
        }
      } catch {
        // Fall through to reject with original error
      }
    }

    return Promise.reject(err.response?.data ?? err);
  }
);

export function unwrapApiResponse<T>(raw: unknown, fallbackError: string): T {
  const envelope = raw as { data?: T | null; message?: string } | null | undefined;
  if (!envelope || envelope.data === undefined || envelope.data === null) {
    throw new Error(envelope?.message || fallbackError);
  }
  return envelope.data;
}

export function getApiErrorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === 'object') {
    const rec = err as {
      message?: string;
      error?: string;
      response?: { data?: { message?: string; error?: string } };
    };
    return (
      rec.response?.data?.message ||
      rec.response?.data?.error ||
      rec.message ||
      rec.error ||
      fallback
    );
  }
  return fallback;
}
