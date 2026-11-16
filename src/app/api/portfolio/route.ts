import { NextResponse } from "next/server";
import { authEnv, isSameOrigin } from "@/lib/auth/env";
import { SESSION_COOKIE, cookieOptions, getCookie, readSession, type SessionUser } from "@/lib/auth/session";
import { allowRequest } from "@/lib/assistant/rate-limit";
import { deleteUser, getPortfolio, putPortfolio, userExists } from "@/lib/db/accounts";
import { MAX_BODY_BYTES, parseCloudPortfolio } from "@/lib/sync/payload";

export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" };

async function signedIn(req: Request) {
  const env = authEnv();
  if (!env) return { error: NextResponse.json({ error: "Accounts aren't turned on." }, { status: 404 }) } as const;
  const user = await readSession(getCookie(req, SESSION_COOKIE), env.secret);
  if (!user) return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) } as const;
  return { env, user } as const;
}

/** The signed-in user's saved portfolio, or null if they haven't saved one. */
export async function GET(req: Request) {
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    const stored = await getPortfolio(s.env.databaseUrl, s.user.id);
    return NextResponse.json({ portfolio: stored }, { headers: NO_STORE });
  } catch (e) {
    console.error("[portfolio] read failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't reach your account right now." }, { status: 503 });
  }
}

/** Save. Body: { data, baseVersion }. 409 (with the current copy) if someone else saved first. */
export async function PUT(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  if (!allowRequest(`sync:${s.user.id}`, Date.now(), 240)) {
    return NextResponse.json({ error: "Saving too often — try again in a few minutes." }, { status: 429 });
  }
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) return NextResponse.json({ error: "Portfolio is too large to sync." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad JSON." }, { status: 400 });
  }
  const b = body as { data?: unknown; baseVersion?: unknown };
  const data = parseCloudPortfolio(b?.data);
  const baseVersion = typeof b?.baseVersion === "number" && Number.isInteger(b.baseVersion) && b.baseVersion >= 0 ? b.baseVersion : null;
  if (!data || baseVersion === null) return NextResponse.json({ error: "That portfolio didn't pass validation." }, { status: 400 });

  try {
    if (!(await userExists(s.env.databaseUrl, s.user.id))) return signedOut(req, s.user);
    const r = await putPortfolio(s.env.databaseUrl, s.user.id, data, baseVersion);
    if (!r.ok) return NextResponse.json({ conflict: true, portfolio: r.current }, { status: 409, headers: NO_STORE });
    return NextResponse.json({ version: r.version, updatedAt: r.updatedAt }, { headers: NO_STORE });
  } catch (e) {
    console.error("[portfolio] write failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't save to your account right now." }, { status: 503 });
  }
}

/** Delete the account and everything saved in it, and sign out. */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  const s = await signedIn(req);
  if ("error" in s) return s.error;
  try {
    await deleteUser(s.env.databaseUrl, s.user.id);
  } catch (e) {
    console.error("[portfolio] delete failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Couldn't delete your account right now." }, { status: 503 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", cookieOptions(req, 0));
  return res;
}

/** The session points at an account that no longer exists (deleted elsewhere). */
function signedOut(req: Request, _user: SessionUser) {
  void _user;
  const res = NextResponse.json({ error: "Not signed in." }, { status: 401 });
  res.cookies.set(SESSION_COOKIE, "", cookieOptions(req, 0));
  return res;
}
