import { NextResponse } from "next/server";
import { authorizeCron } from "@/lib/admin/cron";
import {
  publishDue,
  refreshMetrics,
  refreshTokenIfNeeded,
} from "@/lib/admin/instagram";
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
    const token = await refreshTokenIfNeeded();
    if (token === "sin cuenta")
      return NextResponse.json({ skipped: "Instagram sin conectar" });
    const published = await publishDue(deadline - 60_000);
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
