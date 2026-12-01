// Armar un carrusel nuevo (con IA o en blanco) y, si se pide, mandarlo a
// generar. Dos tipos: la historia de un proyecto desde una perspectiva, o un
// tema libre con una plantilla de contenido (ilustrado con un proyecto o como
// contenido general del estudio). Lo usan la ruta del panel
// (/admin/api/carruseles/borrador) y el piloto (/api/cron/carruseles-piloto).
// Sólo servidor.
import { SITE } from "@/data/site";
import { aiMissing, draftCarousel } from "./carousel-ai";
import {
  STUDIO_SLUG,
  blankSpec,
  formatLabel,
  isFormat,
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
  studioMedia,
} from "./carousels";
import type { LeadOwner } from "./db";
import { getProject } from "./panel";

export type DraftRequest = {
  /** El proyecto. En un tema libre es opcional: sin proyecto es contenido general del estudio. */
  slug?: string;
  perspective?: unknown;
  /** Tema libre: la plantilla (FORMATS) y el tema escrito. */
  format?: unknown;
  topic?: unknown;
  blank?: boolean;
  generate?: boolean;
  by: LeadOwner | null;
};

/** Se7en como «proyecto» de los carruseles de tema libre sin proyecto. */
const STUDIO = {
  name: "Se7en",
  url: SITE.url,
  accent: "#ff4d2e",
  category: "Estudio de diseño y desarrollo web",
};

/** Arma el carrusel y lo guarda. Tira error con un mensaje para mostrar. */
export async function createDraft(
  r: DraftRequest,
): Promise<{ id: string; title: string; generating: boolean }> {
  const format = isFormat(r.format) ? r.format : null;
  const topic = String(r.topic ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
  if (format && !topic) throw new Error("Escribí el tema del carrusel.");
  const perspective: PerspectiveId = isPerspective(r.perspective)
    ? r.perspective
    : "caso";

  const studio = Boolean(format) && (!r.slug || r.slug === STUDIO_SLUG);
  let slug = STUDIO_SLUG;
  let info = STUDIO;
  if (!studio) {
    const project = r.slug ? await getProject(r.slug) : null;
    if (!project) throw new Error("Ese proyecto no existe.");
    if (!project.url)
      throw new Error(
        "El proyecto no tiene la URL de su sitio: cargala primero.",
      );
    slug = project.slug;
    info = {
      name: project.name,
      url: project.url,
      accent: project.accent,
      category: project.category,
    };
  }

  const media = studio
    ? studioMedia()
    : await projectMedia(slug).catch(() => []);
  const input = { slug, ...info, perspective, media, format, topic, studio };
  let title = format
    ? `${formatLabel(format)} · ${topic}`
    : `${info.name} · ${perspectiveLabel(perspective)}`;
  let spec = { ...blankSpec(input), perspective, format, topic };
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

  const carousel = await insertCarousel(slug, title, spec, r.by);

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
export const pilotOn = () =>
  /^(1|true|si|sí|on)$/i.test(process.env.CARRUSELES_PILOTO?.trim() ?? "");
