"use client";

// «Nuevo carrusel». Dos caminos:
//   - De un proyecto: el proyecto y la perspectiva (caso, cliente, usuario…).
//   - Tema libre: una plantilla de contenido (errores, mitos, comparativa…) y el
//     tema escrito; se ilustra con un proyecto o va como contenido del estudio.
// La IA tarda un par de minutos (lee el sitio). La biblioteca de plantillas de
// la página abre este mismo diálogo ya cargado (evento OPEN_EVENT).
import { Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  FORMATS,
  PERSPECTIVES,
  type FormatId,
  type PerspectiveId,
} from "@/lib/admin/carousel-shared";
import { Dialog, useToast } from "../overlay";
import { btnGhost, btnPrimary, btnSecondary, cn, input, label } from "../kit";

/** Para abrir el diálogo desde otro lado: window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail })). */
export const OPEN_EVENT = "carrusel:nuevo";
export type OpenDetail = { format: FormatId; topic: string };

type Mode = "proyecto" | "tema";

export function NewCarousel({
  projects,
  ai,
  canGenerate,
}: {
  projects: { slug: string; name: string }[];
  ai: boolean;
  canGenerate: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("proyecto");
  const [slug, setSlug] = useState(projects[0]?.slug ?? "");
  const [perspective, setPerspective] = useState<PerspectiveId>("caso");
  const [format, setFormat] = useState<FormatId>("errores");
  const [topic, setTopic] = useState("");
  // Tema libre: "" = contenido general del estudio; si no, el proyecto con el que se ilustra.
  const [illustrate, setIllustrate] = useState("");
  const [generate, setGenerate] = useState(false);
  const [busy, setBusy] = useState<"ia" | "blank" | null>(null);
  const flash = useToast();
  const router = useRouter();
  const fmt = FORMATS.find((f) => f.id === format)!;

  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<OpenDetail>).detail;
      setMode("tema");
      setFormat(d.format);
      setTopic(d.topic);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);

  const ready = mode === "proyecto" ? Boolean(slug) : topic.trim().length > 2;

  async function create(blank: boolean) {
    setBusy(blank ? "blank" : "ia");
    try {
      const body =
        mode === "proyecto"
          ? { slug, perspective, blank, generate }
          : {
              slug: illustrate || undefined,
              format,
              topic: topic.trim(),
              blank,
              generate: generate && !blank,
            };
      const res = await fetch("/admin/api/carruseles/borrador", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        error?: string;
        notice?: string | null;
      };
      if (!res.ok || !data.id)
        throw new Error(data.error ?? `Algo falló (${res.status}).`);
      // Por ejemplo: la IA falló y se armó con los datos del proyecto.
      if (data.notice) flash(data.notice, "error");
      router.push(`/admin/carruseles/${data.id}`);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Algo falló.", "error");
      setBusy(null);
    }
  }

  const tab = (m: Mode, text: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => setMode(m)}
      disabled={Boolean(busy)}
      className={cn(
        "flex-1 rounded-md px-3 py-1.5 text-[13px] transition-colors",
        mode === m
          ? "bg-[var(--panel)] text-foreground shadow-sm"
          : "text-muted hover:text-foreground",
      )}
    >
      {text}
    </button>
  );

  return (
    <>
      <button className={btnPrimary} onClick={() => setOpen(true)}>
        <Plus size={15} /> Nuevo carrusel
      </button>
      {open && (
        <Dialog label="Nuevo carrusel" onClose={() => !busy && setOpen(false)}>
          <div className="space-y-5 p-6">
            <h2 className="adm-display text-[24px] text-foreground">
              Nuevo carrusel
            </h2>
            <div
              role="tablist"
              className="flex gap-1 rounded-lg border border-[var(--line)] bg-[var(--well)] p-1"
            >
              {tab("proyecto", "De un proyecto")}
              {tab("tema", "Tema libre")}
            </div>

            {mode === "proyecto" ? (
              <>
                <div>
                  <label className={label} htmlFor="carrusel-proyecto">
                    Proyecto
                  </label>
                  <select
                    id="carrusel-proyecto"
                    className={input}
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    disabled={Boolean(busy)}
                  >
                    {projects.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[12px] text-muted">
                    Sólo aparecen los proyectos que tienen la URL de su sitio
                    cargada.
                  </p>
                </div>
                <div>
                  <label className={label} htmlFor="carrusel-perspectiva">
                    Perspectiva
                  </label>
                  <select
                    id="carrusel-perspectiva"
                    className={input}
                    value={perspective}
                    onChange={(e) =>
                      setPerspective(e.target.value as PerspectiveId)
                    }
                    disabled={Boolean(busy)}
                  >
                    {PERSPECTIVES.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[12px] text-muted">
                    {PERSPECTIVES.find((p) => p.id === perspective)?.hint}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className={label} htmlFor="carrusel-formato">
                    Plantilla
                  </label>
                  <select
                    id="carrusel-formato"
                    className={input}
                    value={format}
                    onChange={(e) => setFormat(e.target.value as FormatId)}
                    disabled={Boolean(busy)}
                  >
                    {FORMATS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-2 text-[12px] text-muted">{fmt.hint}</p>
                </div>
                <div>
                  <label className={label} htmlFor="carrusel-tema">
                    Tema
                  </label>
                  <textarea
                    id="carrusel-tema"
                    className={cn(input, "resize-y leading-relaxed")}
                    rows={2}
                    maxLength={300}
                    placeholder={fmt.ideas[0]}
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    disabled={Boolean(busy)}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {fmt.ideas.map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        onClick={() => setTopic(idea)}
                        disabled={Boolean(busy)}
                        className="rounded-full border border-dashed border-[var(--line-strong)] px-2.5 py-1 text-[12px] text-muted hover:text-foreground"
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={label} htmlFor="carrusel-ilustrar">
                    Ejemplos de
                  </label>
                  <select
                    id="carrusel-ilustrar"
                    className={input}
                    value={illustrate}
                    onChange={(e) => setIllustrate(e.target.value)}
                    disabled={Boolean(busy)}
                  >
                    <option value="">
                      Todo el portfolio (contenido de Se7en)
                    </option>
                    {projects.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        Sólo {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <label className="flex items-center gap-2 text-[13px] text-muted">
              <input
                type="checkbox"
                checked={generate}
                disabled={!canGenerate || Boolean(busy)}
                onChange={(e) => setGenerate(e.target.checked)}
              />
              Mandarlo a generar apenas la IA lo arme
            </label>
            {busy === "ia" && (
              <p className="rounded-lg border border-[var(--line)] bg-[var(--well)] px-3 py-2.5 text-[13px] text-muted">
                La IA está leyendo el sitio y armando las slides. Tarda uno o
                dos minutos: no cierres esta ventana.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                className={btnGhost}
                onClick={() => setOpen(false)}
                disabled={Boolean(busy)}
              >
                Cancelar
              </button>
              <button
                className={btnSecondary}
                onClick={() => create(true)}
                disabled={Boolean(busy) || !ready}
              >
                {busy === "blank"
                  ? "Creando…"
                  : mode === "proyecto"
                    ? "Sin IA, con los datos"
                    : "En blanco"}
              </button>
              <button
                className={btnPrimary}
                onClick={() => create(false)}
                disabled={Boolean(busy) || !ready || !ai}
                title={
                  ai
                    ? undefined
                    : "Falta ANTHROPIC_API_KEY: usá «Sin IA, con los datos»"
                }
              >
                <Sparkles size={14} />{" "}
                {busy === "ia" ? "Armando…" : "Armar con IA"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
