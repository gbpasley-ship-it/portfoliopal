import { NextResponse } from "next/server";
import { authEnv, publicOrigin } from "@/lib/auth/env";
import { finishGoogleSignIn, redirectUri } from "@/lib/auth/google";
import { OAUTH_COOKIE, SESSION_COOKIE, SESSION_DAYS, cookieOptions, getCookie, readOAuthState, signSession } from "@/lib/auth/session";
import { upsertUser } from "@/lib/db/accounts";

export const dynamic = "force-dynamic";

/** Google sends the user back here with a one-time code. */
export async function GET(req: Request) {
  const env = authEnv();
  const origin = publicOrigin(req);
  const fail = (why: string) => {
    console.warn("[auth] sign-in failed:", why);
    const res = NextResponse.redirect(`${origin}/?signin=failed`);
    res.cookies.set(OAUTH_COOKIE, "", { ...cookieOptions(req, 0) });
    return res;
  };
  if (!env) return NextResponse.redirect(`${origin}/?signin=unavailable`);

  const url = new URL(req.url);
  if (url.searchParams.get("error")) return fail(`google: ${url.searchParams.get("error")}`); // e.g. user cancelled
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = await readOAuthState(getCookie(req, OAUTH_COOKIE), env.secret);
  if (!code || !state || !saved || saved.state !== state) return fail("state mismatch or expired");

  try {
    const user = await finishGoogleSignIn({
      code,
      verifier: saved.verifier,
      nonce: saved.nonce,
      clientId: env.clientId,
      clientSecret: env.clientSecret,
      redirectUri: redirectUri(origin),
    });
    await upsertUser(env.databaseUrl, user);
    const res = NextResponse.redirect(`${origin}/?signin=ok`);
    res.cookies.set(SESSION_COOKIE, await signSession(user, env.secret), cookieOptions(req, SESSION_DAYS * 86400));
    res.cookies.set(OAUTH_COOKIE, "", { ...cookieOptions(req, 0) });
    return res;
  } catch (e) {
    return fail(e instanceof Error ? e.message : "unknown");
  }
}
