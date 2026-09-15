/**
 * App-wide config.
 *
 * Whether data is live is decided at runtime by the active provider (see
 * getProvider) and surfaced via /api/status — not a compile-time flag — so the
 * UI badge/footer reflect reality the moment an API key is added.
 */
export const APP_NAME = "Perch";
export const APP_TAGLINE = "Your holdings, the news that moves them, and a clear read on what to do.";

/** Not financial advice. Shown wherever we surface insights/suggestions. */
export const NOT_ADVICE =
  "Perch is an informational tool, not a financial advisor. Nothing here is investment advice. Do your own research.";
