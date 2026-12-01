import type { Metadata } from "next";
import Link from "next/link";
import {
  Camera,
  GalleryHorizontal,
  Layers,
  LayoutTemplate,
} from "lucide-react";
import { panelSession } from "@/lib/admin/auth";
import { aiMissing } from "@/lib/admin/carousel-ai";
import {
  STATUS_LABEL,
  STUDIO_SLUG,
  carouselLabel,
  isFormat,
  isPerspective,
  type Carousel,
  type FormatId,
} from "@/lib/admin/carousel-shared";
import { dispatchMissing, listCarousels } from "@/lib/admin/carousels";
import {
  caseProjects,
  listProjects,
  PanelNotReady,
  type PanelProject,
} from "@/lib/admin/panel";
import { db } from "@/lib/admin/db";
import { AdminGate, PageHeader, SetupNotice, dayLabel } from "../ui";
import { Card, Empty } from "../kit";
import { FormatLibrary } from "./format-library";
import { InstagramPanel, type IgPanelProps } from "./instagram-panel";
import {
  accountInfo,
  igAppMissing,
  listPublications,
  performers,
} from "@/lib/admin/instagram";
import { groupResults } from "@/lib/admin/instagram-shared";
import { headers } from "next/headers";
import { NewCarousel } from "./new-carousel";
import { Perspectives, type Done } from "./perspectives";
import { pilotOn } from "@/lib/admin/carousel-draft";
import { StatusDot } from "./status";

export const metadata: Metadata = { title: "Carruseles" };

export default async function CarruselesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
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
  const projects: PanelProject[] = db()
    ? await listProjects().catch(() => caseProjects())
    : caseProjects();
  const withSite = projects.filter((p) => p.url);
  const names: Record<string, string> = {
    [STUDIO_SLUG]: "Se7en",
    ...Object.fromEntries(projects.map((p) => [p.slug, p.name])),
  };
  const missing = [aiMissing(), dispatchMissing()].filter((x): x is string =>
    Boolean(x),
  );
  const igProps = await instagramProps(carousels, await searchParams);
  // Por proyecto, el último carrusel de cada perspectiva (la lista viene del más nuevo al más viejo).
  const counts = {
    ready: carousels.filter((c) => c.status === "listo" && !c.content_post_id)
      .length,
    failed: carousels.filter((c) => c.status === "error").length,
    working: carousels.filter(
      (c) => c.status === "en_cola" || c.status === "generando",
    ).length,
  };
  const done: Record<string, Done[]> = {};
  // Cuántos carruseles de tema libre hay de cada plantilla.
  const used: Partial<Record<FormatId, number>> = {};
  for (const c of carousels) {
    if (isFormat(c.spec.format)) {
      used[c.spec.format] = (used[c.spec.format] ?? 0) + 1;
      continue; // los de tema libre no cuentan como perspectiva de un proyecto
    }
    const perspective = isPerspective(c.spec.perspective)
      ? c.spec.perspective
      : "caso";
    const list = (done[c.project_slug] ??= []);
    if (!list.some((d) => d.perspective === perspective))
      list.push({ id: c.id, perspective, status: c.status });
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Carruseles"
        right={
          !setup && (
            <NewCarousel
              projects={withSite.map((p) => ({ slug: p.slug, name: p.name }))}
              ai={!aiMissing()}
              canGenerate={!dispatchMissing()}
            />
          )
        }
      >
        Carruseles completos para Instagram: cada proyecto contado desde
        distintas perspectivas, o un tema libre con una plantilla de contenido.
        La IA lee el sitio, escribe las slides y el caption y elige las fotos y
        videos; al generar salen las imágenes y los videos listos para subir.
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
                    <code>ANTHROPIC_API_KEY</code>: una clave de la API de
                    Anthropic (console.anthropic.com → API keys). Sin ella se
                    puede empezar un carrusel en blanco.
                  </li>
                )}
                {dispatchMissing() && (
                  <li>
                    <code>GITHUB_DISPATCH_TOKEN</code>: un token de GitHub de
                    tipo «fine-grained» sólo para el repo se7en-studios/studio
                    con el permiso <b>Actions: read and write</b>. Es lo que
                    dispara la tarea que dibuja el carrusel.
                  </li>
                )}
                <li>
                  Se cargan en Vercel (Settings → Environment Variables) y
                  después se vuelve a deployar.
                </li>
              </ul>
            </div>
          )}

          {withSite.length > 0 && (
            <Card title="Por proyecto" icon={<Layers size={15} />}>
              <Perspectives
                projects={withSite.map((p) => ({ slug: p.slug, name: p.name }))}
                done={done}
                ai={!aiMissing()}
                canGenerate={!dispatchMissing()}
                counts={counts}
                pilot={pilotOn()}
              />
            </Card>
          )}

          <Card title="Instagram" icon={<Camera size={15} />}>
            <InstagramPanel {...igProps} />
          </Card>

          <Card
            title="Plantillas de contenido"
            icon={<LayoutTemplate size={15} />}
          >
            <p className="px-4 pt-4 text-[13px] text-muted">
              Para los posts que no son un caso: los formatos que más se guardan
              y comparten en las cuentas de estudios de diseño y desarrollo.
              Tocá una idea para arrancar con ella, o escribí tu tema.
            </p>
            <FormatLibrary used={used} />
          </Card>

          <Card
            title="Todos los carruseles"
            icon={<GalleryHorizontal size={15} />}
            count={carousels.length}
          >
            {carousels.length === 0 ? (
              <Empty
                icon={<GalleryHorizontal size={22} />}
                title="Todavía no hay carruseles"
              >
                Empezá uno con «Nuevo carrusel»: elegís el proyecto y la IA arma
                el borrador.
              </Empty>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {carousels.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/admin/carruseles/${c.id}`}
                      className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-white/[0.03]"
                    >
                      <span
                        className="size-3 shrink-0 rounded-full"
                        style={{ background: c.spec.accent }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] text-foreground">
                          {c.title}
                        </span>
                        <span className="block truncate text-[12px] text-muted">
                          {names[c.project_slug] ?? c.project_slug} ·{" "}
                          {carouselLabel(c.spec)} · {c.spec.slides.length}{" "}
                          slides · editado{" "}
                          {dayLabel(c.updated_at).toLowerCase()}
                        </span>
                      </span>
                      <StatusDot
                        status={c.status}
                        label={STATUS_LABEL[c.status]}
                      />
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

/** Lo que necesita el panel de Instagram. Si falta la tabla, sólo el aviso. */
async function instagramProps(
  carousels: Omit<Carousel, "files">[],
  params: Record<string, string | string[] | undefined>,
): Promise<IgPanelProps> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "www.se7en.com.ar";
  const one = (v: string | string[] | undefined) =>
    (Array.isArray(v) ? v[0] : v)?.slice(0, 300);
  const base: IgPanelProps = {
    notReady: null,
    appMissing: igAppMissing(),
    account: null,
    redirectUri: `https://${host}/admin/api/instagram/callback`,
    notice: { ok: one(params.ig), error: one(params.ig_error) },
    queue: [],
    toApprove: [],
    top: [],
    groups: [],
  };
  try {
    const [account, pubs, perf] = await Promise.all([
      accountInfo(),
      listPublications(),
      performers(),
    ]);
    const byId = new Map(carousels.map((c) => [c.id, c]));
    const title = (id: string) => byId.get(id)?.title ?? id;
    const pubOf = new Map(pubs.map((p) => [`${p.carousel_id}-${p.kind}`, p]));
    return {
      ...base,
      account: account && {
        username: account.username,
        daysLeft: Math.max(
          0,
          Math.round((Date.parse(account.expiresAt) - Date.now()) / 86_400_000),
        ),
      },
      queue: pubs
        .filter((p) => p.status !== "publicado")
        .sort((a, b) =>
          (a.scheduled_for ?? "").localeCompare(b.scheduled_for ?? ""),
        )
        .map((p) => ({
          carouselId: p.carousel_id,
          title: title(p.carousel_id),
          kind: p.kind,
          status: p.status,
          date: p.scheduled_for,
          error: p.error,
        })),
      toApprove: carousels
        .filter((c) => c.status === "listo" && !pubOf.has(`${c.id}-carrusel`))
        .map((c) => ({ id: c.id, title: c.title })),
      top: perf.map((x) => ({
        carouselId: x.carouselId,
        title: x.title,
        label: x.kind === "reel" ? "Reel" : x.label,
        kind: x.kind,
        reach: x.metrics.reach ?? 0,
        saved: x.metrics.saved ?? 0,
        shares: x.metrics.shares ?? 0,
        score: x.score,
        permalink: x.permalink,
      })),
      groups: groupResults(
        perf.map((x) => ({
          key: x.kind === "reel" ? "Reels" : x.label || "Sin plantilla",
          metrics: x.metrics,
        })),
      ),
    };
  } catch (e) {
    // Instagram es opcional: si su parte de la base falla (tabla sin crear o a
    // medio crear), se avisa en su tarjeta y el resto de la página sigue andando.
    if (e instanceof PanelNotReady) return { ...base, notReady: e.message };
    console.error(
      "[carruseles] instagram:",
      e instanceof Error ? e.message : e,
    );
    return {
      ...base,
      notReady: `La parte de Instagram de la base está incompleta (${e instanceof Error ? e.message : "error"}): volvé a correr supabase/instagram.sql en Supabase.`,
    };
  }
}
