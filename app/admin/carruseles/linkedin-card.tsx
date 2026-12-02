"use client";

// LinkedIn: el post y el PDF con las mismas slides (en LinkedIn los carruseles
// son documentos), para el perfil personal de Franco o de Fede. El PDF lleva la
// firma de quien publica en cada slide; el post va en su voz. El texto se edita
// acá y se guarda con el carrusel; el PDF lo arma la tarea de GitHub al generar.
import { Copy, Download } from "lucide-react";
import {
  LINKEDIN_AUTHORS,
  LINKEDIN_MAX,
  type LinkedinAuthorId,
} from "@/lib/admin/carousel-shared";
import { Card, btnGhost, btnSecondary, cn, input } from "../kit";
import { useToast } from "../overlay";

type Props = {
  text: string;
  onChange: (v: string) => void;
  by: LinkedinAuthorId;
  onBy: (v: LinkedinAuthorId) => void;
  /** URL firmada del PDF generado, o null si todavía no se generó con PDF. */
  pdf: string | null;
};

export function LinkedinCard({ text, onChange, by, onBy, pdf, }: Props) {
  const flash = useToast();
  const chars = [...text].length;
  const name = LINKEDIN_AUTHORS.find((a) => a.id === by)?.short ?? "";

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
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] text-muted">Lo publica</span>
          <div
            role="radiogroup"
            aria-label="Quién lo publica en LinkedIn"
            className="flex gap-1 rounded-lg border border-[var(--line)] bg-[var(--well)] p-1"
          >
            {LINKEDIN_AUTHORS.map((a) => (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={by === a.id}
                onClick={() => onBy(a.id)}
                className={cn(
                  "rounded-md px-3 py-1 text-[13px] transition-colors",
                  by === a.id
                    ? "bg-[var(--panel)] text-foreground shadow-sm"
                    : "text-muted hover:text-foreground",
                )}
              >
                {a.short}
              </button>
            ))}
          </div>
          <span className="text-[12px] text-muted">
            desde su perfil personal: su firma va en cada slide del PDF y el
            post, en su voz.
          </span>
        </div>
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
                download={`se7en-${by}.pdf`}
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
          Si cambiás quién lo publica, rehacé el contenido (tarjeta «Contenido»)
          para que el post quede en la voz de {name}, o ajustalo a mano. Para
          publicar: en LinkedIn, «Comenzar una publicación» → «+» → «Agregar un
          documento», subí el PDF, ponele un título y pegá el post.
        </p>
      </div>
    </Card>
  );
}
