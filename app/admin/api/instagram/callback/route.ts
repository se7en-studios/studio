// La vuelta del login de Instagram: compara el `state` con la cookie de
// ../conectar, cambia el código por el token largo y guarda la cuenta. Siempre
// termina volviendo a /admin/carruseles con el resultado en la URL.
import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/admin/auth";
import { IG_STATE_COOKIE, connectWithCode } from "@/lib/admin/instagram";
import { logEvent } from "@/lib/admin/panel";

export const dynamic = "force-dynamic";

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function GET(request: Request) {
  const url = new URL(request.url);
  const back = (q: string) => {
    const res = NextResponse.redirect(`${url.origin}/admin/carruseles?${q}`);
    res.cookies.delete({ name: IG_STATE_COOKIE, path: "/admin/api/instagram" });
    return res;
  };
  const me = await getSession().catch(() => null);
  if (!me) return NextResponse.redirect(`${url.origin}/admin`);

  // Cancelado en Instagram, o un error de su lado.
  const denied =
    url.searchParams.get("error_description") ?? url.searchParams.get("error");
  if (denied)
    return back(
      `ig_error=${encodeURIComponent(`Instagram: ${denied}`.slice(0, 200))}`,
    );

  const state = url.searchParams.get("state") ?? "";
  const expected = (await cookies()).get(IG_STATE_COOKIE)?.value ?? "";
  if (!state || !expected || !same(state, expected))
    return back(
      `ig_error=${encodeURIComponent("El pedido venció o no es de este panel: volvé a conectar.")}`,
    );

  const code = url.searchParams.get("code");
  if (!code)
    return back(
      `ig_error=${encodeURIComponent("Instagram no mandó el código: volvé a conectar.")}`,
    );
  try {
    const username = await connectWithCode(
      code,
      `${url.origin}/admin/api/instagram/callback`,
      me.who,
    );
    after(() =>
      logEvent({
        actor: me.who,
        kind: "contenido",
        text: `conectó la cuenta de Instagram @${username} al panel`,
      }),
    );
    return back(`ig=${encodeURIComponent(username)}`);
  } catch (e) {
    return back(
      `ig_error=${encodeURIComponent(e instanceof Error ? e.message.slice(0, 200) : "No se pudo conectar.")}`,
    );
  }
}
