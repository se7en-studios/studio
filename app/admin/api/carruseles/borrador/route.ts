// Borrador de un carrusel nuevo con IA. Es un route handler y no una server
// action porque tarda (lee el sitio del proyecto): las actions de una página
// corren de a una y trabarían el resto del panel mientras tanto.
import { after } from "next/server";
import { aiMissing, draftCarousel } from "@/lib/admin/carousel-ai";
import { blankSpec } from "@/lib/admin/carousel-shared";
import { insertCarousel } from "@/lib/admin/carousels";
import { getProject, logEvent } from "@/lib/admin/panel";
import { projects as cases } from "@/data/projects";
import { withSession } from "../../guard";

export const maxDuration = 300;

const SLUG = /^[a-z0-9-]{1,64}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { slug?: string; blank?: boolean };
  return withSession(async (me) => {
    const slug = String(body.slug ?? "");
    if (!SLUG.test(slug)) throw new Error("Proyecto inválido.");
    const project = await getProject(slug);
    if (!project) throw new Error("Ese proyecto no existe.");
    if (!project.url) throw new Error("El proyecto no tiene la URL de su sitio: cargala primero.");

    const input = { slug, name: project.name, url: project.url, accent: project.accent, category: project.category };
    let title = `Caso ${project.name}`;
    let spec = blankSpec(input);
    if (!body.blank) {
      if (aiMissing()) throw new Error(`${aiMissing()} (o empezá con uno en blanco).`);
      ({ title, spec } = await draftCarousel(input));
    }
    // De fondo del objetivo, la portada del caso si la hay (después se cambia en el editor).
    const cover = cases.find((c) => c.slug === slug)?.image;
    if (cover) spec.slides = spec.slides.map((s) => (s.kind === "objetivo" && !s.image ? { ...s, image: cover } : s));

    const carousel = await insertCarousel(slug, title, spec, me.who);
    after(() => logEvent({ actor: me.who, kind: "contenido", project_slug: slug, text: `armó el carrusel «${carousel.title}» para publicar en Instagram` }));
    return { id: carousel.id };
  });
}
