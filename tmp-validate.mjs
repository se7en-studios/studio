// TEMPORAL (borrar al terminar): valida un carrusel con la misma validación del panel.
//   node tmp-validate.mjs ruta/al/carrusel.json
import { readFileSync } from "node:fs";
const { cleanSpec, slideFileName } = await import("./lib/admin/carousel-shared.ts");
const file = process.argv[2];
const raw = JSON.parse(readFileSync(file, "utf8"));
const spec = cleanSpec(raw.spec ?? raw);
const lost = [];
spec.slides.forEach((s, i) => {
  const orig = (raw.spec ?? raw).slides[i];
  if (orig.highlight && !s.highlight) lost.push(`slide ${i + 1}: el resaltado «${orig.highlight}» no está dentro del título`);
});
console.log(`OK ${file}: ${spec.slides.length} slides → ${spec.slides.map(slideFileName).join(" ")}`);
for (const l of lost) console.log(`  ⚠ ${l}`);
