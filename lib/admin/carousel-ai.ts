// Borrador de un carrusel con Claude: lee el sitio del proyecto (web fetch) y lo
// que el portfolio ya dice del caso, y propone las slides y el caption en el
// formato de carousel-shared.ts. Sólo servidor (usa ANTHROPIC_API_KEY).
import Anthropic from "@anthropic-ai/sdk";
import { projects as cases } from "@/data/projects";
import { cleanSpec, type CarouselSpec } from "./carousel-shared";

const MODEL = "claude-opus-5-5";

export function aiMissing(): string | null {
  return process.env.ANTHROPIC_API_KEY?.trim() ? null : "Falta cargar ANTHROPIC_API_KEY en Vercel.";
}

// --- El esquema que tiene que cumplir la respuesta --------------------------

const text = { type: "string" } as const;
const item = { type: "object", properties: { title: text, text }, required: ["title", "text"], additionalProperties: false } as const;
const items = { type: "array", items: item } as const;
const page = {
  type: "object",
  properties: { path: text, device: { type: "string", enum: ["phone", "browser"] }, anchor: text },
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

const SCHEMA = {
  type: "object",
  properties: {
    title: text,
    client: text,
    caption: text,
    slides: {
      type: "array",
      items: {
        anyOf: [
          kind("portada", { page }, ["page"]),
          kind("objetivo", {}, []),
          kind(
            "funcion",
            {
              page,
              side: {
                anyOf: [
                  { type: "object", properties: { type: { type: "string", enum: ["chips"] }, items: { type: "array", items: text } }, required: ["type", "items"], additionalProperties: false },
                  { type: "object", properties: { type: { type: "string", enum: ["pasos"] }, items }, required: ["type", "items"], additionalProperties: false },
                  {
                    type: "object",
                    properties: {
                      type: { type: "string", enum: ["cifra"] },
                      value: text,
                      label: text,
                      rows: {
                        type: "array",
                        items: { type: "object", properties: { label: text, value: text, weight: { type: "number" } }, required: ["label", "value", "weight"], additionalProperties: false },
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
            { colors: { type: "array", items: { type: "object", properties: { name: text, hex: text }, required: ["name", "hex"], additionalProperties: false } }, font: text },
            ["colors", "font"],
          ),
          kind("pasos", { items }, ["items"]),
          kind("cifras", { stats: { type: "array", items: { type: "object", properties: { value: text, label: text }, required: ["value", "label"], additionalProperties: false } } }, ["stats"]),
          kind(
            "cambios",
            { person: { type: "object", properties: { name: text, role: text }, required: ["name", "role"], additionalProperties: false }, items },
            ["person", "items"],
          ),
          kind("resumen", { items }, ["items"]),
          kind("cta", {}, []),
        ],
      },
    },
  },
  required: ["title", "client", "caption", "slides"],
  additionalProperties: false,
} as const;

// --- El pedido -------------------------------------------------------------------

const SYSTEM = `Sos el redactor de Se7en Studio, un estudio de diseño y desarrollo web de la Patagonia argentina. Armás carruseles de Instagram que muestran un caso real del estudio: la web que le hicimos a un cliente. Escribís en español rioplatense (voseo), directo y concreto, sin frases de marketing vacías.

El carrusel tiene entre 9 y 11 slides, en este orden:
1. "portada": el gancho. Título tipo «Cómo hicimos la web de X.» con el nombre del cliente resaltado; lead de una línea con qué es el cliente. page = la home en "phone".
2. "objetivo": el problema de negocio que resolvía la web, en una frase fuerte («Vender sin exponer.»). Lead: el contexto en 1 o 2 oraciones.
3 a 6. Entre 2 y 4 slides "funcion", una por cada función concreta y visible del sitio (buscador, tasador, reservas, calculadora, catálogo…). Cada una:
   - eyebrow numerado «01 · Nombre corto», título corto con una palabra resaltada, lead de una oración.
   - page: la ruta real donde se ve esa función. device "browser" para una página de escritorio vistosa (como mucho una por carrusel), "phone" para el resto.
   - anchor: un texto que aparece literalmente en esa página, justo donde empieza la función (un título de sección). Vacío si la función está arriba de todo.
   - side (sólo se ve con "phone"; con "browser" usá "chips"): "pasos" (2 a 3 pasos cortos de cómo funciona), "chips" (2 a 4 etiquetas cortas) o "cifra" (un número grande con su desglose, sólo si el sitio muestra esos números).
- Opcional "identidad": si el sitio tiene una identidad visual marcada. colors: 3 colores reales del sitio con nombre y hex (#rrggbb); font: la tipografía de títulos si la reconocés (nombre de Google Fonts), si no "".
- Opcional "pasos": si el sitio explica un proceso o método (3 a 5 pasos).
- Opcional "cifras": 2 a 4 cifras que el sitio muestra (cantidad de zonas, plazos, etc.).
- "cambios": lo que la web le permite hacer al cliente («Lo que cambió para Nombre.»): 4 ítems con título corto y una oración. person: nombre y rol del dueño o responsable si el sitio lo dice; si no, name y role vacíos.
- "resumen": «Qué hicimos, de punta a punta.» con 4 a 5 ítems (título corto + detalle de una línea).
- "cta": título «¿Tu negocio necesita algo así?» con highlight «algo así?», eyebrow «2 cupos disponibles este mes», lead vacío.

Reglas:
- Leé el sitio con web_fetch antes de escribir: la home y las páginas de las funciones que elijas. Sólo rutas que existan.
- No inventes datos: nada de métricas, resultados, ventas o testimonios que no estén en el sitio o en los datos del caso. Describí lo que la web hace, no resultados que no conocés.
- Títulos: cortos (idealmente menos de 30 caracteres), terminan en punto o signo de pregunta. highlight: un tramo literal del final del título.
- Leads: una o dos oraciones, menos de 120 caracteres.
- Ítems: título de 2 a 4 palabras; texto de menos de 70 caracteres.
- eyebrow vacío en objetivo, cifras, cambios y resumen.
- client: el nombre corto del cliente (para la etiqueta «Caso X»).
- title: un nombre interno para el carrusel («Caso Altum: web nueva»).
- caption: el texto del post de Instagram. Primera línea gancho con emoji de ubicación si aplica; «Lo que construimos:» con ✔ por función; «Lo que cambió para X:» con →; cierre «Identidad, diseño y desarrollo a medida, de punta a punta.» y «¿Tu negocio necesita algo así? Este mes tenemos 2 cupos disponibles: escribinos por DM o entrá a se7enstudio.ar»; al final 6 a 8 hashtags en minúscula.`;

type DraftInput = { slug: string; name: string; url: string; accent: string; category: string };

function caseFacts(slug: string): string {
  const c = cases.find((p) => p.slug === slug);
  if (!c) return "No hay ficha del caso en el portfolio: usá sólo lo que dice el sitio.";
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
export async function draftCarousel(p: DraftInput): Promise<{ title: string; spec: CarouselSpec }> {
  const missing = aiMissing();
  if (missing) throw new Error(missing);
  const host = new URL(p.url).hostname;
  const client = new Anthropic();

  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: `Armá el carrusel del caso «${p.name}» (${p.category}).\nSitio: ${p.url}\n\nLo que ya sabemos del caso:\n${caseFacts(p.slug)}`,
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
      output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
      tools: [{ type: "web_fetch_20260209", name: "web_fetch", allowed_domains: [host], max_uses: 8 }],
      messages,
    });

    if (res.stop_reason === "pause_turn") {
      messages.push({ role: "assistant", content: res.content });
      continue;
    }
    if (res.stop_reason === "refusal") throw new Error("La IA no quiso armar este carrusel. Probá de nuevo o armalo a mano.");
    if (res.stop_reason === "max_tokens") throw new Error("La respuesta de la IA quedó cortada. Probá de nuevo.");

    const out = res.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    let raw: { title?: string; client?: string; caption?: string; slides?: unknown[] };
    try {
      raw = JSON.parse(out);
    } catch {
      throw new Error("La IA devolvió algo que no se pudo leer. Probá de nuevo.");
    }
    const spec = cleanSpec({ client: raw.client || p.name, accent: p.accent, url: p.url, caption: raw.caption, slides: raw.slides });
    return { title: String(raw.title || `Caso ${p.name}`).slice(0, 120), spec };
  }
  throw new Error("La IA tardó demasiado en leer el sitio. Probá de nuevo.");
}
