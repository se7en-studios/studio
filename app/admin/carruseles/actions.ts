"use server";

import { after } from "next/server";
import { getSession } from "@/lib/admin/auth";
import { dateLabel } from "@/lib/admin/changes";
import { cleanSpec, type CarouselSpec } from "@/lib/admin/carousel-shared";
import {
  dispatchMissing,
  dispatchRender,
  photoUploadTarget,
  removeCarousel,
  setStatus,
  toContentPost,
  updateSpec,
} from "@/lib/admin/carousels";
import { logEvent } from "@/lib/admin/panel";

const ID = /^[a-z0-9-]{1,80}$/;
const message = (e: unknown) => (e instanceof Error ? e.message : "Algo falló. Probá de nuevo.");

async function guard(id: string) {
  const me = await getSession();
  if (!me) return { error: "Sesión vencida: volvé a entrar." } as const;
  if (!ID.test(id)) return { error: "Carrusel inválido." } as const;
  return { me } as const;
}

/** Guarda el título y los textos. */
export async function saveCarousel(id: string, title: string, spec: CarouselSpec): Promise<{ error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  try {
    const clean = String(title ?? "").trim();
    if (!clean) return { error: "El carrusel necesita un nombre." };
    if (!(await updateSpec(id, clean, cleanSpec(spec)))) return { error: "Ese carrusel no existe." };
    return {};
  } catch (e) {
    return { error: message(e) };
  }
}

/** Guarda y le pide a GitHub que lo dibuje. */
export async function generateCarousel(id: string, title: string, spec: CarouselSpec): Promise<{ error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  const missing = dispatchMissing();
  if (missing) return { error: missing };
  const saved = await saveCarousel(id, title, spec);
  if (saved.error) return saved;
  try {
    await setStatus(id, "en_cola");
    await dispatchRender(id);
    after(() => logEvent({ actor: g.me.who, kind: "contenido", text: `mandó a generar el carrusel «${title}» para Instagram` }));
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
    after(() => logEvent({ actor: g.me.who, kind: "contenido", text: `borró el carrusel «${title}» de Instagram` }));
    return {};
  } catch (e) {
    return { error: message(e) };
  }
}

/** Agenda el carrusel generado en el calendario de Contenido. */
export async function sendToContent(id: string, postDate: string): Promise<{ postId?: string; error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(postDate) || Number.isNaN(Date.parse(postDate))) return { error: "Fecha inválida." };
  try {
    const { postId, title } = await toContentPost(id, postDate);
    after(() => logEvent({ actor: g.me.who, kind: "contenido", text: `agendó el carrusel «${title}» para el ${dateLabel(postDate)} en Instagram` }));
    return { postId };
  } catch (e) {
    return { error: message(e) };
  }
}

/** Dónde subir una foto para el carrusel (fondo, retrato, logo). El navegador la sube directo a Storage. */
export async function photoTarget(id: string, name: string): Promise<{ ref?: string; url?: string; error?: string }> {
  const g = await guard(id);
  if ("error" in g) return g;
  if (!/\.(jpe?g|png|webp)$/i.test(name)) return { error: "Tiene que ser una imagen JPG, PNG o WebP." };
  try {
    return await photoUploadTarget(id, name);
  } catch (e) {
    return { error: message(e) };
  }
}
