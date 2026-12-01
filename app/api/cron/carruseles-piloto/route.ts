import { NextResponse } from "next/server";
import { createDraft, pilotOn } from "@/lib/admin/carousel-draft";
import { missingPerspectives } from "@/lib/admin/carousel-shared";
import { listCarousels, scheduleAllReady } from "@/lib/admin/carousels";
import { authorizeCron } from "@/lib/admin/cron";
import { caseProjects, listProjects } from "@/lib/admin/panel";

// Piloto automático de los carruseles (vercel.json: una vez por día). Apagado
// salvo que CARRUSELES_PILOTO=1, porque gasta API de Claude. Cada corrida:
//   1. arma con la IA hasta PER_RUN perspectivas que falten y las manda a generar;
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
  const todo = missingPerspectives(
    projects.map((p) => p.slug),
    existing.filter((c) => !c.spec.format).map((c) => ({
      project_slug: c.project_slug,
      perspective: c.spec.perspective,
    })),
  ).slice(0, PER_RUN);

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

  return NextResponse.json({
    drafted: drafted
      .filter((d) => d.status === "fulfilled")
      .map((d) => (d as PromiseFulfilledResult<{ title: string }>).value.title),
    errors,
    scheduled,
  });
}
