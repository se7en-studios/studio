// Verifica la validación de los carruseles de Instagram (lo que propone la IA y
// lo que se edita en el panel), y que el ejemplo de la tarea de GitHub siga valiendo:
// node scripts/check-carousel.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { cleanSpec, cleanSlide, cleanPath, cleanImage, cleanMedia, slideFileName, blankSpec, isVideo, isVideoRef, PERSPECTIVES, planSchedule, missingPerspectives, captionStats, FORMATS, carouselLabel } = await import("../lib/admin/carousel-shared.ts");

// El ejemplo de .github/workflows/carruseles.yml es un carrusel válido y queda igual.
const example = JSON.parse(readFileSync(new URL("./carrusel/ejemplo.json", import.meta.url), "utf8"));
const clean = cleanSpec(example);
assert.equal(clean.slides.length, example.slides.length);
assert.deepEqual(clean.slides.map((s) => s.kind), example.slides.map((s) => s.kind));
assert.deepEqual(
  clean.slides.map(slideFileName),
  ["01.mp4", "02.png", "03.mp4", "04.png", "05.mp4", "06.mp4", "07.png", "08.png", "09.png", "10.png", "11.png"],
);

// Un carrusel en blanco valida.
const blank = blankSpec({ name: "Altum", url: "https://altumsci.com.ar/", accent: "#C9A36A" });
assert.equal(cleanSpec(blank).url, "https://altumsci.com.ar");
assert.equal(cleanSpec(blank).accent, "#c9a36a");

// Rutas e imágenes: nada que salga del sitio ni del bucket.
assert.equal(cleanPath("servicios"), "/servicios");
assert.equal(cleanPath("https://otro.com/x?y=1"), "/x?y=1");
assert.equal(cleanImage("/projects/a.jpg"), "/projects/a.jpg");
assert.equal(cleanImage("panel:carruseles/a-1/fotos/x.jpg"), "panel:carruseles/a-1/fotos/x.jpg");
assert.equal(cleanImage("panel:../otro/x.jpg"), null);
assert.equal(cleanImage("/../../etc/passwd"), null);
assert.equal(cleanImage("javascript:alert(1)"), null);
assert.equal(cleanImage("http://inseguro.com/x.jpg"), null);

// El resaltado sólo vale si está dentro del título.
const base = { eyebrow: "", lead: "" };
assert.equal(cleanSlide({ kind: "cta", ...base, title: "¿Algo así?", highlight: "así?" }, 1).highlight, "así?");
assert.equal(cleanSlide({ kind: "cta", ...base, title: "¿Algo así?", highlight: "otra cosa" }, 1).highlight, "");

// Mínimos y tipos.
assert.throws(() => cleanSlide({ kind: "cta", ...base, title: " " }, 4), /slide 4 necesita un título/);
assert.throws(() => cleanSlide({ kind: "magia", ...base, title: "x" }, 2), /tipo desconocido/);
assert.throws(() => cleanSlide({ kind: "pasos", ...base, title: "x", items: [{ title: "a" }] }, 3), /al menos 3/);
assert.throws(() => cleanSlide({ kind: "identidad", ...base, title: "x", colors: [{ name: "a", hex: "rojo" }] }, 5), /2 colores/);
assert.throws(() => cleanSpec({ ...example, slides: example.slides.slice(0, 2) }), /al menos 3/);
assert.throws(() => cleanSpec({ ...example, url: "altum" }), /URL/);

// Una función con un dispositivo desconocido cae en celular; los chips se recortan a 4.
const f = cleanSlide({ kind: "funcion", ...base, title: "x", page: { path: "/a", device: "tablet" }, side: { type: "chips", items: ["1", "2", "3", "4", "5"] } }, 1);
assert.equal(f.page.device, "phone");
assert.equal(f.page.anchor, "");
assert.equal(f.side.items.length, 4);
assert.equal(isVideo(f), true);

// Fotos y videos: la slide sale en video sólo si lo que lleva es un video.
const foto = (media) => cleanSlide({ kind: "foto", ...base, title: "x", media }, 1);
assert.equal(isVideo(foto("/projects/videos/a.mp4")), true);
assert.equal(isVideo(foto("panel:sentinel/contenido/abc-clip.MOV")), true);
assert.equal(isVideo(foto("https://x.supabase.co/a.mp4?token=1")), true);
assert.equal(isVideo(foto("/projects/a.jpg")), false);
assert.equal(isVideo(foto(null)), false);
assert.equal(slideFileName(foto("/projects/videos/a.webm"), 2), "03.mp4");
assert.equal(isVideo(cleanSlide({ kind: "objetivo", ...base, title: "x", image: "/v.mp4" }, 1)), true);
assert.equal(isVideoRef("/a.mp4.jpg"), false);
// Los archivos de las carpetas del proyecto valen; nada que suba de carpeta.
assert.equal(cleanMedia("panel:sentinel/contenido/x.mp4"), "panel:sentinel/contenido/x.mp4");
assert.equal(cleanMedia("panel:sentinel/../carruseles/x.mp4"), null);
assert.equal(cleanMedia("panel:x.mp4"), null);
// Logo, retrato y fondo de portada: sólo imágenes.
assert.equal(cleanImage("/projects/videos/a.mp4"), null);
assert.equal(cleanSlide({ kind: "portada", ...base, title: "x", page: { path: "/" }, bg: "/v.mp4" }, 1).bg, null);
// Perspectiva: una conocida o «caso»; los carruseles viejos (sin perspectiva) son «caso».
assert.equal(cleanSpec({ ...example, perspective: "usuario" }).perspective, "usuario");
assert.equal(cleanSpec({ ...example, perspective: "otra" }).perspective, "caso");
assert.equal(clean.perspective, "caso");
assert.equal(new Set(PERSPECTIVES.map((p) => p.id)).size, PERSPECTIVES.length);

// Agendar en lote: alterna proyectos, uno cada N días, saltea los días ocupados.
const plan = planSchedule(
  [{ id: "a1", project_slug: "a" }, { id: "a2", project_slug: "a" }, { id: "a3", project_slug: "a" }, { id: "b1", project_slug: "b" }],
  "2026-12-30",
  2,
  new Set(["2027-01-01"]),
);
assert.deepEqual(plan.map((x) => x.item.id), ["a1", "b1", "a2", "a3"]);
assert.deepEqual(plan.map((x) => x.date), ["2026-12-30", "2027-01-02", "2027-01-04", "2027-01-06"]);
assert.equal(planSchedule([], "2026-12-30", 2, new Set()).length, 0);
assert.equal(planSchedule([{ project_slug: "a" }, { project_slug: "a" }], "2026-12-30", 0, new Set())[1].date, "2026-12-31");

// Lo que le falta a cada proyecto (lo que arma el piloto): en orden, y un carrusel viejo sin perspectiva cuenta como «caso».
const falta = missingPerspectives(["a", "b"], [{ project_slug: "a", perspective: undefined }, { project_slug: "a", perspective: "usuario" }]);
assert.equal(falta.length, 6 * 2 - 2);
assert.deepEqual(falta[0], { slug: "a", perspective: "cliente" });
assert.equal(falta.some((f) => f.slug === "a" && (f.perspective === "caso" || f.perspective === "usuario")), false);
assert.deepEqual(falta[4], { slug: "b", perspective: "caso" });

// Caption: caracteres con emojis contados como uno, hashtags sólo los de verdad.
assert.deepEqual(captionStats("Hola 📍 Río Negro\n#diseño #web_ar #2026 precio#no"), { chars: 48, hashtags: 3 });
assert.deepEqual(captionStats(""), { chars: 0, hashtags: 0 });

// Tema libre: plantilla válida o null, el tema recortado, y la etiqueta de la portada.
const libre = cleanSpec({ ...example, format: "mitos", topic: "  «Con Instagram me alcanza»  " });
assert.equal(libre.format, "mitos");
assert.equal(libre.topic, "«Con Instagram me alcanza»");
assert.equal(carouselLabel(libre), "Mito vs realidad");
assert.equal(cleanSpec({ ...example, format: "inventado" }).format, null);
assert.equal(carouselLabel(clean), "Caso de estudio");
assert.equal(new Set(FORMATS.map((f) => f.id)).size, FORMATS.length);
assert.ok(FORMATS.every((f) => f.ideas.length >= 3 && f.hint));

// Comparación: 2 a 5 ítems por columna, recortados; frase: sólo textos.
const cmp = cleanSlide({ kind: "comparacion", ...base, title: "¿Plantilla o a medida?", left: { label: "Plantilla", items: ["a", "", "b", "c", "d", "e", "f"] }, right: { label: "A medida", items: ["x", "y"] } }, 3);
assert.deepEqual(cmp.left.items, ["a", "b", "c", "d", "e"]);
assert.equal(cmp.right.label, "A medida");
assert.throws(() => cleanSlide({ kind: "comparacion", ...base, title: "x", left: { label: "a", items: ["1"] }, right: { label: "b", items: ["1", "2"] } }, 4), /slide 4 \(comparación\).*izquierda/);
assert.equal(isVideo(cmp), false);
assert.equal(slideFileName(cleanSlide({ kind: "frase", ...base, title: "Tu web no es un folleto." }, 1), 0), "01.png");

console.log("check-carousel: ok");
