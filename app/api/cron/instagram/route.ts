import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/admin/cron";
import {
  publishDue,
  refreshMetrics,
  refreshTokenIfNeeded,
} from "@/lib/admin/instagram";
import { notifyTeam } from "@/lib/admin/notify";
import { PanelNotReady } from "@/lib/admin/panel";

// Instagram, una vez por día (vercel.json: 21:00 UTC, las 18 h en Argentina):
//   1. renueva el token de la cuenta si le queda menos de un mes (no vence nunca);
//   2. publica lo aprobado para hoy y sigue lo que quedó a medio publicar;
//   3. trae las métricas de lo publicado en los últimos 60 días.
// Sin cuenta conectada (o sin supabase/instagram.sql) no hace nada.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const denied = authorizeCron(request);
  if (denied) return denied;
  const deadline = Date.now() + 270_000;
  try {
    // Cada paso por su cuenta: que falle uno no frena a los otros.
    const token = await refreshTokenIfNeeded().catch((e: unknown) => {
      if (e instanceof PanelNotReady) throw e;
      console.error("[cron instagram] token", e instanceof Error ? e.message : e);
      return `error: ${e instanceof Error ? e.message : "no se pudo renovar"}`;
    });
    if (token === "sin cuenta")
      return NextResponse.json({ skipped: "Instagram sin conectar" });
    const published = await publishDue(deadline - 60_000).catch((e: unknown) => {
      console.error("[cron instagram] publicar", e instanceof Error ? e.message : e);
      return { error: e instanceof Error ? e.message : "no se pudo publicar" };
    });
    // Aviso al celular de lo que salió y de lo que no.
    if (Array.isArray(published))
      for (const p of published) {
        if (p.status !== "publicado" && p.status !== "error") continue;
        const what = p.kind === "reel" ? "el reel" : "el carrusel";
        await notifyTeam(
          p.status === "publicado"
            ? { title: `Instagram: salió ${what}`, message: "Ya está publicado. Las métricas llegan en uno o dos días.", path: `/admin/carruseles/${p.carousel}`, tags: ["tada"] }
            : { title: `Instagram: no salió ${what}`, message: `${p.error ?? "Falló la publicación."} Se reintenta mañana, o reintentalo desde el panel.`, path: `/admin/carruseles/${p.carousel}`, tags: ["warning"] },
          p.status === "publicado" ? 3 : 4,
        );
      }
    const metrics = await refreshMetrics(deadline);
    return NextResponse.json({ token, published, metrics });
  } catch (e) {
    if (e instanceof PanelNotReady)
      return NextResponse.json({ skipped: e.message });
    console.error("[cron instagram]", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Algo falló." },
      { status: 500 },
    );
  }
}
