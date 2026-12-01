"use client";

// Vista previa en vivo de las slides mientras se editan, sin esperar a GitHub:
// la misma plantilla que dibuja los PNG/MP4 (scripts/carrusel/plantilla.html)
// en un iframe por slide, en modo "preview" (los videos subidos andan y las
// pantallas del sitio muestran la ruta). Cada iframe sólo se recarga cuando
// cambia lo que muestra.
import { memo, useEffect, useMemo, useState } from "react";
import type { CarouselSpec } from "@/lib/admin/carousel-shared";
import { carouselLabel } from "@/lib/admin/carousel-shared";
import { cn } from "../kit";

const W = 1080;
const H = 1350;

type Resolve = (ref: string) => string | null;

/** El spec con cada foto/video como URL que el iframe pueda cargar. */
/** Los campos que llevan foto o video (el resto, títulos y rutas del sitio, no se tocan). */
const MEDIA_KEYS = new Set(["image", "media", "bg", "logo", "photo"]);

/** El spec con cada foto/video como URL que el iframe pueda cargar. */
function resolveSpec(spec: CarouselSpec, resolve: Resolve): CarouselSpec {
  const walk = (v: unknown, key = ""): unknown => {
    if (typeof v === "string") return MEDIA_KEYS.has(key) && v ? (resolve(v) ?? v) : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return { ...spec, slides: walk(spec.slides) as CarouselSpec["slides"] };
}

/** El HTML de una slide: la plantilla con los datos inyectados antes de su script. */
function slideDoc(
  template: string,
  spec: CarouselSpec,
  index: number,
  mark: string,
) {
  const data = JSON.stringify({
    spec,
    index,
    mode: "preview",
    mark,
    label: carouselLabel(spec),
  }).replace(/</g, "\\u003c");
  return template.replace(
    "<head>",
    `<head><script>window.__CARRUSEL__=${data}</script>`,
  );
}

/**
 * Espera a que se dejen de tipear cambios antes de redibujar. Arranca en null:
 * así el primer render (servidor e hidratación) no dibuja nada y no hay window.
 */
function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

const Frame = memo(function Frame({
  doc,
  width,
  title,
}: {
  doc: string;
  width: number;
  title: string;
}) {
  const scale = width / W;
  return (
    <div
      className="relative overflow-hidden rounded-md bg-[#0a0a0a]"
      style={{ width, height: H * scale }}
    >
      <iframe
        title={title}
        srcDoc={doc}
        sandbox="allow-scripts"
        loading="lazy"
        tabIndex={-1}
        className="pointer-events-none absolute top-0 left-0 origin-top-left border-0"
        style={{ width: W, height: H, transform: `scale(${scale})` }}
      />
    </div>
  );
});

/**
 * Lo que la plantilla tuvo que achicar de más en cada slide (títulos o
 * contenido que no entran). Cada iframe lo manda al terminar de dibujar.
 */
export function usePreviewAvisos(count: number): Record<number, string[]> {
  const [avisos, setAvisos] = useState<Record<number, string[]>>({});
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: unknown; index?: unknown; avisos?: unknown };
      if (d?.type !== "carrusel-avisos" || typeof d.index !== "number" || !Array.isArray(d.avisos)) return;
      const list = d.avisos.filter((a): a is string => typeof a === "string").slice(0, 5);
      setAvisos((prev) => ({ ...prev, [d.index as number]: list }));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  // Las de slides que ya no existen (se borraron) no cuentan.
  return Object.fromEntries(Object.entries(avisos).filter(([i]) => Number(i) < count));
}

export function useSlideDocs(
  template: string | null,
  spec: CarouselSpec,
  resolve: Resolve,
) {
  const debounced = useDebounced(spec, 500);
  return useMemo(() => {
    if (!template || !debounced) return [];
    const mark = `${window.location.origin}/logo-simbolo.png`;
    const ready = resolveSpec(debounced, resolve);
    return ready.slides.map((_, i) => slideDoc(template, ready, i, mark));
    // resolve cambia de identidad en cada render; las URLs que da sólo cambian al subir una foto, y eso cambia el spec.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [template, debounced]);
}

/** Todas las slides en miniatura; click elige cuál editar. */
export function PreviewStrip({
  docs,
  current,
  onPick,
}: {
  docs: string[];
  current: number | null;
  onPick: (i: number) => void;
}) {
  if (!docs.length) return null;
  return (
    <div
      className="flex gap-2.5 overflow-x-auto pb-2"
      role="list"
      aria-label="Vista previa de las slides"
    >
      {docs.map((doc, i) => (
        <button
          key={i}
          role="listitem"
          type="button"
          onClick={() => onPick(i)}
          aria-label={`Editar la slide ${i + 1}`}
          className={cn(
            "shrink-0 rounded-lg p-0.5 transition-colors",
            current === i ? "bg-accent" : "bg-transparent hover:bg-white/10",
          )}
        >
          <Frame doc={doc} width={132} title={`Slide ${i + 1}`} />
          <span className="mt-1 block text-center font-mono text-[10.5px] text-muted">
            {String(i + 1).padStart(2, "0")}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Una slide grande (la que se está editando). */
export function PreviewLarge({
  doc,
  index,
}: {
  doc: string | undefined;
  index: number;
}) {
  if (!doc) return null;
  return (
    <Frame
      doc={doc}
      width={400}
      title={`Vista previa de la slide ${index + 1}`}
    />
  );
}
