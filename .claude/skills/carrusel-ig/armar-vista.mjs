#!/usr/bin/env node
/**
 * Arma la vista previa (artefacto) de un carrusel ya renderizado con
 * scripts/carrusel.mjs: el post de Instagram con las slides deslizables, la
 * grilla con descarga de cada una, el zip armado en el navegador, el caption
 * y el reel con su botón de descarga. Siempre el mismo formato.
 *
 * Uso:
 *   node armar-vista.mjs --spec spec.json --out <carpeta del render> --dest <carpeta de la vista> \
 *     [--handle se7en.studio] [--place "Altum · Río Negro"] [--prefix altum]
 *
 * Lee de --out: 01.mp4/02.jpg…, reel.mp4 y caption.txt (el caption con los
 * hashtags en la última línea). Escribe en --dest: <prefix>-carrusel.html y
 * media/ (archivos + pósters). Imprime el mapa `files` para publicar con la
 * herramienta Artifact (con capabilities {downloads: true}).
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const SPEC = arg("--spec"), OUT = arg("--out"), DEST = arg("--dest");
if (!SPEC || !OUT || !DEST) { console.error("Uso: --spec spec.json --out <render> --dest <vista>"); process.exit(1); }
const spec = JSON.parse(readFileSync(SPEC, "utf8"));
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const prefix = arg("--prefix", slug(spec.client || "carrusel"));
const handle = arg("--handle", "se7en.studio");
const place = arg("--place", spec.client || "");
const host = (() => { try { return new URL(spec.url).host.replace(/^www\./, ""); } catch { return ""; } })();

// Qué dice cada miniatura: el tramo del eyebrow sin el número, o el tipo; abajo, el título.
const KIND = { portada: "Portada", objetivo: "Objetivo", foto: "Foto / video", funcion: "Función", identidad: "Identidad", pasos: "Pasos", cifras: "Cifras", cambios: "Lo que cambió", resumen: "Resumen", comparacion: "Comparación", frase: "Frase", cta: "Cierre" };
const files = readdirSync(OUT).filter((f) => /^\d\d\.(mp4|jpg|png)$/.test(f)).sort();
if (files.length !== spec.slides.length) console.warn(`⚠ hay ${files.length} archivos y ${spec.slides.length} slides en el spec`);
const slides = files.map((f, i) => {
  const s = spec.slides[i] || {};
  const eb = String(s.eyebrow || "").replace(/^\s*\d+\s*·\s*/, "").trim();
  const t = s.kind === "portada" ? "Portada" : s.kind === "cta" ? "Cierre" : eb || KIND[s.kind] || `Slide ${i + 1}`;
  return { f, t, d: String(s.title || "").slice(0, 60) };
});

mkdirSync(join(DEST, "media"), { recursive: true });
const map = {};
const put = (name, src) => { copyFileSync(src, join(DEST, "media", name)); map[`media/${name}`] = `media/${name}`; };
const poster = (src, name, at) => {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", src, "-frames:v", "1", "-q:v", "4", join(DEST, "media", name)]);
  map[`media/${name}`] = `media/${name}`;
};
for (const s of slides) {
  put(s.f, join(OUT, s.f));
  if (s.f.endsWith(".mp4")) poster(join(OUT, s.f), s.f.replace(".mp4", "-poster.jpg"), 3);
}
const hasReel = existsSync(join(OUT, "reel.mp4"));
if (hasReel) { put("reel.mp4", join(OUT, "reel.mp4")); poster(join(OUT, "reel.mp4"), "reel-poster.jpg", 4); }
const capText = existsSync(join(OUT, "caption.txt")) ? readFileSync(join(OUT, "caption.txt"), "utf8").trim() : String(spec.caption || "").trim();
writeFileSync(join(DEST, "media", "caption.txt"), capText + "\n");
map["media/caption.txt"] = "media/caption.txt";

// Los hashtags (última línea que empieza con #) van en azul, aparte.
const lines = capText.split("\n");
const tagsLine = /^#/.test(lines.at(-1) || "") ? lines.pop() : "";
const zip = `${prefix}-carrusel.zip`;
const data = {
  slides, handle, place, prefix, zip,
  caption: lines.join("\n") + (tagsLine ? "\n\n" : ""), tags: tagsLine,
  reelNote: host ? `Incluye la grabación real de ${host}` : "Incluye las grabaciones del sitio",
};
const here = dirname(fileURLToPath(import.meta.url));
let html = readFileSync(join(here, "vista-previa.html"), "utf8")
  .replaceAll("__CLIENT__", (spec.client || "").replace(/[<&]/g, ""))
  .replace("__ZIP__", zip)
  .replace("__DATA__", JSON.stringify(data).replace(/</g, "\\u003c"));
if (!hasReel) html = html.replace(/<div class="reel">[\s\S]*?<\/section>/, "</section>");
const page = join(DEST, `${prefix}-carrusel.html`);
writeFileSync(page, html);

for (const [k] of Object.entries(map)) {
  const mb = statSync(join(DEST, k)).size / 1048576;
  if (mb > 16) console.warn(`⚠ ${k} pesa ${mb.toFixed(1)} MB: el artefacto acepta hasta 16 MB por archivo`);
}
console.log(`✓ ${page}`);
console.log("files:", JSON.stringify(map));
