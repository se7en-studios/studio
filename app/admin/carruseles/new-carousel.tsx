"use client";

// «Nuevo carrusel»: elegir el proyecto y pedirle el borrador a la IA (o
// empezar en blanco). El borrador tarda un par de minutos: la IA lee el sitio.
import { Plus, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PERSPECTIVES, type PerspectiveId } from "@/lib/admin/carousel-shared";
import { Dialog, useToast } from "../overlay";
import { btnGhost, btnPrimary, btnSecondary, input, label } from "../kit";

export function NewCarousel({ projects, ai, canGenerate }: { projects: { slug: string; name: string }[]; ai: boolean; canGenerate: boolean }) {
  const [open, setOpen] = useState(false);
  const [slug, setSlug] = useState(projects[0]?.slug ?? "");
  const [busy, setBusy] = useState<"ia" | "blank" | null>(null);
  const [perspective, setPerspective] = useState<PerspectiveId>("caso");
  const [generate, setGenerate] = useState(false);
  const flash = useToast();
  const router = useRouter();

  async function create(blank: boolean) {
    setBusy(blank ? "blank" : "ia");
    try {
      const res = await fetch("/admin/api/carruseles/borrador", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, blank, perspective, generate: generate && !blank }),
      });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error ?? `Algo falló (${res.status}).`);
      router.push(`/admin/carruseles/${data.id}`);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Algo falló.", "error");
      setBusy(null);
    }
  }

  return (
    <>
      <button className={btnPrimary} onClick={() => setOpen(true)} disabled={!projects.length}>
        <Plus size={15} /> Nuevo carrusel
      </button>
      {open && (
        <Dialog label="Nuevo carrusel" onClose={() => !busy && setOpen(false)}>
          <div className="space-y-5 p-6">
            <h2 className="adm-display text-[24px] text-foreground">Nuevo carrusel</h2>
            <div>
              <label className={label} htmlFor="carrusel-proyecto">
                Proyecto
              </label>
              <select id="carrusel-proyecto" className={input} value={slug} onChange={(e) => setSlug(e.target.value)} disabled={Boolean(busy)}>
                {projects.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[12px] text-muted">Sólo aparecen los proyectos que tienen la URL de su sitio cargada.</p>
            </div>
            <div>
              <label className={label} htmlFor="carrusel-perspectiva">
                Perspectiva
              </label>
              <select id="carrusel-perspectiva" className={input} value={perspective} onChange={(e) => setPerspective(e.target.value as PerspectiveId)} disabled={Boolean(busy)}>
                {PERSPECTIVES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-[12px] text-muted">{PERSPECTIVES.find((p) => p.id === perspective)?.hint}</p>
            </div>
            <label className="flex items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" checked={generate} disabled={!canGenerate || Boolean(busy)} onChange={(e) => setGenerate(e.target.checked)} />
              Mandarlo a generar apenas la IA lo arme
            </label>
            {busy === "ia" && (
              <p className="rounded-lg border border-[var(--line)] bg-[var(--well)] px-3 py-2.5 text-[13px] text-muted">
                La IA está leyendo el sitio y armando las slides. Tarda uno o dos minutos: no cierres esta ventana.
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button className={btnGhost} onClick={() => setOpen(false)} disabled={Boolean(busy)}>
                Cancelar
              </button>
              <button className={btnSecondary} onClick={() => create(true)} disabled={Boolean(busy) || !slug}>
                {busy === "blank" ? "Creando…" : "En blanco"}
              </button>
              <button className={btnPrimary} onClick={() => create(false)} disabled={Boolean(busy) || !slug || !ai} title={ai ? undefined : "Falta ANTHROPIC_API_KEY"}>
                <Sparkles size={14} /> {busy === "ia" ? "Armando…" : "Armar con IA"}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
