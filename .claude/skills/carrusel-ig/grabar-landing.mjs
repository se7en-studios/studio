#!/usr/bin/env node
/**
 * Graba la landing de un sitio en video real (navegador haciendo scroll), en
 * 4:5 (1080×1350) para usar como `media` de una slide `foto` del carrusel.
 *
 * Por qué no la captura «en vivo» del panel (live:browser-video): esa pasea una
 * captura de página entera y las secciones con animación de aparición quedan en
 * blanco. Acá primero se recorre la página entera (dispara animaciones y carga
 * diferida), se vuelve arriba y recién ahí se graba con un screencast real.
 *
 * Uso:
 *   node grabar-landing.mjs --url https://sitio.com/ --out landing.mp4 \
 *     [--paradas "Texto de un título|Otro título|Otro"] [--w 1080 --h 1350]
 *
 * --paradas: títulos (h1/h2/h3) donde frena, en orden. Sin paradas elige 3
 * títulos repartidos en la primera mitad de la página. Siempre arranca en el
 * hero. Dura ~12 s (lo que usa la slide). Necesita ffmpeg y Playwright.
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
// Playwright viene instalado global en el entorno (no está en package.json): se resuelve con require.
const { chromium } = createRequire(import.meta.url)("playwright");

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const URL_ = arg("--url");
const OUT = path.resolve(arg("--out", "landing.mp4"));
const W = Number(arg("--w", 1080)), H = Number(arg("--h", 1350));
const STOPS = (arg("--paradas", "") || "").split("|").map((s) => s.trim()).filter(Boolean);
if (!URL_) { console.error("Falta --url"); process.exit(1); }

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "landing-"));
  fs.mkdirSync(path.join(tmp, "f"));
  const b = await chromium.launch({ args: ["--no-sandbox", "--hide-scrollbars"] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, locale: "es-AR" });
  const p = await ctx.newPage();
  await p.goto(URL_, { waitUntil: "networkidle", timeout: 60000 });

  // Pre-recorrido: muestra todas las secciones animadas y carga las imágenes diferidas.
  const total = await p.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < total; y += 400) { await p.mouse.wheel(0, 400); await p.waitForTimeout(120); }
  await p.waitForTimeout(1200);
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(2500);

  // Dónde frenar: los títulos pedidos o 3 repartidos en la primera mitad.
  const heads = await p.evaluate(() => [...document.querySelectorAll("h1,h2,h3")]
    .map((el) => ({ y: Math.round(el.getBoundingClientRect().top + scrollY), t: el.innerText.replace(/\s+/g, " ").trim() }))
    .filter((h) => h.y > 0 && h.t));
  let ys;
  if (STOPS.length) {
    ys = STOPS.map((s) => {
      const h = heads.find((x) => x.t.toLowerCase().includes(s.toLowerCase()));
      if (!h) console.warn(`⚠ no se encontró el título «${s}»: se saltea`);
      return h ? Math.max(0, h.y - 80) : null;
    }).filter((y) => y !== null);
  } else {
    const pool = heads.filter((h) => h.y > H * 0.8 && h.y < total * 0.55);
    ys = [0.15, 0.5, 0.9].map((k) => pool[Math.floor(k * (pool.length - 1))]).filter(Boolean).map((h) => Math.max(0, h.y - 80));
    ys = [...new Set(ys)];
  }
  console.log("paradas (px):", ys.join(", ") || "ninguna");

  const cdp = await ctx.newCDPSession(p);
  let n = 0; const ts = [];
  cdp.on("Page.screencastFrame", (f) => {
    fs.writeFileSync(path.join(tmp, "f", `${String(n++).padStart(5, "0")}.jpg`), Buffer.from(f.data, "base64"));
    ts.push(f.metadata.timestamp);
    cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
  });
  // Un píxel que late para que el screencast mande cuadros aunque la página esté quieta.
  await p.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:.01;z-index:2147483647;pointer-events:none"; document.body.appendChild(d); let k = 0; (function f() { d.style.transform = `translateX(${(k++) % 2}px)`; requestAnimationFrame(f); })(); });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const glide = (to, ms) => p.evaluate(([to, ms]) => new Promise((res) => {
    const from = scrollY, t0 = performance.now();
    const e = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now) => { const k = Math.min(1, (now - t0) / ms); window.scrollTo(0, from + (to - from) * e(k)); if (k < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  }), [to, ms]);
  // ~12 s: hero 2,3 s y luego cada parada con 1,3–1,5 s de scroll y 2 s de pausa.
  const pause = ys.length ? Math.max(1200, Math.round((12000 - 2300 - ys.length * 1400) / ys.length)) : 9000;
  await p.waitForTimeout(2300);
  for (const y of ys) { await glide(y, 1400); await p.waitForTimeout(pause); }
  await cdp.send("Page.stopScreencast");
  await b.close();

  const files = fs.readdirSync(path.join(tmp, "f")).sort();
  let list = "";
  files.forEach((name, i) => {
    const d = i + 1 < ts.length ? ts[i + 1] - ts[i] : 0.04;
    list += `file '${path.join(tmp, "f", name)}'\nduration ${d.toFixed(4)}\n`;
  });
  list += `file '${path.join(tmp, "f", files.at(-1))}'\n`;
  fs.writeFileSync(path.join(tmp, "list.txt"), list);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", path.join(tmp, "list.txt"),
    "-vf", `fps=30,scale=${W}:${H},format=yuv420p`, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-movflags", "+faststart", OUT]);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`✓ ${OUT}  ${files.length} cuadros, ${(ts.at(-1) - ts[0]).toFixed(1)} s`);
})().catch((e) => { console.error("✗", e.message); process.exit(1); });
