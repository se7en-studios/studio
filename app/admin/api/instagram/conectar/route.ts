// Conectar la cuenta de Instagram del estudio: manda al login de Instagram
// (Business Login for Instagram) con un `state` de un solo uso en una cookie,
// que la vuelta (../callback) compara para que nadie pueda colar otra cuenta.
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/admin/auth";
import { IG_STATE_COOKIE, authorizeUrl, igAppMissing } from "@/lib/admin/instagram";

export const dynamic = "force-dynamic";



export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  if (!(await getSession().catch(() => null)))
    return NextResponse.redirect(`${origin}/admin`);
  const missing = igAppMissing();
  if (missing)
    return NextResponse.redirect(
      `${origin}/admin/carruseles?ig_error=${encodeURIComponent(missing)}`,
    );
  const state = randomBytes(18).toString("base64url");
  const res = NextResponse.redirect(
    authorizeUrl(`${origin}/admin/api/instagram/callback`, state),
  );
  res.cookies.set(IG_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/admin/api/instagram",
    maxAge: 600,
  });
  return res;
}
