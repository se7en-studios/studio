import type { Metadata } from "next";
import Link from "next/link";
import { GalleryHorizontal } from "lucide-react";
import { panelSession } from "@/lib/admin/auth";
import { aiMissing } from "@/lib/admin/carousel-ai";
import { STATUS_LABEL, type Carousel } from "@/lib/admin/carousel-shared";
import { dispatchMissing, listCarousels } from "@/lib/admin/carousels";
import { caseProjects, listProjects, PanelNotReady, type PanelProject } from "@/lib/admin/panel";
import { db } from "@/lib/admin/db";
import { AdminGate, PageHeader, SetupNotice, dayLabel } from "../ui";
import { Card, Empty } from "../kit";
import { NewCarousel } from "./new-carousel";
import { StatusDot } from "./status";

export const metadata: Metadata = { title: "Carruseles" };

export default async function CarruselesPage() {
  const me = await panelSession();
  if (!me) return <AdminGate />;

  let carousels: Omit<Carousel, "files">[] = [];
  let setup: string | null = null;
  try {
    carousels = await listCarousels();
  } catch (e) {
    if (!(e instanceof PanelNotReady)) throw e;
    setup = e.message;
  }
  const projects: PanelProject[] = db() ? await listProjects().catch(() => caseProjects()) : caseProjects();
  const withSite = projects.filter((p) => p.url);
  const names = Object.fromEntries(projects.map((p) => [p.slug, p.name]));
  const missing = [aiMissing(), dispatchMissing()].filter((x): x is string => Boolean(x));

  return (
    <div className="space-y-8">
      <PageHeader title="Carruseles" right={!setup && <NewCarousel projects={withSite.map((p) => ({ slug: p.slug, name: p.name }))} ai={!aiMissing()} />}>
        El caso de cada proyecto, listo para Instagram: la IA lee el sitio y propone las slides, acá se corrigen
        los textos y al generar salen las imágenes y los videos con el sitio real haciendo scroll.
      </PageHeader>

      {setup ? (
        <SetupNotice reason={setup} />
      ) : (
        <>
          {missing.length > 0 && (
            <div className="rounded-xl border border-amber-400/25 bg-amber-400/[0.04] p-4 text-[13px] text-muted [&_code]:rounded [&_code]:bg-white/[0.06] [&_code]:px-1 [&_code]:text-foreground">
              <p className="font-medium text-amber-300">{missing.join(" ")}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {aiMissing() && (
                  <li>
                    <code>ANTHROPIC_API_KEY</code>: una clave de la API de Anthropic (console.anthropic.com → API keys). Sin ella se puede
                    empezar un carrusel en blanco.
                  </li>
                )}
                {dispatchMissing() && (
                  <li>
                    <code>GITHUB_DISPATCH_TOKEN</code>: un token de GitHub de tipo «fine-grained» sólo para el repo
                    se7en-studios/studio con el permiso <b>Actions: read and write</b>. Es lo que dispara la tarea que dibuja el carrusel.
                  </li>
                )}
                <li>Se cargan en Vercel (Settings → Environment Variables) y después se vuelve a deployar.</li>
              </ul>
            </div>
          )}

          <Card title="Todos los carruseles" icon={<GalleryHorizontal size={15} />} count={carousels.length}>
            {carousels.length === 0 ? (
              <Empty icon={<GalleryHorizontal size={22} />} title="Todavía no hay carruseles">
                Empezá uno con «Nuevo carrusel»: elegís el proyecto y la IA arma el borrador.
              </Empty>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {carousels.map((c) => (
                  <li key={c.id}>
                    <Link href={`/admin/carruseles/${c.id}`} className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03]">
                      <span className="size-3 shrink-0 rounded-full" style={{ background: c.spec.accent }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] text-foreground">{c.title}</span>
                        <span className="block truncate text-[12px] text-muted">
                          {names[c.project_slug] ?? c.project_slug} · {c.spec.slides.length} slides · editado {dayLabel(c.updated_at).toLowerCase()}
                        </span>
                      </span>
                      <StatusDot status={c.status} label={STATUS_LABEL[c.status]} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
