import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { panelSession } from "@/lib/admin/auth";
import type { Carousel } from "@/lib/admin/carousel-shared";
import { isStuck, dispatchMissing, getCarousel, projectMedia, signRefs, studioMedia } from "@/lib/admin/carousels";
import { STUDIO_SLUG } from "@/lib/admin/carousel-shared";
import { getProject, PanelNotReady } from "@/lib/admin/panel";
import { aiMissing } from "@/lib/admin/carousel-ai";
import { accountInfo, listPublications } from "@/lib/admin/instagram";
import { AdminGate, SetupNotice } from "../../ui";
import { Editor } from "../editor";

export const metadata: Metadata = { title: "Carrusel" };

const ID = /^[a-z0-9-]{1,80}$/;

export default async function CarruselPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await panelSession();
  if (!me) return <AdminGate />;
  const { id } = await params;
  if (!ID.test(id)) notFound();

  let carousel: Carousel | null = null;
  try {
    carousel = await getCarousel(id);
  } catch (e) {
    if (!(e instanceof PanelNotReady)) throw e;
    return <SetupNotice reason={e.message} />;
  }
  if (!carousel) notFound();

  const project = await getProject(carousel.project_slug).catch(() => null);
  // Para mostrar en el editor las fotos subidas al panel.
  const refs: string[] = [];
  JSON.stringify(carousel.spec, (_k, v) => (typeof v === "string" && v.startsWith("panel:") ? (refs.push(v), v) : v));
  // Instagram: si falta supabase/instagram.sql (o la base falla), el editor no muestra la parte de publicar.
  const ig = await Promise.all([accountInfo(), listPublications(carousel.id)])
    .then(([account, pubs]) => ({ account: account?.username ?? null, pubs }))
    .catch(() => null);
  const [photos, library, template] = await Promise.all([
    signRefs(refs).catch(() => ({})),
    carousel.project_slug === STUDIO_SLUG ? studioMedia() : projectMedia(carousel.project_slug).catch(() => []),
    // La misma plantilla que dibuja los archivos, para la vista previa en vivo (next.config la incluye en el bundle).
    readFile(join(process.cwd(), "scripts", "carrusel", "plantilla.html"), "utf8").catch(() => null),
  ]);

  const stuck = isStuck(carousel);

  return (
    <Editor
      // Que el editor arranque de cero si el carrusel cambia por fuera (otra pestaña, la tarea de GitHub).
      // Por carrusel: lo que cambia en el servidor lo toma el editor si no hay cambios sin guardar (no se remonta y no se pierde nada).
      key={carousel.id}
      carousel={carousel}
      projectName={project?.name ?? (carousel.project_slug === STUDIO_SLUG ? "Se7en" : carousel.project_slug)}
      photos={photos}
      library={library}
      template={template}
      canGenerate={!dispatchMissing()}
      stuck={stuck}
      ig={ig}
      ai={!aiMissing()}
    />
  );
}
