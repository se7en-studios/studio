import { NextResponse } from "next/server";
import { aiMissing } from "@/lib/admin/carousel-ai";
import { createDraft, pilotOn } from "@/lib/admin/carousel-draft";
import { pilotPlan } from "@/lib/admin/carousel-shared";
import { listCarousels, scheduleAllReady } from "@/lib/admin/carousels";
import { authorizeCron } from "@/lib/admin/cron";
import { formatScores } from "@/lib/admin/instagram";
import { notifyTeam } from "@/lib/admin/notify";
import { caseProjects, listProjects } from "@/lib/admin/panel";

// Piloto automático de los carruseles (vercel.json: una vez por día). Apagado
// salvo que CARRUSELES_PILOTO=1, porque gasta API de Claude. Cada corrida:
//   1. arma con la IA PER_RUN carruseles, alternando una perspectiva de proyecto que
//      falte y un tema libre del estudio (pilotPlan), y los manda a generar;
//   2. agenda en Contenido los que ya están listos, uno cada 2 días desde mañana.
// Lo que generen hoy lo agenda la corrida de mañana.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const PER_RUN = 2;


export async function GET(request: Request) {
  const denied = authorizeCron(request);
  if (denied) return denied;
  if (!pilotOn())
    return NextResponse.json({ skipped: "CARRUSELES_PILOTO apagado" });

  const projects = (await listProjects().catch(() => caseProjects())).filter(
    (p) => p.url,
  );
  const existing = await listCarousels();
  // Las plantillas que mejor rinden en Instagram van primero (si hay métricas).
  const scores = await formatScores().catch(() => ({}));
  const todo = pilotPlan(
    projects.map((p) => p.slug),
    existing,
    PER_RUN,
    scores,
    // Sin clave de Anthropic, gratis: sólo carruseles de proyectos armados con sus datos.
    !aiMissing(),
  );

  // En paralelo: cada uno tarda 1-2 minutos leyendo el sitio y la función corta a los 5.
  const drafted = await Promise.allSettled(
    todo.map((t) => createDraft({ ...t, generate: true, by: null })),
  );
  const errors = drafted
    .filter((d): d is PromiseRejectedResult => d.status === "rejected")
    .map((d) =>
      d.reason instanceof Error ? d.reason.message : String(d.reason),
    );
  for (const e of errors)
    console.error("[cron carruseles-piloto] borrador:", e);

  const tomorrow = new Date(Date.now() - 3 * 3600_000 + 86400_000)
    .toISOString()
    .slice(0, 10);
  let scheduled = 0;
  try {
    scheduled = (await scheduleAllReady(tomorrow, 2)).length;
  } catch (e) {
    console.error(
      "[cron carruseles-piloto] agendar:",
      e instanceof Error ? e.message : e,
    );
  }

  const titles = drafted
    .filter((d) => d.status === "fulfilled")
    .map((d) => (d as PromiseFulfilledResult<{ title: string }>).value.title);
  if (titles.length || errors.length)
    await notifyTeam(
      {
        title: titles.length
          ? `Piloto: ${titles.length} carrusel${titles.length > 1 ? "es" : ""} nuevo${titles.length > 1 ? "s" : ""}`
          : "Piloto: no pudo armar carruseles",
        message: [
          ...titles,
          ...errors.map((e) => `Falló: ${e}`),
          titles.length ? "Se están generando: cuando estén, revisalos y aprobalos." : "",
        ]
          .filter(Boolean)
          .join("\n")
          .slice(0, 900),
        path: "/admin/carruseles",
        tags: [titles.length ? "robot" : "warning"],
      },
      errors.length && !titles.length ? 4 : 3,
    );

  return NextResponse.json({ drafted: titles, errors, scheduled });
}
