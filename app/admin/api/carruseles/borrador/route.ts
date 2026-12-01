// Borrador de un carrusel nuevo con IA. Es un route handler y no una server
// action porque tarda (lee el sitio del proyecto): las actions de una página
// corren de a una y trabarían el resto del panel mientras tanto. Por eso
// también el panel puede pedir varias perspectivas a la vez (una request cada una).
import { after } from "next/server";
import { createDraft } from "@/lib/admin/carousel-draft";
import { logEvent } from "@/lib/admin/panel";
import { withSession } from "../../guard";

export const maxDuration = 300;

const SLUG = /^[a-z0-9-]{1,64}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { slug?: string; blank?: boolean; perspective?: string; generate?: boolean; format?: string; topic?: string };
  return withSession(async (me) => {
    const slug = String(body.slug ?? "");
    // En un tema libre el proyecto es opcional (sin proyecto: contenido general del estudio).
    if (slug ? !SLUG.test(slug) : !body.format) throw new Error("Proyecto inválido.");
    const out = await createDraft({
      slug: slug || undefined,
      format: body.format,
      topic: body.topic,
      perspective: body.perspective,
      blank: Boolean(body.blank),
      generate: Boolean(body.generate),
      by: me.who,
    });
    after(() =>
      logEvent({
        actor: me.who,
        kind: "contenido",
        project_slug: slug,
        text: `armó el carrusel «${out.title}» para publicar en Instagram`,
      }),
    );
    return out;
  });
}
