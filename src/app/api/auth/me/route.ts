import { NextResponse } from "next/server";
import { authEnv } from "@/lib/auth/env";
import { SESSION_COOKIE, getCookie, readSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/** Who is signed in (if anyone) and whether accounts are turned on at all. */
export async function GET(req: Request) {
  const env = authEnv();
  if (!env) return NextResponse.json({ enabled: false, user: null });
  const user = await readSession(getCookie(req, SESSION_COOKIE), env.secret);
  return NextResponse.json(
    { enabled: true, user: user ? { id: user.id, email: user.email, name: user.name } : null },
    { headers: { "cache-control": "no-store" } },
  );
}
