// TEMPORAL (borrar al terminar): carga carruseles escritos a mano en la tabla carousels.
//   node --env-file=supa.env tmp-seed.mjs <carpeta con slug.json> [--dry]
// Cada archivo: { title, spec } (o el spec suelto, como scripts/carrusel/ejemplo.json).
// Imprime «slug id» por línea para después dispararlos.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const { cleanSpec } = await import("./lib/admin/carousel-shared.ts");
const [dir, flag] = process.argv.slice(2);
const dry = flag === "--dry";
const supabase = dry ? null : createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const slug = file.replace(/\.json$/, "");
  const raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
  const spec = cleanSpec(raw.spec ?? raw);
  const title = String(raw.title ?? `Caso ${spec.client}`).slice(0, 120);
  const id = `${slug}-${Date.now().toString(36)}`.slice(0, 80);
  if (dry) {
    console.log(`${slug} (dry) ${spec.slides.length} slides — ${title}`);
    continue;
  }
  const { error } = await supabase.from("carousels").insert({ id, project_slug: slug, title, spec, created_by: "franco" });
  if (error) throw new Error(`${slug}: ${error.message}`);
  console.log(`${slug} ${id}`);
  await new Promise((r) => setTimeout(r, 5));
}
