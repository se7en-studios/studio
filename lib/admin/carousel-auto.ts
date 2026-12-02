// El carrusel de un proyecto armado SIN IA, con los datos que ya tiene su ficha
// del portfolio (data/projects.ts): descripción, desafío, enfoque, diseño,
// resultado, frase de marca, tipografía, tecnologías y material. Una estructura
// por perspectiva, todas con los textos completos. No inventa: lo que la ficha
// no dice, no aparece. Es lo que se usa cuando la IA no está (o falla), y el
// punto de partida para corregir en el editor.
import type { Project } from "@/types";
import type {
  CarouselSpec,
  LinkedinAuthorId,
  Item,
  MediaOption,
  PerspectiveId,
  Slide,
} from "./carousel-shared";

export type AutoInput = {
  name: string;
  url: string;
  accent: string;
  category: string;
  /** La ficha del caso, si el proyecto está en el portfolio. */
  project?: Project;
  /** Frase del proyecto cuando no hay ficha (proyectos sólo del panel). */
  tagline?: string | null;
  /** Quién publica en LinkedIn (el post va en su voz). Por defecto, Franco. */
  linkedinBy?: LinkedinAuthorId;
  /** El socio de quien publica, para nombrarlo en el post («Con Fede…»). Lo resuelve quien llama (linkedinAuthor). */
  partner?: string;
  media: MediaOption[];
};

/** Corta en la primera oración si entra; si no, en la última palabra que entra, con «…». */
export function clip(text: string | undefined | null, max: number): string {
  const t = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (t.length <= max) return t;
  const sentence = /^.+?[.!?](?=\s|$)/.exec(t)?.[0];
  if (sentence && sentence.length <= max) return sentence;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2)).replace(/[,;:\s]+$/, "")}…`;
}

const FONT: Record<string, string> = {
  anton: "Anton",
  playfair: "Playfair Display",
  jakarta: "Plus Jakarta Sans",
  bricolage: "Bricolage Grotesque",
  outfit: "Outfit",
  barlow: "Barlow",
};

/** Qué aporta cada tecnología, dicho para un dueño de negocio. */
const TECH: Record<string, string> = {
  "next.js": "Páginas rápidas y bien armadas para Google",
  typescript: "Código más robusto y fácil de mantener",
  javascript: "La interacción de cada pantalla",
  supabase: "Base de datos y panel para administrar todo",
  firebase: "Datos en tiempo real y cuentas de usuario",
  vercel: "Hosting veloz, con HTTPS y cambios al instante",
  "netlify functions": "Funciones en la nube, sin servidor propio",
  "claude api": "Inteligencia artificial dentro del producto",
  "ia/apis": "Inteligencia artificial y datos externos integrados",
  mercadopago: "Cobros online en pesos",
  pwa: "Se instala en el celular como una app",
};

const CTA: Slide = {
  kind: "cta",
  eyebrow: "2 cupos disponibles este mes",
  title: "¿Tu negocio necesita algo así?",
  highlight: "algo así?",
  lead: "",
};

/** Un número fijo por texto: el mismo proyecto y perspectiva sale siempre igual, y cada proyecto distinto. */
const seed = (s: string) =>
  [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

/** Ganchos por perspectiva (portada, caption y LinkedIn van con la misma variante). */
const HOOKS: Record<
  PerspectiveId,
  ((n: string) => { title: string; caption: string; linkedin: string })[]
> = {
  caso: [
    (n) => ({
      title: `Cómo hicimos la web de ${n}.`,
      caption: `Así hicimos la web de ${n} 👇`,
      linkedin: `Les cuento cómo hicimos la web de ${n} en Se7en.`,
    }),
    (n) => ({
      title: `${n}, de la idea a la web.`,
      caption: `${n}: de la idea a una web que trabaja sola 👇`,
      linkedin: `De la idea a la web: el proyecto de ${n}, contado de punta a punta.`,
    }),
    (n) => ({
      title: `Detrás de la web de ${n}.`,
      caption: `Lo que hay detrás de la web de ${n} 👇`,
      linkedin: `Lo que hay detrás de la web de ${n}, y por qué la hicimos así.`,
    }),
  ],
  cliente: [
    (n) => ({
      title: `Lo que cambió para ${n}.`,
      caption: `Lo que cambió para ${n} con su web nueva 👇`,
      linkedin: `Qué le cambió a ${n} tener una web hecha a su medida.`,
    }),
    (n) => ({
      title: `${n}, antes y después.`,
      caption: `${n}, antes y después de su web 👇`,
      linkedin: `${n}, antes y después: lo que resolvió una web a medida.`,
    }),
    (n) => ({
      title: `Qué ganó ${n} con su web.`,
      caption: `Qué ganó ${n} con una web hecha a su medida 👇`,
      linkedin: `Qué ganó ${n} con una web pensada para su negocio.`,
    }),
  ],
  usuario: [
    (n) => ({
      title: `Así se usa la web de ${n}.`,
      caption: `Así se usa la web de ${n}, paso a paso 👇`,
      linkedin: `Así se usa, de punta a punta, la web que hicimos para ${n}.`,
    }),
    (n) => ({
      title: `Un recorrido por ${n}.`,
      caption: `Te llevamos de recorrido por la web de ${n} 👇`,
      linkedin: `Un recorrido por la web de ${n}, como la usa un cliente real.`,
    }),
    (n) => ({
      title: `${n}, paso a paso.`,
      caption: `${n}, paso a paso: del primer clic al final 👇`,
      linkedin: `${n}, paso a paso: cómo pensamos cada pantalla para quien la usa.`,
    }),
  ],
  diseno: [
    (n) => ({
      title: `El diseño detrás de ${n}.`,
      caption: `El diseño detrás de ${n} 👇`,
      linkedin: `Las decisiones de diseño detrás de la web de ${n}, y por qué.`,
    }),
    (n) => ({
      title: `Cómo se diseñó ${n}.`,
      caption: `Cómo diseñamos ${n}: color, letra y cada detalle 👇`,
      linkedin: `Cómo diseñamos ${n}: cada decisión visual tiene un motivo.`,
    }),
    (n) => ({
      title: `${n}: cada detalle, pensado.`,
      caption: `${n}: ningún detalle del diseño es casualidad 👇`,
      linkedin: `En ${n} ningún detalle del diseño es casualidad. Les cuento por qué.`,
    }),
  ],
  proceso: [
    (n) => ({
      title: `Cómo encaramos ${n}.`,
      caption: `Cómo encaramos el proyecto de ${n} 👇`,
      linkedin: `Cómo encaramos el proyecto de ${n}, paso a paso.`,
    }),
    (n) => ({
      title: `${n}, de cero a online.`,
      caption: `${n}, de cero a online: así trabajamos 👇`,
      linkedin: `${n}, de cero a online: el método que usamos en cada proyecto.`,
    }),
    (n) => ({
      title: `El método detrás de ${n}.`,
      caption: `El método detrás de ${n}, en 4 pasos 👇`,
      linkedin: `El método detrás de ${n}: entender, proponer, diseñar y lanzar.`,
    }),
  ],
  tecnica: [
    (n) => ({
      title: `Lo que no se ve de ${n}.`,
      caption: `Lo que no se ve de la web de ${n} 👇`,
      linkedin: `Lo que no se ve en la web de ${n} (y por qué importa).`,
    }),
    (n) => ({
      title: `${n}, por dentro.`,
      caption: `${n}, por dentro: la técnica que la hace rápida 👇`,
      linkedin: `${n}, por dentro: las decisiones técnicas que no se ven pero se sienten.`,
    }),
    (n) => ({
      title: `La técnica detrás de ${n}.`,
      caption: `La técnica detrás de ${n}, explicada sin vueltas 👇`,
      linkedin: `La técnica detrás de ${n}, explicada para quien no es técnico.`,
    }),
  ],
};

function hookFor(n: string, perspective: PerspectiveId) {
  const list = HOOKS[perspective];
  return list[seed(`${n}|${perspective}`) % list.length](n);
}

/** Hashtags del rubro (además de los del estudio). */
const CATEGORY_TAGS: [RegExp, string[]][] = [
  [/e-?commerce|tienda/i, ["#tiendaonline", "#ecommerce"]],
  [/inmobiliaria/i, ["#inmobiliaria", "#propiedades"]],
  [/p[áa]del|reservas/i, ["#padel", "#reservasonline"]],
  [/entrena|fitness|movilidad/i, ["#entrenamiento", "#fitness"]],
  [/clim|satelital|datos/i, ["#tecnologia", "#datos"]],
  [/plataforma/i, ["#plataformaweb", "#saas"]],
];
const categoryTags = (category: string) =>
  [
    ...new Set(
      CATEGORY_TAGS.filter(([re]) => re.test(category)).flatMap(([, t]) => t),
    ),
  ].slice(0, 3);

/** Los ítems con texto (los vacíos no se muestran). */
const items = (list: [string, string | undefined | null][], max = 85): Item[] =>
  list
    .filter(([, t]) => t && t.trim())
    .map(([title, t]) => ({ title, text: clip(t, max) }));

/** El carrusel completo de un proyecto desde una perspectiva, sin IA (el título interno lo pone quien lo llama). */
export function autoSpec(
  p: AutoInput,
  perspective: PerspectiveId,
): CarouselSpec {
  const c = p.project;
  const n = p.name;
  const desc = c?.shortDescription ?? c?.description ?? p.tagline ?? "";
  const tagline = c?.brand?.tagline ?? p.tagline ?? "";
  const tagHl =
    c?.brand?.highlight && tagline.includes(c.brand.highlight)
      ? c.brand.highlight
      : "";
  const tech = c?.technology ?? [];

  // El material: la portada (escritorio), lo vertical (celular, galería) y los videos.
  const images = p.media.filter((m) => m.type === "image");
  const cover = images[0]?.ref ?? null;
  // Sin la captura fija en vivo del celular: repite lo que muestra el video y su texto compite con el título.
  const vertical = p.media.filter(
    (m) =>
      m !== images[0] &&
      /celular|galería/i.test(m.label) &&
      !(m.type === "image" && m.ref.startsWith("live:")),
  );
  const used = new Set<string>();
  const take = (list: MediaOption[]) => {
    const m = list.find((x) => !used.has(x.ref));
    if (m) used.add(m.ref);
    return m?.ref ?? null;
  };
  // Una slide de foto/video por cada pieza vertical que quede (con la leyenda de la galería si la hay).
  const fotos = (max: number, eyebrow: (k: number) => string): Slide[] => {
    const out: Slide[] = [];
    for (let k = 0; k < max; k++) {
      const ref = take(vertical);
      if (!ref) break;
      const shot = c?.gallery?.shots.find((s) => s.src === ref);
      const caption = shot?.caption.replace(/^[A-ZÁÉÍÓÚÑ ]+:\s*/, "") ?? "";
      out.push({
        kind: "foto",
        media: ref,
        eyebrow: eyebrow(k),
        title: caption
          ? clip(caption, 45)
          : k === 0
            ? clip(tagline || `Así se ve ${n}.`, 45)
            : "En el celular.",
        highlight: "",
        lead:
          caption && caption.length > 45
            ? ""
            : clip(k === 0 ? (c?.outcome ?? desc) : "", 140),
      });
    }
    return out;
  };
  const page = (device: "phone" | "browser") => ({
    path: "/",
    device,
    anchor: "",
  });
  // La portada siempre con la descripción corta: cada slide siguiente suma un dato distinto.
  const portada = (
    title: string,
    highlight: string,
    device: "phone" | "browser" = "phone",
  ): Slide => ({
    kind: "portada",
    page: page(device),
    bg: device === "phone" ? cover : null,
    eyebrow: p.category,
    title,
    highlight,
    lead: clip(desc, 120),
  });
  const objetivo = (
    title: string,
    highlight: string,
    lead: string | undefined,
  ): Slide => ({
    kind: "objetivo",
    // Un video, u otra foto que no sea la portada; si no hay, el degradé del acento (nunca la misma foto dos veces).
    image:
      take(
        p.media.filter((m) => m.type === "video" && !/celular/i.test(m.label)),
      ) ??
      take(p.media.filter((m) => m.type === "video")) ??
      take(images.slice(1)),
    eyebrow: "",
    title,
    highlight,
    lead: clip(lead, 140),
  });
  const funcion = (
    eyebrow: string,
    title: string,
    highlight: string,
    lead: string | undefined,
    device: "phone" | "browser",
    chips: string[] = [],
  ): Slide => ({
    kind: "funcion",
    page: page(device),
    side: { type: "chips", items: chips.slice(0, 4) },
    eyebrow,
    title,
    highlight,
    lead: clip(lead, 140),
  });
  const resumen = (title: string, highlight: string, list: Item[]): Slide[] =>
    list.length >= 3
      ? [
          {
            kind: "resumen",
            eyebrow: "",
            title,
            highlight,
            lead: "",
            items: list.slice(0, 5),
          },
        ]
      : [];
  const techItems = tech.map((t) => ({
    title: t,
    text: TECH[t.toLowerCase()] ?? "Parte de la base técnica del proyecto",
  }));
  const homeTitle = tagline ? clip(tagline, 45) : `La web de ${n}.`;
  const hook = hookFor(n, perspective);

  let slides: Slide[];
  switch (perspective) {
    case "cliente":
      slides = [
        portada(hook.title, n),
        objetivo("Antes.", "Antes.", c?.challenge),
        ...fotos(1, () => "Ahora"),
        funcion("Hoy", "Su web, hoy.", "hoy.", c?.approach ?? desc, "phone"),
        {
          kind: "cambios",
          eyebrow: "",
          title: "El cambio, en corto.",
          highlight: "en corto.",
          lead: "",
          person: { name: "", role: "", photo: null },
          items: items([
            ["La necesidad", c?.challenge],
            ["La solución", c?.approach],
            ["El resultado", c?.outcome],
          ]),
        },
        CTA,
      ];
      break;
    case "usuario":
      slides = [
        portada(hook.title, n),
        funcion(
          "Paso 1 · Entrás",
          "Entrás desde el celular.",
          "celular.",
          c?.description,
          "phone",
        ),
        ...fotos(3, (k) => `Paso ${k + 2} · Recorrés`),
        funcion(
          "Y en la compu",
          "También en pantalla grande.",
          "pantalla grande.",
          c?.design,
          "browser",
        ),
        ...resumen(
          "El recorrido, en corto.",
          "en corto.",
          items([
            ["Entrás", desc],
            ["Recorrés", c?.design],
            ["Resolvés", c?.outcome],
          ]),
        ),
        CTA,
      ];
      break;
    case "diseno": {
      const font = c?.brand ? (FONT[c.brand.font] ?? "") : "";
      slides = [
        portada(hook.title, n, "browser"),
        objetivo("La idea.", "idea.", c?.design),
        {
          kind: "identidad",
          eyebrow: "Identidad",
          title: "Su identidad.",
          highlight: "identidad.",
          lead: clip(tagline ? `«${tagline}»` : "", 120),
          colors: [
            {
              name: "Acento",
              hex: (c?.brand?.accent ?? p.accent).toLowerCase(),
            },
            { name: "Oscuro", hex: "#161513" },
            { name: "Claro", hex: "#f3f0e7" },
          ],
          font,
          logo: null,
        },
        ...fotos(2, () => "Detalle"),
        funcion("En pantalla", homeTitle, tagHl, desc, "browser"),
        ...resumen(
          "Las decisiones de diseño.",
          "de diseño.",
          items([
            ["Tipografía", font ? `${font}, para la voz de la marca` : ""],
            [
              "Color",
              c?.brand?.accent
                ? `El acento ${c.brand.accent.toUpperCase()} guía la mirada`
                : "",
            ],
            ["Enfoque", c?.approach],
            ["Diseño", c?.design],
          ]),
        ),
        CTA,
      ];
      break;
    }
    case "proceso":
      slides = [
        portada(hook.title, n),
        objetivo("El desafío.", "desafío.", c?.challenge),
        {
          kind: "pasos",
          eyebrow: "Método",
          title: "Paso a paso.",
          highlight: "a paso.",
          lead: "",
          items: items([
            ["Entender", c?.challenge],
            ["Proponer", c?.approach],
            ["Diseñar", c?.design],
            ["Lanzar", c?.outcome],
          ]),
        },
        ...fotos(1, () => "En proceso"),
        funcion(
          "El resultado",
          "El resultado.",
          "resultado.",
          c?.outcome ?? desc,
          "phone",
        ),
        CTA,
      ];
      break;
    case "tecnica":
      slides = [
        portada(hook.title, n),
        objetivo("Por dentro.", "dentro.", c?.approach),
        ...(techItems.length >= 3
          ? resumen("Con qué está hecha.", "está hecha.", techItems)
          : []),
        funcion(
          "Rápida en el celular",
          "Rápida en el celular.",
          "celular.",
          c?.outcome ?? desc,
          "phone",
          tech,
        ),
        funcion(
          "Y en escritorio",
          "Y en escritorio.",
          "escritorio.",
          c?.design,
          "browser",
        ),
        ...fotos(1, () => "En uso"),
        CTA,
      ];
      break;
    default:
      slides = [
        portada(hook.title, n),
        objetivo("El desafío.", "desafío.", c?.challenge),
        funcion(
          "01 · La home",
          homeTitle,
          tagHl,
          c?.description ?? desc,
          "phone",
          tech.slice(0, 3),
        ),
        funcion(
          "02 · En escritorio",
          "En pantalla grande.",
          "pantalla grande.",
          c?.design,
          "browser",
        ),
        ...fotos(2, (k) => `0${k + 3} · En detalle`),
        ...resumen(
          "Qué hicimos, de punta a punta.",
          "de punta a punta.",
          items([
            ["Enfoque", c?.approach],
            ["Diseño", c?.design],
            ["Tecnología", tech.join(", ")],
            ["Resultado", c?.outcome],
          ]),
        ),
        CTA,
      ];
  }
  // Una slide sin nada que mostrar (cambios o pasos sin ítems suficientes) no va.
  slides = slides.filter(
    (s) =>
      !(
        (s.kind === "cambios" && s.items.length < 2) ||
        (s.kind === "pasos" && s.items.length < 3)
      ),
  );

  return {
    perspective,
    format: null,
    topic: "",
    client: n,
    accent: (c?.brand?.accent ?? p.accent).toLowerCase(),
    url: p.url.replace(/\/+$/, ""),
    slides,
    caption: autoCaption(p, perspective),
    linkedin: autoLinkedin(p, perspective),
    linkedinBy: p.linkedinBy ?? "franco",
    igCollab: [],
  };
}

/** El caption del post, con los mismos datos: gancho, qué es, qué se hizo, cierre y hashtags. */
function autoCaption(p: AutoInput, perspective: PerspectiveId): string {
  const c = p.project;
  const tech = c?.technology ?? [];
  const font = c?.brand ? FONT[c.brand.font] : undefined;
  // Lo que cuenta cada perspectiva (lo que la ficha no tiene, no va).
  const body: Record<PerspectiveId, (string | false | undefined)[]> = {
    caso: [
      c?.approach && `✔ ${clip(c.approach, 140)}`,
      c?.design && `✔ ${clip(c.design, 140)}`,
      c?.outcome && `→ ${clip(c.outcome, 140)}`,
    ],
    cliente: [
      c?.challenge && `Antes: ${clip(c.challenge, 160)}`,
      c?.approach && `La solución: ${clip(c.approach, 160)}`,
      c?.outcome && `Hoy: ${clip(c.outcome, 160)}`,
    ],
    usuario: [
      `1️⃣ Entrás desde el celular`,
      c?.design && `2️⃣ ${clip(c.design, 140)}`,
      c?.outcome && `3️⃣ ${clip(c.outcome, 140)}`,
    ],
    diseno: [
      c?.design && `🎨 ${clip(c.design, 160)}`,
      font && `🔤 Tipografía: ${font}`,
      c?.brand?.accent && `🎯 Color de acento: ${c.brand.accent.toUpperCase()}`,
      c?.brand?.tagline && `«${c.brand.tagline}»`,
    ],
    proceso: [
      c?.challenge && `1. Entender: ${clip(c.challenge, 120)}`,
      c?.approach && `2. Proponer: ${clip(c.approach, 120)}`,
      c?.design && `3. Diseñar: ${clip(c.design, 120)}`,
      c?.outcome && `4. Lanzar: ${clip(c.outcome, 120)}`,
    ],
    tecnica: [
      c?.approach && `⚙️ ${clip(c.approach, 160)}`,
      ...tech.slice(0, 4).map((t) => `· ${t}: ${(TECH[t.toLowerCase()] ?? "parte de la base técnica").toLowerCase()}`),
    ],
  };
  const lines = [
    hookFor(p.name, perspective).caption,
    "",
    clip(c?.description ?? p.tagline ?? "", 300),
    "",
    ...body[perspective].filter((l): l is string => typeof l === "string" && !!l),
    "",
    "Identidad, diseño y desarrollo a medida, de punta a punta.",
    "¿Tu negocio necesita algo así? Este mes tenemos 2 cupos disponibles: escribinos por DM o entrá a se7en.com.ar",
    "",
    ["#diseñoweb #desarrolloweb #paginasweb #emprendedores #patagonia #negociosdigitales #se7enstudio", ...categoryTags(p.category)].join(" "),
  ];
  return lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * El post para LinkedIn con los mismos datos, para el perfil personal de quien
 * lo publica (Franco o Fede, en primera persona, sin emojis), con el desafío, lo que se hizo y el
 * resultado, y una invitación a conversar. Va con el PDF de las slides.
 */
function autoLinkedin(p: AutoInput, perspective: PerspectiveId): string {
  const c = p.project;
  const tech = c?.technology ?? [];
  const lines = [
    hookFor(p.name, perspective).linkedin,
    "",
    clip(c?.description ?? p.tagline ?? "", 400),
    "",
    c?.challenge && `El desafío: ${clip(c.challenge, 400)}`,
    c?.approach && `Lo que construimos: ${clip(c.approach, 400)}`,
    c?.design && `En diseño: ${clip(c.design, 300)}`,
    c?.outcome && `Hoy: ${clip(c.outcome, 300)}`,
    tech.length ? `Stack: ${tech.join(" · ")}.` : "",
    "",
    `Con ${p.partner ?? "Fede"} lo hacemos así en cada proyecto de Se7en Studio: identidad, diseño y desarrollo a medida, de punta a punta.`,
    "Si estás pensando en algo así para tu empresa, escribime por mensaje o dejame un comentario y lo charlamos. Más proyectos en se7en.com.ar",
    "",
    "#desarrolloweb #diseñoweb #transformaciondigital #pymes #patagonia",
  ];
  return lines
    .filter((l): l is string => typeof l === "string")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
