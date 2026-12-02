/**
 * Dibuja un carrusel de Instagram de un caso (/admin/carruseles): una PNG de
 * 2160×2700 por cada slide fija y un MP4 de 1080×1350 por cada slide con video
 * (el sitio real del proyecto haciendo scroll adentro de un teléfono o de un
 * navegador). Lo corre .github/workflows/carruseles.yml cuando se aprieta
 * «Generar» en el panel. También se puede correr a mano:
 *
 *   PANEL_URL=https://se7enstudio.vercel.app CRON_SECRET=… node scripts/carrusel.mjs --id <id>
 *   node scripts/carrusel.mjs --spec carrusel.json [--out .carrusel]   (local, sin subir)
 *
 * Necesita Chrome (CHROME_PATH o el que cachea Puppeteer) y ffmpeg con libx264
 * (FFMPEG_PATH; FFMPEG_ENCODER cambia el códec, p. ej. h264_nvenc en una compu
 * con placa NVIDIA).
 *
 * Cómo se arma un video: la plantilla se dibuja en dos capas, el fondo (textos,
 * sombra del dispositivo) y el marco del dispositivo con fondo transparente;
 * entre las dos, ffmpeg pone la captura del sitio recortada a la pantalla y
 * corriéndose con pausas, y al final vuelve arriba para que el loop de
 * Instagram no salte.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import puppeteer from "puppeteer-core";
// Las mismas reglas que el panel: qué slide es video y cómo se llama cada archivo.
import { carouselLabel, isLiveRef, isVideo, parseLive, slideFileName as fileName } from "../lib/admin/carousel-shared.ts";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const ID = flag("--id");
const SPEC_FILE = flag("--spec");
const OUT = flag("--out") ?? ".carrusel";
const PANEL = (process.env.PANEL_URL ?? "").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET ?? "";
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const ENCODER = process.env.FFMPEG_ENCODER || "libx264";
const W = 1080, H = 1350;
const FPS = 30;
const TEMPLATE = pathToFileURL(join(here, "carrusel", "plantilla.html")).href;
const MARK = `data:image/png;base64,${readFileSync(join(here, "..", "public", "logo-simbolo.png")).toString("base64")}`;

/** Cómo se saca cada tipo de captura del sitio. */
const DEVICES = {
  phone: { viewport: { width: 430, height: 932, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, maxHeight: 9000 },
  browser: { viewport: { width: 1440, height: 900, deviceScaleFactor: 1 }, maxHeight: 6000 },
};
const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Instagram no acepta videos de menos de 3 s: los más cortos se estiran con su último cuadro. */
const MIN_VIDEO_SECONDS = 3;
/** Cuánto dura como mucho una slide con un video subido (si el video es más corto, lo que dure). */
const MEDIA_SECONDS = 12;

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const root = join(homedir(), ".cache", "puppeteer", "chrome");
  if (existsSync(root))
    for (const dir of readdirSync(root))
      for (const bin of [join(root, dir, "chrome-win64", "chrome.exe"), join(root, dir, "chrome-linux64", "chrome")])
        if (existsSync(bin)) return bin;
  for (const bin of ["/usr/bin/google-chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"]) if (existsSync(bin)) return bin;
  return null;
}

async function authorization() {
  if (SECRET) return `Bearer ${SECRET}`;
  const url = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, token = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!url || !token) throw new Error("Falta CRON_SECRET (o correrlo en GitHub Actions con permissions: id-token: write).");
  const res = await fetch(`${url}&audience=se7en-carruseles`, { headers: { Authorization: `bearer ${token}` } });
  if (!res.ok) throw new Error(`GitHub no dio el token de la tarea (${res.status}).`);
  return `Bearer ${(await res.json()).value}`;
}

async function panel(method, step, body) {
  const q = new URLSearchParams({ id: ID, ...(step ? { step } : {}) });
  const res = await fetch(`${PANEL}/api/cron/carruseles?${q}`, {
    method,
    headers: { Authorization: await authorization(), ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`El panel respondió ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/**
 * La página entera de a una pantalla, como capturar-sitios.mjs: cada tramo se
 * saca cuando está a la vista (las secciones que aparecen al hacer scroll, si
 * no, salen en blanco) y después se pegan en una sola PNG. Los menús fijos
 * salen sólo en el primer tramo.
 */
async function capturePage(browser, url, device, anchors) {
  const { viewport, maxHeight } = DEVICES[device];
  const page = await browser.newPage();
  try {
    if (device === "phone") await page.setUserAgent(MOBILE_UA);
    await page.setViewport(viewport);
    const res = await page.goto(url, { waitUntil: "networkidle2", timeout: 60_000 });
    if (!res || res.status() >= 400) throw new Error(`${url} respondió ${res?.status() ?? "nada"}`);
    await sleep(2500);
    const height = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), maxHeight);
    // Dónde está cada texto de arranque (en px de la página; -1 si no aparece).
    const anchorY = await page.evaluate((list) => {
      const out = {};
      for (const a of list) {
        const want = a.toLocaleLowerCase("es");
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        out[a] = -1;
        for (let n = walk.nextNode(); n; n = walk.nextNode()) {
          if (!n.textContent.toLocaleLowerCase("es").includes(want)) continue;
          const r = n.parentElement.getBoundingClientRect();
          if (r.width && r.height) {
            out[a] = Math.max(0, r.top + window.scrollY - 70);
            break;
          }
        }
      }
      return out;
    }, anchors);
    const parts = [];
    for (let top = 0, i = 0; top < height; top += viewport.height, i++) {
      const y = Math.min(top, Math.max(0, height - viewport.height));
      await page.evaluate((v) => window.scrollTo(0, v), y);
      await sleep(i === 0 ? 500 : 1100);
      // Desde el segundo tramo: fuera lo fijo y los menús que siguen al scroll
      // (encabezados que bajan con transform y quedan pegados arriba de la pantalla).
      if (i > 0)
        await page.evaluate(() => {
          for (const el of document.querySelectorAll("body *")) {
            const pos = getComputedStyle(el).position;
            if (pos === "fixed" || pos === "sticky") el.style.visibility = "hidden";
          }
          for (const el of document.querySelectorAll("header, nav, [role=banner]")) {
            const r = el.getBoundingClientRect();
            if (r.top < 12 && r.bottom > 0 && r.height < window.innerHeight * 0.4) el.style.visibility = "hidden";
          }
        });
      const png = await page.screenshot({ type: "png", clip: { x: 0, y, width: viewport.width, height: Math.min(viewport.height, height) } });
      parts.push({ top: y, data: Buffer.from(png).toString("base64") });
    }
    const scale = viewport.deviceScaleFactor;
    const sheet = await browser.newPage();
    try {
      const b64 = await sheet.evaluate(
        async (parts, w, h, scale) => {
          const cv = document.createElement("canvas");
          cv.width = Math.round(w * scale);
          cv.height = Math.round(h * scale);
          const g = cv.getContext("2d");
          for (const p of parts) {
            const img = new Image();
            img.src = `data:image/png;base64,${p.data}`;
            await img.decode();
            g.drawImage(img, 0, Math.round(p.top * scale));
          }
          return cv.toDataURL("image/png").split(",")[1];
        },
        parts,
        viewport.width,
        height,
        scale,
      );
      return { png: Buffer.from(b64, "base64"), anchorY };
    } finally {
      await sheet.close();
    }
  } finally {
    await page.close();
  }
}

/** Abre la plantilla con una slide. Devuelve la página lista (fuentes e imágenes cargadas). */
async function openSlide(browser, spec, index, mode, scale, extra = {}) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: scale });
  await page.evaluateOnNewDocument((data) => {
    window.__CARRUSEL__ = data;
  }, { spec, index, mode, mark: MARK, label: carouselLabel(spec), ...extra });
  await page.goto(TEMPLATE, { waitUntil: "networkidle0", timeout: 60_000 });
  await page.waitForFunction(() => window.__LISTO__ || window.__ERROR__, { timeout: 60_000 });
  const err = await page.evaluate(() => window.__ERROR__);
  if (err) throw new Error(`Plantilla, slide ${index + 1}: ${err}`);
  if (mode !== "top") for (const a of await page.evaluate(() => window.__AVISOS__ ?? [])) console.warn(`  ⚠ slide ${index + 1}: ${a}`);
  return page;
}

async function renderStatic(browser, spec, index, file) {
  const page = await openSlide(browser, spec, index, "full", 2);
  try {
    // JPEG de alta calidad: lo único que acepta Instagram por API (2160×2700, la app lo baja a su tamaño).
    writeFileSync(file, await page.screenshot({ type: "jpeg", quality: 92 }));
  } finally {
    await page.close();
  }
}

/** Expresión de ffmpeg: y del recorte en función de t, con pausas y movimientos suaves. */
function scrollExpr(start, stops) {
  let expr = String(start), prev = start;
  for (const { t0, t1, y } of stops) {
    const d = y - prev;
    prev = y;
    if (d) expr += `+(${d})*(1-cos(PI*clip((t-${t0})/(${t1 - t0}),0,1)))/2`;
  }
  return expr;
}

async function renderVideo(browser, spec, index, strip, file, tmp) {
  const stripHeight = strip.height;
  const stripFile = join(tmp, `${index}-strip.png`);
  const { bgFile, topFile, rect } = await layers(browser, spec, index, tmp);

  // La captura escalada al ancho de la pantalla; lo visible termina en el borde de la slide.
  const w = rect.w - (rect.w % 2);
  const scaledH = Math.floor((stripHeight * w) / strip.width);
  const visible = Math.min(rect.h, H - rect.y);
  await run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-i", strip.file, "-vf", `scale=${w}:-1:flags=lanczos`, stripFile]);
  const bottom = Math.max(0, scaledH - visible);
  // Con texto de arranque: desde ahí y unas tres pantallas. Sin: la página entera.
  const anchor = strip.anchorY?.[spec.slides[index].page.anchor] ?? -1;
  const start = anchor > 0 ? Math.min(bottom, Math.round((anchor * strip.scale * w) / strip.width)) : 0;
  const end = anchor > 0 ? Math.min(bottom, start + visible * 3) : bottom;
  const range = end - start;
  // Hasta 4 paradas repartidas; 1,3 s moviéndose y 1 s quieta cada una, y al final vuelve al principio.
  const n = range > 20 ? Math.min(4, Math.max(1, Math.ceil(range / (visible * 0.85)))) : 0;
  const stops = [];
  let t = 1.3;
  for (let i = 1; i <= n; i++) {
    stops.push({ t0: t, t1: t + 1.3, y: start + Math.round((range * i) / n) });
    t += 1.3 + 1.0;
  }
  if (n) stops.push({ t0: t, t1: t + 1.1, y: start });
  const dur = (n ? t + 1.2 : 6).toFixed(2);

  const fc = `[1:v]crop=w=${w}:h=${visible}:x=0:y='${scrollExpr(start, stops)}'[c];[0:v][c]overlay=x=${rect.x}:y=${rect.y}:shortest=1[a];[a][2:v]overlay=0:0:shortest=1[v]`;
  const quality = ENCODER === "libx264" ? ["-preset", "medium", "-crf", "18"] : ["-preset", "p7", "-rc", "vbr", "-cq", "18", "-b:v", "10M"];
  await run(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-loop", "1", "-framerate", String(FPS), "-t", dur, "-i", bgFile,
    "-loop", "1", "-framerate", String(FPS), "-t", dur, "-i", stripFile,
    "-loop", "1", "-framerate", String(FPS), "-t", dur, "-i", topFile,
    "-filter_complex", fc, "-map", "[v]", "-r", String(FPS),
    "-c:v", ENCODER, ...quality, "-pix_fmt", "yuv420p", "-movflags", "+faststart", file,
  ], { maxBuffer: 16 * 1024 * 1024 });
}

/** Cuántos segundos dura un video (archivo o URL), leyendo lo que imprime ffmpeg. 0 si no se sabe. */
async function probeSeconds(src) {
  try {
    await run(FFMPEG, ["-hide_banner", "-i", src], { maxBuffer: 4 * 1024 * 1024 });
  } catch (e) {
    // ffmpeg sin salida termina con error, pero imprime la duración igual.
    const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(String(e?.stderr ?? ""));
    if (m) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
  return 0;
}

/**
 * Le pone una pista de audio en silencio al video: Instagram pide audio AAC y
 * algunos videos sin pista los rechaza. El video no se vuelve a codificar.
 */
async function withSilentAudio(file) {
  const tmp = file.replace(/\.mp4$/, ".a.mp4");
  await run(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-y", "-i", file,
    "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
    "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "64k", "-shortest", "-movflags", "+faststart", tmp,
  ]);
  renameSync(tmp, file);
}

/** Las dos capas de la plantilla (fondo y lo de arriba) y dónde va el video ([data-screen]). */
async function layers(browser, spec, index, tmp) {
  const bgFile = join(tmp, `${index}-bg.png`), topFile = join(tmp, `${index}-top.png`);
  const bg = await openSlide(browser, spec, index, "bg", 1);
  let rect;
  try {
    writeFileSync(bgFile, await bg.screenshot({ type: "png" }));
    rect = await bg.evaluate(() => {
      const r = document.querySelector("[data-screen]").getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    });
  } finally {
    await bg.close();
  }
  const top = await openSlide(browser, spec, index, "top", 1);
  try {
    writeFileSync(topFile, await top.screenshot({ type: "png", omitBackground: true }));
  } finally {
    await top.close();
  }
  return { bgFile, topFile, rect };
}

/**
 * Una slide de foto/objetivo con un video subido: el video recortado a la caja
 * (como object-fit: cover), mudo, entre el fondo y los textos. Dura lo que el
 * video, hasta MEDIA_SECONDS.
 */
async function renderMediaVideo(browser, spec, index, file, tmp) {
  const s = spec.slides[index];
  const src = s.kind === "foto" ? s.media : s.image;
  const { bgFile, topFile, rect } = await layers(browser, spec, index, tmp);
  const even = (n) => n - (n % 2);
  const w = even(rect.w), h = even(Math.min(rect.h, H - rect.y));
  const t = String(MEDIA_SECONDS);
  const short = Math.max(0, MIN_VIDEO_SECONDS - (await probeSeconds(src)));
  const pad = short > 0 ? `,tpad=stop_mode=clone:stop_duration=${(short + 0.1).toFixed(2)}` : "";
  const fc = `[1:v]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,fps=${FPS}${pad}[c];[0:v][c]overlay=x=${rect.x}:y=${rect.y}:shortest=1[a];[a][2:v]overlay=0:0:shortest=1[v]`;
  const quality = ENCODER === "libx264" ? ["-preset", "medium", "-crf", "18"] : ["-preset", "p7", "-rc", "vbr", "-cq", "18", "-b:v", "10M"];
  await run(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-loop", "1", "-framerate", String(FPS), "-t", t, "-i", bgFile,
    "-t", t, "-i", src,
    "-loop", "1", "-framerate", String(FPS), "-t", t, "-i", topFile,
    "-filter_complex", fc, "-map", "[v]", "-an", "-r", String(FPS),
    "-c:v", ENCODER, ...quality, "-pix_fmt", "yuv420p", "-movflags", "+faststart", file,
  ], { maxBuffer: 16 * 1024 * 1024 });
}

/** Segundos de cada slide en el reel: las fijas, y las de video (que se cortan o se estiran al último cuadro). */
const REEL_STILL = 3, REEL_VIDEO = 5;

/**
 * El reel del carrusel: las mismas slides una atrás de otra en vertical
 * (1080×1920), cada una centrada sobre el fondo oscuro, con un fundido corto
 * entre slides. Sin audio: la música se elige en Instagram al subirlo.
 */
async function renderReel(dir, names, file) {
  const inputs = [], filters = [];
  names.forEach((name, i) => {
    const video = name.endsWith(".mp4");
    const d = video ? REEL_VIDEO : REEL_STILL;
    inputs.push(...(video ? ["-i", join(dir, name)] : ["-loop", "1", "-framerate", String(FPS), "-t", String(d), "-i", join(dir, name)]));
    filters.push(
      `[${i}:v]scale=${W}:${H}:flags=lanczos,setsar=1,fps=${FPS},` +
        (video ? `tpad=stop_mode=clone:stop_duration=${d},trim=duration=${d},setpts=PTS-STARTPTS,` : "") +
        `pad=${W}:1920:0:${(1920 - H) / 2}:color=0x0a0a0a,format=yuv420p,fade=t=in:st=0:d=0.25,fade=t=out:st=${d - 0.25}:d=0.25[v${i}]`,
    );
  });
  const fc = `${filters.join(";")};${names.map((_, i) => `[v${i}]`).join("")}concat=n=${names.length}:v=1:a=0[out]`;
  const quality = ENCODER === "libx264" ? ["-preset", "medium", "-crf", "20"] : ["-preset", "p7", "-rc", "vbr", "-cq", "20", "-b:v", "8M"];
  await run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...inputs, "-filter_complex", fc, "-map", "[out]", "-r", String(FPS), "-c:v", ENCODER, ...quality, "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], { maxBuffer: 16 * 1024 * 1024 });
}

/**
 * El documento para LinkedIn: las slides en un PDF de una página cada una (en
 * LinkedIn los carruseles son documentos). Cada slide se dibuja en su versión
 * LinkedIn: con la firma de quien lo publica desde su perfil y su propio cierre,
 * y fija (la página del sitio adentro del dispositivo, un cuadro de los videos).
 */
async function renderLinkedinPdf(browser, spec, strips, file, tmp, author) {
  // Las imágenes fijas: la página entera del sitio (arriba de todo) y un cuadro de cada video subido.
  const stills = {};
  for (const [key, strip] of strips) stills[key] = pathToFileURL(strip.file).href;
  for (const [i, sl] of spec.slides.entries()) {
    const src = sl.kind === "foto" ? sl.media : sl.kind === "objetivo" ? sl.image : null;
    if (!src || !isVideo(sl) || stills[src]) continue;
    const frame = join(tmp, `cuadro-${i}.jpg`);
    await run(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", "-ss", "0.5", "-i", src, "-frames:v", "1", "-q:v", "2", frame]);
    stills[src] = pathToFileURL(frame).href;
  }
  const li = { name: author.name, role: author.role, photo: author.photo, handle: author.linkedin.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") };
  const pages = [];
  for (let i = 0; i < spec.slides.length; i++) {
    const page = await openSlide(browser, spec, i, "full", 1.5, { li, stills });
    try {
      pages.push(`data:image/jpeg;base64,${Buffer.from(await page.screenshot({ type: "jpeg", quality: 88 })).toString("base64")}`);
    } finally {
      await page.close();
    }
  }
  const doc = await browser.newPage();
  try {
    const title = `${author.name} · ${spec.client}`.replace(/[<&]/g, "");
    await doc.setContent(
      `<!doctype html><title>${title}</title><style>@page{size:${W}px ${H}px;margin:0}html,body{margin:0}img{display:block;width:${W}px;height:${H}px;page-break-after:always}</style>${pages.map((src) => `<img src="${src}">`).join("")}`,
      { waitUntil: "load" },
    );
    writeFileSync(file, await doc.pdf({ width: `${W}px`, height: `${H}px`, printBackground: true }));
  } finally {
    await doc.close();
  }
}

/** Sube los archivos directo a Storage con las URLs firmadas que da el panel. */
async function upload(dir, names) {
  const { targets } = await panel("POST", "subir", { names });
  const done = [];
  for (const t of targets) {
    const local = join(dir, t.name);
    const body = new FormData();
    body.append("cacheControl", "3600");
    body.append("", new Blob([readFileSync(local)], { type: t.name.endsWith(".mp4") ? "video/mp4" : t.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg" }), t.name);
    const res = await fetch(t.url, { method: "PUT", headers: { "x-upsert": "false" }, body });
    if (!res.ok) throw new Error(`No se subió ${t.name} (${res.status}): ${(await res.text()).slice(0, 200)}`);
    done.push({ name: t.name, path: t.path, size: statSync(local).size });
    console.log(`  ↑ ${t.name}`);
  }
  await panel("POST", "listo", { files: done });
}

// --- Capturas en vivo -----------------------------------------------------------------

/** Los campos de una slide que llevan foto o video. */
const MEDIA_KEYS = new Set(["image", "media", "bg", "logo", "photo"]);
/** Lo que dura (como mucho) el video en vivo de un sitio haciendo scroll, y su cuadro (4:5, el de la slide). */
const LIVE_W = 1080, LIVE_H = 1350;

/** La primera pantalla del sitio, como se ve hoy (JPEG). */
async function liveShot(browser, url, device, file) {
  const page = await browser.newPage();
  try {
    if (device === "phone") await page.setUserAgent(MOBILE_UA);
    // Escritorio al doble de resolución: la foto ocupa la slide entera.
    await page.setViewport(device === "phone" ? DEVICES.phone.viewport : { ...DEVICES.browser.viewport, deviceScaleFactor: 2 });
    const res = await page.goto(url, { waitUntil: "networkidle2", timeout: 60_000 });
    if (!res || res.status() >= 400) throw new Error(`${url} respondió ${res?.status() ?? "nada"}`);
    await sleep(2500);
    writeFileSync(file, await page.screenshot({ type: "jpeg", quality: 90 }));
  } finally {
    await page.close();
  }
}

/** El sitio haciendo scroll, recortado al cuadro de la slide: unas tres pantallas, con pausas, y vuelve arriba. */
async function liveClip(strip, file) {
  const scaledH = Math.floor((strip.height * LIVE_W) / strip.width);
  const h = Math.min(LIVE_H, scaledH - (scaledH % 2));
  const range = Math.min(Math.max(0, scaledH - h), h * 3);
  const n = range > 20 ? Math.min(4, Math.max(1, Math.ceil(range / (h * 0.85)))) : 0;
  const stops = [];
  let t = 1.0;
  for (let i = 1; i <= n; i++) {
    stops.push({ t0: t, t1: t + 1.3, y: Math.round((range * i) / n) });
    t += 2.3;
  }
  if (n) stops.push({ t0: t, t1: t + 1.1, y: 0 });
  const dur = (n ? t + 1.2 : 5).toFixed(2);
  await run(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-loop", "1", "-framerate", String(FPS), "-t", dur, "-i", strip.file,
    "-vf", `scale=${LIVE_W}:-2:flags=lanczos,crop=${LIVE_W}:${h}:0:'${scrollExpr(0, stops)}',fps=${FPS},format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart", file,
  ], { maxBuffer: 16 * 1024 * 1024 });
}

/**
 * Cambia cada captura «en vivo» (live:…) por un archivo sacado ahora del sitio
 * real: así las fotos y videos del carrusel nunca muestran una versión vieja.
 * Reusa la página entera que ya se capturó para las slides con dispositivo. Si
 * un sitio no responde, la generación falla con el aviso (mejor que salir sin foto).
 */
async function resolveLive(browser, spec, strips, tmp) {
  const refs = new Set();
  const walk = (v, key) => {
    if (typeof v === "string" && MEDIA_KEYS.has(key) && isLiveRef(v)) refs.add(v);
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(spec.slides, "");
  if (!refs.size) return spec;
  const done = new Map();
  for (const ref of refs) {
    const { device, video, url } = parseLive(ref);
    const site = url ?? `${spec.url}/`;
    console.log(`🔴 en vivo: ${site} (${device === "phone" ? "celular" : "escritorio"}${video ? ", video" : ""})`);
    try {
      if (video) {
        // La home de este mismo sitio ya puede estar capturada (portada, funciones).
        let strip = url ? null : strips.get(`${device} /`);
        if (!strip) {
          const { png } = await capturePage(browser, site, device, []);
          const f = join(tmp, `vivo-${done.size}.png`);
          writeFileSync(f, png);
          const { viewport } = DEVICES[device];
          strip = { file: f, width: viewport.width * viewport.deviceScaleFactor, height: png.readUInt32BE(20) };
        }
        const out = join(tmp, `vivo-${done.size}.mp4`);
        await liveClip(strip, out);
        done.set(ref, out);
      } else {
        // «vivo-phone» en el nombre: la plantilla alinea arriba las del celular (lo importante es el principio de la página).
        const out = join(tmp, `vivo-${device}-${done.size}.jpg`);
        await liveShot(browser, site, device, out);
        done.set(ref, pathToFileURL(out).href);
      }
    } catch (e) {
      throw new Error(`No se pudo capturar en vivo ${site}: ${e instanceof Error ? e.message : e}`);
    }
  }
  const swap = (v) =>
    Array.isArray(v) ? v.map(swap) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" && done.has(x) ? done.get(x) : swap(x)])) : v;
  return { ...spec, slides: swap(spec.slides) };
}

async function main() {
  if (!ID && !SPEC_FILE) throw new Error("Uso: --id <carrusel> (con PANEL_URL) o --spec archivo.json");
  if (ID && !PANEL) throw new Error("Falta PANEL_URL.");
  const executablePath = findChrome();
  if (!executablePath) throw new Error("No se encontró Chrome. Exportar CHROME_PATH o correr `npx puppeteer browsers install chrome`.");

  const fetched = ID ? await panel("GET") : null;
  let spec = fetched ? fetched.spec : JSON.parse(readFileSync(SPEC_FILE, "utf8"));
  // Quién publica el PDF en LinkedIn (desde su perfil personal): lo manda el panel; a mano, en el spec.
  const author = fetched?.author ?? spec.author ?? null;
  if (ID) await panel("POST", "empezo");
  const dir = ID ? join(OUT, ID) : OUT;
  const tmp = join(dir, ".tmp");
  mkdirSync(tmp, { recursive: true });

  const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--lang=es-AR", "--hide-scrollbars", "--force-color-profile=srgb"] });
  try {
    // Una captura por cada página del sitio que aparece (la misma puede servir a dos slides).
    const strips = new Map();
    // Sólo las slides con el sitio adentro de un dispositivo (las de foto/video traen su propio video).
    const videoSlides = spec.slides.filter((s) => s.page);
    for (const s of videoSlides) {
      const key = `${s.page.device} ${s.page.path}`;
      if (strips.has(key)) continue;
      const url = new URL(s.page.path, spec.url + "/").href;
      const anchors = [...new Set(videoSlides.filter((o) => `${o.page.device} ${o.page.path}` === key && o.page.anchor).map((o) => o.page.anchor))];
      console.log(`📸 ${url} (${s.page.device === "phone" ? "celular" : "escritorio"})`);
      const { png, anchorY } = await capturePage(browser, url, s.page.device, anchors);
      for (const [a, y] of Object.entries(anchorY)) if (y < 0) console.warn(`  ⚠ no se encontró «${a}»: arranca arriba`);
      const file = join(tmp, `pagina-${strips.size}.png`);
      writeFileSync(file, png);
      const { viewport } = DEVICES[s.page.device];
      strips.set(key, { file, width: viewport.width * viewport.deviceScaleFactor, height: png.readUInt32BE(20), scale: viewport.deviceScaleFactor, anchorY });
    }

    // Las fotos y videos «en vivo» del sitio, sacados ahora.
    spec = await resolveLive(browser, spec, strips, tmp);

    const names = [];
    for (const [i, s] of spec.slides.entries()) {
      const name = fileName(s, i);
      const file = join(dir, name);
      if (isVideo(s) && !s.page) await renderMediaVideo(browser, spec, i, file, tmp);
      else if (isVideo(s)) {
        const strip = strips.get(`${s.page.device} ${s.page.path}`);
        await renderVideo(browser, spec, i, strip, file, tmp);
      } else await renderStatic(browser, spec, i, file);
      if (name.endsWith(".mp4")) await withSilentAudio(file);
      names.push(name);
      console.log(`✓ ${name}  ${Math.round(statSync(file).size / 1024)} KB`);
    }
    // El reel es un extra: si falla, el carrusel sale igual.
    try {
      await renderReel(dir, names, join(dir, "reel.mp4"));
      await withSilentAudio(join(dir, "reel.mp4"));
      names.push("reel.mp4");
      console.log(`✓ reel.mp4  ${Math.round(statSync(join(dir, "reel.mp4")).size / 1024)} KB`);
    } catch (e) {
      console.warn(`⚠ no se pudo armar el reel: ${e instanceof Error ? e.message.slice(0, 300) : e}`);
    }
    // El PDF para LinkedIn, también extra (con las slides, sin el reel).
    try {
      if (!author) throw new Error("falta quién lo publica (author)");
      await renderLinkedinPdf(browser, spec, strips, join(dir, "linkedin.pdf"), tmp, author);
      names.push("linkedin.pdf");
      console.log(`✓ linkedin.pdf  ${Math.round(statSync(join(dir, "linkedin.pdf")).size / 1024)} KB`);
    } catch (e) {
      console.warn(`⚠ no se pudo armar el PDF de LinkedIn: ${e instanceof Error ? e.message.slice(0, 300) : e}`);
    }
    if (ID) await upload(dir, names);
    console.log(`${names.length} archivos ${ID ? "subidos" : `en ${dir}/`}.`);
  } finally {
    await browser.close();
  }
}

main().catch(async (e) => {
  const message = e instanceof Error ? e.message : String(e);
  console.error(`✗ ${message}`);
  if (ID && PANEL) await panel("POST", "error", { message }).catch(() => {});
  process.exit(1);
});
