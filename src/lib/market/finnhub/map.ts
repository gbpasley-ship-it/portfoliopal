import type { CompanyProfile, EarningsEvent, NewsArticle, NewsSentiment, Quote, SymbolInfo } from "../types";

/**
 * Pure mappers between Finnhub JSON and our domain types. Kept separate from the
 * HTTP client so they can be unit-tested against representative payloads.
 * Finnhub returns numbers as numbers and timestamps in SECONDS.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Light keyword sentiment so live headlines still get a color dot (Finnhub's
 * sentiment scores are premium). Neutral when unclear. */
export function keywordSentiment(text: string): NewsSentiment {
  const t = text.toLowerCase();
  const pos = /\b(rally|rallies|surge|surges|jump|jumps|gain|gains|rise|rises|beat|beats|upgrade|upgraded|soar|soars|record|tops|higher|climb|climbs|rebound|boost)\b/;
  const neg = /\b(fall|falls|drop|drops|plunge|plunges|slump|slumps|miss|misses|downgrade|downgraded|cut|cuts|warn|warns|lower|sink|sinks|tumble|tumbles|slide|slides|weak|weaker|loss|losses|fear|fears|selloff)\b/;
  const p = pos.test(t);
  const n = neg.test(t);
  if (p && !n) return "positive";
  if (n && !p) return "negative";
  return "neutral";
}

/** Finnhub /quote: { c, d, dp, h, l, o, pc, t } — c is current price, 0 = no data. */
export function mapQuote(raw: Json, symbol: string, name?: string): Quote | null {
  const price = num(raw?.c);
  if (!price) return null; // 0 / null → no usable quote (invalid symbol, etc.)
  const previousClose = num(raw.pc);
  const change = num(raw.d) ?? (previousClose !== null ? price - previousClose : 0);
  const pct = num(raw.dp);
  const t = num(raw.t);
  return {
    symbol: symbol.toUpperCase(),
    name,
    price,
    previousClose: previousClose ?? price,
    dayChange: change,
    dayChangePct: pct !== null ? pct / 100 : previousClose ? change / previousClose : 0,
    currency: "USD",
    time: t !== null ? t * 1000 : Date.now(),
  };
}

function mapNewsItem(raw: Json, symbol: string | undefined, index: number): NewsArticle | null {
  if (!raw || typeof raw.headline !== "string" || !raw.headline) return null;
  const ts = num(raw.datetime);
  if (ts === null || ts <= 0) return null;
  const summary = typeof raw.summary === "string" ? raw.summary : "";
  return {
    id: `fh-${raw.id ?? `${symbol ?? "mkt"}-${index}`}`,
    symbol,
    headline: raw.headline,
    summary,
    source: typeof raw.source === "string" && raw.source ? raw.source : "Finnhub",
    url: typeof raw.url === "string" && raw.url ? raw.url : "#",
    publishedAt: ts * 1000,
    sentiment: keywordSentiment(`${raw.headline} ${summary}`),
    category: typeof raw.category === "string" ? raw.category : symbol ? "company" : "markets",
  };
}

/**
 * Finnhub's "general" feed mixes market news with world/politics stories that
 * don't name any market link. For the market-news surfaces we keep only
 * stories that do — geopolitics still gets through when the story itself ties
 * it to markets ("Oil jumps on Iran tensions"), pure politics doesn't.
 */
const FINANCE_RE = new RegExp(
  [
    "stocks?", "shares", "equit(?:y|ies)", "markets?", "investors?", "traders?", "wall street",
    "s&p", "dow", "nasdaq", "russell", "index(?:es)?", "futures", "etfs?",
    "earnings", "revenue", "profits?", "quarterly", "guidance", "outlook", "forecasts?", "dividends?",
    "buybacks?", "valuation", "analysts?", "downgrades?", "upgrades?", "price target",
    "ipo", "mergers?", "acquisitions?", "acquires?", "takeover", "deal talks",
    "fed", "federal reserve", "central bank", "rates?", "rate cut", "rate hike", "inflation", "cpi",
    "jobs report", "payrolls", "unemployment", "gdp", "recession", "econom(?:y|ic|ies|ists?)",
    "treasur(?:y|ies)", "bonds?", "yields?", "dollar", "currenc(?:y|ies)", "forex",
    "oil", "crude", "opec", "gold", "commodit(?:y|ies)", "bitcoin", "crypto",
    "tariffs?", "trade war", "sanctions", "rally", "rallies", "sell-?off", "selloff", "slump", "surges?", "plunges?",
    "banks?", "lenders?", "sec", "hedge funds?", "billion", "trillion",
  ].join("|"),
  "i",
);
const FINANCE_WORD_RE = new RegExp(`(?:^|[^a-z&])(?:${FINANCE_RE.source})(?:$|[^a-z])`, "i");

export function isFinanceStory(headline: string, summary = ""): boolean {
  return FINANCE_WORD_RE.test(`${headline} ${summary}`);
}

export function mapNews(raw: Json, symbol: string | undefined, limit: number): NewsArticle[] {
  if (!Array.isArray(raw)) return [];
  const items: NewsArticle[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = mapNewsItem(raw[i], symbol, i);
    if (item) items.push(item);
  }
  items.sort((a, b) => b.publishedAt - a.publishedAt);
  return items.slice(0, limit);
}

/** Finnhub /search: { count, result: [{ symbol, description, type, displaySymbol }] } */
export function mapSearch(json: Json, limit = 12): SymbolInfo[] {
  if (!json || !Array.isArray(json.result)) return [];
  const seen = new Set<string>();
  const out: SymbolInfo[] = [];
  for (const r of json.result) {
    const symbol = String(r?.symbol ?? "").toUpperCase();
    // Skip empty, duplicates, and non-plain listings (options/forex use dots/colons).
    if (!symbol || seen.has(symbol) || /[.:]/.test(symbol)) continue;
    if (r.type && r.type !== "Common Stock" && r.type !== "ETP" && r.type !== "ETF") continue;
    seen.add(symbol);
    out.push({ symbol, name: String(r.description ?? symbol), exchange: undefined, sector: r.type });
    if (out.length >= limit) break;
  }
  return out;
}

/** Finnhub /stock/profile2 (+ optional next earnings date). */
export function mapProfile(
  profile: Json,
  symbol: string,
  nextEarnings?: number,
): CompanyProfile {
  const name = typeof profile?.name === "string" && profile.name ? profile.name : symbol.toUpperCase();
  const sector = typeof profile?.finnhubIndustry === "string" ? profile.finnhubIndustry : undefined;
  const exchange = typeof profile?.exchange === "string" ? profile.exchange : undefined;
  return { symbol: symbol.toUpperCase(), name, sector, exchange, nextEarnings };
}

/** Finnhub /calendar/earnings → next earnings date at/after `now`. */
/**
 * Finnhub /calendar/earnings → events for one symbol. Rows look like
 * { date: "2026-10-29", hour: "amc", epsEstimate: 1.62, epsActual: null,
 *   revenueEstimate: …, quarter: 4, year: 2026, symbol: "AAPL" }.
 * Unknown/blank numbers stay undefined (never 0).
 */
export function mapEarnings(json: Json, symbol: string): EarningsEvent[] {
  const cal = json?.earningsCalendar;
  if (!Array.isArray(cal)) return [];
  const sym = symbol.toUpperCase();
  const out: EarningsEvent[] = [];
  const seen = new Set<string>();
  for (const e of cal) {
    if (typeof e?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
    if (typeof e.symbol === "string" && e.symbol.toUpperCase() !== sym) continue;
    if (seen.has(e.date)) continue;
    seen.add(e.date);
    const hour = e.hour === "bmo" || e.hour === "amc" || e.hour === "dmh" ? e.hour : "";
    const n = (v: unknown) => num(v) ?? undefined;
    out.push({
      symbol: sym,
      date: e.date,
      hour,
      epsEstimate: n(e.epsEstimate),
      epsActual: n(e.epsActual),
      revenueEstimate: n(e.revenueEstimate),
      revenueActual: n(e.revenueActual),
      quarter: n(e.quarter),
      year: n(e.year),
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export function nextEarningsFrom(json: Json, now = Date.now()): number | undefined {
  const cal = json?.earningsCalendar;
  if (!Array.isArray(cal)) return undefined;
  let best: number | undefined;
  for (const e of cal) {
    if (typeof e?.date !== "string") continue;
    const ms = Date.parse(`${e.date}T16:30:00Z`);
    if (!Number.isFinite(ms) || ms < now - 24 * 60 * 60 * 1000) continue;
    if (best === undefined || ms < best) best = ms;
  }
  return best;
}
