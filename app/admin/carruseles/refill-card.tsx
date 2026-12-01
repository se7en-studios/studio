"use client";

// Rehacer todo el contenido de un carrusel (slides y caption) de una: con la IA
// (lee el sitio, uno o dos minutos) o al instante con los datos de la ficha
// del proyecto. Para los que quedaron vacíos o cuando se quiere otra versión.
import { Database, Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Card, btnPrimary, btnSecondary, cn } from "../kit";
import { useToast } from "../overlay";

type Props = {
  id: string;
  ai: boolean;
  freeTopic: boolean;
  empty: number;
  dirty: boolean;
};

export function RefillCard({ id, ai, freeTopic, empty, dirty }: Props) {
  const [busy, setBusy] = useState<"ia" | "datos" | null>(null);
  const flash = useToast();
  const router = useRouter();

  async function run(mode: "ia" | "datos") {
    const warn = `Se reemplazan todas las slides y el caption${dirty ? " (y se pierden los cambios sin guardar)" : ""}. ¿Seguimos?`;
    if (!window.confirm(warn)) return;
    setBusy(mode);
    try {
      const res = await fetch("/admin/api/carruseles/rehacer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, mode }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        notice?: string | null;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? `Algo falló (${res.status}).`);
      flash(
        data.notice ?? "Contenido rehecho: revisalo y generá cuando esté.",
        data.notice ? "error" : "ok",
      );
      router.refresh();
    } catch (e) {
      flash(e instanceof Error ? e.message : "No se pudo rehacer.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="Contenido">
      <div
        className={cn(
          "space-y-3 p-4",
          empty > 0 && "rounded-b-xl bg-amber-400/[0.04]",
        )}
      >
        <p className="text-[13px] text-muted">
          {empty > 0 ? (
            <span className="text-amber-300">
              Hay {empty} slide{empty > 1 ? "s" : ""} con textos vacíos.
              Completalas de una:{" "}
            </span>
          ) : (
            "¿Querés otra versión? "
          )}
          {freeTopic
            ? "la IA rehace las slides y el caption con el mismo tema y plantilla."
            : "la IA lee el sitio y reescribe todo según la perspectiva, o se arma al instante con los datos de la ficha del proyecto (desafío, enfoque, diseño, resultado, tecnologías)."}
        </p>
        {busy === "ia" && (
          <p className="text-[12px] text-muted">
            La IA está leyendo el sitio: tarda uno o dos minutos.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className={btnPrimary}
            onClick={() => run("ia")}
            disabled={Boolean(busy) || !ai}
            title={ai ? undefined : "Falta ANTHROPIC_API_KEY en Vercel"}
          >
            {busy === "ia" ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}{" "}
            Rehacer con IA
          </button>
          {!freeTopic && (
            <button
              className={btnSecondary}
              onClick={() => run("datos")}
              disabled={Boolean(busy)}
            >
              {busy === "datos" ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Database size={14} />
              )}{" "}
              Completar con los datos del proyecto
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}
