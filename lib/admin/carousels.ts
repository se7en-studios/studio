// Carruseles de Instagram de los casos (tabla carousels + archivos en el bucket
// `panel`). Igual que panel.ts usa la service role key: NUNCA importar este
// archivo desde un componente de cliente (los tipos de carousel-shared sí).
import type { LeadOwner } from "./db";
import { BUCKET, client, failMissing, safeName, sign } from "./panel";
import { projects as cases } from "@/data/projects";
import { team } from "@/data/team";
import {
  cleanMedia,
  cleanSpec,
  isVideo,
  isVideoRef,
  isLiveRef,
  freshenMedia,
  cleanIgHandles,
  liveRef,
  planSchedule,
  REEL,
  LINKEDIN_PDF,
  isExtraFile,
  linkedinAuthor,
  type MediaOption,
  slideFileName,
  type Carousel,
  type CarouselSpec,
  type CarouselStatus,
} from "./carousel-shared";

const COLUMNS =
  "id, project_slug, title, status, spec, files, error, created_at, updated_at, generated_at, requested_at, content_post_id";
export const NOT_READY = "Falta correr supabase/carousel.sql en Supabase.";
const fail = failMissing(NOT_READY);

type StoredFile = { path: string; name: string; size: number; mime: string };
type Row = Omit<Carousel, "files"> & { files: StoredFile[] };

/** Carpeta de un carrusel dentro del bucket. */
const folder = (id: string) => `carruseles/${id}`;

async function withUrls(rows: Row[]): Promise<Carousel[]> {
  const urls = await sign(rows.flatMap((r) => r.files.map((f) => f.path)));
  return rows.map((r) => ({
    ...r,
    files: r.files.map((f) => ({
      name: f.name,
      size: f.size,
      mime: f.mime,
      url: urls.get(f.path) ?? null,
    })),
  }));
}

/** Todos los carruseles, el último tocado primero, sin firmar archivos (para la lista). */
export async function listCarousels(): Promise<Omit<Carousel, "files">[]> {
  const { data, error } = await client()
    .from("carousels")
    .select(
      "id, project_slug, title, status, spec, error, created_at, updated_at, generated_at, requested_at, content_post_id",
    )
    .order("updated_at", { ascending: false });
  if (error) fail(error);
  return data as Omit<Carousel, "files">[];
}

/** Un carrusel con una URL firmada por archivo, o null si no existe. */
/**
 * Las capturas y videos guardados del sitio de cada caso (/public/projects),
 * con su equivalente en vivo del mismo sitio y dispositivo. Son de cuando se
 * grabaron (pueden mostrar una versión vieja): los carruseles que todavía los
 * usan pasan a sacarlos en vivo al abrirse y al generarse.
 */
const STALE_SITE_MEDIA = new Map<string, string>(
  cases.flatMap((c) =>
    (
      [
        [c.image, liveRef("browser", false, c.url)],
        [c.video?.mp4, liveRef("browser", true, c.url)],
        [c.video?.webm, liveRef("browser", true, c.url)],
        [c.screens?.tablet, liveRef("browser", false, c.url)],
        [c.screens?.mobile, liveRef("phone", false, c.url)],
        [c.screenVideos?.tablet?.mp4, liveRef("browser", true, c.url)],
        [c.screenVideos?.mobile?.mp4, liveRef("phone", true, c.url)],
        [c.screenVideos?.mobile?.webm, liveRef("phone", true, c.url)],
      ] as [string | undefined, string][]
    ).filter((e): e is [string, string] => Boolean(e[0])),
  ),
);

/** El spec con lo viejo del sitio cambiado por lo en vivo. */
const fresh = <T extends { slides: CarouselSpec["slides"] }>(spec: T): T =>
  freshenMedia(spec, STALE_SITE_MEDIA);

export async function getCarousel(id: string): Promise<Carousel | null> {
  const { data, error } = await client()
    .from("carousels")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) fail(error);
  if (!data) return null;
  const row = data as Row;
  return (await withUrls([{ ...row, spec: fresh(row.spec) }]))[0];
}

/** La fila cruda (rutas de Storage, sin firmar), para el script y el pase a Contenido. */
async function getRow(id: string): Promise<Row | null> {
  const { data, error } = await client()
    .from("carousels")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) fail(error);
  return data as Row | null;
}

export async function insertCarousel(
  slug: string,
  title: string,
  spec: CarouselSpec,
  /** null: lo armó el piloto automático, no una persona. */
  by: LeadOwner | null,
): Promise<Carousel> {
  const id = `${slug}-${Date.now().toString(36)}`.slice(0, 80);
  const { data, error } = await client()
    .from("carousels")
    .insert({
      id,
      project_slug: slug,
      title: title.slice(0, 120),
      spec: cleanSpec(spec),
      created_by: by,
    })
    .select(COLUMNS)
    .single();
  if (error) fail(error);
  return { ...(data as Row), files: [] };
}

/** Guarda los textos. No toca los archivos: los que ya se generaron quedan hasta la próxima generación. */
export async function updateSpec(
  id: string,
  title: string,
  spec: CarouselSpec,
): Promise<boolean> {
  // Con quién se publica en colaboración lo maneja la tarjeta de Instagram
  // (setIgCollab): guardar los textos no lo pisa con un valor viejo del editor.
  const current = await client()
    .from("carousels")
    .select("spec")
    .eq("id", id)
    .maybeSingle();
  if (current.error) fail(current.error);
  if (!current.data) return false;
  const igCollab = cleanIgHandles(
    (current.data.spec as { igCollab?: unknown }).igCollab,
  );
  const { data, error } = await client()
    .from("carousels")
    .update({
      title: title.slice(0, 120),
      spec: { ...cleanSpec(spec), igCollab },
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) fail(error);
  return Boolean(data);
}

/**
 * Con quién se publica en colaboración en Instagram. No toca updated_at: no es
 * parte de lo que se dibuja, así que no pide volver a generar.
 */
export async function setIgCollab(
  id: string,
  handles: unknown,
): Promise<string[]> {
  const current = await client()
    .from("carousels")
    .select("spec")
    .eq("id", id)
    .maybeSingle();
  if (current.error) fail(current.error);
  if (!current.data) throw new Error("Ese carrusel no existe.");
  const igCollab = cleanIgHandles(handles);
  const { error } = await client()
    .from("carousels")
    .update({ spec: { ...(current.data.spec as object), igCollab } })
    .eq("id", id);
  if (error) fail(error);
  return igCollab;
}

export async function setStatus(
  id: string,
  status: CarouselStatus,
  err: string | null = null,
) {
  // Sin tocar updated_at: es «cuándo se editó». Si un cambio de estado lo moviera,
  // el editor creería que hubo cambios después de generar (y lo remontaría).
  const patch: Record<string, unknown> = { status, error: err };
  if (status === "en_cola") patch.requested_at = new Date().toISOString();
  const { error } = await client().from("carousels").update(patch).eq("id", id);
  if (error) fail(error);
}

/** Borra el carrusel y sus archivos. Devuelve el título para el registro, o null si no existía. */
export async function removeCarousel(id: string): Promise<string | null> {
  const row = await getRow(id);
  if (!row) return null;
  // Si ya está agendado en Contenido, el post usa estos archivos: quedan.
  if (!row.content_post_id) await removeFolder(id);
  const { error } = await client().from("carousels").delete().eq("id", id);
  if (error) fail(error);
  // Lo que estaba en la cola de Instagram y no salió, se va con el carrusel
  // (lo publicado queda: es el registro de sus métricas). Sin la tabla, nada.
  await client()
    .from("ig_publications")
    .delete()
    .eq("carousel_id", id)
    .neq("status", "publicado");
  return row.title;
}

async function removeFolder(id: string, keep: Set<string> = new Set()) {
  const bucket = client().storage.from(BUCKET);
  // Dos niveles: carruseles/<id>/<tanda>/<archivo> y carruseles/<id>/fotos/<archivo>.
  const top = await bucket.list(folder(id), { limit: 1000 });
  const paths: string[] = [];
  for (const entry of top.data ?? []) {
    const sub = await bucket.list(`${folder(id)}/${entry.name}`, {
      limit: 1000,
    });
    if (sub.data?.length)
      for (const f of sub.data)
        paths.push(`${folder(id)}/${entry.name}/${f.name}`);
    else paths.push(`${folder(id)}/${entry.name}`);
  }
  const gone = paths.filter(
    (p) => !keep.has(p) && !p.startsWith(`${folder(id)}/fotos/`),
  );
  if (gone.length) {
    const res = await bucket.remove(gone);
    if (res.error)
      console.error("[carruseles] borrar archivos viejos:", res.error.message);
  }
}

// --- Lo que usa la tarea de GitHub ------------------------------------------

/**
 * El carrusel listo para dibujar: los textos y cada imagen como URL que el
 * script pueda bajar (las del panel firmadas, las del sitio con el dominio).
 */
export async function specForRender(
  id: string,
  origin: string,
): Promise<{
  spec: CarouselSpec;
  files: string[];
  author: {
    name: string;
    role: string;
    photo: string;
    linkedin: string;
  } | null;
} | null> {
  const row = await getRow(id);
  if (!row) return null;
  const spec = fresh(cleanSpec(row.spec));
  const refs = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string" && v.startsWith("panel:")) refs.add(v.slice(6));
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(spec.slides);
  const signed = await sign([...refs]);
  const resolve = (v: unknown): unknown => {
    if (typeof v === "string" && v.startsWith("panel:"))
      return signed.get(v.slice(6)) ?? null;
    if (
      typeof v === "string" &&
      /^\/[\w./-]+\.(jpe?g|png|webp|avif|svg|mp4|webm|mov|m4v)$/i.test(v)
    )
      return `${origin}${v}`;
    if (Array.isArray(v)) return v.map(resolve);
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([k, x]) => [k, resolve(x)]),
      );
    return v;
  };
  // Quién publica el PDF de LinkedIn desde su perfil personal (Franco o Fede): su firma va en cada slide.
  const me = team.find((t) => t.id === linkedinAuthor(spec.linkedinBy).me.team);
  return {
    spec: { ...spec, slides: resolve(spec.slides) as CarouselSpec["slides"] },
    files: spec.slides.map(slideFileName),
    author: me
      ? {
          name: me.name ?? "Franco Riquero",
          role: `${me.role} · Se7en Studio`,
          photo: `${origin}${me.imageUrl}`,
          linkedin: me.linkedin ?? "",
        }
      : null,
  };
}

/** Una URL firmada de subida por cada archivo que va a dibujar la tarea. */
export async function renderUploadTargets(id: string, names: string[]) {
  const bucket = client().storage.from(BUCKET);
  const batch = Date.now().toString(36);
  return Promise.all(
    names.map(async (name) => {
      const path = `${folder(id)}/${batch}/${safeName(name)}`;
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error || !data)
        throw new Error(error?.message ?? "No se pudo preparar la subida");
      return { name, path, url: data.signedUrl };
    }),
  );
}

const MIME: Record<string, string> = {
  png: "image/png",
  mp4: "video/mp4",
  jpg: "image/jpeg",
};

/**
 * La tarea terminó: guarda los archivos nuevos (ya subidos) en el orden del
 * carrusel y borra los de la generación anterior.
 */
export async function saveRender(
  id: string,
  uploaded: { name: string; path: string; size: number }[],
) {
  const row = await getRow(id);
  if (!row) throw new Error("Ese carrusel no existe.");
  const byName = new Map(uploaded.map((u) => [u.name, u]));
  // Las slides que dibujó la tarea (01, 02…, seguidas), no las del spec de ahora:
  // si se editó mientras se generaba, los archivos son de la versión que se generó.
  const want = [...byName.keys()].filter((n) => /^\d{2}\./.test(n)).sort();
  if (want.length < 3 || want.some((n, i) => Number.parseInt(n, 10) !== i + 1))
    throw new Error("Faltan slides en lo que subió la tarea.");
  const files: StoredFile[] = [];
  for (const name of want) {
    const u = byName.get(name);
    if (!u || !u.path.startsWith(`${folder(id)}/`))
      throw new Error(`Falta ${name}.`);
    files.push({
      path: u.path,
      name,
      size: Math.max(0, Math.round(u.size)),
      mime: MIME[name.split(".").pop() ?? ""] ?? "application/octet-stream",
    });
  }
  // Los extras (el reel y el PDF de LinkedIn) son opcionales (si fallaron al armarse, el carrusel sale igual) y van al final.
  for (const [name, mime] of [
    [REEL, "video/mp4"],
    [LINKEDIN_PDF, "application/pdf"],
  ] as const) {
    const extra = byName.get(name);
    if (extra?.path.startsWith(`${folder(id)}/`))
      files.push({
        path: extra.path,
        name,
        size: Math.max(0, Math.round(extra.size)),
        mime,
      });
  }
  // «Generado» = cuando se pidió la generación (ahí se tomaron los textos): lo
  // que se guarde después queda como cambio sin generar. updated_at no se toca.
  const { error } = await client()
    .from("carousels")
    .update({
      files,
      status: "listo",
      error: null,
      generated_at: row.requested_at ?? new Date().toISOString(),
    })
    .eq("id", id);
  if (error) fail(error);
  // Los de la generación anterior se borran, salvo que un post de Contenido los use.
  const keep = new Set(files.map((f) => f.path));
  if (row.content_post_id) {
    const post = await client()
      .from("content_posts")
      .select("files")
      .eq("id", row.content_post_id)
      .maybeSingle();
    for (const f of (post.data as { files: StoredFile[] } | null)?.files ?? [])
      keep.add(f.path);
    if (post.error) return; // ante la duda, no se borra nada
  }
  await removeFolder(id, keep);
}

// --- Para publicar en Instagram ------------------------------------------------------

/**
 * Lo que necesita el publicador de un carrusel generado: el caption y cada
 * archivo con una URL firmada que Instagram pueda bajar (dura una hora: alcanza
 * para crear los contenedores; Instagram copia el archivo al recibirlo).
 */
export async function carouselForPublish(id: string): Promise<{
  title: string;
  spec: CarouselSpec;
  files: { name: string; mime: string; url: string }[];
} | null> {
  const row = await getRow(id);
  if (!row) return null;
  if (row.status !== "listo" || !row.files.length)
    throw new Error("Primero hay que generar el carrusel.");
  const urls = await sign(row.files.map((f) => f.path));
  const files = row.files.map((f) => {
    const url = urls.get(f.path);
    if (!url)
      throw new Error(
        `No se pudo preparar ${f.name} para Instagram. Probá de nuevo.`,
      );
    return { name: f.name, mime: f.mime, url };
  });
  return { title: row.title, spec: cleanSpec(row.spec), files };
}

// --- Material del proyecto -------------------------------------------------------

/**
 * Las fotos y videos que hay de un proyecto: los del caso en la web (portada,
 * capturas, galería, recorridos) y los subidos a sus carpetas del panel. Es lo
 * que la IA elige para las slides de foto/video y lo que el editor ofrece.
 */
/**
 * El material para los carruseles de tema libre del estudio: de cada caso del
 * portfolio, lo que mejor queda en vertical (celular, galería) y la portada.
 */
export function studioMedia(): MediaOption[] {
  const out: MediaOption[] = [];
  const add = (ref: string | undefined, label: string) =>
    ref &&
    out.push({
      ref,
      type: isVideoRef(ref) ? "video" : "image",
      label,
      // Lo en vivo no tiene vista previa: se saca al generar.
      url: isLiveRef(ref) ? null : ref,
    });
  for (const c of cases) {
    // El sitio, en vivo (las capturas guardadas en /public pueden ser de una versión vieja).
    add(
      liveRef("phone", true, c.url),
      `${c.name}: video actual del sitio en celular, haciendo scroll (se graba al generar)`,
    );
    add(
      liveRef("phone", false, c.url),
      `${c.name}: captura actual del sitio en celular (se saca al generar)`,
    );
    const shot = c.gallery?.shots.find((s) => s.kind === "mobile");
    add(shot?.src, `${c.name}: ${shot?.alt ?? "galería"}`);
  }
  return out;
}

export async function projectMedia(slug: string): Promise<MediaOption[]> {
  const out: MediaOption[] = [];
  const add = (ref: string | undefined, label: string) =>
    ref &&
    !out.some((m) => m.ref === ref) &&
    out.push({
      ref,
      type: isVideoRef(ref) ? "video" : "image",
      label,
      url: isLiveRef(ref) ? null : ref,
    });
  // El sitio del proyecto, en vivo: scripts/carrusel.mjs lo captura al generar,
  // así nunca sale una versión vieja (las capturas y videos guardados en /public
  // quedan desactualizados cuando el sitio cambia). La de escritorio primero:
  // es la que va de fondo en la portada.
  add(
    liveRef("browser"),
    "Captura actual del sitio en escritorio (se saca al generar)",
  );
  add(
    liveRef("phone", true),
    "Video actual del sitio en celular, haciendo scroll (se graba al generar)",
  );
  add(
    liveRef("phone"),
    "Captura actual del sitio en celular (se saca al generar)",
  );
  add(
    liveRef("browser", true),
    "Video actual del sitio en escritorio, haciendo scroll (se graba al generar)",
  );
  // La galería del caso: pantallas internas (paneles, apps) que no se pueden capturar en vivo.
  const c = cases.find((p) => p.slug === slug);
  for (const s of c?.gallery?.shots ?? []) add(s.src, `Galería: ${s.alt}`);
  // Las carpetas del panel (documentos no: son PDFs y contratos).
  const { data } = await client()
    .from("panel_files")
    .select("path, name, mime, folder")
    .eq("project_slug", slug)
    .neq("folder", "documentos")
    .or("mime.like.image/*,mime.like.video/*")
    .order("created_at", { ascending: false })
    .limit(30);
  const rows = (data ?? []) as {
    path: string;
    name: string;
    mime: string;
    folder: string;
  }[];
  const urls = await sign(rows.map((r) => r.path));
  for (const r of rows) {
    const video = r.mime.startsWith("video/");
    // El video se reconoce por la extensión (isVideoRef): uno sin .mp4/.mov/.webm no sirve.
    if (
      !cleanMedia(`panel:${r.path}`) ||
      /svg/.test(r.mime) ||
      video !== isVideoRef(r.path)
    )
      continue;
    out.push({
      ref: `panel:${r.path}`,
      type: video ? "video" : "image",
      label: `Panel · ${r.folder}: ${r.name}`,
      url: urls.get(r.path) ?? null,
    });
  }
  return out;
}

// --- Fotos subidas desde el editor ---------------------------------------------

/** URL firmada para subir una foto (fondo del objetivo, retrato, logo) desde el navegador. */
export async function photoUploadTarget(id: string, name: string) {
  const path = `${folder(id)}/fotos/${Date.now().toString(36)}-${safeName(name)}`;
  const { data, error } = await client()
    .storage.from(BUCKET)
    .createSignedUploadUrl(path);
  if (error || !data)
    throw new Error(error?.message ?? "No se pudo preparar la subida");
  return { ref: `panel:${path}`, url: data.signedUrl };
}

/** Para mostrar en el editor las fotos del panel que usa un carrusel. */
export async function signRefs(
  refs: string[],
): Promise<Record<string, string>> {
  const paths = refs
    .filter((r) => r.startsWith("panel:"))
    .map((r) => r.slice(6));
  const urls = await sign(paths);
  return Object.fromEntries([...urls].map(([p, u]) => [`panel:${p}`, u]));
}

// --- Pase a Contenido ------------------------------------------------------------

/**
 * Agenda el carrusel en el calendario de Contenido: un post tipo carrusel con
 * los mismos archivos (no se copian: el post apunta a las mismas rutas) y el caption.
 */
export async function toContentPost(
  id: string,
  postDate: string,
): Promise<{ postId: string; title: string }> {
  const row = await getRow(id);
  if (!row) throw new Error("Ese carrusel no existe.");
  const slides = row.files.filter((f) => !isExtraFile(f.name));
  const reel = row.files.find((f) => f.name === REEL);
  if (row.status !== "listo" || !slides.length)
    throw new Error("Primero hay que generar el carrusel.");
  const spec = cleanSpec(row.spec);
  const videos = spec.slides
    .map((s, i) => (isVideo(s) ? String(i + 1).padStart(2, "0") : null))
    .filter(Boolean);
  const postId = `${postDate}-carrusel-${id.slice(-8)}`;
  const { error } = await client()
    .from("content_posts")
    .upsert({
      id: postId,
      post_date: postDate,
      kind: "carrusel",
      title: row.title,
      steps: `Subí los ${slides.length} archivos en orden (01, 02, …) como un solo carrusel.`,
      tips: [
        ...(reel
          ? [
              "Hay un reel del mismo carrusel (reel.mp4) en /admin/carruseles: subilo otro día como reel, con música de Instagram.",
            ]
          : []),
        ...(videos.length
          ? [
              `${videos.join(", ")} son videos: Instagram los acepta mezclados con las imágenes.`,
            ]
          : []),
        "Si Instagram recorta, elegí el formato 4:5 (1080×1350) al subir.",
      ],
      caption: spec.caption,
      files: slides,
    });
  if (error)
    failMissing("Falta correr supabase/content.sql en Supabase.")(error);
  const linked = await client()
    .from("carousels")
    .update({ content_post_id: postId })
    .eq("id", id);
  if (linked.error) fail(linked.error);
  return { postId, title: row.title };
}

/**
 * Agenda en Contenido todos los carruseles listos que todavía no están
 * agendados: uno cada `every` días desde `start`, alternando proyectos y
 * salteando los días que ya tienen un carrusel.
 */
export async function scheduleAllReady(
  start: string,
  every: number,
): Promise<{ id: string; title: string; date: string }[]> {
  const { data, error } = await client()
    .from("carousels")
    .select("id, project_slug, title, created_at")
    .eq("status", "listo")
    .is("content_post_id", null)
    .order("created_at");
  if (error) fail(error);
  const ready = (data ?? []) as {
    id: string;
    project_slug: string;
    title: string;
  }[];
  if (!ready.length) return [];
  const posts = await client()
    .from("content_posts")
    .select("post_date")
    .eq("kind", "carrusel")
    .gte("post_date", start);
  if (posts.error)
    failMissing("Falta correr supabase/content.sql en Supabase.")(posts.error);
  const busy = new Set(
    ((posts.data ?? []) as { post_date: string }[]).map((p) => p.post_date),
  );
  const done: { id: string; title: string; date: string }[] = [];
  // De a uno: si uno falla, los anteriores quedan agendados y se avisa cuál.
  for (const { item, date } of planSchedule(ready, start, every, busy)) {
    await toContentPost(item.id, date);
    done.push({ id: item.id, title: item.title, date });
  }
  return done;
}

/** Cuánto puede tardar una generación antes de darla por trabada (la tarea corta a los 25 min). */
export const STUCK_MINUTES = 30;

/** Trabada: en cola o generando hace más de lo que puede durar la tarea de GitHub. */
export function isStuck(c: Pick<Carousel, "status" | "requested_at" | "updated_at">) {
  return (
    (c.status === "en_cola" || c.status === "generando") &&
    Date.now() - Date.parse(c.requested_at ?? c.updated_at) > STUCK_MINUTES * 60_000
  );
}

/**
 * Los ids de los carruseles para volver a generar: los que fallaron y los que
 * quedaron trabados en cola o generando (la tarea de GitHub se cortó sin avisar).
 */
export async function failedIds(): Promise<string[]> {
  const stale = new Date(Date.now() - STUCK_MINUTES * 60_000).toISOString();
  const { data, error } = await client()
    .from("carousels")
    .select("id")
    .or(
      `status.eq.error,and(status.in.(en_cola,generando),requested_at.lt.${stale})`,
    );
  if (error) fail(error);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

// --- Disparo de la tarea de GitHub ---------------------------------------------

const REPO = "se7en-studios/studio";
export const WORKFLOW = "carruseles.yml";

/** null si se puede disparar; si no, qué falta. */
export function dispatchMissing(): string | null {
  return process.env.GITHUB_DISPATCH_TOKEN?.trim()
    ? null
    : "Falta cargar GITHUB_DISPATCH_TOKEN en Vercel.";
}

/** Pide a GitHub que corra carruseles.yml para este carrusel. */
export async function dispatchRender(id: string) {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim();
  if (!token) throw new Error("Falta cargar GITHUB_DISPATCH_TOKEN en Vercel.");
  const res = await fetch(
    `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: "master", inputs: { id } }),
      cache: "no-store",
    },
  );
  if (res.status !== 204) {
    const text = (await res.text()).slice(0, 200);
    throw new Error(`GitHub no aceptó el pedido (${res.status}). ${text}`);
  }
}
