/**
 * Screenshot → holdings extraction: the prompt, the JSON schema Claude must
 * answer in, and a defensive validator for what comes back. Pure (no SDK
 * import) so it's unit-tested; the API call lives in claude-assistant.ts.
 */
import type { ExtractedHoldings, ExtractedPosition } from "@/lib/portfolio/import";

export const EXTRACT_SYSTEM_PROMPT = `You read brokerage app or website screenshots and transcribe the stock and ETF positions shown, for a portfolio tracker. The user will review every value before anything is saved, so accuracy matters more than completeness: transcribe, never estimate.

Rules:
- One entry per position. If several screenshots overlap (e.g. scrolled views of the same list), list each position once.
- symbol: the ticker exactly as shown. If only a company/fund name is visible, give the ticker only if you are certain of it and set ticker_inferred to true; otherwise leave symbol empty and put the name in name.
- shares: the share quantity as shown (fractional allowed). null if not visible. Do not compute it from value ÷ price.
- avg_cost: average cost / cost per share if shown. total_cost: total cost basis if shown. market_value: current position value if shown. total_gain: total (all-time) gain or loss in dollars, negative for a loss — NOT today's change. Use null for anything not visible.
- Numbers are plain numbers: no $ signs, commas or % (e.g. "$1,204.50" → 1204.5).
- Put these in skipped (with a short reason) instead of positions: cash or money-market balances, options contracts, crypto, bonds, account totals, and any row you can't read clearly.
- Set not_holdings to true if the images don't show a list of investment positions at all.
- Ignore account numbers, names and anything else personal; never include them in the output.`;

export const EXTRACT_USER_PROMPT = "Transcribe the positions in these screenshots.";

const nullableNumber = { type: ["number", "null"] } as const;

/** JSON schema for structured output. Mirrors ExtractedHoldings. */
export const EXTRACT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["positions", "skipped", "not_holdings"],
  properties: {
    positions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "symbol",
          "name",
          "shares",
          "avg_cost",
          "total_cost",
          "market_value",
          "total_gain",
          "ticker_inferred",
        ],
        properties: {
          symbol: { type: "string" },
          name: { type: ["string", "null"] },
          shares: nullableNumber,
          avg_cost: nullableNumber,
          total_cost: nullableNumber,
          market_value: nullableNumber,
          total_gain: nullableNumber,
          ticker_inferred: { type: "boolean" },
        },
      },
    },
    skipped: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "reason"],
        properties: { label: { type: "string" }, reason: { type: "string" } },
      },
    },
    not_holdings: { type: "boolean" },
  },
} as const;

const MAX_POSITIONS = 200;

const toNum = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const toStr = (v: unknown, max = 120): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Validates/coerces the model's JSON. Structured outputs already constrain the
 * shape; this is the belt-and-braces layer so a malformed field can never
 * reach the UI as anything but "unknown".
 */
export function parseExtraction(raw: unknown): ExtractedHoldings {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const positions: ExtractedPosition[] = (Array.isArray(obj.positions) ? obj.positions : [])
    .slice(0, MAX_POSITIONS)
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({
      symbol: toStr(p.symbol, 40),
      name: toStr(p.name) || null,
      shares: toNum(p.shares),
      avg_cost: toNum(p.avg_cost),
      total_cost: toNum(p.total_cost),
      market_value: toNum(p.market_value),
      total_gain: toNum(p.total_gain),
      ticker_inferred: p.ticker_inferred === true,
    }));
  const skipped = (Array.isArray(obj.skipped) ? obj.skipped : [])
    .slice(0, MAX_POSITIONS)
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s) => ({ label: toStr(s.label) || "(unlabeled)", reason: toStr(s.reason) || "Skipped" }));
  return { positions, skipped, not_holdings: obj.not_holdings === true };
}

/** Image inputs accepted by the extractor. */
export interface ImageInput {
  mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
  /** base64, no data: prefix */
  data: string;
}

export const MAX_IMAGES = 6;
/** Anthropic's per-image limit is 5 MB; base64 inflates by 4/3. */
export const MAX_IMAGE_BASE64_CHARS = Math.floor((5 * 1024 * 1024 * 4) / 3);

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/;

/** Parses the request's data-URL list. Returns an error string on bad input. */
export function parseImageDataUrls(raw: unknown): ImageInput[] | string {
  if (!Array.isArray(raw) || raw.length === 0) return "Attach at least one screenshot.";
  if (raw.length > MAX_IMAGES) return `Up to ${MAX_IMAGES} screenshots at a time.`;
  const out: ImageInput[] = [];
  for (const item of raw) {
    if (typeof item !== "string") return "Invalid image.";
    const m = DATA_URL_RE.exec(item);
    if (!m) return "Screenshots must be PNG, JPEG, WebP or GIF images.";
    if (m[2].length > MAX_IMAGE_BASE64_CHARS) return "One of the screenshots is too large (max 5 MB).";
    out.push({ mediaType: m[1] as ImageInput["mediaType"], data: m[2] });
  }
  return out;
}
