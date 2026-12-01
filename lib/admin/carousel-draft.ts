// Armar un carrusel nuevo de un proyecto (con IA o en blanco) y, si se pide,
// mandarlo a generar. Lo usan la ruta del panel (/admin/api/carruseles/borrador)
// y el piloto automático (/api/cron/carruseles-piloto). Sólo servidor.
import { aiMissing, draftCarousel } from "./carousel-ai";
import {
  blankSpec,
  isPerspective,
  perspectiveLabel,
  type PerspectiveId,
} from "./carousel-shared";
import {
  dispatchMissing,
  dispatchRender,
  insertCarousel,
  projectMedia,
  setStatus,
} from "./carousels";
import type { LeadOwner } from "./db";
import { getProject } from "./panel";

export type DraftRequest = {
  slug: string;
  perspective?: unknown;
  blank?: boolean;
  generate?: boolean;
  by: LeadOwner | null;
};

/** Arma el carrusel y lo guarda. Tira error con un mensaje para mostrar. */
export async function createDraft(
  r: DraftRequest,
): Promise<{ id: string; title: string; generating: boolean }> {
  const perspective: PerspectiveId = isPerspective(r.perspective)
    ? r.perspective
    : "caso";
  const project = await getProject(r.slug);
  if (!project) throw new Error("Ese proyecto no existe.");
  if (!project.url)
    throw new Error(
      "El proyecto no tiene la URL de su sitio: cargala primero.",
    );

  const media = await projectMedia(r.slug).catch(() => []);
  const input = {
    slug: r.slug,
    name: project.name,
    url: project.url,
    accent: project.accent,
    category: project.category,
    perspective,
    media,
  };
  let title = `${project.name} · ${perspectiveLabel(perspective)}`;
  let spec = { ...blankSpec(input), perspective };
  if (!r.blank) {
    if (aiMissing())
      throw new Error(`${aiMissing()} (o empezá con uno en blanco).`);
    ({ title, spec } = await draftCarousel(input));
  }
  // Lo que quedó sin foto se completa con la mejor foto del proyecto (después se cambia en el editor).
  const cover = media.find((m) => m.type === "image")?.ref;
  if (cover)
    spec.slides = spec.slides.map((s) =>
      s.kind === "objetivo" && !s.image
        ? { ...s, image: cover }
        : s.kind === "portada" && !s.bg && r.blank
          ? { ...s, bg: cover }
          : s,
    );

  const carousel = await insertCarousel(r.slug, title, spec, r.by);

  // Sin pasar por el editor: directo a dibujar. Si no se puede, queda con el error a la vista.
  let generating = false;
  if (r.generate && !r.blank && !dispatchMissing()) {
    try {
      await setStatus(carousel.id, "en_cola");
      await dispatchRender(carousel.id);
      generating = true;
    } catch (e) {
      await setStatus(
        carousel.id,
        "error",
        e instanceof Error ? e.message : "No se pudo mandar a generar.",
      ).catch(() => {});
    }
  }
  return { id: carousel.id, title: carousel.title, generating };
}

/** El piloto automático (/api/cron/carruseles-piloto) sólo corre con CARRUSELES_PILOTO=1: gasta API de Claude. */
export const pilotOn = () => /^(1|true|si|sí|on)$/i.test(process.env.CARRUSELES_PILOTO?.trim() ?? "");
