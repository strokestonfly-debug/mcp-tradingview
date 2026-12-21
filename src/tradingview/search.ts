import { requestJson } from "./http.js";

const SEARCH_URL = "https://symbol-search.tradingview.com/symbol_search/v3/";

export type SymbolType =
  | "stock"
  | "fund"
  | "index"
  | "futures"
  | "forex"
  | "crypto"
  | "bond"
  | "economic";

export interface SymbolSearchResult {
  /** Full ticker usable by the other tools, e.g. "NASDAQ:AAPL". */
  ticker: string;
  symbol: string;
  exchange: string;
  description: string;
  type: string;
  currency?: string;
  country?: string;
}

interface RawSearchItem {
  symbol: string;
  description?: string;
  type?: string;
  exchange?: string;
  prefix?: string;
  source_id?: string;
  currency_code?: string;
  country?: string;
}

interface RawSearchResponse {
  symbols?: RawSearchItem[];
  symbols_remaining?: number;
}

/** TradingView wraps the matched part of the text in <em> tags. */
export function stripHighlight(s: string | undefined): string {
  return (s ?? "").replace(/<\/?em>/g, "");
}

export function normalizeSearchItem(item: RawSearchItem): SymbolSearchResult {
  const symbol = stripHighlight(item.symbol);
  const exchange = item.prefix || item.exchange || item.source_id || "";
  return {
    ticker: exchange ? `${exchange}:${symbol}` : symbol,
    symbol,
    exchange,
    description: stripHighlight(item.description),
    type: item.type ?? "",
    currency: item.currency_code,
    country: item.country,
  };
}

export interface SearchOptions {
  type?: SymbolType;
  exchange?: string;
  limit?: number;
}

export async function searchSymbols(
  query: string,
  { type, exchange, limit = 20 }: SearchOptions = {},
): Promise<SymbolSearchResult[]> {
  const params = new URLSearchParams({
    text: query,
    hl: "1",
    exchange: exchange ?? "",
    lang: "en",
    search_type: type ?? "undefined",
    domain: "production",
  });
  const data = await requestJson<RawSearchResponse | RawSearchItem[]>(`${SEARCH_URL}?${params}`);
  // Older API versions return a bare array; v3 returns { symbols: [...] }.
  const items = Array.isArray(data) ? data : (data.symbols ?? []);
  return items.slice(0, limit).map(normalizeSearchItem);
}
