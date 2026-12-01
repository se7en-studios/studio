// Publicar ahora algo aprobado. Es un route handler y no una server action
// porque tarda (Instagram procesa los videos): hasta ~4 minutos por llamada. Si
// Instagram todavía está procesando, devuelve status "publicando" y el panel
// vuelve a llamar: sigue desde el contenedor guardado.
import { after } from "next/server";
import { publish } from "@/lib/admin/instagram";
import { logEvent } from "@/lib/admin/panel";
import { withSession } from "../../guard";

export const maxDuration = 300;

const ID = /^[a-z0-9-]{1,100}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: unknown };
  return withSession(async (me) => {
    const id = String(body.id ?? "");
    if (!ID.test(id)) throw new Error("Publicación inválida.");
    const pub = await publish(id, Date.now() + 240_000);
    if (pub.status === "publicado")
      after(() =>
        logEvent({
          actor: me.who,
          kind: "contenido",
          text: `publicó en Instagram ${pub.kind === "reel" ? "el reel" : "el carrusel"} ${pub.permalink ?? ""}`.trim(),
        }),
      );
    return { status: pub.status, permalink: pub.permalink };
  });
}
