import { NextResponse } from "next/server";
import { authEnv, publicOrigin } from "@/lib/auth/env";
import { googleAuthUrl, randomToken, redirectUri } from "@/lib/auth/google";
import { OAUTH_COOKIE, cookieOptions, signOAuthState } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Start "Sign in with Google": remember state/nonce/PKCE in a short-lived signed cookie, then go to Google. */
export async function GET(req: Request) {
  const env = authEnv();
  const origin = publicOrigin(req);
  if (!env) return NextResponse.redirect(`${origin}/?signin=unavailable`);

  const s = { state: randomToken(), nonce: randomToken(), verifier: randomToken(48) };
  const url = await googleAuthUrl({ clientId: env.clientId, redirectUri: redirectUri(origin), ...s });
  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE, await signOAuthState(s, env.secret), cookieOptions(req, 600));
  return res;
}
