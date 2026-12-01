// Verifica la validación de los carruseles de Instagram (lo que propone la IA y
// lo que se edita en el panel), y que el ejemplo de la tarea de GitHub siga valiendo:
// node scripts/check-carousel.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { cleanSpec, cleanSlide, cleanPath, cleanImage, slideFileName, blankSpec, isVideo } = await import("../lib/admin/carousel-shared.ts");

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

console.log("check-carousel: ok");
