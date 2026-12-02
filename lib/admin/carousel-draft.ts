// Armar el contenido de un carrusel y, si se pide, mandarlo a generar. Dos tipos:
// la historia de un proyecto desde una perspectiva, o un tema libre con una
// plantilla de contenido (ilustrado con un proyecto o como contenido general
// del estudio). Lo usan la ruta del panel (/admin/api/carruseles/borrador), la
// de rehacer (/admin/api/carruseles/rehacer) y el piloto. Sólo servidor.
//
// Los de un proyecto nunca salen vacíos: con IA, la IA lee el sitio y escribe;
// sin IA (o si falla), se arman con los datos de la ficha del proyecto
// (carousel-auto.ts). Los temas libres sí necesitan la IA: no hay de dónde
// sacar el contenido.
import { SITE } from "@/data/site";
import { projects as cases } from "@/data/projects";
import { autoSpec } from "./carousel-auto";
import { aiMissing, draftCarousel } from "./carousel-ai";
import {
  STUDIO_SLUG,
  blankSpec,
  formatLabel,
  isFormat,
  isLinkedinAuthor,
  linkedinAuthor,
  isPerspective,
  perspectiveLabel,
  type CarouselSpec,
  type PerspectiveId,
} from "./carousel-shared";
import {
  dispatchMissing,
  dispatchRender,
  getCarousel,
  insertCarousel,
  projectMedia,
  setStatus,
  studioMedia,
  updateSpec,
} from "./carousels";
import type { LeadOwner } from "./db";
import { performersBrief } from "./instagram";
import { getProject } from "./panel";

export type DraftRequest = {
  /** El proyecto. En un tema libre es opcional: sin proyecto es contenido general del estudio. */
  slug?: string;
  perspective?: unknown;
  /** Tema libre: la plantilla (FORMATS) y el tema escrito. */
  format?: unknown;
  topic?: unknown;
  /** Quién publica en LinkedIn (el post va en su voz). Por defecto, Franco. */
  linkedinBy?: unknown;
  /** Sin IA: los de un proyecto se arman con su ficha; los de tema libre, en blanco. */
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
  tagline: null as string | null,
};

/**
 * El contenido de un carrusel, sin guardarlo. `notice` explica si no salió como
 * se pidió (por ejemplo: la IA falló y se armó con los datos del proyecto).
 */
async function buildSpec(r: DraftRequest): Promise<{
  slug: string;
  title: string;
  spec: CarouselSpec;
  complete: boolean;
  notice: string | null;
}> {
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
      tagline: project.tagline,
    };
  }
  const media = studio
    ? studioMedia()
    : await projectMedia(slug).catch(() => []);
  // Quién publica en LinkedIn: el post va en su voz (por defecto, Franco).
  const linkedinBy = isLinkedinAuthor(r.linkedinBy) ? r.linkedinBy : "franco";

  // Sin IA: el de un proyecto con su ficha (completo); el de tema libre, en blanco.
  const offline = () =>
    format
      ? {
          title: `${formatLabel(format)} · ${topic}`,
          spec: { ...blankSpec(info), perspective, format, topic, linkedinBy },
          complete: false,
        }
      : {
          title: `${info.name} · ${perspectiveLabel(perspective)}`,
          spec: autoSpec(
            {
              ...info,
              project: cases.find((c) => c.slug === slug),
              media,
              linkedinBy,
              partner: linkedinAuthor(linkedinBy).partner.short,
            },
            perspective,
          ),
          complete: true,
        };

  if (r.blank) return { slug, ...offline(), notice: null };
  const missing = aiMissing();
  if (missing) {
    if (format) throw new Error(`Los temas libres necesitan la IA: ${missing}`);
    return {
      slug,
      ...offline(),
      notice: `${missing} Se armó con los datos del proyecto, sin IA.`,
    };
  }
  try {
    // Lo que mejor funcionó en Instagram (si la cuenta está conectada y hay métricas).
    const learnings = await performersBrief().catch(() => "");
    const { title, spec } = await draftCarousel({
      slug,
      ...info,
      perspective,
      media,
      format,
      topic,
      studio,
      learnings,
      linkedinBy,
    });
    // Lo que la IA dejó sin foto, con la mejor foto del proyecto.
    const cover = media.find((m) => m.type === "image")?.ref;
    if (cover)
      spec.slides = spec.slides.map((s) =>
        s.kind === "objetivo" && !s.image ? { ...s, image: cover } : s,
      );
    return { slug, title, spec, complete: true, notice: null };
  } catch (e) {
    if (format) throw e;
    const why = e instanceof Error ? e.message : "La IA falló.";
    return {
      slug,
      ...offline(),
      notice: `${why} Se armó con los datos del proyecto, sin IA.`,
    };
  }
}

/** Arma el carrusel y lo guarda (y lo manda a generar si se pidió y está completo). Tira error con un mensaje para mostrar. */
export async function createDraft(r: DraftRequest): Promise<{
  id: string;
  title: string;
  generating: boolean;
  notice: string | null;
}> {
  const { slug, title, spec, complete, notice } = await buildSpec(r);
  const carousel = await insertCarousel(slug, title, spec, r.by);

  // Sin pasar por el editor: directo a dibujar. Si no se puede, queda con el error a la vista.
  let generating = false;
  if (r.generate && complete && !dispatchMissing()) {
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
  return { id: carousel.id, title: carousel.title, generating, notice };
}

/**
 * Rehace todo el contenido de un carrusel que ya existe (slides y caption), con
 * la IA o con los datos del proyecto, manteniendo su proyecto, perspectiva o
 * tema. Reemplaza lo que había: el editor pide confirmación antes.
 */
export async function rebuildContent(
  id: string,
  mode: "ia" | "datos",
): Promise<{ notice: string | null }> {
  const c = await getCarousel(id);
  if (!c) throw new Error("Ese carrusel no existe.");
  if (mode === "datos" && c.spec.format)
    throw new Error(
      "Los temas libres se rehacen con la IA: no hay datos de dónde sacar el contenido.",
    );
  const { spec, notice } = await buildSpec({
    slug: c.project_slug,
    perspective: c.spec.perspective,
    format: c.spec.format,
    topic: c.spec.topic,
    linkedinBy: c.spec.linkedinBy,
    blank: mode === "datos",
    by: null,
  });
  // Se conserva el color que eligió quien edita (la colaboración la conserva updateSpec).
  await updateSpec(id, c.title, { ...spec, accent: c.spec.accent });
  return { notice };
}

/** El piloto automático (/api/cron/carruseles-piloto) sólo corre con CARRUSELES_PILOTO=1: gasta API de Claude. */
export const pilotOn = () =>
  /^(1|true|si|sí|on)$/i.test(process.env.CARRUSELES_PILOTO?.trim() ?? "");
