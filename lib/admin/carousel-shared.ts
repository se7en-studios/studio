// Carruseles de Instagram de los casos del estudio: el formato de las slides y
// su validación. Seguro para importar desde el cliente, desde el servidor y desde
// el script que los dibuja (scripts/carrusel.mjs).
//
// Un carrusel es una lista de slides de tipos fijos (portada, objetivo, función…).
// Los textos los propone la IA y se editan en /admin/carruseles; el diseño lo pone
// la plantilla (scripts/carrusel/plantilla.html), igual para todos los proyectos,
// con el color de acento de cada uno.

export const STATUSES = [
  "borrador",
  "en_cola",
  "generando",
  "listo",
  "error",
] as const;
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
/** Como ImageRef, pero también puede ser un video (.mp4, .webm, .mov). */
export type MediaRef = string;

/** Una foto o video del proyecto que se puede poner en una slide (lo que ve la IA y el editor). */
export type MediaOption = {
  ref: MediaRef;
  type: "image" | "video";
  label: string;
  /** Para la miniatura del editor (firmada si es del panel). */
  url: string | null;
};

/** Un video por la extensión (las URLs firmadas traen ?token… al final). */
export const isVideoRef = (v: string | null | undefined) =>
  Boolean(
    v &&
    (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(v) || /^live:[a-z]+-video\b/.test(v)),
  );

/**
 * Una captura «en vivo» del sitio: no es un archivo guardado sino una que
 * scripts/carrusel.mjs saca del sitio real al generar, así nunca muestra una
 * versión vieja. «live:phone», «live:browser» (foto de la primera pantalla) o
 * «live:phone-video», «live:browser-video» (el sitio haciendo scroll), del
 * sitio del carrusel o, con «|https://…», de otro (los de tema libre muestran
 * varios proyectos).
 */
export const LIVE_RE =
  /^live:(phone|browser)(-video)?(?:\|(https:\/\/[^\s"'<>|]+))?$/;
export const isLiveRef = (v: string | null | undefined) =>
  Boolean(v && LIVE_RE.test(v));
export function liveRef(
  device: "phone" | "browser",
  video = false,
  url?: string,
): MediaRef {
  return `live:${device}${video ? "-video" : ""}${url ? `|${url}` : ""}`;
}
/** Los campos de una slide que llevan foto o video. */
const MEDIA_FIELDS = new Set(["image", "media", "bg", "logo", "photo"]);

/**
 * Cambia en las slides cada foto o video guardado de un sitio por su versión
 * en vivo (`stale`: ruta guardada → live:…), para que los carruseles armados
 * antes de las capturas en vivo tampoco muestren versiones viejas. Lo demás
 * (galería, archivos subidos) queda igual.
 */
export function freshenMedia<T extends { slides: Slide[] }>(
  spec: T,
  stale: Map<string, string>,
): T {
  const walk = (v: unknown, key = ""): unknown => {
    if (typeof v === "string")
      return MEDIA_FIELDS.has(key) ? (stale.get(v) ?? v) : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, walk(x, k)]),
      );
    return v;
  };
  return { ...spec, slides: walk(spec.slides) as Slide[] };
}

export function parseLive(
  v: string,
): { device: "phone" | "browser"; video: boolean; url: string | null } | null {
  const m = LIVE_RE.exec(v);
  return m
    ? {
        device: m[1] as "phone" | "browser",
        video: Boolean(m[2]),
        url: m[3] ?? null,
      }
    : null;
}

/**
 * Desde qué lado se cuenta el proyecto. El mismo proyecto da varios carruseles
 * distintos; la IA recibe la consigna de cada uno (carousel-ai.ts).
 */
export const PERSPECTIVES = [
  {
    id: "caso",
    label: "Caso de estudio",
    hint: "Qué hicimos y cómo funciona la web, función por función.",
  },
  {
    id: "cliente",
    label: "La mirada del cliente",
    hint: "El negocio antes y después: el problema, la decisión y lo que cambió para el dueño.",
  },
  {
    id: "usuario",
    label: "Recorrido de usuario",
    hint: "Un cliente final usando la web de punta a punta, paso a paso.",
  },
  {
    id: "diseno",
    label: "Diseño e identidad",
    hint: "Las decisiones visuales: tipografía, color, fotos y detalles.",
  },
  {
    id: "proceso",
    label: "Detrás de escena",
    hint: "Cómo encaramos el proyecto: etapas, decisiones y por qué.",
  },
  {
    id: "tecnica",
    label: "Bajo el capó",
    hint: "La parte técnica en simple: stack, velocidad, integraciones y panel.",
  },
] as const;
export type PerspectiveId = (typeof PERSPECTIVES)[number]["id"];
export const isPerspective = (v: unknown): v is PerspectiveId =>
  PERSPECTIVES.some((p) => p.id === v);
export const perspectiveLabel = (v: unknown) =>
  PERSPECTIVES.find((p) => p.id === v)?.label ?? PERSPECTIVES[0].label;

/**
 * Plantillas de contenido para carruseles de tema libre (no la historia de un
 * proyecto): los formatos que más se guardan y comparten en las cuentas de
 * estudios de diseño y desarrollo. Cada uno trae ideas de tema para arrancar;
 * la estructura de slides de cada uno está en carousel-ai.ts.
 */
export const FORMATS = [
  {
    id: "errores",
    label: "Errores comunes",
    hint: "Errores que le hacen perder clientes a un negocio con su web.",
    ideas: [
      "5 errores que hacen que tu web no venda",
      "Por qué entran a tu web y se van",
      "Los errores más comunes en la web de un restaurante",
    ],
  },
  {
    id: "mitos",
    label: "Mito vs realidad",
    hint: "Creencias que frenan a los dueños de negocio, desarmadas una por una.",
    ideas: [
      "«Con Instagram me alcanza»",
      "«Una web a medida es carísima»",
      "«Una vez publicada, la web ya está»",
    ],
  },
  {
    id: "comparativa",
    label: "Comparativa",
    hint: "Dos opciones lado a lado para decidir con criterio.",
    ideas: [
      "Web a medida vs plantilla",
      "Tienda propia vs marketplace",
      "Pedidos por WhatsApp vs apps de delivery",
    ],
  },
  {
    id: "checklist",
    label: "Checklist",
    hint: "Una lista para chequear y guardar.",
    ideas: [
      "Checklist antes de lanzar tu web",
      "¿Tu web está lista para Google?",
      "Lo que tiene que tener la web de un profesional",
    ],
  },
  {
    id: "senales",
    label: "Señales",
    hint: "Indicios de que el negocio necesita una web nueva o un sistema propio.",
    ideas: [
      "5 señales de que tu web te está costando clientes",
      "Cuándo conviene rediseñar tu web",
      "Tu negocio ya necesita un sistema propio si…",
    ],
  },
  {
    id: "precio",
    label: "Cuánto cuesta",
    hint: "Transparencia: de qué depende el precio y qué incluye.",
    ideas: [
      "¿Cuánto cuesta una web en Argentina?",
      "Qué pagás cuando pagás una web",
      "Los costos que nadie te cuenta",
    ],
  },
  {
    id: "guia",
    label: "Guía paso a paso",
    hint: "Cómo hacer algo concreto, en pasos.",
    ideas: [
      "Cómo preparar el contenido para tu web",
      "Cómo elegir tu dominio",
      "Cómo aparecer en Google Maps",
    ],
  },
  {
    id: "proceso",
    label: "Cómo trabajamos",
    hint: "El método de Se7en, de la primera charla al lanzamiento.",
    ideas: [
      "De la idea al lanzamiento",
      "Qué pasa después de que nos escribís",
      "Por qué arrancamos por la marca",
    ],
  },
  {
    id: "opinion",
    label: "Opinión",
    hint: "Una postura del estudio, fuerte y bien argumentada.",
    ideas: [
      "Tu web no es un folleto",
      "El diseño no es decoración",
      "Una web lenta es una web cerrada",
    ],
  },
  {
    id: "faq",
    label: "Preguntas frecuentes",
    hint: "Lo que siempre nos preguntan, respondido corto.",
    ideas: [
      "¿Cuánto tarda una web?",
      "¿La puedo editar yo después?",
      "¿Qué necesito tener para arrancar?",
    ],
  },
  {
    id: "oferta",
    label: "Lanzamiento / oferta",
    hint: "Un servicio nuevo, una promo o los cupos del mes (los datos los escribís vos en el tema).",
    ideas: [
      "Abrimos 2 cupos este mes",
      "Nuevo servicio: mantenimiento mensual",
      "Auditoría gratis de tu web",
    ],
  },
] as const;
export type FormatId = (typeof FORMATS)[number]["id"];
export const isFormat = (v: unknown): v is FormatId =>
  FORMATS.some((f) => f.id === v);
export const formatLabel = (v: unknown) =>
  FORMATS.find((f) => f.id === v)?.label ?? "";

/** Slug de los carruseles que no son de un proyecto: contenido general del estudio. */
export const STUDIO_SLUG = "se7en";

/** Lo que dice arriba de la portada: el formato (tema libre) o la perspectiva. */
export const carouselLabel = (spec: {
  format?: unknown;
  perspective?: unknown;
}) =>
  isFormat(spec.format)
    ? formatLabel(spec.format)
    : perspectiveLabel(spec.perspective);

export type Item = { title: string; text: string };

/** Lo que va al costado del dispositivo en una slide de función. */
export type Side =
  | { type: "chips"; items: string[] }
  | { type: "pasos"; items: Item[] }
  | {
      type: "cifra";
      value: string;
      label: string;
      rows: { label: string; value: string; weight: number }[];
    };

type Base = {
  /** Etiqueta chica arriba del título («01 · Cartera privada»). */
  eyebrow: string;
  title: string;
  /** Tramo del título que va en el color de acento (tiene que estar dentro de `title`). */
  highlight: string;
  lead: string;
};

export type Slide =
  | ({
      kind: "portada";
      page: PageRef;
      /** Foto de fondo detrás del dispositivo. */ bg: ImageRef | null;
    } & Base)
  | ({ kind: "objetivo"; image: MediaRef | null } & Base)
  /** Una foto o un video a pantalla completa con el título encima. */
  | ({ kind: "foto"; media: MediaRef | null } & Base)
  | ({ kind: "funcion"; page: PageRef; side: Side } & Base)
  | ({
      kind: "identidad";
      colors: { name: string; hex: string }[];
      font: string;
      logo: ImageRef | null;
    } & Base)
  | ({ kind: "pasos"; items: Item[] } & Base)
  | ({ kind: "cifras"; stats: { value: string; label: string }[] } & Base)
  | ({
      kind: "cambios";
      person: { name: string; role: string; photo: ImageRef | null };
      items: Item[];
    } & Base)
  | ({ kind: "resumen"; items: Item[] } & Base)
  /** Dos columnas enfrentadas: mito/realidad, antes/después, A vs B. La derecha es «la buena». */
  | ({
      kind: "comparacion";
      left: { label: string; items: string[] };
      right: { label: string; items: string[] };
    } & Base)
  /** Una frase grande sobre el color de acento (opinión, mito, gancho). */
  | ({ kind: "frase" } & Base)
  | ({ kind: "cta" } & Base);

export type SlideKind = Slide["kind"];

export const KIND_LABEL: Record<SlideKind, string> = {
  portada: "Portada (video)",
  objetivo: "Objetivo",
  foto: "Foto / video",
  funcion: "Función (video)",
  identidad: "Identidad",
  pasos: "Pasos",
  cifras: "Cifras",
  cambios: "Lo que cambió",
  resumen: "Resumen",
  comparacion: "Comparación",
  frase: "Frase",
  cta: "Cierre",
};

/** Las slides que salen en video: el sitio haciendo scroll en un dispositivo, o una foto/objetivo con un video. */
export const isVideo = (s: Slide) =>
  s.kind === "portada" ||
  s.kind === "funcion" ||
  (s.kind === "foto" && isVideoRef(s.media)) ||
  (s.kind === "objetivo" && isVideoRef(s.image));

export type CarouselSpec = {
  /** Desde qué lado se cuenta (PERSPECTIVES). */
  perspective: PerspectiveId;
  /** Tema libre: el formato de contenido (FORMATS) y el tema. Sin formato es la historia de un proyecto. */
  format: FormatId | null;
  topic: string;
  /** Nombre corto del cliente para la etiqueta de arriba («Caso Altum»). */
  client: string;
  /** Color de acento (hex) del proyecto. */
  accent: string;
  /** URL del sitio del proyecto (las rutas de PageRef se resuelven contra esta). */
  url: string;
  slides: Slide[];
  caption: string;
  /** El post para LinkedIn (otro tono que el de Instagram). Va con el PDF de las slides. */
  linkedin: string;
  /** Quién publica en LinkedIn (LINKEDIN_AUTHORS). */
  linkedinBy: LinkedinAuthorId;
  /** Cuentas de Instagram con las que se publica en colaboración (el cliente): sale también en su perfil. Hasta 3, sin «@». */
  igCollab: string[];
};

export type CarouselFile = {
  name: string;
  size: number;
  mime: string;
  url: string | null;
};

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
  /** Cuándo se pidió la última generación (para darla por trabada si no termina). */
  requested_at: string | null;
  content_post_id: string | null;
};

export const MAX_SLIDES = 15;
const MAX_TEXT = 400;
const MAX_TITLE = 120;
const HEX = /^#[0-9a-f]{6}$/i;

const str = (v: unknown, max = MAX_TEXT) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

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

/**
 * Una foto o un video válido o null: ruta pública, https o archivo del panel
 * (los subidos al carrusel o los de las carpetas del proyecto).
 */
export function cleanMedia(v: unknown): MediaRef | null {
  const s = String(v ?? "").trim();
  if (!s || s.includes("..")) return null;
  if (/^\/[\w./-]+$/.test(s)) return s.slice(0, 300);
  if (/^https:\/\/[^\s"'<>]+$/.test(s)) return s.slice(0, 600);
  if (/^panel:[\w-]+\/[\w./-]+$/.test(s)) return s.slice(0, 300);
  if (LIVE_RE.test(s)) return s.slice(0, 300);
  return null;
}

/** Como cleanMedia, pero sólo imágenes (logo, retrato, fondo de portada). */
export function cleanImage(v: unknown): ImageRef | null {
  const m = cleanMedia(v);
  return m && !isVideoRef(m) ? m : null;
}

function cleanItems(
  v: unknown,
  min: number,
  max: number,
  what: string,
): Item[] {
  const items = arr(v)
    .map((i) => ({
      title: str(obj(i).title, MAX_TITLE),
      text: str(obj(i).text),
    }))
    .filter((i) => i.title)
    .slice(0, max);
  if (items.length < min)
    throw new Error(`${what}: hacen falta al menos ${min}.`);
  return items;
}

function cleanPage(v: unknown): PageRef {
  const o = obj(v);
  return {
    path: cleanPath(o.path),
    device: o.device === "browser" ? "browser" : "phone",
    anchor: str(o.anchor, 80),
  };
}

function cleanSide(v: unknown): Side {
  const o = obj(v);
  if (o.type === "pasos")
    return {
      type: "pasos",
      items: cleanItems(o.items, 2, 4, "Pasos al costado"),
    };
  if (o.type === "cifra") {
    const rows = arr(o.rows)
      .map((r) => {
        const w = Number(obj(r).weight);
        return {
          label: str(obj(r).label, 60),
          value: str(obj(r).value, 40),
          weight: Number.isFinite(w) && w > 0 ? Math.min(w, 1e9) : 1,
        };
      })
      .filter((r) => r.label)
      .slice(0, 5);
    return {
      type: "cifra",
      value: str(o.value, 16),
      label: str(o.label, 80),
      rows,
    };
  }
  const items = arr(o.items)
    .map((c) => str(c, 40))
    .filter(Boolean)
    .slice(0, 4);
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
      return {
        kind: "portada",
        page: cleanPage(o.page),
        bg: cleanImage(o.bg),
        ...base,
      };
    case "objetivo":
      return { kind: "objetivo", image: cleanMedia(o.image), ...base };
    case "foto":
      return { kind: "foto", media: cleanMedia(o.media), ...base };
    case "funcion":
      return {
        kind: "funcion",
        page: cleanPage(o.page),
        side: cleanSide(o.side),
        ...base,
      };
    case "identidad": {
      const colors = arr(o.colors)
        .map((c) => ({ name: str(obj(c).name, 30), hex: hex(obj(c).hex, "") }))
        .filter((c) => c.name && c.hex)
        .slice(0, 4);
      if (colors.length < 2)
        throw new Error(
          `La slide ${n} (identidad) necesita al menos 2 colores con su hex.`,
        );
      return {
        kind: "identidad",
        colors,
        font: str(o.font, 60),
        logo: cleanImage(o.logo),
        ...base,
      };
    }
    case "pasos":
      return {
        kind: "pasos",
        items: cleanItems(o.items, 3, 6, `La slide ${n} (pasos)`),
        ...base,
      };
    case "cifras": {
      const stats = arr(o.stats)
        .map((s) => ({
          value: str(obj(s).value, 12),
          label: str(obj(s).label, 90),
        }))
        .filter((s) => s.value && s.label)
        .slice(0, 4);
      if (stats.length < 2)
        throw new Error(`La slide ${n} (cifras) necesita al menos 2 cifras.`);
      return { kind: "cifras", stats, ...base };
    }
    case "cambios": {
      const p = obj(o.person);
      return {
        kind: "cambios",
        person: {
          name: str(p.name, 60),
          role: str(p.role, 80),
          photo: cleanImage(p.photo),
        },
        items: cleanItems(o.items, 2, 4, `La slide ${n} (lo que cambió)`),
        ...base,
      };
    }
    case "resumen":
      return {
        kind: "resumen",
        items: cleanItems(o.items, 3, 6, `La slide ${n} (resumen)`),
        ...base,
      };
    case "comparacion": {
      const side = (v: unknown, what: string) => {
        const o2 = obj(v);
        const items = arr(o2.items)
          .map((x) => str(x, 90))
          .filter(Boolean)
          .slice(0, 5);
        if (items.length < 2)
          throw new Error(
            `La slide ${n} (comparación) necesita al menos 2 ítems ${what}.`,
          );
        return { label: str(o2.label, 30), items };
      };
      return {
        kind: "comparacion",
        left: side(o.left, "a la izquierda"),
        right: side(o.right, "a la derecha"),
        ...base,
      };
    }
    case "frase":
      return { kind: "frase", ...base };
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
  if (raw.length < 3)
    throw new Error("El carrusel necesita al menos 3 slides.");
  if (raw.length > MAX_SLIDES)
    throw new Error(`Un carrusel tiene como máximo ${MAX_SLIDES} slides.`);
  const url = String(o.url ?? "").trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url))
    throw new Error("Falta la URL del sitio del proyecto.");
  return {
    perspective: isPerspective(o.perspective) ? o.perspective : "caso",
    format: isFormat(o.format) ? o.format : null,
    topic: str(o.topic, 300),
    client: str(o.client, 40) || "Caso",
    accent: hex(o.accent, "#c9a36a"),
    url: url.replace(/\/+$/, ""),
    slides: raw.map((s, i) => cleanSlide(s, i + 1)),
    caption: String(o.caption ?? "")
      .trim()
      .slice(0, 2200),
    linkedin: String(o.linkedin ?? "")
      .trim()
      .slice(0, LINKEDIN_MAX),
    linkedinBy: isLinkedinAuthor(o.linkedinBy) ? o.linkedinBy : "franco",
    igCollab: cleanIgHandles(o.igCollab),
  };
}

/**
 * Las perspectivas que le faltan a cada proyecto, en orden: proyecto por
 * proyecto (en el orden dado) y dentro de cada uno, el de PERSPECTIVES.
 * `have` son los pares que ya existen.
 */
export function missingPerspectives(
  slugs: string[],
  have: { project_slug: string; perspective: unknown }[],
) {
  const done = new Set(
    have.map(
      (h) =>
        `${h.project_slug}:${isPerspective(h.perspective) ? h.perspective : "caso"}`,
    ),
  );
  return slugs.flatMap((slug) =>
    PERSPECTIVES.filter((p) => !done.has(`${slug}:${p.id}`)).map((p) => ({
      slug,
      perspective: p.id,
    })),
  );
}

/**
 * El orden y las fechas para agendar varios carruseles de una: alterna los
 * proyectos (no dos del mismo seguidos si se puede), uno cada `every` días desde
 * `start`, salteando los días que ya tienen un carrusel (`busy`).
 */
export function planSchedule<T extends { project_slug: string }>(
  list: T[],
  start: string,
  every: number,
  busy: Set<string>,
): { item: T; date: string }[] {
  const groups = new Map<string, T[]>();
  for (const c of list)
    groups.set(c.project_slug, [...(groups.get(c.project_slug) ?? []), c]);
  const order: T[] = [];
  for (let round = 0; order.length < list.length; round++)
    for (const g of groups.values()) if (g[round]) order.push(g[round]);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const cur = new Date(`${start}T12:00:00Z`);
  const step = Math.max(1, Math.min(30, Math.round(every) || 1));
  const taken = new Set(busy);
  return order.map((item) => {
    while (taken.has(day(cur))) cur.setUTCDate(cur.getUTCDate() + 1);
    const date = day(cur);
    taken.add(date);
    cur.setUTCDate(cur.getUTCDate() + step);
    return { item, date };
  });
}

/** Un aviso de calidad: en qué slide (índice desde 0; null = el carrusel entero) y qué revisar. */
export type Aviso = { slide: number | null; text: string };

/** Límites de lectura cómoda en el celular (no son de Instagram: son de diseño). */
const LIMITS = { title: 45, lead: 140, item: 90, compare: 60 };

/**
 * Control de calidad antes de generar: lo que conviene revisar en el texto
 * (largos, fotos que faltan o se repiten, el cierre, el caption). No bloquea
 * nada; lo muestra el editor. Lo que no entra en el dibujo lo avisa aparte la
 * vista previa (la plantilla mide de verdad).
 */
export function lintSpec(spec: CarouselSpec): Aviso[] {
  const out: Aviso[] = [];
  const seen = new Map<string, number>();
  const media = (ref: string | null | undefined, i: number) => {
    if (!ref) return;
    const prev = seen.get(ref);
    if (prev !== undefined)
      out.push({
        slide: i,
        text: `Usa la misma foto o video que la slide ${String(prev + 1).padStart(2, "0")}.`,
      });
    else seen.set(ref, i);
  };
  spec.slides.forEach((s, i) => {
    // Lo que quedó vacío (por ejemplo, un carrusel armado en blanco).
    if (
      (s.kind === "portada" || s.kind === "objetivo" || s.kind === "funcion") &&
      !s.lead.trim()
    )
      out.push({
        slide: i,
        text: "No tiene bajada: completala o rehacé el contenido.",
      });
    const blanks = (
      "items" in s && Array.isArray(s.items)
        ? (s.items as (Item | string)[])
        : []
    ).filter((it) => typeof it !== "string" && !it.text.trim()).length;
    if (blanks)
      out.push({
        slide: i,
        text: `${blanks} ítem${blanks > 1 ? "s" : ""} sin detalle: completalo${blanks > 1 ? "s" : ""} o rehacé el contenido.`,
      });
    if (s.title.length > LIMITS.title)
      out.push({
        slide: i,
        text: `Título largo (${s.title.length} caracteres): se lee mejor con menos de ${LIMITS.title}.`,
      });
    if (s.lead.length > LIMITS.lead)
      out.push({
        slide: i,
        text: `Bajada larga (${s.lead.length} caracteres): mejor menos de ${LIMITS.lead}.`,
      });
    const items =
      "items" in s && Array.isArray(s.items)
        ? (s.items as (Item | string)[])
        : [];
    const long = items.filter(
      (it) => (typeof it === "string" ? it : it.text).length > LIMITS.item,
    ).length;
    if (long)
      out.push({
        slide: i,
        text: `${long} ítem${long > 1 ? "s tienen" : " tiene"} el detalle largo: mejor menos de ${LIMITS.item} caracteres.`,
      });
    if (s.kind === "comparacion") {
      const n = [...s.left.items, ...s.right.items].filter(
        (x) => x.length > LIMITS.compare,
      ).length;
      if (n)
        out.push({
          slide: i,
          text: `${n} ítem${n > 1 ? "s" : ""} de la comparación ${n > 1 ? "son largos" : "es largo"}: mejor menos de ${LIMITS.compare} caracteres.`,
        });
    }
    if (s.kind === "foto") {
      if (!s.media)
        out.push({
          slide: i,
          text: "La slide de foto no tiene foto ni video.",
        });
      media(s.media, i);
    }
    if (s.kind === "objetivo") media(s.image, i);
    if (s.kind === "portada") media(s.bg, i);
  });
  const last = spec.slides.at(-1);
  if (last && last.kind !== "cta")
    out.push({
      slide: spec.slides.length - 1,
      text: "El carrusel no termina con el cierre: sumá la slide de cierre al final.",
    });
  const cap = captionStats(spec.caption);
  if (!spec.linkedin?.trim())
    out.push({
      slide: null,
      text: "Falta el post de LinkedIn: rehacé el contenido o escribilo en la tarjeta LinkedIn.",
    });
  if (!spec.caption.trim())
    out.push({ slide: null, text: "Falta el caption." });
  else if (cap.chars > 2200)
    out.push({
      slide: null,
      text: `El caption tiene ${cap.chars} caracteres: Instagram corta en 2.200.`,
    });
  if (cap.hashtags > 30)
    out.push({
      slide: null,
      text: `El caption tiene ${cap.hashtags} hashtags: Instagram corta en 30.`,
    });
  return out;
}

/**
 * El próximo tema libre del piloto. Orden de las plantillas: primero las que
 * nunca se probaron (para probarlas todas), después las de mejor puntaje en
 * Instagram (`scores`, de instagram.ts), y a igual puntaje la menos usada. De
 * esa plantilla, la primera idea que todavía no se hizo. null si no quedan.
 */
export function nextStudioIdea(
  done: { format: unknown; topic: unknown }[],
  scores: Partial<Record<string, number>> = {},
): { format: FormatId; topic: string } | null {
  const norm = (t: unknown) =>
    String(t ?? "")
      .toLocaleLowerCase("es")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const usedTopics = new Set(done.map((d) => norm(d.topic)));
  const count = (id: FormatId) => done.filter((d) => d.format === id).length;
  // Orden estable (a igualdad, el de FORMATS).
  const order = [...FORMATS].sort(
    (a, b) =>
      Number(count(a.id) > 0) - Number(count(b.id) > 0) ||
      (scores[b.id] ?? 0) - (scores[a.id] ?? 0) ||
      count(a.id) - count(b.id),
  );
  for (const f of order) {
    const idea = f.ideas.find((i) => !usedTopics.has(norm(i)));
    if (idea) return { format: f.id, topic: idea };
  }
  return null;
}

export type PilotJob =
  | { slug: string; perspective: PerspectiveId }
  | { format: FormatId; topic: string };

/**
 * Lo que arma el piloto en una corrida: alterna una perspectiva de proyecto que
 * falte y un tema libre del estudio (la plantilla menos usada), para que el feed
 * tenga casos y contenido útil mezclados. Si se acaba uno, completa con el otro.
 */
export function pilotPlan(
  slugs: string[],
  existing: {
    project_slug: string;
    spec: { perspective?: unknown; format?: unknown; topic?: unknown };
  }[],
  perRun: number,
  scores: Partial<Record<string, number>> = {},
  /** Sin IA no hay temas libres: sólo perspectivas de proyectos (se arman con sus datos). */
  withIdeas = true,
): PilotJob[] {
  const persp = missingPerspectives(
    slugs,
    existing
      .filter((c) => !isFormat(c.spec.format))
      .map((c) => ({
        project_slug: c.project_slug,
        perspective: c.spec.perspective,
      })),
  );
  const done = existing
    .filter((c) => isFormat(c.spec.format))
    .map((c) => ({ format: c.spec.format, topic: c.spec.topic }));
  const ideas: { format: FormatId; topic: string }[] = [];
  for (let k = 0; withIdeas && k < perRun; k++) {
    const idea = nextStudioIdea([...done, ...ideas], scores);
    if (!idea) break;
    ideas.push(idea);
  }
  const jobs: PilotJob[] = [];
  for (
    let k = 0;
    jobs.length < perRun && (k < persp.length || k < ideas.length);
    k++
  ) {
    if (persp[k]) jobs.push(persp[k]);
    if (ideas[k] && jobs.length < perRun) jobs.push(ideas[k]);
  }
  return jobs;
}

/**
 * Usuarios de Instagram válidos (hasta 3, sin «@», en minúscula, sin repetir).
 * Acepta una lista o un texto separado por comas o espacios.
 */
export function cleanIgHandles(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.map(String) : String(v ?? "").split(/[\s,]+/);
  const out = raw.map((h) => h.trim().replace(/^@/, "").toLowerCase()).filter((h) => /^[a-z0-9._]{1,30}$/.test(h));
  return [...new Set(out)].slice(0, 3);
}

/**
 * El texto alternativo de una slide para Instagram (accesibilidad y búsqueda):
 * lo que dice, en una o dos oraciones, sin pasar los 1.000 caracteres.
 */
export function slideAltText(spec: Pick<CarouselSpec, "client" | "slides">, index: number): string {
  const s = spec.slides[index];
  if (!s) return "";
  const parts = [s.eyebrow, s.title, s.lead];
  if ("items" in s && Array.isArray(s.items)) parts.push((s.items as (Item | string)[]).map((it) => (typeof it === "string" ? it : it.title)).join(", "));
  if (s.kind === "comparacion") parts.push(`${s.left.label}: ${s.left.items.join(", ")}. ${s.right.label}: ${s.right.items.join(", ")}`);
  if (s.kind === "cifras") parts.push(s.stats.map((x) => `${x.value} ${x.label}`).join(", "));
  const text = parts.filter((x) => x && x.trim()).join(". ").replace(/\.\s*\./g, ".");
  return `Slide ${index + 1} de ${spec.slides.length} · Se7en Studio${spec.client ? ` · ${spec.client}` : ""}: ${text}`.slice(0, 1000);
}

/** Lo que mira Instagram del caption: caracteres (corta en 2.200) y hashtags (corta en 30). */
export function captionStats(caption: string) {
  return {
    chars: [...caption].length,
    hashtags: (caption.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length,
  };
}

/**
 * Una escena del reel. El reel no es el carrusel puesto en fila: es un video
 * vertical propio (9:16) que cuenta lo mismo en escenas cortas, con texto
 * animado sobre el sitio en vivo o el material de la slide.
 */
export type ReelBeat = {
  kind: "hook" | "punch" | "list" | "vs" | "stat" | "end";
  eyebrow: string;
  title: string;
  highlight: string;
  sub: string;
  items: string[];
  /** Qué va de fondo: una página del sitio haciendo scroll, una foto/video de la slide, o nada (el color de la marca). */
  bg: { type: "page"; device: "phone" | "browser"; path: string } | { type: "media"; ref: string } | null;
  /** Segundos. */
  dur: number;
};

/** Como mucho tantas escenas entre el gancho y el cierre: más, y el reel pasa de 20 s. */
const REEL_MAX_MIDDLE = 5;
/** De las slides del medio, cuáles cuentan mejor en un reel (las primeras, primero). */
const REEL_PRIORITY: SlideKind[] = ["funcion", "foto", "frase", "comparacion", "objetivo", "cambios", "resumen", "cifras", "pasos"];
const shortText = (t: string, max: number) => (t.length <= max ? t : `${t.slice(0, t.lastIndexOf(" ", max - 1) > max / 2 ? t.lastIndexOf(" ", max - 1) : max - 1)}…`);

/**
 * El guion del reel: un gancho (el título de la portada, que es también la
 * tapa), hasta 5 escenas con lo más fuerte del carrusel en su orden, y el
 * cierre. Cada escena dice una sola idea, corta, para leerse en 2 o 3 segundos.
 */
export function reelPlan(spec: CarouselSpec): ReelBeat[] {
  const slides = spec.slides;
  const home = { type: "page" as const, device: "phone" as const, path: "/" };
  const mediaOf = (s: Slide): string | null => (s.kind === "foto" ? s.media : s.kind === "objetivo" ? s.image : s.kind === "portada" ? s.bg : null);
  const bgOf = (s: Slide): ReelBeat["bg"] =>
    "page" in s && s.page ? { type: "page", device: s.page.device, path: s.page.path } : mediaOf(s) ? { type: "media", ref: mediaOf(s)! } : home;

  const first = slides[0];
  const hook: ReelBeat = {
    kind: "hook",
    eyebrow: first.eyebrow,
    title: first.title,
    highlight: first.highlight,
    sub: "",
    items: [],
    bg: first.kind === "portada" ? { type: "page", device: "phone", path: first.page.path } : first.kind === "frase" ? null : bgOf(first),
    dur: 3,
  };

  const middle = slides
    .map((s, i) => ({ s, i }))
    .slice(1)
    .filter(({ s }) => REEL_PRIORITY.includes(s.kind))
    .sort((a, b) => REEL_PRIORITY.indexOf(a.s.kind) - REEL_PRIORITY.indexOf(b.s.kind))
    .slice(0, REEL_MAX_MIDDLE)
    .sort((a, b) => a.i - b.i)
    .map(({ s }): ReelBeat => {
      const base = { eyebrow: s.eyebrow, title: s.title, highlight: s.highlight, sub: shortText(s.lead, 90), items: [] as string[] };
      if (s.kind === "comparacion") return { ...base, kind: "vs", sub: "", items: [`✕ ${shortText(s.left.items[0] ?? "", 40)}`, `✓ ${shortText(s.right.items[0] ?? "", 40)}`], bg: null, dur: 3 };
      if (s.kind === "frase") return { ...base, kind: "punch", bg: null, dur: 2.8 };
      if (s.kind === "cifras") return { ...base, kind: "stat", sub: "", items: s.stats.slice(0, 3).map((x) => `${x.value} · ${shortText(x.label, 30)}`), bg: home, dur: 3 };
      if (s.kind === "resumen" || s.kind === "pasos" || s.kind === "cambios")
        return { ...base, kind: "list", sub: "", items: s.items.slice(0, 3).map((x) => shortText(x.title, 34)), bg: home, dur: 3.2 };
      return { ...base, kind: "punch", bg: bgOf(s), dur: 2.6 };
    });

  const cta = slides.at(-1)?.kind === "cta" ? slides.at(-1)! : null;
  const end: ReelBeat = {
    kind: "end",
    eyebrow: cta?.eyebrow ?? "",
    title: cta?.title ?? "¿Tu negocio necesita algo así?",
    highlight: cta?.highlight ?? "algo así?",
    sub: "Escribinos por DM",
    items: [],
    bg: null,
    dur: 3,
  };
  return [hook, ...middle, end];
}

/** El reel vertical que arma la tarea junto con las slides (no es parte del carrusel). */
export const REEL = "reel.mp4";
/** El documento para LinkedIn: las slides en un PDF (en LinkedIn los carruseles son documentos). */
export const LINKEDIN_PDF = "linkedin.pdf";
/**
 * Quién publica el carrusel en LinkedIn, desde su perfil personal: su firma va
 * en cada slide del PDF y el post se escribe en su voz. `team` es su id en
 * data/team.ts (foto, rol y link de LinkedIn); `about` es lo que hace en el
 * estudio, para la IA.
 */
export const LINKEDIN_AUTHORS = [
  { id: "franco", name: "Franco Riquero", short: "Franco", team: "founder-01", about: "fundador de Se7en Studio, a cargo del desarrollo (arquitectura, base de datos, backend y frontend)" },
  { id: "federico", name: "Federico Martín", short: "Fede", team: "founder-02", about: "fundador de Se7en Studio, a cargo de producto y diseño (interfaz, tipografía, animación e IA)" },
] as const;
export type LinkedinAuthorId = (typeof LINKEDIN_AUTHORS)[number]["id"];
export const isLinkedinAuthor = (v: unknown): v is LinkedinAuthorId => LINKEDIN_AUTHORS.some((a) => a.id === v);
/** Quién publica y su socio (para nombrarlo en el post). */
export function linkedinAuthor(id: unknown) {
  const me = LINKEDIN_AUTHORS.find((a) => a.id === id) ?? LINKEDIN_AUTHORS[0];
  return { me, partner: LINKEDIN_AUTHORS.find((a) => a.id !== me.id)! };
}
/** LinkedIn corta los posts en 3.000 caracteres. */
export const LINKEDIN_MAX = 3000;
/** Los archivos que salen con el carrusel pero no son una slide (no van al carrusel de Instagram). */
export const isExtraFile = (name: string) =>
  name === REEL || name === LINKEDIN_PDF;

/** Nombre de archivo de cada slide: 01.mp4, 02.jpg… (en el orden del carrusel). JPEG: es lo que acepta Instagram por API. */
export function slideFileName(s: Slide, i: number) {
  return `${String(i + 1).padStart(2, "0")}.${isVideo(s) ? "mp4" : "jpg"}`;
}

/** Un carrusel nuevo y vacío para un proyecto, con la estructura del caso Altum. */
export function blankSpec(p: {
  name: string;
  url: string;
  accent: string;
}): CarouselSpec {
  const t = (title: string, highlight = "", lead = "", eyebrow = "") => ({
    eyebrow,
    title,
    highlight,
    lead,
  });
  return {
    perspective: "caso",
    format: null,
    topic: "",
    client: p.name,
    linkedin: "",
    linkedinBy: "franco",
    igCollab: [],
    accent: hex(p.accent, "#c9a36a"),
    url: p.url.replace(/\/+$/, ""),
    caption: "",
    slides: [
      {
        kind: "portada",
        page: { path: "/", device: "phone", anchor: "" },
        bg: null,
        ...t(
          `Cómo hicimos la web de ${p.name}.`,
          `${p.name}.`,
          "",
          "Caso real",
        ),
      },
      { kind: "objetivo", image: null, ...t("El objetivo.", "objetivo.") },
      {
        kind: "funcion",
        page: { path: "/", device: "browser", anchor: "" },
        side: { type: "chips", items: [] },
        ...t("Una función.", "función.", "", "01 · Función"),
      },
      {
        kind: "pasos",
        items: [
          { title: "Paso", text: "" },
          { title: "Paso", text: "" },
          { title: "Paso", text: "" },
        ],
        ...t("Cómo funciona.", "funciona.", "", "02 · Proceso"),
      },
      {
        kind: "resumen",
        items: [
          { title: "Identidad", text: "" },
          { title: "Diseño", text: "" },
          { title: "Desarrollo", text: "" },
        ],
        ...t("Qué hicimos, de punta a punta.", "de punta a punta."),
      },
      { kind: "cta", ...t("¿Tu negocio necesita algo así?", "algo así?") },
    ],
  };
}
