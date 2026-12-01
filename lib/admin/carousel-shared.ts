// Carruseles de Instagram de los casos del estudio: el formato de las slides y
// su validación. Seguro para importar desde el cliente, desde el servidor y desde
// el script que los dibuja (scripts/carrusel.mjs).
//
// Un carrusel es una lista de slides de tipos fijos (portada, objetivo, función…).
// Los textos los propone la IA y se editan en /admin/carruseles; el diseño lo pone
// la plantilla (scripts/carrusel/plantilla.html), igual para todos los proyectos,
// con el color de acento de cada uno.

export const STATUSES = ["borrador", "en_cola", "generando", "listo", "error"] as const;
export type CarouselStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<CarouselStatus, string> = {
  borrador: "Borrador",
  en_cola: "En cola",
  generando: "Generando",
  listo: "Listo",
  error: "Con error",
};

/** Una página del sitio del proyecto que se muestra adentro de un teléfono o de un navegador. */
export type PageRef = {
  /** Ruta dentro del sitio del proyecto: "/", "/servicios"… */
  path: string;
  device: "phone" | "browser";
  /**
   * Un texto que se ve en esa página («Calculadora orientativa»): el video
   * arranca ahí en vez de arriba de todo. Vacío: arranca arriba.
   */
  anchor: string;
};

/**
 * Una imagen: una ruta pública del sitio del estudio ("/projects/x.jpg"), una
 * URL https o un archivo subido al bucket del panel ("panel:carruseles/…").
 * El panel la resuelve a una URL antes de dársela al script.
 */
export type ImageRef = string;

export type Item = { title: string; text: string };

/** Lo que va al costado del dispositivo en una slide de función. */
export type Side =
  | { type: "chips"; items: string[] }
  | { type: "pasos"; items: Item[] }
  | { type: "cifra"; value: string; label: string; rows: { label: string; value: string; weight: number }[] };

type Base = {
  /** Etiqueta chica arriba del título («01 · Cartera privada»). */
  eyebrow: string;
  title: string;
  /** Tramo del título que va en el color de acento (tiene que estar dentro de `title`). */
  highlight: string;
  lead: string;
};

export type Slide =
  | ({ kind: "portada"; page: PageRef } & Base)
  | ({ kind: "objetivo"; image: ImageRef | null } & Base)
  | ({ kind: "funcion"; page: PageRef; side: Side } & Base)
  | ({ kind: "identidad"; colors: { name: string; hex: string }[]; font: string; logo: ImageRef | null } & Base)
  | ({ kind: "pasos"; items: Item[] } & Base)
  | ({ kind: "cifras"; stats: { value: string; label: string }[] } & Base)
  | ({ kind: "cambios"; person: { name: string; role: string; photo: ImageRef | null }; items: Item[] } & Base)
  | ({ kind: "resumen"; items: Item[] } & Base)
  | ({ kind: "cta" } & Base);

export type SlideKind = Slide["kind"];

export const KIND_LABEL: Record<SlideKind, string> = {
  portada: "Portada (video)",
  objetivo: "Objetivo",
  funcion: "Función (video)",
  identidad: "Identidad",
  pasos: "Pasos",
  cifras: "Cifras",
  cambios: "Lo que cambió",
  resumen: "Resumen",
  cta: "Cierre",
};

/** Las slides que salen en video: un dispositivo con el sitio haciendo scroll. */
export const isVideo = (s: Slide) => s.kind === "portada" || s.kind === "funcion";

export type CarouselSpec = {
  /** Nombre corto del cliente para la etiqueta de arriba («Caso Altum»). */
  client: string;
  /** Color de acento (hex) del proyecto. */
  accent: string;
  /** URL del sitio del proyecto (las rutas de PageRef se resuelven contra esta). */
  url: string;
  slides: Slide[];
  caption: string;
};

export type CarouselFile = { name: string; size: number; mime: string; url: string | null };

export type Carousel = {
  id: string;
  project_slug: string;
  title: string;
  status: CarouselStatus;
  spec: CarouselSpec;
  files: CarouselFile[];
  error: string | null;
  created_at: string;
  updated_at: string;
  generated_at: string | null;
  content_post_id: string | null;
};

export const MAX_SLIDES = 15;
const MAX_TEXT = 400;
const MAX_TITLE = 120;
const HEX = /^#[0-9a-f]{6}$/i;

const str = (v: unknown, max = MAX_TEXT) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function hex(v: unknown, fallback: string) {
  const s = String(v ?? "").trim();
  return HEX.test(s) ? s.toLowerCase() : fallback;
}

/** Una ruta del sitio: siempre empieza con "/", sin dominio ni espacios. */
export function cleanPath(v: unknown): string {
  let p = String(v ?? "/").trim();
  try {
    if (/^https?:\/\//i.test(p)) {
      const u = new URL(p);
      p = u.pathname + u.search;
    }
  } catch {
    p = "/";
  }
  p = p.replace(/\s+/g, "");
  if (!p.startsWith("/")) p = `/${p}`;
  return p.slice(0, 200);
}

/** Una imagen válida o null: ruta pública, https o archivo del panel. */
export function cleanImage(v: unknown): ImageRef | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (/^\/[\w./-]+$/.test(s) && !s.includes("..")) return s.slice(0, 300);
  if (/^https:\/\/[^\s"'<>]+$/.test(s)) return s.slice(0, 600);
  if (/^panel:carruseles\/[\w./-]+$/.test(s) && !s.includes("..")) return s.slice(0, 300);
  return null;
}

function cleanItems(v: unknown, min: number, max: number, what: string): Item[] {
  const items = arr(v)
    .map((i) => ({ title: str(obj(i).title, MAX_TITLE), text: str(obj(i).text) }))
    .filter((i) => i.title)
    .slice(0, max);
  if (items.length < min) throw new Error(`${what}: hacen falta al menos ${min}.`);
  return items;
}

function cleanPage(v: unknown): PageRef {
  const o = obj(v);
  return { path: cleanPath(o.path), device: o.device === "browser" ? "browser" : "phone", anchor: str(o.anchor, 80) };
}

function cleanSide(v: unknown): Side {
  const o = obj(v);
  if (o.type === "pasos") return { type: "pasos", items: cleanItems(o.items, 2, 4, "Pasos al costado") };
  if (o.type === "cifra") {
    const rows = arr(o.rows)
      .map((r) => {
        const w = Number(obj(r).weight);
        return { label: str(obj(r).label, 60), value: str(obj(r).value, 40), weight: Number.isFinite(w) && w > 0 ? Math.min(w, 1e9) : 1 };
      })
      .filter((r) => r.label)
      .slice(0, 5);
    return { type: "cifra", value: str(o.value, 16), label: str(o.label, 80), rows };
  }
  const items = arr(o.items).map((c) => str(c, 40)).filter(Boolean).slice(0, 4);
  return { type: "chips", items };
}

function cleanBase(o: Record<string, unknown>, n: number): Base {
  const title = str(o.title, MAX_TITLE);
  if (!title) throw new Error(`La slide ${n} necesita un título.`);
  const highlight = str(o.highlight, MAX_TITLE);
  return {
    eyebrow: str(o.eyebrow, 60),
    title,
    // Si el resaltado no está dentro del título, no se resalta nada (no se inventa).
    highlight: highlight && title.includes(highlight) ? highlight : "",
    lead: str(o.lead),
  };
}

/** Valida y recorta una slide. Tira error con un mensaje para mostrar. */
export function cleanSlide(input: unknown, n: number): Slide {
  const o = obj(input);
  const base = cleanBase(o, n);
  switch (o.kind) {
    case "portada":
      return { kind: "portada", page: cleanPage(o.page), ...base };
    case "objetivo":
      return { kind: "objetivo", image: cleanImage(o.image), ...base };
    case "funcion":
      return { kind: "funcion", page: cleanPage(o.page), side: cleanSide(o.side), ...base };
    case "identidad": {
      const colors = arr(o.colors)
        .map((c) => ({ name: str(obj(c).name, 30), hex: hex(obj(c).hex, "") }))
        .filter((c) => c.name && c.hex)
        .slice(0, 4);
      if (colors.length < 2) throw new Error(`La slide ${n} (identidad) necesita al menos 2 colores con su hex.`);
      return { kind: "identidad", colors, font: str(o.font, 60), logo: cleanImage(o.logo), ...base };
    }
    case "pasos":
      return { kind: "pasos", items: cleanItems(o.items, 3, 6, `La slide ${n} (pasos)`), ...base };
    case "cifras": {
      const stats = arr(o.stats)
        .map((s) => ({ value: str(obj(s).value, 12), label: str(obj(s).label, 90) }))
        .filter((s) => s.value && s.label)
        .slice(0, 4);
      if (stats.length < 2) throw new Error(`La slide ${n} (cifras) necesita al menos 2 cifras.`);
      return { kind: "cifras", stats, ...base };
    }
    case "cambios": {
      const p = obj(o.person);
      return {
        kind: "cambios",
        person: { name: str(p.name, 60), role: str(p.role, 80), photo: cleanImage(p.photo) },
        items: cleanItems(o.items, 2, 4, `La slide ${n} (lo que cambió)`),
        ...base,
      };
    }
    case "resumen":
      return { kind: "resumen", items: cleanItems(o.items, 3, 6, `La slide ${n} (resumen)`), ...base };
    case "cta":
      return { kind: "cta", ...base };
    default:
      throw new Error(`La slide ${n} tiene un tipo desconocido.`);
  }
}

/** Valida y recorta un carrusel entero. Tira error con un mensaje para mostrar. */
export function cleanSpec(input: unknown): CarouselSpec {
  const o = obj(input);
  const raw = arr(o.slides);
  if (raw.length < 3) throw new Error("El carrusel necesita al menos 3 slides.");
  if (raw.length > MAX_SLIDES) throw new Error(`Un carrusel tiene como máximo ${MAX_SLIDES} slides.`);
  const url = String(o.url ?? "").trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error("Falta la URL del sitio del proyecto.");
  return {
    client: str(o.client, 40) || "Caso",
    accent: hex(o.accent, "#c9a36a"),
    url: url.replace(/\/+$/, ""),
    slides: raw.map((s, i) => cleanSlide(s, i + 1)),
    caption: String(o.caption ?? "").trim().slice(0, 2200),
  };
}

/** Nombre de archivo de cada slide: 01.mp4, 02.png… (en el orden del carrusel). */
export function slideFileName(s: Slide, i: number) {
  return `${String(i + 1).padStart(2, "0")}.${isVideo(s) ? "mp4" : "png"}`;
}

/** Un carrusel nuevo y vacío para un proyecto, con la estructura del caso Altum. */
export function blankSpec(p: { name: string; url: string; accent: string }): CarouselSpec {
  const t = (title: string, highlight = "", lead = "", eyebrow = "") => ({ eyebrow, title, highlight, lead });
  return {
    client: p.name,
    accent: hex(p.accent, "#c9a36a"),
    url: p.url.replace(/\/+$/, ""),
    caption: "",
    slides: [
      { kind: "portada", page: { path: "/", device: "phone", anchor: "" }, ...t(`Cómo hicimos la web de ${p.name}.`, `${p.name}.`, "", "Caso real") },
      { kind: "objetivo", image: null, ...t("El objetivo.", "objetivo.") },
      { kind: "funcion", page: { path: "/", device: "browser", anchor: "" }, side: { type: "chips", items: [] }, ...t("Una función.", "función.", "", "01 · Función") },
      { kind: "pasos", items: [{ title: "Paso", text: "" }, { title: "Paso", text: "" }, { title: "Paso", text: "" }], ...t("Cómo funciona.", "funciona.", "", "02 · Proceso") },
      { kind: "resumen", items: [{ title: "Identidad", text: "" }, { title: "Diseño", text: "" }, { title: "Desarrollo", text: "" }], ...t("Qué hicimos, de punta a punta.", "de punta a punta.") },
      { kind: "cta", ...t("¿Tu negocio necesita algo así?", "algo así?") },
    ],
  };
}
