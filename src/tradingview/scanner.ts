import { requestJson, TradingViewError } from "./http.js";

/**
 * TradingView's screener backend (scanner.tradingview.com). It powers the
 * stock/crypto/forex screeners and the "Technicals" widget, and accepts a list
 * of tickers plus a list of columns to return.
 */

export const SCANNER_BASE = "https://scanner.tradingview.com";

export const SCREENERS = [
  "global",
  "america",
  "crypto",
  "forex",
  "cfd",
  "futures",
  "bonds",
  "uk",
  "germany",
  "india",
  "japan",
  "ksa",
  "uae",
  "egypt",
] as const;

export type Interval = "1m" | "5m" | "15m" | "30m" | "1h" | "2h" | "4h" | "1d" | "1W" | "1M";

export const INTERVALS: Interval[] = ["1m", "5m", "15m", "30m", "1h", "2h", "4h", "1d", "1W", "1M"];

/** Column suffix the scanner expects for each interval (daily has none). */
const INTERVAL_SUFFIX: Record<Interval, string> = {
  "1m": "|1",
  "5m": "|5",
  "15m": "|15",
  "30m": "|30",
  "1h": "|60",
  "2h": "|120",
  "4h": "|240",
  "1d": "",
  "1W": "|1W",
  "1M": "|1M",
};

export function withInterval(column: string, interval: Interval): string {
  return column + INTERVAL_SUFFIX[interval];
}

interface ScanRow {
  s: string;
  d: unknown[];
}

interface ScanResponse {
  totalCount?: number;
  data?: ScanRow[] | null;
  error?: string;
}

export interface ScanRequest {
  symbols?: { tickers: string[]; query?: { types: string[] } };
  columns: string[];
  filter?: ScanFilter[];
  sort?: { sortBy: string; sortOrder: "asc" | "desc" };
  range?: [number, number];
  markets?: string[];
  options?: { lang: string };
}

export interface ScanFilter {
  left: string;
  operation: string;
  right?: unknown;
}

export async function scan(screener: string, request: ScanRequest): Promise<{ totalCount: number; rows: Record<string, unknown>[] }> {
  const res = await requestJson<ScanResponse>(`${SCANNER_BASE}/${encodeURIComponent(screener)}/scan`, {
    method: "POST",
    body: { options: { lang: "en" }, ...request },
  });
  if (res.error) throw new TradingViewError(`Scanner error: ${res.error}`);
  const rows = (res.data ?? []).map((row) => zipRow(row, request.columns));
  return { totalCount: res.totalCount ?? rows.length, rows };
}

export function zipRow(row: ScanRow, columns: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = { ticker: row.s };
  columns.forEach((col, i) => {
    out[col] = row.d[i] ?? null;
  });
  return out;
}

export function normalizeTicker(ticker: string): string {
  const t = ticker.trim().toUpperCase();
  if (!t.includes(":")) {
    throw new TradingViewError(
      `Ticker "${ticker}" must include the exchange prefix, e.g. "NASDAQ:AAPL" or "BINANCE:BTCUSDT". Use search_symbols to find it.`,
    );
  }
  return t;
}

// ---------------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------------

const QUOTE_COLUMNS = [
  "name",
  "description",
  "exchange",
  "type",
  "currency",
  "close",
  "change",
  "change_abs",
  "open",
  "high",
  "low",
  "volume",
  "market_cap_basic",
  "price_earnings_ttm",
  "High.All",
  "Low.All",
  "price_52_week_high",
  "price_52_week_low",
] as const;

export interface Quote {
  ticker: string;
  name: string | null;
  description: string | null;
  exchange: string | null;
  type: string | null;
  currency: string | null;
  price: number | null;
  change_percent: number | null;
  change: number | null;
  open: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  market_cap: number | null;
  pe_ratio: number | null;
  week52_high: number | null;
  week52_low: number | null;
}

export async function getQuotes(tickers: string[], screener = "global"): Promise<Quote[]> {
  const normalized = tickers.map(normalizeTicker);
  const { rows } = await scan(screener, {
    symbols: { tickers: normalized, query: { types: [] } },
    columns: [...QUOTE_COLUMNS],
  });
  return rows.map((r) => ({
    ticker: r.ticker as string,
    name: r.name as string | null,
    description: r.description as string | null,
    exchange: r.exchange as string | null,
    type: r.type as string | null,
    currency: r.currency as string | null,
    price: r.close as number | null,
    change_percent: r.change as number | null,
    change: r.change_abs as number | null,
    open: r.open as number | null,
    high: r.high as number | null,
    low: r.low as number | null,
    volume: r.volume as number | null,
    market_cap: r.market_cap_basic as number | null,
    pe_ratio: r.price_earnings_ttm as number | null,
    week52_high: (r.price_52_week_high ?? null) as number | null,
    week52_low: (r.price_52_week_low ?? null) as number | null,
  }));
}

// ---------------------------------------------------------------------------
// Technical analysis (same data as TradingView's "Technicals" gauge)
// ---------------------------------------------------------------------------

export type Recommendation = "STRONG_SELL" | "SELL" | "NEUTRAL" | "BUY" | "STRONG_BUY";

/** Converts TradingView's rating in [-1, 1] to its label, using the site's thresholds. */
export function ratingToRecommendation(value: number | null | undefined): Recommendation | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  if (value < -0.5) return "STRONG_SELL";
  if (value < -0.1) return "SELL";
  if (value <= 0.1) return "NEUTRAL";
  if (value <= 0.5) return "BUY";
  return "STRONG_BUY";
}

const MA_PERIODS = [10, 20, 30, 50, 100, 200] as const;

const TA_COLUMNS = [
  "Recommend.All",
  "Recommend.MA",
  "Recommend.Other",
  "close",
  "RSI",
  "RSI[1]",
  "Stoch.K",
  "Stoch.D",
  "MACD.macd",
  "MACD.signal",
  "ADX",
  "ADX+DI",
  "ADX-DI",
  "CCI20",
  "Mom",
  "AO",
  "W.R",
  "BBPower",
  "UO",
  "ATR",
  "VWMA",
  "HullMA9",
  "Ichimoku.BLine",
  "Pivot.M.Classic.S1",
  "Pivot.M.Classic.R1",
  "Pivot.M.Classic.Middle",
  ...MA_PERIODS.map((p) => `EMA${p}`),
  ...MA_PERIODS.map((p) => `SMA${p}`),
];

export interface TechnicalAnalysis {
  ticker: string;
  interval: Interval;
  summary: { recommendation: Recommendation | null; rating: number | null };
  moving_averages: { recommendation: Recommendation | null; rating: number | null };
  oscillators: { recommendation: Recommendation | null; rating: number | null };
  indicators: Record<string, number | null>;
}

function rated(value: unknown) {
  const rating = typeof value === "number" ? value : null;
  return { recommendation: ratingToRecommendation(rating), rating };
}

export async function getTechnicalAnalysis(
  tickers: string[],
  interval: Interval = "1d",
  screener = "global",
): Promise<TechnicalAnalysis[]> {
  const normalized = tickers.map(normalizeTicker);
  const columns = TA_COLUMNS.map((c) => withInterval(c, interval));
  const { rows } = await scan(screener, {
    symbols: { tickers: normalized, query: { types: [] } },
    columns,
  });
  return rows.map((r) => {
    const indicators: Record<string, number | null> = {};
    TA_COLUMNS.forEach((col, i) => {
      if (col.startsWith("Recommend.")) return;
      const v = r[columns[i]!];
      indicators[col] = typeof v === "number" ? v : null;
    });
    return {
      ticker: r.ticker as string,
      interval,
      summary: rated(r[withInterval("Recommend.All", interval)]),
      moving_averages: rated(r[withInterval("Recommend.MA", interval)]),
      oscillators: rated(r[withInterval("Recommend.Other", interval)]),
      indicators,
    };
  });
}

// ---------------------------------------------------------------------------
// Screener
// ---------------------------------------------------------------------------

export const DEFAULT_SCREEN_COLUMNS = [
  "name",
  "description",
  "close",
  "change",
  "volume",
  "market_cap_basic",
  "Recommend.All",
];

export interface ScreenOptions {
  screener: string;
  filters?: ScanFilter[];
  columns?: string[];
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

export async function runScreener(opts: ScreenOptions) {
  const columns = opts.columns?.length ? opts.columns : DEFAULT_SCREEN_COLUMNS;
  const offset = opts.offset ?? 0;
  const limit = opts.limit ?? 25;
  return scan(opts.screener, {
    columns,
    filter: opts.filters ?? [],
    sort: opts.sortBy ? { sortBy: opts.sortBy, sortOrder: opts.sortOrder ?? "desc" } : undefined,
    range: [offset, offset + limit],
    markets: opts.screener === "global" ? undefined : [opts.screener],
  });
}
