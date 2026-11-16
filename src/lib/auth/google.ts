import "server-only";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { SessionUser } from "./session";

/**
 * Google sign-in (OpenID Connect authorization-code flow with PKCE).
 * We ask only for "openid email profile" — no Gmail, Drive or contacts access.
 */
const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export function randomToken(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return base64url(a);
}

function base64url(a: Uint8Array): string {
  let s = "";
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

export function redirectUri(origin: string): string {
  return `${origin}/api/auth/callback/google`;
}

export async function googleAuthUrl(opts: { clientId: string; redirectUri: string; state: string; nonce: string; verifier: string }): Promise<string> {
  const p = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: opts.state,
    nonce: opts.nonce,
    code_challenge: await pkceChallenge(opts.verifier),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${p}`;
}

/** Exchange the one-time code for tokens and return the verified Google user. */
export async function finishGoogleSignIn(opts: {
  code: string;
  verifier: string;
  nonce: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<SessionUser> {
  const res = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: opts.code,
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      redirect_uri: opts.redirectUri,
      grant_type: "authorization_code",
      code_verifier: opts.verifier,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`token exchange failed (${res.status})`);
  const body = (await res.json()) as { id_token?: unknown };
  if (typeof body.id_token !== "string") throw new Error("no id_token");

  const { payload } = await jwtVerify(body.id_token, JWKS, { issuer: ISSUERS, audience: opts.clientId });
  if (payload.nonce !== opts.nonce) throw new Error("nonce mismatch");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("no subject");
  if (payload.email_verified !== true || typeof payload.email !== "string") throw new Error("email not verified");
  const name = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : payload.email.split("@")[0];
  return { id: `google:${payload.sub}`, email: payload.email.toLowerCase(), name: name.slice(0, 120) };
}
