/**
 * Minimal HTTP helpers for TradingView's public (unofficial) web endpoints.
 * TradingView rejects requests that do not look like they come from its site,
 * so every request carries an Origin/Referer of https://www.tradingview.com.
 */

export const TV_ORIGIN = "https://www.tradingview.com";

export const DEFAULT_HEADERS: Record<string, string> = {
  Origin: TV_ORIGIN,
  Referer: `${TV_ORIGIN}/`,
  "User-Agent": "Mozilla/5.0 (compatible; mcp-tradingview/0.1)",
  Accept: "application/json, text/plain, */*",
};

export class TradingViewError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "TradingViewError";
  }
}

export interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  timeoutMs?: number;
  headers?: Record<string, string>;
}

export async function requestJson<T>(url: string, opts: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, timeoutMs = 15_000, headers = {} } = opts;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: {
        ...DEFAULT_HEADERS,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new TradingViewError(
        `TradingView request failed (${res.status} ${res.statusText}): ${text.slice(0, 300)}`,
        res.status,
      );
    }
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new TradingViewError(`TradingView returned non-JSON response: ${text.slice(0, 300)}`);
    }
  } catch (err) {
    if (err instanceof TradingViewError) throw err;
    if ((err as Error).name === "AbortError") {
      throw new TradingViewError(`TradingView request timed out after ${timeoutMs} ms`);
    }
    throw new TradingViewError(`TradingView request error: ${(err as Error).message}`);
  } finally {
    clearTimeout(timer);
  }
}
