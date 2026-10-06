/**
 * Which companies does a news story actually talk about? Pure and
 * vendor-agnostic: used server-side to drop loosely-tagged company news and
 * merge duplicates, and client-side to tag each card with the holdings it
 * mentions. A story only counts as "about" a company if its headline or
 * summary names it — by ticker or by company name. No guessing at indirect
 * effects (that would be speculation, and edges toward advice).
 */
import type { NewsArticle } from "@/lib/market/types";

export interface CompanyRef {
  symbol: string;
  /** e.g. "NVIDIA Corp" — from the quote/profile; optional */
  name?: string;
}

/** Tickers that are also everyday words — only matched in an explicit ticker form ($ON, NASDAQ:ON). */
const WORD_TICKERS = new Set([
  "A", "AI", "ALL", "AN", "ANY", "ARE", "AS", "AT", "BE", "BIG", "BY", "CAN", "CAR", "CASH", "CEO", "DAY",
  "DO", "EAT", "EV", "FAST", "FOR", "FUN", "GO", "GOOD", "HAS", "HE", "HOME", "HOPE", "IT", "KEY", "LIFE",
  "LOVE", "MAN", "ME", "MORE", "MOST", "NEW", "NEXT", "NICE", "NOW", "OI", "ON", "ONE", "OPEN", "OR",
  "OUT", "PAY", "PLAY", "REAL", "RUN", "SAFE", "SEE", "SO", "TECH", "TEAM", "TRUE", "TV", "TWO", "UP",
  "US", "USA", "WELL", "WIN", "WORK",
]);

/** Well-known names that differ from the listed company name. */
const EXTRA_ALIASES: Record<string, string[]> = {
  GOOGL: ["Google", "Alphabet"],
  GOOG: ["Google", "Alphabet"],
  META: ["Meta", "Facebook"],
  "BRK.A": ["Berkshire"],
  "BRK.B": ["Berkshire"],
  AMZN: ["Amazon"],
  TSM: ["TSMC", "Taiwan Semiconductor"],
  JPM: ["JPMorgan", "JP Morgan"],
  KO: ["Coca-Cola"],
};

/** Legal/listing suffixes stripped from a company name before matching. */
const SUFFIX_RE =
  /\b(inc|incorporated|corp|corporation|co|company|ltd|limited|plc|llc|lp|sa|nv|ag|se|holdings?|group|class [a-z]|common stock|ordinary shares|ads|adr|the)\b\.?/gi;

/** Words too generic to identify a company on their own. */
const GENERIC_FIRST_WORDS = new Set([
  "advanced", "american", "united", "general", "first", "global", "international", "national", "new",
  "energy", "capital", "financial", "digital", "applied", "micro", "super", "the", "bank", "royal",
  "spdr", "ishares", "vanguard", "invesco", "select", "trust",
]);

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Readable names for a company: "NVIDIA Corp" → ["NVIDIA"], "Apple Inc" → ["Apple"]. */
export function companyNames(ref: CompanyRef): string[] {
  const names = new Set<string>(EXTRA_ALIASES[ref.symbol.toUpperCase()] ?? []);
  if (ref.name) {
    const cleaned = ref.name.replace(SUFFIX_RE, " ").replace(/[,]/g, " ").replace(/\s+/g, " ").trim();
    // Don't use a "name" that's just the ticker again, or something too short to be distinctive.
    if (cleaned.length >= 3 && cleaned.toUpperCase() !== ref.symbol.toUpperCase()) {
      names.add(cleaned);
      const first = cleaned.split(" ")[0];
      if (first.length >= 4 && !GENERIC_FIRST_WORDS.has(first.toLowerCase()) && first !== cleaned) {
        names.add(first);
      }
    }
  }
  return [...names];
}

function tickerRegexes(ref: CompanyRef): RegExp[] {
  const sym = ref.symbol.toUpperCase();
  const s = escapeRe(sym);
  const out: RegExp[] = [
    // Explicit ticker forms always count: $NVDA, NASDAQ:NVDA, (NYSE: ON)
    new RegExp(`(?:\\$|\\b(?:NASDAQ|NYSE|AMEX|NYSEARCA|OTC)\\s*:\\s*)${s}\\b`),
  ];
  // Bare ticker: case-sensitive, and not for tickers that are ordinary words.
  if (sym.length >= 2 && !WORD_TICKERS.has(sym)) out.push(new RegExp(`(?<![A-Za-z0-9$])${s}(?![A-Za-z0-9])`));
  return out;
}

/** True if `text` names the company as a proper noun ("Nvidia", "NVIDIA" — not "an apple a day"). */
function namesCompany(text: string, name: string): boolean {
  const re = new RegExp(`(?<![A-Za-z0-9])${escapeRe(name)}(?![A-Za-z0-9])`, "gi");
  for (const m of text.matchAll(re)) {
    const first = m[0][0];
    if (first === first.toUpperCase() && first !== first.toLowerCase()) return true;
  }
  return false;
}

/** True if the story's headline or summary names this company. */
export function mentionsCompany(article: Pick<NewsArticle, "headline" | "summary">, ref: CompanyRef): boolean {
  const text = `${article.headline}\n${article.summary ?? ""}`;
  return tickerRegexes(ref).some((re) => re.test(text)) || companyNames(ref).some((n) => namesCompany(text, n));
}

/** The subset of `holdings` a story names, in the order given. */
export function mentionedHoldings(
  article: Pick<NewsArticle, "headline" | "summary">,
  holdings: CompanyRef[],
): string[] {
  return holdings.filter((h) => mentionsCompany(article, h)).map((h) => h.symbol.toUpperCase());
}

/** Normalized headline used to spot the same story syndicated or tagged to several tickers. */
export function storyKey(headline: string): string {
  return headline
    .toLowerCase()
    .replace(/\s+[-–—|]\s+(reuters|bloomberg|cnbc|yahoo finance|yahoo|marketwatch|the motley fool|motley fool|barron'?s|ap|associated press)\s*$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Merge duplicates (same story under several tickers, or syndicated twice),
 * keeping the newest copy and the union of the tickers it was tagged with.
 * Input order is preserved for the survivors.
 */
export function dedupeArticles(articles: NewsArticle[]): NewsArticle[] {
  const byKey = new Map<string, NewsArticle>();
  const order: string[] = [];
  for (const a of articles) {
    const key = storyKey(a.headline) || a.id;
    const tags = a.symbols ?? (a.symbol ? [a.symbol] : []);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...a, symbols: tags.length ? [...tags] : undefined });
      order.push(key);
      continue;
    }
    const merged = [...new Set([...(prev.symbols ?? []), ...tags])];
    const keep = a.publishedAt > prev.publishedAt ? a : prev;
    byKey.set(key, { ...keep, symbol: prev.symbol ?? a.symbol, symbols: merged.length ? merged : undefined });
  }
  return order.map((k) => byKey.get(k)!);
}
