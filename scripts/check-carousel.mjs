// Verifica la validación de los carruseles de Instagram (lo que propone la IA y
// lo que se edita en el panel), y que el ejemplo de la tarea de GitHub siga valiendo:
// node scripts/check-carousel.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { cleanSpec, cleanSlide, cleanPath, cleanImage, cleanMedia, slideFileName, blankSpec, isVideo, isVideoRef, PERSPECTIVES, planSchedule, missingPerspectives, captionStats, FORMATS, carouselLabel, lintSpec, nextStudioIdea, pilotPlan, isLiveRef, liveRef, parseLive, freshenMedia, linkedinAuthor, reelPlan, cleanIgHandles, slideAltText } = await import("../lib/admin/carousel-shared.ts");

// El ejemplo de .github/workflows/carruseles.yml es un carrusel válido y queda igual.
const example = JSON.parse(readFileSync(new URL("./carrusel/ejemplo.json", import.meta.url), "utf8"));
const clean = cleanSpec(example);
assert.equal(clean.slides.length, example.slides.length);
assert.deepEqual(clean.slides.map((s) => s.kind), example.slides.map((s) => s.kind));
assert.deepEqual(
  clean.slides.map(slideFileName),
  ["01.mp4", "02.jpg", "03.mp4", "04.jpg", "05.mp4", "06.mp4", "07.jpg", "08.jpg", "09.jpg", "10.jpg", "11.jpg"],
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
assert.equal(slideFileName(cleanSlide({ kind: "frase", ...base, title: "Tu web no es un folleto." }, 1), 0), "01.jpg");

// Control de calidad: el ejemplo de Altum está limpio salvo el caption corto, que no es un aviso.
assert.deepEqual(lintSpec(clean).filter((a) => a.slide !== null), []);
const sucio = cleanSpec({
  ...example,
  caption: "",
  slides: [
    { kind: "foto", ...base, title: "Un título bastante más largo de lo que se lee cómodo en el celular.", media: "/a.jpg" },
    { kind: "foto", ...base, title: "Otra.", media: "/a.jpg" },
    { kind: "foto", ...base, title: "Sin foto." },
    { kind: "frase", ...base, title: "No termina en cierre." },
  ],
});
const avisos = lintSpec(sucio);
assert.ok(avisos.some((a) => a.slide === 0 && /Título largo/.test(a.text)));
assert.ok(avisos.some((a) => a.slide === 1 && /misma foto .* slide 01/.test(a.text)));
assert.ok(avisos.some((a) => a.slide === 2 && /no tiene foto/.test(a.text)));
assert.ok(avisos.some((a) => a.slide === 3 && /cierre/.test(a.text)));
assert.ok(avisos.some((a) => a.slide === null && /Falta el caption/.test(a.text)));

// Piloto: la plantilla menos usada, la primera idea no hecha (sin importar mayúsculas ni comillas).
assert.deepEqual(nextStudioIdea([]), { format: "errores", topic: FORMATS[0].ideas[0] });
const hechos = [{ format: "errores", topic: "5 ERRORES que hacen que tu web no venda" }];
assert.deepEqual(nextStudioIdea(hechos), { format: "mitos", topic: FORMATS[1].ideas[0] });
const todos = FORMATS.flatMap((f) => f.ideas.map((topic) => ({ format: f.id, topic })));
assert.equal(nextStudioIdea(todos), null);
const casi = todos.filter((t) => t.topic !== FORMATS[2].ideas[1]);
assert.deepEqual(nextStudioIdea(casi), { format: "comparativa", topic: FORMATS[2].ideas[1] });

// Piloto: alterna caso y tema libre; si se acaba uno, completa con el otro.
const mezcla = pilotPlan(["a"], [{ project_slug: "a", spec: { perspective: "caso" } }], 2);
assert.deepEqual(mezcla, [{ slug: "a", perspective: "cliente" }, { format: "errores", topic: FORMATS[0].ideas[0] }]);
const sinCasos = ["caso", "cliente", "usuario", "diseno", "proceso", "tecnica"].map((perspective) => ({ project_slug: "a", spec: { perspective } }));
const soloTemas = pilotPlan(["a"], sinCasos, 2);
assert.equal(soloTemas.length, 2);
assert.ok(soloTemas.every((j) => "format" in j));
assert.notEqual(soloTemas[0].topic, soloTemas[1].topic);
assert.deepEqual(pilotPlan([], todos.map((t) => ({ project_slug: "se7en", spec: t })), 2), []);
// Sin IA: sólo perspectivas, y si no quedan, nada.
assert.deepEqual(pilotPlan(["a", "b"], [], 2, {}, false), [{ slug: "a", perspective: "caso" }, { slug: "a", perspective: "cliente" }]);
assert.deepEqual(pilotPlan(["a"], sinCasos, 2, {}, false), []);

// Sin IA, con la ficha del portfolio: los 8 casos en las 6 perspectivas salen
// válidos, sin avisos de calidad y sin slides vacías (lo que se veía en blanco).
const { autoSpec, clip } = await import("../lib/admin/carousel-auto.ts");
const { projects: casos } = await import("../data/projects.ts");
const materialDe = (c) => {
  const out = [];
  const add = (ref, label) => ref && !out.some((m) => m.ref === ref) && out.push({ ref, type: isVideoRef(ref) ? "video" : "image", label, url: ref });
  // Lo mismo que da projectMedia: el sitio en vivo y la galería del caso.
  add(liveRef("browser"), "Captura actual del sitio en escritorio (se saca al generar)");
  add(liveRef("phone", true), "Video actual del sitio en celular, haciendo scroll (se graba al generar)");
  add(liveRef("phone"), "Captura actual del sitio en celular (se saca al generar)");
  add(liveRef("browser", true), "Video actual del sitio en escritorio, haciendo scroll (se graba al generar)");
  for (const g of c.gallery?.shots ?? []) add(g.src, `Galería: ${g.alt}`);
  return out;
};
for (const c of casos)
  for (const pe of PERSPECTIVES) {
    const auto = cleanSpec(autoSpec({ name: c.name, url: c.url, accent: c.brand?.accent ?? "#c9a36a", category: c.category, project: c, media: materialDe(c) }, pe.id));
    const where = `${c.slug}/${pe.id}`;
    assert.deepEqual(lintSpec(auto), [], where);
    assert.ok(auto.slides.length >= 5, where);
    assert.equal(auto.slides.at(-1).kind, "cta", where);
    assert.equal(auto.perspective, pe.id, where);
    assert.ok(auto.caption.includes("se7en.com.ar") && captionStats(auto.caption).hashtags >= 5, where);
    // El post de LinkedIn: completo, en su límite, con el sitio y pocos hashtags.
    assert.ok(auto.linkedin.length > 200 && auto.linkedin.length <= 3000, `${where}: linkedin de ${auto.linkedin.length}`);
    assert.ok(auto.linkedin.includes("se7en.com.ar") && !/undefined|null/.test(auto.linkedin), where);
    assert.ok(captionStats(auto.linkedin).hashtags >= 3 && captionStats(auto.linkedin).hashtags <= 5, where);
    // Del sitio, sólo capturas en vivo (nada de los archivos viejos de /projects, salvo la galería).
    const refs = JSON.stringify(auto.slides).match(/"(\/projects\/[^"]+)"/g) ?? [];
    assert.ok(refs.every((r) => r.includes("/projects/gallery/")), `${where}: ${refs}`);
  }
// Sin IA los textos no salen todos iguales: el gancho cambia entre proyectos y es estable para cada uno.
const ganchos = (pe) => new Set(casos.map((c) => autoSpec({ name: c.name, url: c.url, accent: "#c9a36a", category: c.category, project: c, media: [] }, pe).slides[0].title.replace(c.name, "X")));
assert.ok(PERSPECTIVES.every((pe) => ganchos(pe.id).size >= 2));
const tienda = casos.find((c) => /commerce/i.test(c.category));
const capTienda = autoSpec({ name: tienda.name, url: tienda.url, accent: "#c9a36a", category: tienda.category, project: tienda, media: [] }, "caso").caption;
assert.ok(capTienda.includes("#tiendaonline"));
assert.equal(capTienda, autoSpec({ name: tienda.name, url: tienda.url, accent: "#c9a36a", category: tienda.category, project: tienda, media: [] }, "caso").caption);
// Sin ficha (un proyecto sólo del panel): igual sale válido, con su frase.
const suelto = cleanSpec(autoSpec({ name: "Kiosco", url: "https://kiosco.com", accent: "#123456", category: "Comercio", tagline: "El kiosco de siempre, ahora online.", media: [] }, "caso"));
assert.equal(suelto.slides[0].lead, "El kiosco de siempre, ahora online.");
// clip: la primera oración si entra; si no, corta en una palabra con «…».
assert.equal(clip("Una idea. Otra más larga.", 12), "Una idea.");
assert.equal(clip("palabras muy largas para entrar", 16), "palabras muy…");
assert.equal(clip(undefined, 10), "");

// Capturas en vivo: el formato, qué es video, y que valen como foto/video de una slide.
assert.equal(liveRef("phone", true), "live:phone-video");
assert.equal(liveRef("browser", false, "https://takefyy.com/"), "live:browser|https://takefyy.com/");
assert.deepEqual(parseLive("live:phone-video|https://a.com"), { device: "phone", video: true, url: "https://a.com" });
assert.deepEqual(parseLive("live:browser"), { device: "browser", video: false, url: null });
assert.equal(parseLive("live:tablet"), null);
assert.equal(isLiveRef("live:phone|http://inseguro.com"), false);
assert.equal(isVideoRef("live:browser-video"), true);
assert.equal(isVideoRef("live:browser"), false);
assert.equal(isVideo(foto("live:phone-video")), true);
assert.equal(cleanMedia("live:phone-video|https://takefyy.com/"), "live:phone-video|https://takefyy.com/");
assert.equal(cleanImage("live:phone-video"), null);
assert.equal(cleanSlide({ kind: "portada", ...base, title: "x", page: { path: "/" }, bg: "live:browser" }, 1).bg, "live:browser");

// Carruseles viejos: lo guardado del sitio pasa a en vivo; la galería, los textos y las rutas del sitio no se tocan.
const viejo = {
  slides: [
    { kind: "portada", title: "/projects/takefyy.jpg", bg: "/projects/takefyy.jpg", page: { path: "/projects/takefyy.jpg" } },
    { kind: "foto", media: "/projects/videos/takefyy-m.mp4" },
    { kind: "foto", media: "/projects/gallery/apex.jpg" },
  ],
};
const stale = new Map([
  ["/projects/takefyy.jpg", liveRef("browser", false, "https://takefyy.com/")],
  ["/projects/videos/takefyy-m.mp4", liveRef("phone", true, "https://takefyy.com/")],
]);
const nuevo = freshenMedia(viejo, stale);
assert.equal(nuevo.slides[0].bg, "live:browser|https://takefyy.com/");
assert.equal(nuevo.slides[0].title, "/projects/takefyy.jpg");
assert.equal(nuevo.slides[0].page.path, "/projects/takefyy.jpg");
assert.equal(nuevo.slides[1].media, "live:phone-video|https://takefyy.com/");
assert.equal(nuevo.slides[2].media, "/projects/gallery/apex.jpg");
// Lo que era video sigue siendo video (y foto, foto): los nombres de archivo no cambian.
assert.equal(isVideoRef(nuevo.slides[1].media), isVideoRef(viejo.slides[1].media));

// El post de LinkedIn conserva los saltos de línea y se corta en 3.000.
assert.equal(cleanSpec({ ...example, linkedin: "  Uno.\n\nDos.  " }).linkedin, "Uno.\n\nDos.");
assert.equal(cleanSpec({ ...example, linkedin: "x".repeat(4000) }).linkedin.length, 3000);
assert.ok(lintSpec(cleanSpec({ ...example, linkedin: "" })).some((a) => /LinkedIn/.test(a.text)));

// Quién publica en LinkedIn: Franco por defecto; el post nombra al socio de quien publica.
assert.equal(cleanSpec(example).linkedinBy, "franco");
assert.equal(cleanSpec({ ...example, linkedinBy: "federico" }).linkedinBy, "federico");
assert.equal(cleanSpec({ ...example, linkedinBy: "otro" }).linkedinBy, "franco");
assert.equal(linkedinAuthor("federico").partner.short, "Franco");
assert.equal(linkedinAuthor(undefined).me.id, "franco");
const altum = casos.find((c) => c.slug === "altum-sci");
const deFede = autoSpec({ name: altum.name, url: altum.url, accent: "#c9a36a", category: altum.category, project: altum, media: [], linkedinBy: "federico", partner: "Franco" }, "diseno");
assert.equal(deFede.linkedinBy, "federico");
assert.ok(deFede.linkedin.includes("Con Franco") && !deFede.linkedin.includes("Con Fede"));
const deFranco = autoSpec({ name: altum.name, url: altum.url, accent: "#c9a36a", category: altum.category, project: altum, media: [] }, "diseno");
assert.ok(deFranco.linkedin.includes("Con Fede"));

// El reel: gancho, hasta 5 escenas en el orden del carrusel, cierre; entre 10 y 25 s.
const plan2 = reelPlan(clean);
assert.equal(plan2[0].kind, "hook");
assert.equal(plan2[0].title, clean.slides[0].title);
assert.deepEqual(plan2[0].bg, { type: "page", device: "phone", path: "/" });
assert.equal(plan2.at(-1).kind, "end");
assert.ok(plan2.length >= 3 && plan2.length <= 7);
const total = plan2.reduce((a, b) => a + b.dur, 0);
assert.ok(total >= 10 && total <= 25, `dura ${total}`);
// Las escenas del medio respetan el orden de las slides y cada una tiene algo que mostrar.
const titulos = clean.slides.map((s) => s.title);
const orden = plan2.slice(1, -1).map((b) => titulos.indexOf(b.title));
assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
assert.ok(plan2.every((b) => b.title));
// Una comparación sale como «✕ / ✓»; una lista, con hasta 3 ítems.
const conVs = reelPlan(cleanSpec({ ...example, slides: [example.slides[0], { kind: "comparacion", eyebrow: "", title: "A o B.", highlight: "", lead: "", left: { label: "A", items: ["uno", "dos"] }, right: { label: "B", items: ["tres", "cuatro"] } }, example.slides.at(-1)] }));
assert.deepEqual(conVs[1].items, ["✕ uno", "✓ tres"]);
assert.equal(conVs[1].bg, null);

// Colaboración: hasta 3 usuarios válidos, sin @, en minúscula, sin repetir.
assert.deepEqual(cleanIgHandles("@Takefyy, @altum.sci  @takefyy @mal usuario!! @cuatro"), ["takefyy", "altum.sci", "mal"]);
assert.deepEqual(cleanIgHandles(["@a", "b"]), ["a", "b"]);
assert.deepEqual(cleanSpec(example).igCollab, []);
// Texto alternativo: dice de qué slide se trata y su contenido, sin pasar los 1.000.
const alt = slideAltText(clean, 9);
assert.ok(alt.startsWith("Slide 10 de 11 · Se7en Studio · Altum: ") && alt.includes("Identidad boutique"), alt);
assert.ok(slideAltText({ client: "x", slides: [{ kind: "frase", eyebrow: "", title: "y".repeat(2000), highlight: "", lead: "" }] }, 0).length <= 1000);
assert.equal(slideAltText(clean, 99), "");

console.log("check-carousel: ok");
