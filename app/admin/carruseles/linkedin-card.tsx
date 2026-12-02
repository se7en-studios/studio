"use client";

// LinkedIn: el post (otro tono que el de Instagram) y el PDF con las mismas
// slides, que es como LinkedIn muestra los carruseles. El texto se edita acá y
// se guarda con el carrusel; el PDF lo arma la tarea de GitHub al generar.
import { Copy, Download } from "lucide-react";
import { LINKEDIN_MAX } from "@/lib/admin/carousel-shared";
import { Card, btnGhost, btnSecondary, cn, input } from "../kit";
import { useToast } from "../overlay";

type Props = {
  text: string;
  onChange: (v: string) => void;
  /** URL firmada del PDF generado, o null si todavía no se generó con PDF. */
  pdf: string | null;
};

export function LinkedinCard({ text, onChange, pdf }: Props) {
  const flash = useToast();
  const chars = [...text].length;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      flash("Post de LinkedIn copiado", "ok");
    } catch {
      flash("No se pudo copiar: seleccionalo a mano.", "error");
    }
  }

  return (
    <Card title="LinkedIn">
      <div className="space-y-3 p-4">
        <p className="text-[13px] text-muted">
          En LinkedIn los carruseles son documentos: se sube el PDF con las
          slides y este texto. El tono es otro que en Instagram: más
          profesional, contado por el estudio, con pocos emojis.
        </p>
        <textarea
          className={cn(input, "resize-y leading-relaxed")}
          rows={9}
          maxLength={LINKEDIN_MAX}
          value={text}
          placeholder="Todavía no tiene texto: rehacé el contenido (tarjeta «Contenido») o escribilo acá."
          onChange={(e) => onChange(e.target.value)}
          aria-label="Post de LinkedIn"
        />
        <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
          <span className={chars > LINKEDIN_MAX * 0.9 ? "text-amber-300" : ""}>
            {chars.toLocaleString("es-AR")} /{" "}
            {LINKEDIN_MAX.toLocaleString("es-AR")} caracteres
          </span>
          <span>
            · LinkedIn muestra las primeras ~210 antes del «ver más»: el gancho
            va arriba.
          </span>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              className={btnGhost}
              onClick={copy}
              disabled={!text}
            >
              <Copy size={13} /> Copiar post
            </button>
            {pdf ? (
              <a
                href={pdf}
                download="se7en-carrusel.pdf"
                target="_blank"
                rel="noreferrer"
                className={btnSecondary}
              >
                <Download size={13} /> Bajar PDF
              </a>
            ) : (
              <span className="self-center">El PDF sale al generar.</span>
            )}
          </div>
        </div>
        <p className="text-[11.5px] text-muted">
          Para publicar: en LinkedIn, «Comenzar una publicación» → «+» →
          «Agregar un documento», subí el PDF, ponele un título (por ejemplo, el
          del carrusel) y pegá el post.
        </p>
      </div>
    </Card>
  );
}
