// Rehacer todo el contenido de un carrusel (slides y caption): con la IA (lee
// el sitio, tarda uno o dos minutos: por eso es un route handler y no una
// server action) o al instante con los datos de la ficha del proyecto.
import { after } from "next/server";
import { rebuildContent } from "@/lib/admin/carousel-draft";
import { logEvent } from "@/lib/admin/panel";
import { withSession } from "../../guard";

export const maxDuration = 300;

const ID = /^[a-z0-9-]{1,80}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    id?: unknown;
    mode?: unknown;
  };
  return withSession(async (me) => {
    const id = String(body.id ?? "");
    if (!ID.test(id)) throw new Error("Carrusel inválido.");
    const mode = body.mode === "ia" ? "ia" : "datos";
    const out = await rebuildContent(id, mode);
    after(() =>
      logEvent({
        actor: me.who,
        kind: "contenido",
        text: `rehizo el contenido de un carrusel ${mode === "ia" ? "con la IA" : "con los datos del proyecto"}`,
      }),
    );
    return out;
  });
}
