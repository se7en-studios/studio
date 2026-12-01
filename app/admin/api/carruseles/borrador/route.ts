// Borrador de un carrusel nuevo con IA. Es un route handler y no una server
// action porque tarda (lee el sitio del proyecto): las actions de una página
// corren de a una y trabarían el resto del panel mientras tanto. Por eso
// también el panel puede pedir varias perspectivas a la vez (una request cada una).
import { after } from "next/server";
import { aiMissing, draftCarousel } from "@/lib/admin/carousel-ai";
import {
  blankSpec,
  isPerspective,
  perspectiveLabel,
  type PerspectiveId,
} from "@/lib/admin/carousel-shared";
import {
  dispatchMissing,
  dispatchRender,
  insertCarousel,
  projectMedia,
  setStatus,
} from "@/lib/admin/carousels";
import { getProject, logEvent } from "@/lib/admin/panel";
import { withSession } from "../../guard";

export const maxDuration = 300;

const SLUG = /^[a-z0-9-]{1,64}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    slug?: string;
    blank?: boolean;
    perspective?: string;
    generate?: boolean;
  };
  return withSession(async (me) => {
    const slug = String(body.slug ?? "");
    if (!SLUG.test(slug)) throw new Error("Proyecto inválido.");
    const perspective: PerspectiveId = isPerspective(body.perspective)
      ? body.perspective
      : "caso";
    const project = await getProject(slug);
    if (!project) throw new Error("Ese proyecto no existe.");
    if (!project.url)
      throw new Error(
        "El proyecto no tiene la URL de su sitio: cargala primero.",
      );

    const media = await projectMedia(slug).catch(() => []);
    const input = {
      slug,
      name: project.name,
      url: project.url,
      accent: project.accent,
      category: project.category,
      perspective,
      media,
    };
    let title = `${project.name} · ${perspectiveLabel(perspective)}`;
    let spec = { ...blankSpec(input), perspective };
    if (!body.blank) {
      if (aiMissing())
        throw new Error(`${aiMissing()} (o empezá con uno en blanco).`);
      ({ title, spec } = await draftCarousel(input));
    }
    // Lo que la IA dejó sin foto se completa con la mejor foto del proyecto (después se cambia en el editor).
    const cover = media.find((m) => m.type === "image")?.ref;
    if (cover)
      spec.slides = spec.slides.map((s) =>
        s.kind === "objetivo" && !s.image
          ? { ...s, image: cover }
          : s.kind === "portada" && !s.bg && body.blank
            ? { ...s, bg: cover }
            : s,
      );

    const carousel = await insertCarousel(slug, title, spec, me.who);
    after(() =>
      logEvent({
        actor: me.who,
        kind: "contenido",
        project_slug: slug,
        text: `armó el carrusel «${carousel.title}» para publicar en Instagram`,
      }),
    );

    // Sin pasar por el editor: directo a dibujar. Si no se puede, queda como borrador.
    let generating = false;
    if (body.generate && !body.blank && !dispatchMissing()) {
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
  });
}
