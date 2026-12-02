"use server";

import { after } from "next/server";
import { getSession } from "@/lib/admin/auth";
import { dateLabel } from "@/lib/admin/changes";
import { cleanSpec, type CarouselSpec } from "@/lib/admin/carousel-shared";
import {
  dispatchMissing,
  dispatchRender,
  failedIds,
  scheduleAllReady,
  photoUploadTarget,
  removeCarousel,
  setStatus,
  toContentPost,
  updateSpec,
} from "@/lib/admin/carousels";
import { logEvent } from "@/lib/admin/panel";
import { approve, cancel, disconnect } from "@/lib/admin/instagram";
import { setIgCollab } from "@/lib/admin/carousels";
import { todayAR, hourAR, validScheduleDate, type IgPublication, type PubKind } from "@/lib/admin/instagram-shared";

const ID = /^[a-z0-9-]{1,80}$/;
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Algo falló. Probá de nuevo.";

async function guard(id: string) {
  const me = await getSession();
  if (!me) return { error: "Sesión vencida: volvé a entrar." } as const;
  if (!ID.test(id)) return { error: "Carrusel inválido." } as const;
  return { me } as const;
}

/** Guarda el título y los textos. */
export async function saveCarousel(
  id: string,
  title: string,
  spec: CarouselSpec,
): Promise<{ error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  try {
    const clean = String(title ?? "").trim();
    if (!clean) return { error: "El carrusel necesita un nombre." };
    if (!(await updateSpec(id, clean, cleanSpec(spec))))
      return { error: "Ese carrusel no existe." };
    return {};
  } catch (e) {
    return { error: message(e) };
  }
}

/** Guarda y le pide a GitHub que lo dibuje. */
export async function generateCarousel(
  id: string,
  title: string,
  spec: CarouselSpec,
): Promise<{ error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  const missing = dispatchMissing();
  if (missing) return { error: missing };
  const saved = await saveCarousel(id, title, spec);
  if (saved.error) return saved;
  try {
    await setStatus(id, "en_cola");
    await dispatchRender(id);
    after(() =>
      logEvent({
        actor: g.me.who,
        kind: "contenido",
        text: `mandó a generar el carrusel «${title}» para Instagram`,
      }),
    );
    return {};
  } catch (e) {
    await setStatus(id, "error", message(e)).catch(() => {});
    return { error: message(e) };
  }
}

export async function deleteCarousel(id: string): Promise<{ error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  try {
    const title = await removeCarousel(id);
    if (title === null) return { error: "Ese carrusel no existe." };
    after(() =>
      logEvent({
        actor: g.me.who,
        kind: "contenido",
        text: `borró el carrusel «${title}» de Instagram`,
      }),
    );
    return {};
  } catch (e) {
    return { error: message(e) };
  }
}

/** Agenda el carrusel generado en el calendario de Contenido. */
export async function sendToContent(
  id: string,
  postDate: string,
): Promise<{ postId?: string; error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(postDate) ||
    Number.isNaN(Date.parse(postDate))
  )
    return { error: "Fecha inválida." };
  try {
    const { postId, title } = await toContentPost(id, postDate);
    after(() =>
      logEvent({
        actor: g.me.who,
        kind: "contenido",
        text: `agendó el carrusel «${title}» para el ${dateLabel(postDate)} en Instagram`,
      }),
    );
    return { postId };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Dónde subir una foto para el carrusel (fondo, retrato, logo). El navegador la sube directo a Storage. */
export async function photoTarget(
  id: string,
  name: string,
): Promise<{ ref?: string; url?: string; error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  if (!/\.(jpe?g|png|webp|mp4|mov|webm|m4v)$/i.test(name))
    return {
      error:
        "Tiene que ser una imagen (JPG, PNG, WebP) o un video (MP4, MOV, WebM).",
    };
  try {
    return await photoUploadTarget(id, name);
  } catch (e) {
    return { error: message(e) };
  }
}

/** Agenda en Contenido todos los carruseles listos sin agendar, uno cada `every` días desde `start`. */
export async function scheduleReady(
  start: string,
  every: number,
): Promise<{ count?: number; last?: string; error?: string }> {
  const me = await getSession();
  if (!me) return { error: "Sesión vencida: volvé a entrar." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || Number.isNaN(Date.parse(start)))
    return { error: "Fecha inválida." };
  try {
    const done = await scheduleAllReady(start, Number(every) || 1);
    if (done.length)
      after(() =>
        logEvent({
          actor: me.who,
          kind: "contenido",
          text: `agendó ${done.length} carrusel${done.length > 1 ? "es" : ""} en Instagram, del ${dateLabel(done[0].date)} al ${dateLabel(done[done.length - 1].date)}`,
        }),
      );
    return { count: done.length, last: done.at(-1)?.date };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Vuelve a mandar a generar todos los carruseles cuya última generación falló. */
export async function retryFailed(): Promise<{
  count?: number;
  error?: string;
}> {
  const me = await getSession();
  if (!me) return { error: "Sesión vencida: volvé a entrar." };
  const missing = dispatchMissing();
  if (missing) return { error: missing };
  try {
    const ids = await failedIds();
    for (const id of ids) {
      await setStatus(id, "en_cola");
      try {
        await dispatchRender(id);
      } catch (e) {
        await setStatus(id, "error", message(e)).catch(() => {});
        throw e;
      }
    }
    return { count: ids.length };
  } catch (e) {
    return { error: message(e) };
  }
}

// --- Instagram -----------------------------------------------------------------------

/**
 * Aprobar para Instagram: con fecha, sale ese día a las 18 h (la tarea diaria);
 * sin fecha, queda listo y el editor lo publica enseguida (/admin/api/instagram/publicar).
 */
export async function approveForInstagram(id: string, kind: PubKind, date: string | null): Promise<{ pub?: IgPublication; error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  if (kind !== "carrusel" && kind !== "reel") return { error: "Tipo inválido." };
  if (date !== null && !validScheduleDate(date, todayAR())) return { error: "Elegí una fecha de hoy en adelante." };
  if (date === todayAR() && hourAR() >= 18) return { error: "Ya pasaron las 18 h y la tarea de hoy corrió: elegí mañana." };
  try {
    const pub = await approve(id, kind, date, g.me.who);
    const what = kind === "reel" ? "el reel" : "el carrusel";
    after(() => logEvent({ actor: g.me.who, kind: "contenido", text: date ? `aprobó ${what} para Instagram: sale el ${dateLabel(date)}` : `aprobó ${what} para publicar ya en Instagram` }));
    return { pub };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Saca de la cola de Instagram algo que todavía no salió. */
export async function cancelInstagram(pubId: string): Promise<{ error?: string }> {
  const me = await getSession();
  if (!me) return { error: "Sesión vencida: volvé a entrar." };
  if (!/^[a-z0-9-]{1,100}$/.test(pubId)) return { error: "Publicación inválida." };
  try {
    await cancel(pubId);
    return {};
  } catch (e) {
    return { error: message(e) };
  }
}

/** Desconecta la cuenta de Instagram (borra el token del panel). */
export async function disconnectInstagram(): Promise<{ error?: string }> {
  const me = await getSession();
  if (!me) return { error: "Sesión vencida: volvé a entrar." };
  try {
    await disconnect();
    after(() => logEvent({ actor: me.who, kind: "contenido", text: "desconectó la cuenta de Instagram del panel" }));
    return {};
  } catch (e) {
    return { error: message(e) };
  }
}

/** Con quién se publica en colaboración en Instagram (hasta 3 cuentas). No pide volver a generar. */
export async function setInstagramCollab(id: string, handles: string): Promise<{ handles?: string[]; error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  try {
    return { handles: await setIgCollab(id, handles) };
  } catch (e) {
    return { error: message(e) };
  }
}
