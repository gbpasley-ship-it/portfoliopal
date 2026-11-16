import "server-only";

/**
 * Accounts are optional and off unless ALL of these are set:
 *  - GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET — Google Cloud OAuth "Web" client
 *  - AUTH_SECRET — random string (32+ chars) that signs session cookies
 *  - DATABASE_URL — Postgres (Railway) where synced portfolios live
 * Optional: AUTH_URL — public origin (e.g. https://perch.example.com) used for
 * the OAuth redirect; otherwise derived from the request's forwarded headers.
 */
export interface AuthEnv {
  clientId: string;
  clientSecret: string;
  secret: Uint8Array;
  databaseUrl: string;
}

export function authEnv(): AuthEnv | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const secret = process.env.AUTH_SECRET?.trim();
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!clientId || !clientSecret || !secret || secret.length < 32 || !databaseUrl) return null;
  return { clientId, clientSecret, secret: new TextEncoder().encode(secret), databaseUrl };
}

/** The site's public origin as the browser sees it (Railway sits behind a proxy). */
export function publicOrigin(req: Request): string {
  const fixed = process.env.AUTH_URL?.trim();
  if (fixed) return fixed.replace(/\/+$/, "");
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host") || url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

/** Mutating requests must come from our own pages (cookie is SameSite=Lax too). */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === new URL(publicOrigin(req)).host;
  } catch {
    return false;
  }
}
