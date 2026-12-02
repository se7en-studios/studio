// Borrador de un carrusel con Claude: lee el sitio (web fetch), lo que el
// portfolio ya dice del caso y el material que hay (fotos y videos), y propone
// las slides y el caption en el formato de carousel-shared.ts. Dos tipos:
//   - la historia de un proyecto, desde una perspectiva (PERSPECTIVES);
//   - un tema libre con una plantilla de contenido (FORMATS), ilustrado con un
//     proyecto o como contenido general del estudio.
// Sólo servidor (usa ANTHROPIC_API_KEY).
import Anthropic from "@anthropic-ai/sdk";
import { projects as cases } from "@/data/projects";
import { SITE } from "@/data/site";
import {
  cleanSpec,
  linkedinAuthor,
  type LinkedinAuthorId,
  formatLabel,
  perspectiveLabel,
  type CarouselSpec,
  type FormatId,
  type MediaOption,
  type PerspectiveId,
} from "./carousel-shared";

/** El sitio del estudio sin protocolo ni www, para el caption («se7en.com.ar»). */
const SITE_HOST = new URL(SITE.url).hostname.replace(/^www\./, "");

const MODEL = "claude-opus-5-5";
/** Lo que se le muestra a la IA del material del proyecto (el enum del esquema crece con esto). */
const MAX_MEDIA = 40;

export function aiMissing(): string | null {
  return process.env.ANTHROPIC_API_KEY?.trim()
    ? null
    : "Falta cargar ANTHROPIC_API_KEY en Vercel.";
}

// --- El esquema que tiene que cumplir la respuesta --------------------------

const text = { type: "string" } as const;
const item = {
  type: "object",
  properties: { title: text, text },
  required: ["title", "text"],
  additionalProperties: false,
} as const;
const items = { type: "array", items: item } as const;
const page = {
  type: "object",
  properties: {
    path: text,
    device: { type: "string", enum: ["phone", "browser"] },
    anchor: text,
  },
  required: ["path", "device", "anchor"],
  additionalProperties: false,
} as const;
const base = { eyebrow: text, title: text, highlight: text, lead: text };
const baseReq = ["kind", "eyebrow", "title", "highlight", "lead"];
const kind = (k: string, extra: Record<string, unknown>, req: string[]) => ({
  type: "object",
  properties: { kind: { type: "string", enum: [k] }, ...base, ...extra },
  required: [...baseReq, ...req],
  additionalProperties: false,
});

/** El esquema, con las fotos y videos del proyecto como únicas opciones ("" = ninguna). */
function schema(media: MediaOption[]) {
  const any = { type: "string", enum: ["", ...media.map((m) => m.ref)] };
  const images = {
    type: "string",
    enum: ["", ...media.filter((m) => m.type === "image").map((m) => m.ref)],
  };
  return {
    type: "object",
    properties: {
      title: text,
      client: text,
      caption: text,
      linkedin: text,
      slides: {
        type: "array",
        items: {
          anyOf: [
            kind("portada", { page, bg: images }, ["page", "bg"]),
            kind("objetivo", { image: any }, ["image"]),
            kind("foto", { media: any }, ["media"]),
            kind(
              "funcion",
              {
                page,
                side: {
                  anyOf: [
                    {
                      type: "object",
                      properties: {
                        type: { type: "string", enum: ["chips"] },
                        items: { type: "array", items: text },
                      },
                      required: ["type", "items"],
                      additionalProperties: false,
                    },
                    {
                      type: "object",
                      properties: {
                        type: { type: "string", enum: ["pasos"] },
                        items,
                      },
                      required: ["type", "items"],
                      additionalProperties: false,
                    },
                    {
                      type: "object",
                      properties: {
                        type: { type: "string", enum: ["cifra"] },
                        value: text,
                        label: text,
                        rows: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              label: text,
                              value: text,
                              weight: { type: "number" },
                            },
                            required: ["label", "value", "weight"],
                            additionalProperties: false,
                          },
                        },
                      },
                      required: ["type", "value", "label", "rows"],
                      additionalProperties: false,
                    },
                  ],
                },
              },
              ["page", "side"],
            ),
            kind(
              "identidad",
              {
                colors: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { name: text, hex: text },
                    required: ["name", "hex"],
                    additionalProperties: false,
                  },
                },
                font: text,
              },
              ["colors", "font"],
            ),
            kind("pasos", { items }, ["items"]),
            kind(
              "cifras",
              {
                stats: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: { value: text, label: text },
                    required: ["value", "label"],
                    additionalProperties: false,
                  },
                },
              },
              ["stats"],
            ),
            kind(
              "cambios",
              {
                person: {
                  type: "object",
                  properties: { name: text, role: text },
                  required: ["name", "role"],
                  additionalProperties: false,
                },
                items,
              },
              ["person", "items"],
            ),
            kind("resumen", { items }, ["items"]),
            kind(
              "comparacion",
              {
                left: { type: "object", properties: { label: text, items: { type: "array", items: text } }, required: ["label", "items"], additionalProperties: false },
                right: { type: "object", properties: { label: text, items: { type: "array", items: text } }, required: ["label", "items"], additionalProperties: false },
              },
              ["left", "right"],
            ),
            kind("frase", {}, []),
            kind("cta", {}, []),
          ],
        },
      },
    },
    required: ["title", "client", "caption", "linkedin", "slides"],
    additionalProperties: false,
  };
}

// --- El pedido -------------------------------------------------------------------

const SYSTEM = `Sos el redactor de Se7en Studio, un estudio de diseño y desarrollo web de la Patagonia argentina. Armás carruseles de Instagram sobre proyectos reales del estudio. Escribís en español rioplatense (voseo), directo y concreto, sin frases de marketing vacías.

Tipos de slide que podés usar:
- "portada": el gancho. Video del sitio real haciendo scroll en un dispositivo. page = la ruta y el dispositivo ("phone" casi siempre). bg: una foto de fondo de la lista de material (una foto de ambiente o del producto queda mejor que una captura), o "".
- "objetivo": una frase fuerte sobre el problema o la idea, sobre una foto o video grande. image: del material, o "".
- "foto": una foto o un video a pantalla completa con un título corto encima. media: del material (obligatorio que no sea "" si usás este tipo). Es lo que hace que el carrusel se vea real: usalas.
- "funcion": una función concreta del sitio, en video adentro de un dispositivo.
   - eyebrow numerado «01 · Nombre corto», título corto con una palabra resaltada, lead de una oración.
   - page: la ruta real donde se ve. device "browser" para una página de escritorio vistosa (como mucho una por carrusel), "phone" para el resto.
   - anchor: un texto que aparece literalmente en esa página, justo donde empieza la función. Vacío si está arriba de todo.
   - side (sólo se ve con "phone"; con "browser" usá "chips"): "pasos" (2 a 3 pasos cortos), "chips" (2 a 4 etiquetas cortas) o "cifra" (un número grande con su desglose, sólo si el sitio muestra esos números).
- "identidad": colors: 3 colores reales del sitio con nombre y hex (#rrggbb); font: la tipografía de títulos si la reconocés (nombre de Google Fonts), si no "".
- "pasos": un proceso de 3 a 5 pasos.
- "cifras": 2 a 4 cifras reales.
- "cambios": lo que cambió para el cliente: 4 ítems. person: nombre y rol del dueño si el sitio lo dice; si no, vacíos.
- "resumen": 4 a 5 ítems (título corto + detalle de una línea).
- "comparacion": dos columnas enfrentadas, 2 a 5 ítems cortos cada una (menos de 45 caracteres). left = lo que se descarta (mito, antes, la opción floja), right = lo bueno (realidad, ahora, la opción recomendada). label de cada columna corto («Mito» / «Realidad», «Plantilla» / «A medida»). Ideal para mitos, comparativas y antes/después.
- "frase": una sola idea dicha fuerte, en grande sobre el color de acento. title de 4 a 12 palabras, lead opcional con el porqué. eyebrow: el tipo de idea («Opinión», «Mito», «Dato»). Usala como gancho o para cortar el ritmo, como mucho dos por carrusel.
- "cta": siempre la última. Título «¿Tu negocio necesita algo así?» con highlight «algo así?», eyebrow «2 cupos disponibles este mes», lead vacío.

Reglas:
- Entre 8 y 11 slides; la última es "cta". En la historia de un proyecto la primera es "portada"; en un tema libre la primera puede ser "portada", "foto" o "frase", la que mejor enganche.
- Fotos y videos: elegí sólo del material listado (el valor exacto de "ref"); nunca la misma dos veces. Preferí videos para "foto" cuando haya. Lo marcado «actual … (se saca al generar)» es el sitio como está hoy (se captura en vivo al generar): usalo para mostrar el sitio. Las slides son verticales (4:5): los videos y capturas de escritorio quedan recortados al centro, así que para "foto" preferí fotos reales, videos de celular y capturas de celular; lo de escritorio, sólo si no hay otra cosa. Si no hay material, no uses "foto".
- Leé el sitio con web_fetch antes de escribir: la home y las páginas que vayas a mostrar. Sólo rutas que existan.
- No inventes datos: nada de métricas, resultados, ventas, testimonios, plazos ni anécdotas que no estén en el sitio o en los datos del caso.
- Títulos: cortos (idealmente menos de 30 caracteres), terminan en punto o signo de pregunta. highlight: un tramo literal del final del título.
- Leads: una o dos oraciones, menos de 120 caracteres. Ítems: título de 2 a 4 palabras; texto de menos de 70 caracteres.
- eyebrow vacío en objetivo, cifras, cambios y resumen.
- client: el nombre corto del cliente (en un tema libre sin proyecto, «Se7en»).
- title: un nombre interno corto («Altum · Recorrido de usuario», «Mitos · Con Instagram me alcanza»).
- caption: el texto del post de Instagram, coherente con la perspectiva. Primera línea gancho; el cuerpo en líneas cortas con ✔ o →; cierre «¿Tu negocio necesita algo así? Este mes tenemos 2 cupos disponibles: escribinos por DM o entrá a ${SITE_HOST}»; al final 6 a 8 hashtags en minúscula.
- linkedin: el post que publica desde su perfil PERSONAL de LinkedIn la persona indicada en «Publica en LinkedIn», con el PDF de estas mismas slides. En primera persona del singular, como lo contaría esa persona («hice», «aprendí», «con <su socio> en Se7en armamos…»), desde lo que ella hace en el estudio: profesional y cercano, nada de tono de aviso ni de agencia. Primera línea que enganche sin clickbait (LinkedIn corta a las ~210 letras con «ver más»); párrafos de 1 a 3 oraciones; qué problema de negocio se resolvió, cómo y qué cambió, y un aprendizaje o una opinión suya (sólo datos reales); como mucho 2 emojis; cierre invitando a escribirle por mensaje o comentar, y «se7en.com.ar»; al final 3 a 5 hashtags. Entre 700 y 1.600 caracteres.`;

/** La consigna de cada perspectiva: el ángulo y el orden sugerido. */
const BRIEF: Record<PerspectiveId, string> = {
  caso: `Caso de estudio: qué hicimos y cómo funciona. Portada «Cómo hicimos la web de X.»; objetivo (el problema de negocio); 2 a 4 "funcion"; una "foto" con el sitio o el producto; opcional identidad/pasos/cifras; cambios; resumen «Qué hicimos, de punta a punta.»; cta.`,
  cliente: `La mirada del cliente (el dueño del negocio): cómo era antes, qué necesitaba y qué tiene ahora. Portada con un gancho del negocio («De X a Y.»); objetivo con el problema real; 2 o 3 "foto" del negocio/producto con una frase cada una; 1 o 2 "funcion" con lo que el dueño usa en el día a día (panel, pedidos, consultas); cambios (protagonista: el dueño); cta. Nada de jerga técnica.`,
  usuario: `Un recorrido de usuario: un cliente final usando la web de punta a punta, en primera persona o en segunda («Entrás, buscás, reservás.»). Portada «Así se usa la web de X.»; 3 a 5 "funcion" en el orden del recorrido real (llegar, explorar, decidir, contactar/comprar), eyebrows «Paso 1 · …»; una "foto" para el momento final; resumen del recorrido; cta.`,
  diseno: `Diseño e identidad: las decisiones visuales y por qué. Portada «El diseño detrás de X.» (device "browser" si la home luce en escritorio); objetivo (la sensación que buscaba la marca); identidad (obligatoria); 2 o 3 "foto" mostrando detalles visuales del material; 1 "funcion" donde se luzca una animación o sección; resumen de decisiones de diseño; cta.`,
  proceso: `Detrás de escena: cómo encaramos el proyecto. Portada «Cómo encaramos X.»; objetivo (el desafío); pasos con las etapas del trabajo (descubrimiento, identidad, diseño, desarrollo, lanzamiento) según lo que digan los datos del caso; 1 o 2 "foto" del material; 1 o 2 "funcion" con el resultado; resumen; cta. Contá decisiones reales del caso (desafío, enfoque, diseño), no inventes reuniones ni anécdotas.`,
  tecnica: `Bajo el capó: la parte técnica en simple, para dueños de negocio curiosos y otros founders. Portada «Lo que no se ve de X.»; objetivo (qué tenía que aguantar la web); 2 o 3 "funcion" con lo técnico visible (velocidad, panel, integraciones, buscador, pagos, SEO); cifras sólo con datos reales del sitio o del caso; resumen con la tecnología usada (de los datos del caso); 1 "foto"; cta. Explicá cada término en criollo.`,
};

/**
 * La estructura de cada plantilla de tema libre. Son los formatos que mejor
 * funcionan en las cuentas de estudios de diseño y desarrollo: contenido que se
 * guarda (checklists, guías, errores) y que destraba la decisión de compra
 * (mitos, comparativas, precio, proceso).
 */
const FORMAT_BRIEF: Record<FormatId, string> = {
  errores: `Errores comunes. Gancho con el costo del error («Tu web te está costando clientes.»); 4 a 6 slides, una por error: "foto" o "funcion" mostrando cómo se hace bien (si hay material o un sitio que lo muestre), o "pasos"/"resumen" con el error y el arreglo; un "resumen" checklist para guardar; cta. Cada error: qué es, por qué cuesta clientes y cómo se arregla, sin tecnicismos.`,
  mitos: `Mito vs realidad. Gancho "frase" con el mito más común entre comillas; 3 o 4 mitos: cada uno con una "comparacion" (left «Mito», right «Realidad») o una "frase" seguida de la explicación; un ejemplo real del portfolio ("funcion" o "foto") que lo demuestre; cta.`,
  comparativa: `Comparativa A vs B. Portada o "frase" planteando la duda («¿Plantilla o a medida?»); 2 o 3 "comparacion" por criterio (costo, control, velocidad, crecimiento…); "pasos" con cuándo conviene cada una (honesto: hay casos donde la otra opción sirve); un ejemplo real; cta.`,
  checklist: `Checklist para guardar. Gancho con la promesa («Revisá esto antes de lanzar.»); 2 o 3 "resumen" de 4 a 5 ítems cada uno, agrupados por tema (contenido, Google, velocidad, contacto…); una "foto" o "funcion" de ejemplo; cta con «Guardalo para cuando lo necesites» en el lead del cierre si cabe.`,
  senales: `Señales de que hace falta una web nueva o un sistema propio. Gancho («¿Tu web juega para vos o en contra?»); 4 a 6 señales, una por slide (alterná "frase", "foto" y "pasos"); un "resumen"; cta.`,
  precio: `Cuánto cuesta (transparencia). Gancho con la pregunta; "pasos" o "resumen" con de qué depende el precio (alcance, diseño propio, funciones, contenido, mantenimiento); "comparacion" barato vs bien hecho (costos ocultos); si ${SITE_HOST}/pricing publica precios o rangos, usalos tal cual; si no, nada de números; cta.`,
  guia: `Guía paso a paso. Portada con el resultado («Así aparecés en Google Maps.»); 4 a 6 "pasos" o slides de un paso cada una, concretos y accionables; una slide de errores típicos ("comparacion" o "frase"); cta ofreciendo hacerlo por ellos.`,
  proceso: `Cómo trabajamos en Se7en, de la primera charla al lanzamiento. Gancho; "pasos" con las etapas reales (las que cuenta ${SITE_HOST}); "foto"/"funcion" de proyectos del portfolio en cada etapa; qué tiene que tener listo el cliente; cta.`,
  opinion: `Opinión del estudio. Abrí con una "frase" fuerte; 3 o 4 argumentos (alternando "frase", "foto" con un ejemplo del portfolio y "comparacion"); la conclusión práctica; cta. Postura clara sin bajar a nadie.`,
  faq: `Preguntas frecuentes. Gancho («Lo que todos nos preguntan.»); 4 a 6 preguntas, una por slide: la pregunta de título y la respuesta en el lead o en "pasos"/"resumen" si es larga; respuestas reales del sitio del estudio, nada inventado; cta.`,
  oferta: `Lanzamiento u oferta. Los datos de la oferta (precio, plazo, cupos, condiciones) salen SÓLO del tema que escribió el usuario; si faltan, no los inventes. Gancho con la novedad; qué incluye ("resumen"); para quién es ("pasos" o "comparacion"); un ejemplo real del portfolio; cta con la urgencia que diga el tema.`,
};

export type DraftInput = {
  slug: string;
  name: string;
  url: string;
  accent: string;
  category: string;
  perspective: PerspectiveId;
  media: MediaOption[];
  /** Tema libre: la plantilla y el tema. Sin esto es la historia del proyecto. */
  format?: FormatId | null;
  topic?: string;
  /** Tema libre sin proyecto: contenido general del estudio (p.url es el sitio de Se7en). */
  studio?: boolean;
  /** Los posts que mejor funcionaron en la cuenta (instagram.ts → performersBrief), una línea cada uno. */
  learnings?: string;
  /** Quién publica en LinkedIn (el post va en su voz). */
  linkedinBy?: LinkedinAuthorId;
};

function caseFacts(slug: string): string {
  const c = cases.find((p) => p.slug === slug);
  if (!c)
    return "No hay ficha del caso en el portfolio: usá sólo lo que dice el sitio.";
  const lines = [
    `Categoría: ${c.category}`,
    `Descripción: ${c.description}`,
    c.challenge && `Desafío: ${c.challenge}`,
    c.approach && `Enfoque: ${c.approach}`,
    c.design && `Diseño: ${c.design}`,
    c.outcome && `Resultado: ${c.outcome}`,
    c.technology?.length && `Tecnología: ${c.technology.join(", ")}`,
    c.brand?.tagline && `Frase de la marca: ${c.brand.tagline}`,
  ];
  return lines.filter(Boolean).join("\n");
}

/** Pide el borrador a Claude y lo devuelve validado. Tira error con un mensaje para mostrar. */
export async function draftCarousel(
  p: DraftInput,
): Promise<{ title: string; spec: CarouselSpec }> {
  const missing = aiMissing();
  if (missing) throw new Error(missing);
  const host = new URL(p.url).hostname;
  const client = new Anthropic();
  const media = p.media.slice(0, MAX_MEDIA);
  const catalog = media.length
    ? media
        .map(
          (m) =>
            `- ref: ${m.ref} (${m.type === "video" ? "VIDEO" : "foto"}) — ${m.label}`,
        )
        .join("\n")
    : '(no hay fotos ni videos: no uses slides "foto" y dejá bg/image en "")';

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: p.format
        ? `Armá un carrusel de tema libre para la cuenta de Se7en Studio.
Tema: ${p.topic || formatLabel(p.format)}
Plantilla: ${formatLabel(p.format)}. ${FORMAT_BRIEF[p.format]}
${
  p.studio
    ? `Es contenido general del estudio. Sitio de Se7en: ${p.url} (leé la home, /work, /services y lo que sirva al tema; las slides "portada"/"funcion" muestran páginas de este sitio). El material son proyectos reales del portfolio: usalos como ejemplos con su nombre.
Sobre Se7en: ${SITE.description}`
    : `Ilustralo con el proyecto «${p.name}» (${p.category}), sitio ${p.url}: los ejemplos, las "funcion" y las fotos salen de ahí.
Lo que ya sabemos del proyecto:
${caseFacts(p.slug)}`
}

Publica en LinkedIn: ${linkedinAuthor(p.linkedinBy).me.name}, ${linkedinAuthor(p.linkedinBy).me.about}; su socio es ${linkedinAuthor(p.linkedinBy).partner.short}.

Material para las slides:
${catalog}${
          p.learnings
            ? `\n\nLo que mejor funcionó en la cuenta de Se7en (por guardados y compartidos sobre alcance): usalo como referencia de ganchos, estructura y tono, sin copiar temas:\n${p.learnings}`
            : ""
        }`
        : `Armá el carrusel de «${p.name}» (${p.category}).
Perspectiva: ${perspectiveLabel(p.perspective)}. ${BRIEF[p.perspective]}
Sitio: ${p.url}

Lo que ya sabemos del caso:
${caseFacts(p.slug)}

Publica en LinkedIn: ${linkedinAuthor(p.linkedinBy).me.name}, ${linkedinAuthor(p.linkedinBy).me.about}; su socio es ${linkedinAuthor(p.linkedinBy).partner.short}.

Material para las slides:
${catalog}${
          p.learnings
            ? `\n\nLo que mejor funcionó en la cuenta de Se7en (por guardados y compartidos sobre alcance): usalo como referencia de ganchos, estructura y tono, sin copiar temas:\n${p.learnings}`
            : ""
        }`,
    },
  ];

  // Con herramientas del servidor (web fetch) la respuesta puede pausarse (pause_turn): se sigue.
  for (let turn = 0; turn < 4; turn++) {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: {
        effort: "high",
        format: { type: "json_schema", schema: schema(media) },
      },
      tools: [
        {
          type: "web_fetch_20260209",
          name: "web_fetch",
          allowed_domains: [host],
          max_uses: 8,
        },
      ],
      messages,
    });

    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      continue;
    }
    if (res.stop_reason === "refusal")
      throw new Error(
        "La IA no quiso armar este carrusel. Probá de nuevo o armalo a mano.",
      );
    if (res.stop_reason === "max_tokens")
      throw new Error("La respuesta de la IA quedó cortada. Probá de nuevo.");

    const out = res.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    let raw: {
      title?: string;
      client?: string;
      caption?: string;
      linkedin?: string;
      slides?: unknown[];
    };
    try {
      raw = JSON.parse(out);
    } catch {
      throw new Error(
        "La IA devolvió algo que no se pudo leer. Probá de nuevo.",
      );
    }
    // Una "foto" sin material no tiene nada que mostrar: fuera.
    const slides = (raw.slides ?? []).filter(
      (s) =>
        !(
          s &&
          typeof s === "object" &&
          (s as { kind?: string }).kind === "foto" &&
          !(s as { media?: string }).media
        ),
    );
    const spec = cleanSpec({
      perspective: p.perspective,
      format: p.format ?? null,
      topic: p.topic ?? "",
      client: raw.client || p.name,
      accent: p.accent,
      url: p.url,
      caption: raw.caption,
      linkedin: raw.linkedin,
      linkedinBy: linkedinAuthor(p.linkedinBy).me.id,
      slides,
    });
    return {
      title: String(
        raw.title || (p.format ? `${formatLabel(p.format)} · ${p.topic}` : `${p.name} · ${perspectiveLabel(p.perspective)}`),
      ).slice(0, 120),
      spec,
    };
  }
  throw new Error("La IA tardó demasiado en leer el sitio. Probá de nuevo.");
}
