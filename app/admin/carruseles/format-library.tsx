"use client";

// Biblioteca de plantillas de contenido (tema libre): cada formato con su
// explicación y las ideas para arrancar. Tocar una idea (o «Tema propio») abre
// «Nuevo carrusel» ya cargado; ahí se ajusta el tema y se elige el proyecto.
import { PenLine } from "lucide-react";
import { FORMATS, type FormatId } from "@/lib/admin/carousel-shared";
import { OPEN_EVENT, type OpenDetail } from "./new-carousel";

const open = (detail: OpenDetail) =>
  window.dispatchEvent(new CustomEvent<OpenDetail>(OPEN_EVENT, { detail }));

export function FormatLibrary({
  used,
}: {
  used: Partial<Record<FormatId, number>>;
}) {
  return (
    <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
      {FORMATS.map((f) => (
        <div
          key={f.id}
          className="flex flex-col rounded-xl border border-[var(--line)] bg-[var(--well)] p-3"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[14px] text-foreground">{f.label}</p>
            {used[f.id] ? (
              <span className="font-mono text-[10.5px] text-muted">
                {used[f.id]} hecho{used[f.id]! > 1 ? "s" : ""}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[12.5px] text-muted">{f.hint}</p>
          <div className="mt-3 flex flex-1 flex-col items-start gap-1.5">
            {f.ideas.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => open({ format: f.id, topic: idea })}
                className="rounded-md px-2 py-1 text-left text-[12.5px] text-foreground/85 transition-colors hover:bg-white/[0.05] hover:text-foreground"
              >
                → {idea}
              </button>
            ))}
            <button
              type="button"
              onClick={() => open({ format: f.id, topic: "" })}
              className="mt-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[12.5px] text-muted hover:text-foreground"
            >
              <PenLine size={12} /> Tema propio
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
