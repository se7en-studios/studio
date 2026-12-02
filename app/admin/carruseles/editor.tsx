"use client";

// El editor de un carrusel: los textos de cada slide, el caption, generar
// (la tarea de GitHub dibuja las imágenes y los videos), la vista previa como
// en Instagram y el pase al calendario de Contenido.
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarPlus,
  Copy,
  Download,
  ImagePlus,
  Loader2,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  KIND_LABEL,
  STATUS_LABEL,
  isVideo,
  isVideoRef,
  captionStats,
  lintSpec,
  REEL,
  LINKEDIN_PDF,
  isExtraFile,
  carouselLabel,
  type Carousel,
  type MediaOption,
  type CarouselSpec,
  type Item,
  type PageRef,
  type Side,
  type Slide,
  type SlideKind,
} from "@/lib/admin/carousel-shared";
import {
  Card,
  btnDanger,
  btnGhost,
  btnPrimary,
  btnSecondary,
  cn,
  input,
  label,
} from "../kit";
import { Dialog, useToast } from "../overlay";
import { put } from "../proyectos/[slug]/uploader";
import {
  deleteCarousel,
  generateCarousel,
  photoTarget,
  saveCarousel,
  sendToContent,
} from "./actions";
import { IgPreview } from "./ig-preview";
import { InstagramCard } from "./instagram-card";
import { LinkedinCard } from "./linkedin-card";
import { RefillCard } from "./refill-card";
import type { IgPublication } from "@/lib/admin/instagram-shared";
import {
  PreviewLarge,
  PreviewStrip,
  usePreviewAvisos,
  useSlideDocs,
} from "./live-preview";
import { StatusDot } from "./status";

type Props = {
  carousel: Carousel;
  projectName: string;
  photos: Record<string, string>;
  library: MediaOption[];
  template: string | null;
  canGenerate: boolean;
  /** Instagram: la cuenta conectada y lo aprobado de este carrusel. null si falta supabase/instagram.sql. */
  ig: { account: string | null; pubs: IgPublication[] } | null;
  /** Si está la IA (ANTHROPIC_API_KEY) para rehacer el contenido. */
  ai: boolean;
  /** La generación quedó trabada (la tarea de GitHub no terminó ni avisó): se puede volver a pedir. */
  stuck: boolean;
};
/** Lo que necesitan los campos de foto/video: vistas previas, subir y el material del proyecto. */
type Media = {
  photos: Record<string, string>;
  upload: (f: File) => Promise<string | null>;
  library: MediaOption[];
};

const today = () =>
  new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Una slide nueva de cada tipo, con lo mínimo para que valide. */
function newSlide(kind: SlideKind): Slide {
  const base = {
    eyebrow: "",
    title: "Título nuevo.",
    highlight: "nuevo.",
    lead: "",
  };
  const three: Item[] = [1, 2, 3].map((n) => ({
    title: `Ítem ${n}`,
    text: "",
  }));
  const page: PageRef = { path: "/", device: "phone", anchor: "" };
  switch (kind) {
    case "portada":
      return { kind, page, bg: null, ...base };
    case "foto":
      return { kind, media: null, ...base };
    case "objetivo":
      return { kind, image: null, ...base };
    case "funcion":
      return { kind, page, side: { type: "chips", items: [] }, ...base };
    case "identidad":
      return {
        kind,
        colors: [
          { name: "Claro", hex: "#f3f0e7" },
          { name: "Oscuro", hex: "#161513" },
          { name: "Acento", hex: "#c9a36a" },
        ],
        font: "",
        logo: null,
        ...base,
      };
    case "pasos":
      return { kind, items: three, ...base };
    case "cifras":
      return {
        kind,
        stats: [
          { value: "1", label: "Cifra" },
          { value: "2", label: "Cifra" },
        ],
        ...base,
      };
    case "cambios":
      return {
        kind,
        person: { name: "", role: "", photo: null },
        items: three.slice(0, 2),
        ...base,
      };
    case "resumen":
      return { kind, items: three, ...base };
    case "comparacion":
      return {
        kind,
        left: { label: "Antes", items: ["Ítem", "Ítem"] },
        right: { label: "Ahora", items: ["Ítem", "Ítem"] },
        ...base,
      };
    case "frase":
      return { kind, ...base };
    case "cta":
      return {
        kind,
        ...base,
        title: "¿Tu negocio necesita algo así?",
        highlight: "algo así?",
        eyebrow: "2 cupos disponibles este mes",
      };
  }
}

export function Editor({
  carousel,
  projectName,
  photos: initialPhotos,
  library,
  template,
  canGenerate,
  ig,
  ai,
  stuck,
}: Props) {
  const [title, setTitle] = useState(carousel.title);
  const [spec, setSpec] = useState<CarouselSpec>(carousel.spec);
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState<number | null>(0);
  const [photos, setPhotos] = useState(initialPhotos);
  const [pending, start] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [postDate, setPostDate] = useState(today());
  const flash = useToast();
  const router = useRouter();
  const working =
    !stuck && (carousel.status === "en_cola" || carousel.status === "generando");

  // Lo que cambió en el servidor (la tarea terminó, el otro guardó, «Rehacer»):
  // se toma sólo si no hay cambios sin guardar, para no pisar lo que se está escribiendo.
  const [seen, setSeen] = useState(carousel.updated_at);
  if (seen !== carousel.updated_at && !dirty) {
    setSeen(carousel.updated_at);
    setSpec(carousel.spec);
    setTitle(carousel.title);
  }
  // Vista previa en vivo: cada foto/video como URL que el navegador pueda cargar.
  const resolve = (ref: string) =>
    ref.startsWith("panel:")
      ? (photos[ref] ?? library.find((m) => m.ref === ref)?.url ?? null)
      : ref.startsWith("/")
        ? `${window.location.origin}${ref}`
        : ref;
  const docs = useSlideDocs(template, spec, resolve);
  // El reel sale con los archivos pero no es una slide del carrusel.
  const slideFiles = carousel.files.filter((f) => !isExtraFile(f.name));
  const linkedinPdf = carousel.files.find(
    (f) => f.name === LINKEDIN_PDF && f.url,
  );
  const reel = carousel.files.find((f) => f.name === REEL && f.url);
  // Control de calidad: lo que avisa el texto (lintSpec) más lo que la vista previa midió al dibujar.
  const measured = usePreviewAvisos(spec.slides.length);
  const review = useMemo(
    () =>
      [
        ...lintSpec(spec),
        ...Object.entries(measured).flatMap(([i, list]) =>
          list.map((text) => ({ slide: Number(i), text })),
        ),
      ].sort((a, b) => (a.slide ?? -1) - (b.slide ?? -1)),
    [spec, measured],
  );
  const stats = captionStats(spec.caption);
  const pick = (i: number) => {
    setOpen(i);
    window.setTimeout(
      () =>
        document
          .getElementById(`slide-${i}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  };
  async function copyCaption() {
    try {
      await navigator.clipboard.writeText(spec.caption);
      flash("Caption copiado", "ok");
    } catch {
      flash("No se pudo copiar: seleccionalo a mano.", "error");
    }
  }

  // Mientras la tarea de GitHub trabaja, la página se refresca sola para ver cuándo termina.
  useEffect(() => {
    if (!working) return;
    const t = window.setInterval(() => router.refresh(), 6000);
    return () => window.clearInterval(t);
  }, [working, router]);

  // No perder cambios sin guardar al cerrar la pestaña.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const outdated =
    carousel.status === "listo" &&
    carousel.generated_at &&
    (dirty || carousel.updated_at > carousel.generated_at);
  // Por qué todavía no se puede publicar en Instagram (o null si se puede).
  const igBlocked =
    carousel.status !== "listo" || !slideFiles.length
      ? "Generalo primero: se publica lo generado."
      : outdated
        ? "Cambiaste textos después de generar: volvé a generar antes de publicar."
        : slideFiles.some((f) => f.name.endsWith(".png"))
          ? "Volvé a generar: Instagram sólo acepta JPEG y estos archivos son de antes."
          : null;

  const edit = (fn: (s: CarouselSpec) => CarouselSpec) => {
    setSpec((s) => fn(structuredClone(s)));
    setDirty(true);
  };
  const editSlide = (i: number, patch: Partial<Slide>) =>
    edit((s) => ({
      ...s,
      slides: s.slides.map((x, j) =>
        j === i ? ({ ...x, ...patch } as Slide) : x,
      ),
    }));
  const move = (i: number, d: number) =>
    edit((s) => {
      const slides = [...s.slides];
      const [x] = slides.splice(i, 1);
      slides.splice(i + d, 0, x);
      return { ...s, slides };
    });

  function save() {
    start(async () => {
      const res = await saveCarousel(carousel.id, title, spec);
      if (res.error) return flash(res.error, "error");
      setDirty(false);
      flash("Guardado", "ok");
      router.refresh();
    });
  }
  function generate() {
    start(async () => {
      const res = await generateCarousel(carousel.id, title, spec);
      if (res.error) return flash(res.error, "error");
      setDirty(false);
      flash("En cola: la tarea tarda 3 a 5 minutos", "ok");
      router.refresh();
    });
  }
  function toContent() {
    start(async () => {
      const res = await sendToContent(carousel.id, postDate);
      if (res.error) return flash(res.error, "error");
      flash("Agendado en Contenido", "ok");
      router.refresh();
    });
  }
  function remove() {
    start(async () => {
      const res = await deleteCarousel(carousel.id);
      if (res.error) return flash(res.error, "error");
      router.push("/admin/carruseles");
    });
  }

  async function upload(file: File): Promise<string | null> {
    const t = await photoTarget(carousel.id, file.name);
    if (t.error || !t.ref || !t.url) {
      flash(t.error ?? "No se pudo subir.", "error");
      return null;
    }
    try {
      await put(t.url, file, () => {});
      setPhotos((p) => ({ ...p, [t.ref!]: URL.createObjectURL(file) }));
      return t.ref;
    } catch (e) {
      flash(e instanceof Error ? e.message : "No se pudo subir.", "error");
      return null;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin/carruseles" className={btnGhost}>
          <ArrowLeft size={15} /> Carruseles
        </Link>
        <StatusDot
          status={carousel.status}
          label={STATUS_LABEL[carousel.status]}
        />
        <span className="text-[13px] text-muted">
          {projectName} · {carouselLabel(spec)}
          {spec.topic ? ` · «${spec.topic}»` : ""}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            className={btnSecondary}
            onClick={save}
            disabled={pending || !dirty}
          >
            <Save size={14} /> Guardar
          </button>
          <button
            className={btnPrimary}
            onClick={generate}
            disabled={pending || working || !canGenerate}
            title={canGenerate ? undefined : "Falta GITHUB_DISPATCH_TOKEN"}
          >
            {working ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Play size={14} />
            )}{" "}
            {carousel.files.length ? "Volver a generar" : "Generar"}
          </button>
        </div>
      </div>

      <input
        className={cn(input, "adm-display h-auto py-2 text-[26px]")}
        value={title}
        onChange={(e) => (setTitle(e.target.value), setDirty(true))}
        aria-label="Nombre del carrusel"
      />

      {working && (
        <p className="flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-400/[0.04] px-4 py-3 text-[13px] text-amber-200">
          <Loader2 size={15} className="animate-spin" />{" "}
          {carousel.status === "en_cola"
            ? "Esperando que arranque la tarea de GitHub…"
            : "Dibujando las slides y los videos…"}{" "}
          Tarda entre 3 y 5 minutos; esta página se actualiza sola.
        </p>
      )}
      {stuck && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-400/[0.05] px-4 py-3 text-[13px] text-amber-200">
          La generación no terminó: la tarea de GitHub se cortó sin avisar. Volvé a generar.
        </p>
      )}
      {carousel.status === "error" && carousel.error && (
        <p className="rounded-xl border border-red-500/30 bg-red-500/[0.05] px-4 py-3 text-[13px] text-red-300">
          La última generación falló: {carousel.error}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_440px]">
        <div className="space-y-4">
          <Card title="General">
            <div className="grid gap-4 p-4 sm:grid-cols-[1fr_1fr_120px]">
              <Field
                label="Cliente (etiqueta «Caso …»)"
                value={spec.client}
                onChange={(v) => edit((s) => ({ ...s, client: v }))}
              />
              <Field
                label="Sitio"
                value={spec.url}
                onChange={(v) => edit((s) => ({ ...s, url: v }))}
              />
              <div>
                <span className={label}>Acento</span>
                <input
                  type="color"
                  className="h-[38px] w-full cursor-pointer rounded-lg border border-[var(--line-strong)] bg-[var(--well)]"
                  value={spec.accent}
                  onChange={(e) =>
                    edit((s) => ({ ...s, accent: e.target.value }))
                  }
                />
              </div>
              <div className="sm:col-span-3">
                <Area
                  label="Caption de Instagram"
                  rows={8}
                  value={spec.caption}
                  onChange={(v) => edit((s) => ({ ...s, caption: v }))}
                />
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[12px] text-muted">
                  <span className={stats.chars > 2200 ? "text-red-300" : ""}>
                    {stats.chars.toLocaleString("es-AR")} / 2.200 caracteres
                  </span>
                  <span
                    className={
                      stats.hashtags > 30
                        ? "text-red-300"
                        : stats.hashtags > 8 ||
                            (stats.hashtags > 0 && stats.hashtags < 5)
                          ? "text-amber-300"
                          : ""
                    }
                  >
                    {stats.hashtags} hashtags
                    {stats.hashtags > 30
                      ? " (Instagram corta en 30)"
                      : " (ideal 5 a 8)"}
                  </span>
                  <button
                    type="button"
                    className={cn(btnGhost, "ml-auto")}
                    onClick={copyCaption}
                    disabled={!spec.caption}
                  >
                    <Copy size={13} /> Copiar caption
                  </button>
                </div>
              </div>
            </div>
          </Card>

          <LinkedinCard
            text={spec.linkedin ?? ""}
            onChange={(v) => edit((s) => ({ ...s, linkedin: v }))}
            by={spec.linkedinBy ?? "franco"}
            onBy={(v) => edit((s) => ({ ...s, linkedinBy: v }))}
            pdf={linkedinPdf?.url ?? null}
          />

          <RefillCard
            id={carousel.id}
            ai={ai}
            freeTopic={Boolean(spec.format)}
            empty={
              new Set(
                review
                  .filter(
                    (a) =>
                      a.slide !== null && /bajada|sin detalle/.test(a.text),
                  )
                  .map((a) => a.slide),
              ).size
            }
            dirty={dirty}
          />

          <Card title="Para revisar" count={review.length}>
            {review.length === 0 ? (
              <p className="px-4 py-3 text-[13px] text-emerald-300">
                Todo en orden: textos de buen largo, fotos completas y el cierre
                al final.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--line)]">
                {review.map((a, k) => (
                  <li key={k}>
                    <button
                      type="button"
                      onClick={() => a.slide !== null && pick(a.slide)}
                      className="flex w-full items-start gap-3 px-4 py-2.5 text-left text-[13px] hover:bg-white/[0.03]"
                    >
                      <span className="mt-0.5 w-16 shrink-0 font-mono text-[11px] text-amber-300">
                        {a.slide === null
                          ? "General"
                          : `Slide ${String(a.slide + 1).padStart(2, "0")}`}
                      </span>
                      <span className="text-muted">{a.text}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {docs.length > 0 && (
            <div>
              <p className={cn(label, "mb-2")}>
                Vista previa en vivo · tocá una para editarla
              </p>
              <PreviewStrip docs={docs} current={open} onPick={pick} />
            </div>
          )}

          {spec.slides.map((s, i) => (
            <section
              key={i}
              id={`slide-${i}`}
              className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--panel)]"
            >
              <header className="flex items-center gap-3 px-4 py-3">
                <button
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span className="font-mono text-[11px] text-muted">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="rounded-full border border-[var(--line-strong)] px-2 py-px font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
                    {KIND_LABEL[s.kind]}
                  </span>
                  <span className="truncate text-[14px] text-foreground">
                    {s.title}
                  </span>
                </button>
                <button
                  className={btnGhost}
                  aria-label="Subir"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  className={btnGhost}
                  aria-label="Bajar"
                  onClick={() => move(i, 1)}
                  disabled={i === spec.slides.length - 1}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  className={btnGhost}
                  aria-label="Quitar"
                  onClick={() =>
                    edit((x) => ({
                      ...x,
                      slides: x.slides.filter((_, j) => j !== i),
                    }))
                  }
                  disabled={spec.slides.length <= 3}
                >
                  <X size={14} />
                </button>
              </header>
              {open === i && (
                <div className="space-y-4 border-t border-[var(--line)] p-4">
                  <SlideFields
                    slide={s}
                    onChange={(p) => editSlide(i, p)}
                    media={{ photos, upload, library }}
                  />
                </div>
              )}
            </section>
          ))}

          <AddSlide
            onAdd={(k) => (
              edit((s) => ({
                ...s,
                slides: [
                  ...s.slides.slice(0, -1),
                  newSlide(k),
                  ...s.slides.slice(-1),
                ],
              })),
              setOpen(spec.slides.length - 1)
            )}
          />
        </div>

        <aside className="space-y-4 lg:sticky lg:top-6">
          {docs.length > 0 && (
            <div className="space-y-2">
              <p className={label}>
                Slide {String((open ?? 0) + 1).padStart(2, "0")} · así va a
                quedar
              </p>
              <PreviewLarge doc={docs[open ?? 0]} index={open ?? 0} />
              <p className="text-[11.5px] text-muted">
                Al instante, con la misma plantilla. El scroll del sitio adentro
                del dispositivo se ve al generar.
              </p>
            </div>
          )}
          {carousel.files.length ? (
            <>
              {outdated && (
                <p className="text-[12px] text-amber-300">
                  Cambiaste textos después de generar: volvé a generar para
                  verlos.
                </p>
              )}
              <IgPreview files={slideFiles} caption={spec.caption} />
              {reel && (
                <Card title="Reel">
                  <div className="flex gap-4 p-4">
                    <video
                      src={reel.url ?? undefined}
                      muted
                      loop
                      playsInline
                      controls
                      preload="metadata"
                      className="h-56 shrink-0 rounded-lg bg-black"
                      style={{ aspectRatio: "9 / 16" }}
                    />
                    <div className="space-y-2 text-[13px] text-muted">
                      <p>
                        Un reel propio, no el carrusel en fila: cuenta lo mismo
                        en escenas cortas con el gancho en el primer segundo,
                        texto animado y el sitio en vivo abajo. Subilo otro día:
                        los reels llegan a gente que todavía no te sigue.
                      </p>
                      <p>
                        Sale sin audio: elegí la música en Instagram al subirlo.
                      </p>
                      <a
                        href={reel.url ?? undefined}
                        download={REEL}
                        target="_blank"
                        rel="noreferrer"
                        className={btnSecondary}
                      >
                        <Download size={13} /> Bajar reel
                      </a>
                    </div>
                  </div>
                </Card>
              )}
              <Card title="Archivos" count={carousel.files.length}>
                <ul className="grid grid-cols-4 gap-2 p-3">
                  {carousel.files.map((f) => (
                    <li key={f.name}>
                      <a
                        href={f.url ?? undefined}
                        download={f.name}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-center gap-1 rounded-lg border border-[var(--line)] px-2 py-1.5 font-mono text-[11px] text-muted hover:text-foreground"
                      >
                        <Download size={12} /> {f.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </Card>
              {ig && (
                <InstagramCard
                  carouselId={carousel.id}
                  account={ig.account}
                  blocked={igBlocked}
                  hasReel={Boolean(reel)}
                  pubs={ig.pubs}
                  collab={carousel.spec.igCollab ?? []}
                />
              )}
              <Card title="Calendario de Contenido">
                <div className="space-y-3 p-4">
                  {carousel.content_post_id ? (
                    <p className="text-[13px] text-muted">
                      Ya está agendado.{" "}
                      <Link
                        className="text-accent hover:underline"
                        href="/admin/contenido"
                      >
                        Ver en Contenido
                      </Link>
                      . Si lo volvés a generar, mandalo de nuevo para actualizar
                      los archivos.
                    </p>
                  ) : (
                    <p className="text-[13px] text-muted">
                      Lo agenda como post de carrusel, con los archivos en orden
                      y el caption para copiar.
                    </p>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="date"
                      className={input}
                      value={postDate}
                      onChange={(e) => setPostDate(e.target.value)}
                      aria-label="Fecha de publicación"
                    />
                    <button
                      className={btnSecondary}
                      onClick={toContent}
                      disabled={pending || carousel.status !== "listo"}
                    >
                      <CalendarPlus size={14} /> Agendar
                    </button>
                  </div>
                </div>
              </Card>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-[var(--line-strong)] px-6 py-12 text-center text-[13px] text-muted">
              Cuando lo generes, acá vas a ver el carrusel como en Instagram,
              con los videos andando.
            </div>
          )}
          <button
            className={cn(btnGhost, "text-red-300")}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={14} /> Borrar carrusel
          </button>
        </aside>
      </div>

      {confirmDelete && (
        <Dialog label="Borrar carrusel" onClose={() => setConfirmDelete(false)}>
          <div className="space-y-4 p-6">
            <h2 className="adm-display text-[22px] text-foreground">
              ¿Borrar «{title}»?
            </h2>
            <p className="text-[13px] text-muted">
              Se borran los textos y los archivos generados
              {carousel.content_post_id
                ? ", salvo los que usa el post agendado en Contenido"
                : ""}
              .
            </p>
            <div className="flex justify-end gap-2">
              <button
                className={btnGhost}
                onClick={() => setConfirmDelete(false)}
              >
                Cancelar
              </button>
              <button className={btnDanger} onClick={remove} disabled={pending}>
                Borrar
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

// --- Campos ----------------------------------------------------------------------

function Field({
  label: l,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <label className="block">
      <span className={label}>{l}</span>
      <input
        className={input}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/**
 * Un campo cuyo texto se interpreta (etiquetas separadas por coma, una línea por
 * ítem): muestra lo que se tipeó tal cual y le pasa al formulario la versión
 * interpretada. Si mostrara la interpretada, el espacio, la coma o el Enter del
 * ítem que se está escribiendo se borrarían al instante.
 */
function RawText({
  label: l,
  value,
  onChange,
  rows,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  const [text, setText] = useState(value);
  const set = (v: string) => {
    setText(v);
    onChange(v);
  };
  return rows ? (
    <Area label={l} rows={rows} value={text} onChange={set} />
  ) : (
    <Field label={l} value={text} onChange={set} />
  );
}

function Area({
  label: l,
  value,
  onChange,
  rows = 2,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
}) {
  return (
    <label className="block">
      <span className={label}>{l}</span>
      <textarea
        className={cn(input, "resize-y leading-relaxed")}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function ItemsField({
  label: l,
  items,
  onChange,
  min,
  max,
}: {
  label: string;
  items: Item[];
  onChange: (v: Item[]) => void;
  min: number;
  max: number;
}) {
  return (
    <div>
      <span className={label}>{l}</span>
      <div className="space-y-2">
        {items.map((it, i) => (
          <div
            key={i}
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2"
          >
            <input
              className={input}
              value={it.title}
              placeholder="Título"
              onChange={(e) =>
                onChange(
                  items.map((x, j) =>
                    j === i ? { ...x, title: e.target.value } : x,
                  ),
                )
              }
            />
            <input
              className={input}
              value={it.text}
              placeholder="Detalle"
              onChange={(e) =>
                onChange(
                  items.map((x, j) =>
                    j === i ? { ...x, text: e.target.value } : x,
                  ),
                )
              }
            />
            <button
              className={btnGhost}
              aria-label="Quitar"
              disabled={items.length <= min}
              onClick={() => onChange(items.filter((_, j) => j !== i))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
      {items.length < max && (
        <button
          className={cn(btnGhost, "mt-2")}
          onClick={() => onChange([...items, { title: "", text: "" }])}
        >
          <Plus size={13} /> Agregar
        </button>
      )}
    </div>
  );
}

function ImageField({
  label: l,
  value,
  onChange,
  media,
  video = false,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
  media: Media;
  video?: boolean;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const preview = value
    ? value.startsWith("panel:")
      ? (media.photos[value] ?? media.library.find((m) => m.ref === value)?.url)
      : value
    : null;
  const options = media.library.filter((m) => video || m.type === "image");
  const thumb = (src: string, ref: string, cls: string) =>
    isVideoRef(ref) ? (
      <video src={src} muted playsInline preload="metadata" className={cls} />
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" className={cls} />
    );
  return (
    <div>
      <span className={label}>{l}</span>
      <div className="flex items-center gap-3">
        {preview && value ? (
          thumb(
            preview,
            value,
            "size-14 shrink-0 rounded-lg border border-[var(--line)] object-cover",
          )
        ) : (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--line-strong)] text-muted">
            <ImagePlus size={16} />
          </span>
        )}
        <input
          className={input}
          value={value ?? ""}
          placeholder={
            video
              ? "Elegí abajo, subí una foto o video, o pegá una URL"
              : "/projects/foto.jpg o https://…"
          }
          onChange={(e) => onChange(e.target.value || null)}
        />
        <button
          className={btnSecondary}
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          {busy ? "Subiendo…" : "Subir"}
        </button>
        <input
          ref={file}
          type="file"
          accept={
            video
              ? "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
              : "image/jpeg,image/png,image/webp"
          }
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            const ref = await media.upload(f);
            setBusy(false);
            if (ref) onChange(ref);
          }}
        />
      </div>
      {options.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {options.map((m) => (
            <button
              key={m.ref}
              type="button"
              title={m.label}
              aria-label={m.label}
              onClick={() => onChange(m.ref)}
              className={cn(
                "relative shrink-0 overflow-hidden rounded-md border",
                m.ref === value
                  ? "border-accent ring-2 ring-accent/40"
                  : "border-[var(--line)] opacity-70 hover:opacity-100",
              )}
            >
              {m.url ? (
                thumb(m.url, m.ref, "h-16 w-12 object-cover")
              ) : (
                // Lo «en vivo» no tiene miniatura: se captura del sitio al generar.
                <span className="flex h-16 w-12 flex-col items-center justify-center gap-0.5 bg-[var(--well)] text-[8.5px] leading-tight text-muted">
                  <span className="text-red-400">●</span>
                  EN VIVO
                  <span>
                    {m.ref.startsWith("live:phone") ? "celular" : "compu"}
                  </span>
                </span>
              )}
              {m.type === "video" && (
                <span className="absolute right-0.5 bottom-0.5 rounded bg-black/70 px-1 text-[9px] text-white">
                  ▶
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PageFields({
  page,
  onChange,
}: {
  page: PageRef;
  onChange: (p: PageRef) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-[1fr_150px_1fr]">
      <Field
        label="Página del sitio"
        value={page.path}
        placeholder="/"
        onChange={(v) => onChange({ ...page, path: v })}
      />
      <label className="block">
        <span className={label}>Dispositivo</span>
        <select
          className={input}
          value={page.device}
          onChange={(e) =>
            onChange({ ...page, device: e.target.value as PageRef["device"] })
          }
        >
          <option value="phone">Celular</option>
          <option value="browser">Navegador</option>
        </select>
      </label>
      <Field
        label="Arrancar en el texto"
        value={page.anchor}
        placeholder="(arriba de todo)"
        onChange={(v) => onChange({ ...page, anchor: v })}
      />
    </div>
  );
}

function SideFields({
  side,
  onChange,
}: {
  side: Side;
  onChange: (s: Side) => void;
}) {
  const setType = (type: Side["type"]) =>
    onChange(
      type === "chips"
        ? { type, items: [] }
        : type === "pasos"
          ? {
              type,
              items: [
                { title: "", text: "" },
                { title: "", text: "" },
              ],
            }
          : { type, value: "", label: "", rows: [] },
    );
  return (
    <div className="space-y-3 rounded-lg border border-[var(--line)] p-3">
      <label className="block">
        <span className={label}>Al costado del celular</span>
        <select
          className={input}
          value={side.type}
          onChange={(e) => setType(e.target.value as Side["type"])}
        >
          <option value="chips">Etiquetas</option>
          <option value="pasos">Pasos</option>
          <option value="cifra">Una cifra con su desglose</option>
        </select>
      </label>
      {side.type === "chips" && (
        <RawText
          label="Etiquetas (separadas por coma)"
          value={side.items.join(", ")}
          onChange={(v) =>
            onChange({
              type: "chips",
              items: v
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            })
          }
        />
      )}
      {side.type === "pasos" && (
        <ItemsField
          label="Pasos"
          items={side.items}
          min={2}
          max={4}
          onChange={(items) => onChange({ type: "pasos", items })}
        />
      )}
      {side.type === "cifra" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Cifra grande"
              value={side.value}
              onChange={(v) => onChange({ ...side, value: v })}
            />
            <Field
              label="Qué es"
              value={side.label}
              onChange={(v) => onChange({ ...side, label: v })}
            />
          </div>
          <RawText
            label="Desglose: una línea por barra, «nombre | valor | peso»"
            rows={4}
            value={side.rows
              .map((r) => `${r.label} | ${r.value} | ${r.weight}`)
              .join("\n")}
            onChange={(v) =>
              onChange({
                ...side,
                rows: v
                  .split("\n")
                  .filter((l) => l.trim())
                  .map((l) => {
                    const [lab = "", val = "", w = "1"] = l
                      .split("|")
                      .map((x) => x.trim());
                    return {
                      label: lab,
                      value: val,
                      weight: Number(w.replace(",", ".")) || 1,
                    };
                  }),
              })
            }
          />
        </>
      )}
    </div>
  );
}

function SlideFields({
  slide: s,
  onChange,
  media,
}: {
  slide: Slide;
  onChange: (p: Partial<Slide>) => void;
  media: Media;
}) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Etiqueta (arriba del título)"
          value={s.eyebrow}
          onChange={(v) => onChange({ eyebrow: v })}
        />
        <Field
          label="Resaltado (parte del título)"
          value={s.highlight}
          onChange={(v) => onChange({ highlight: v })}
        />
      </div>
      <Field
        label="Título"
        value={s.title}
        onChange={(v) => onChange({ title: v })}
      />
      {s.kind !== "cta" && (
        <Area
          label="Bajada"
          value={s.lead}
          onChange={(v) => onChange({ lead: v })}
        />
      )}
      {s.highlight && !s.title.includes(s.highlight) && (
        <p className="text-[12px] text-amber-300">
          El resaltado tiene que estar escrito igual dentro del título.
        </p>
      )}

      {(s.kind === "portada" || s.kind === "funcion") && (
        <PageFields page={s.page} onChange={(page) => onChange({ page })} />
      )}
      {s.kind === "funcion" && s.page.device === "phone" && (
        <SideFields
          side={s.side}
          onChange={(side) => onChange({ side } as Partial<Slide>)}
        />
      )}
      {s.kind === "funcion" && s.page.device === "browser" && (
        <RawText
          label="Etiqueta flotante (separadas por coma)"
          value={s.side.type === "chips" ? s.side.items.join(", ") : ""}
          onChange={(v) =>
            onChange({
              side: {
                type: "chips",
                items: v
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              },
            } as Partial<Slide>)
          }
        />
      )}
      {s.kind === "portada" && (
        <ImageField
          label="Foto de fondo (opcional, detrás del dispositivo)"
          value={s.bg}
          onChange={(bg) => onChange({ bg })}
          media={media}
        />
      )}
      {s.kind === "objetivo" && (
        <ImageField
          label="Foto o video de fondo"
          value={s.image}
          onChange={(image) => onChange({ image })}
          media={media}
          video
        />
      )}
      {s.kind === "foto" && (
        <ImageField
          label="Foto o video a pantalla completa"
          value={s.media}
          onChange={(m) => onChange({ media: m })}
          media={media}
          video
        />
      )}
      {s.kind === "identidad" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            {s.colors.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="color"
                  value={c.hex}
                  className="h-[38px] w-12 shrink-0 cursor-pointer rounded-lg border border-[var(--line-strong)] bg-[var(--well)]"
                  onChange={(e) =>
                    onChange({
                      colors: s.colors.map((x, j) =>
                        j === i ? { ...x, hex: e.target.value } : x,
                      ),
                    })
                  }
                />
                <input
                  className={input}
                  value={c.name}
                  onChange={(e) =>
                    onChange({
                      colors: s.colors.map((x, j) =>
                        j === i ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
              </div>
            ))}
          </div>
          <Field
            label="Tipografía de títulos (nombre en Google Fonts)"
            value={s.font}
            onChange={(font) => onChange({ font })}
          />
          <ImageField
            label="Logo"
            value={s.logo}
            onChange={(logo) => onChange({ logo })}
            media={media}
          />
        </>
      )}
      {s.kind === "comparacion" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(["left", "right"] as const).map((k) => (
            <div
              key={k}
              className="space-y-2 rounded-lg border border-[var(--line)] p-3"
            >
              <Field
                label={
                  k === "left"
                    ? "Columna izquierda (la que se descarta)"
                    : "Columna derecha (la buena)"
                }
                value={s[k].label}
                onChange={(v) =>
                  onChange({ [k]: { ...s[k], label: v } } as Partial<Slide>)
                }
              />
              <RawText
                label="Ítems (uno por línea, de 2 a 5)"
                rows={5}
                value={s[k].items.join("\n")}
                onChange={(v) =>
                  onChange({
                    [k]: {
                      ...s[k],
                      items: v
                        .split("\n")
                        .map((x) => x.trim())
                        .filter(Boolean)
                        .slice(0, 5),
                    },
                  } as Partial<Slide>)
                }
              />
            </div>
          ))}
        </div>
      )}
      {(s.kind === "pasos" || s.kind === "resumen") && (
        <ItemsField
          label="Ítems"
          items={s.items}
          min={3}
          max={6}
          onChange={(items) => onChange({ items })}
        />
      )}
      {s.kind === "cifras" && (
        <div className="space-y-2">
          <span className={label}>Cifras</span>
          {s.stats.map((st, i) => (
            <div
              key={i}
              className="grid grid-cols-[120px_minmax(0,1fr)_auto] gap-2"
            >
              <input
                className={input}
                value={st.value}
                placeholder="24 h"
                onChange={(e) =>
                  onChange({
                    stats: s.stats.map((x, j) =>
                      j === i ? { ...x, value: e.target.value } : x,
                    ),
                  })
                }
              />
              <input
                className={input}
                value={st.label}
                placeholder="para…"
                onChange={(e) =>
                  onChange({
                    stats: s.stats.map((x, j) =>
                      j === i ? { ...x, label: e.target.value } : x,
                    ),
                  })
                }
              />
              <button
                className={btnGhost}
                aria-label="Quitar"
                disabled={s.stats.length <= 2}
                onClick={() =>
                  onChange({ stats: s.stats.filter((_, j) => j !== i) })
                }
              >
                <X size={14} />
              </button>
            </div>
          ))}
          {s.stats.length < 4 && (
            <button
              className={btnGhost}
              onClick={() =>
                onChange({ stats: [...s.stats, { value: "", label: "" }] })
              }
            >
              <Plus size={13} /> Agregar
            </button>
          )}
        </div>
      )}
      {s.kind === "cambios" && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Persona (dueño del proyecto)"
              value={s.person.name}
              onChange={(name) => onChange({ person: { ...s.person, name } })}
            />
            <Field
              label="Rol"
              value={s.person.role}
              onChange={(role) => onChange({ person: { ...s.person, role } })}
            />
          </div>
          <ImageField
            label="Foto"
            value={s.person.photo}
            onChange={(photo) => onChange({ person: { ...s.person, photo } })}
            media={media}
          />
          <ItemsField
            label="Lo que cambió"
            items={s.items}
            min={2}
            max={4}
            onChange={(items) => onChange({ items })}
          />
        </>
      )}
      {isVideo(s) && (
        <p className="text-[12px] text-muted">
          {s.kind === "portada" || s.kind === "funcion"
            ? "Sale en video: el sitio real haciendo scroll adentro del dispositivo."
            : "Sale en video (mudo, hasta 12 s) con los textos encima."}
        </p>
      )}
    </>
  );
}

function AddSlide({ onAdd }: { onAdd: (k: SlideKind) => void }) {
  const [kind, setKind] = useState<SlideKind>("funcion");
  const kinds = useMemo(
    () => (Object.keys(KIND_LABEL) as SlideKind[]).filter((k) => k !== "cta"),
    [],
  );
  return (
    <div className="flex gap-2">
      <select
        className={cn(input, "w-auto")}
        value={kind}
        onChange={(e) => setKind(e.target.value as SlideKind)}
        aria-label="Tipo de slide"
      >
        {kinds.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <button className={btnSecondary} onClick={() => onAdd(kind)}>
        <Plus size={14} /> Agregar slide
      </button>
    </div>
  );
}
