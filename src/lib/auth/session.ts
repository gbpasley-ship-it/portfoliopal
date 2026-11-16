import "server-only";
import { SignJWT, jwtVerify } from "jose";

/**
 * Sessions are a signed (HS256) cookie — no session table. It carries only
 * the Google account id, email and display name.
 */
export const SESSION_COOKIE = "perch_session";
export const OAUTH_COOKIE = "perch_oauth";
export const SESSION_DAYS = 30;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
}

export async function signSession(user: SessionUser, secret: Uint8Array): Promise<string> {
  return new SignJWT({ email: user.email, name: user.name, typ: "session" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret);
}

export async function readSession(token: string | undefined, secret: Uint8Array): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (payload.typ !== "session" || typeof payload.sub !== "string") return null;
    return { id: payload.sub, email: String(payload.email ?? ""), name: String(payload.name ?? "") };
  } catch {
    return null;
  }
}

/** Short-lived state for one sign-in attempt (CSRF state, OIDC nonce, PKCE verifier). */
export interface OAuthState {
  state: string;
  nonce: string;
  verifier: string;
}

export async function signOAuthState(s: OAuthState, secret: Uint8Array): Promise<string> {
  return new SignJWT({ ...s, typ: "oauth" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(secret);
}

export async function readOAuthState(token: string | undefined, secret: Uint8Array): Promise<OAuthState | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    if (payload.typ !== "oauth") return null;
    const { state, nonce, verifier } = payload as Record<string, unknown>;
    if (typeof state !== "string" || typeof nonce !== "string" || typeof verifier !== "string") return null;
    return { state, nonce, verifier };
  } catch {
    return null;
  }
}

export function cookieOptions(req: Request, maxAgeSeconds: number) {
  const secure = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
  return { httpOnly: true, secure, sameSite: "lax" as const, path: "/", maxAge: maxAgeSeconds };
}

/** Read one cookie from a request (route handlers get the raw Request). */
export function getCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}
