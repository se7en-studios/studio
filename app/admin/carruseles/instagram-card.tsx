"use client";

// Publicar un carrusel (y su reel) en Instagram desde el editor. Nada sale sin
// que alguien lo apruebe acá: «Publicar ahora» (con confirmación) o
// «Programar» para un día (sale a las 18 h con la tarea diaria). Publicar puede
// tardar (Instagram procesa los videos): el editor vuelve a llamar hasta que
// sale o falla. Publicado, muestra el link y las métricas.
import { CalendarClock, ExternalLink, Loader2, Send, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  PUBLISH_HOUR_AR,
  pubScore,
  todayAR,
  hourAR,
  type IgPublication,
  type PubKind,
} from "@/lib/admin/instagram-shared";
import { Card, btnGhost, btnPrimary, btnSecondary, cn, input } from "../kit";
import { Dialog, useToast } from "../overlay";
import { approveForInstagram, cancelInstagram, setInstagramCollab } from "./actions";

type Props = {
  carouselId: string;
  /** @usuario conectado, o null si falta conectar la cuenta. */
  account: string | null;
  /** Por qué no se puede publicar todavía (sin generar, textos sin regenerar…), o null. */
  blocked: string | null;
  hasReel: boolean;
  pubs: IgPublication[];
  /** Con quién se publica en colaboración (el cliente), guardado. */
  collab: string[];
};

const tomorrow = () =>
  new Date(Date.parse(`${todayAR()}T12:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
const dmy = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const n = (v: number | undefined) => (v ?? 0).toLocaleString("es-AR");

export function InstagramCard({
  carouselId,
  account,
  blocked,
  hasReel,
  pubs,
  collab,
}: Props) {
  if (!account)
    return (
      <Card title="Instagram">
        <p className="p-4 text-[13px] text-muted">
          Conectá la cuenta de Instagram en la página de Carruseles para
          publicar desde acá.
        </p>
      </Card>
    );
  return (
    <Card title={`Instagram · @${account}`}>
      <div className="divide-y divide-[var(--line)]">
        <CollabField carouselId={carouselId} initial={collab} />
        <Row
          kind="carrusel"
          carouselId={carouselId}
          account={account}
          blocked={blocked}
          pub={pubs.find((p) => p.kind === "carrusel")}
        />
        {hasReel && (
          <Row
            kind="reel"
            carouselId={carouselId}
            account={account}
            blocked={blocked}
            pub={pubs.find((p) => p.kind === "reel")}
          />
        )}
      </div>
    </Card>
  );
}

function Row({
  kind,
  carouselId,
  account,
  blocked,
  pub,
}: {
  kind: PubKind;
  carouselId: string;
  account: string;
  blocked: string | null;
  pub: IgPublication | undefined;
}) {
  const [date, setDate] = useState(tomorrow());
  const [confirm, setConfirm] = useState(false);
  const [running, setRunning] = useState(false);
  const [pending, start] = useTransition();
  const flash = useToast();
  const router = useRouter();
  const what = kind === "reel" ? "el reel" : "el carrusel";
  const busy = pending || running;

  /** Llama a publicar hasta que sale, falla o se agotan los intentos (Instagram procesa los videos). */
  async function publishNow(id: string) {
    setRunning(true);
    try {
      for (let attempt = 0; attempt < 6; attempt++) {
        const res = await fetch("/admin/api/instagram/publicar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          status?: string;
          permalink?: string | null;
          error?: string;
        };
        if (!res.ok)
          throw new Error(data.error ?? `Algo falló (${res.status}).`);
        if (data.status === "publicado") {
          flash(`Publicado en Instagram`, "ok");
          return;
        }
      }
      flash(
        "Instagram sigue procesando los videos: la tarea de las 18 h lo termina de publicar.",
        "ok",
      );
    } catch (e) {
      flash(e instanceof Error ? e.message : "No se pudo publicar.", "error");
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  function approveNow() {
    setConfirm(false);
    start(async () => {
      const res = await approveForInstagram(carouselId, kind, null);
      if (res.error || !res.pub)
        return flash(res.error ?? "No se pudo aprobar.", "error");
      await publishNow(res.pub.id);
    });
  }
  function schedule() {
    start(async () => {
      const res = await approveForInstagram(carouselId, kind, date);
      if (res.error) return flash(res.error, "error");
      flash(`Programado: sale el ${dmy(date)} a las ${PUBLISH_HOUR_AR}`, "ok");
      router.refresh();
    });
  }
  function unschedule() {
    if (!pub) return;
    start(async () => {
      const res = await cancelInstagram(pub.id);
      if (res.error) return flash(res.error, "error");
      router.refresh();
    });
  }

  // Si quedó a medio publicar (por ejemplo, se cerró la pestaña), al abrir el editor sigue.
  const resumed = useRef(false);
  useEffect(() => {
    if (
      pub?.status === "publicando" &&
      !pub.scheduled_for &&
      !resumed.current
    ) {
      resumed.current = true;
      void publishNow(pub.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pub?.status]);

  const title = (
    <p className="text-[13px] text-foreground">
      {kind === "reel" ? "Reel" : "Carrusel"}
    </p>
  );

  if (pub?.status === "publicado") {
    const m = pub.metrics;
    const score = pubScore(m);
    return (
      <div className="space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          {title}
          {pub.permalink && (
            <a
              href={pub.permalink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline"
            >
              Ver en Instagram <ExternalLink size={12} />
            </a>
          )}
        </div>
        {m?.reach ? (
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Alcance", m.reach],
              ["Guardados", m.saved],
              ["Compartidos", m.shares],
              ["Me gusta", m.likes],
              ["Comentarios", m.comments],
              ["Puntaje", score ?? undefined],
            ].map(([label, v]) => (
              <div
                key={label as string}
                className="rounded-lg border border-[var(--line)] px-2 py-1.5"
              >
                <p className="font-mono text-[15px] text-foreground">
                  {label === "Puntaje"
                    ? (v ?? "—")
                    : n(v as number | undefined)}
                </p>
                <p className="text-[10.5px] text-muted">{label}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12.5px] text-muted">
            Publicado{" "}
            {pub.published_at ? `el ${dmy(pub.published_at.slice(0, 10))}` : ""}
            . Las métricas llegan en uno o dos días (Instagram las demora).
          </p>
        )}
      </div>
    );
  }

  if (busy)
    return (
      <div className="flex items-center gap-2 p-4 text-[13px] text-amber-200">
        <Loader2 size={14} className="animate-spin" /> Publicando {what}…
        Instagram procesa los videos: puede tardar unos minutos.
      </div>
    );

  // Quedó a medio publicar y nadie lo está empujando: se puede seguir o sacar.
  if (pub?.status === "publicando")
    return (
      <div className="space-y-3 p-4">
        {title}
        <p className="text-[12.5px] text-amber-200">
          Quedó a medio publicar (Instagram estaba procesando). La tarea de las{" "}
          {PUBLISH_HOUR_AR} lo sigue sola, o seguilo ahora.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className={btnPrimary} onClick={() => void publishNow(pub.id)}>
            <Send size={14} /> Reintentar
          </button>
          <button className={btnSecondary} onClick={unschedule}>
            <X size={14} /> Sacar de la cola
          </button>
        </div>
      </div>
    );

  return (
    <div className="space-y-3 p-4">
      <div className="flex items-center justify-between gap-2">
        {title}
        {pub?.status === "programado" && pub.scheduled_for && (
          <span className="inline-flex items-center gap-1.5 text-[12.5px] text-emerald-300">
            <CalendarClock size={13} /> Sale el {dmy(pub.scheduled_for)} a las{" "}
            {PUBLISH_HOUR_AR}
          </span>
        )}
      </div>
      {pub?.status === "error" && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/[0.05] px-3 py-2 text-[12.5px] text-red-300">
          No salió: {pub.error}
        </p>
      )}
      {blocked ? (
        <p className="text-[12.5px] text-amber-300">{blocked}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            className={cn(input, "w-auto")}
            min={hourAR() >= 18 ? tomorrow() : todayAR()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label={`Día para publicar ${what}`}
          />
          <button className={btnSecondary} onClick={schedule} disabled={busy}>
            <CalendarClock size={14} />{" "}
            {pub?.status === "programado" ? "Reprogramar" : "Programar"}
          </button>
          <button
            className={btnPrimary}
            onClick={() => setConfirm(true)}
            disabled={busy}
          >
            <Send size={14} />{" "}
            {pub?.status === "error" ? "Reintentar ahora" : "Publicar ahora"}
          </button>
          {pub && (
            <button
              className={btnGhost}
              onClick={unschedule}
              disabled={busy}
              aria-label="Sacar de la cola"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}
      {confirm && (
        <Dialog label="Publicar en Instagram" onClose={() => setConfirm(false)}>
          <div className="space-y-4 p-6">
            <h2 className="adm-display text-[22px] text-foreground">
              ¿Publicar {what} ya?
            </h2>
            <p className="text-[13px] text-muted">
              Sale en @{account} con el caption de este carrusel. Revisá la
              vista previa antes: una vez publicado, se borra sólo desde
              Instagram.
            </p>
            <div className="flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setConfirm(false)}>
                Cancelar
              </button>
              <button className={btnPrimary} onClick={approveNow}>
                <Send size={14} /> Publicar
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/**
 * En colaboración con el cliente: el post sale también en su perfil (la
 * palanca de alcance más grande). Se guarda aparte de los textos: no pide
 * volver a generar. La otra cuenta tiene que aceptar la invitación en Instagram.
 */
function CollabField({ carouselId, initial }: { carouselId: string; initial: string[] }) {
  const [text, setText] = useState(initial.map((h) => `@${h}`).join(", "));
  const [saved, setSaved] = useState(initial.join(","));
  const [pending, start] = useTransition();
  const flash = useToast();
  const now = text
    .split(/[\s,]+/)
    .map((h) => h.replace(/^@/, "").toLowerCase())
    .filter(Boolean)
    .join(",");

  function save() {
    start(async () => {
      const res = await setInstagramCollab(carouselId, text);
      if (res.error || !res.handles) return flash(res.error ?? "No se pudo guardar.", "error");
      setSaved(res.handles.join(","));
      setText(res.handles.map((h) => `@${h}`).join(", "));
      flash(res.handles.length ? `En colaboración con ${res.handles.map((h) => "@" + h).join(", ")}` : "Sin colaboración", "ok");
    });
  }

  return (
    <div className="space-y-2 p-4">
      <label className="flex items-center gap-2 text-[13px] text-foreground" htmlFor={`collab-${carouselId}`}>
        <Users size={14} /> En colaboración con
      </label>
      <div className="flex gap-2">
        <input
          id={`collab-${carouselId}`}
          className={input}
          placeholder="@cuenta del cliente (hasta 3)"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        <button type="button" className={btnSecondary} onClick={save} disabled={pending || now === saved}>
          Guardar
        </button>
      </div>
      <p className="text-[11.5px] text-muted">El carrusel y el reel salen también en su perfil: es lo que más suma alcance. Tiene que aceptar la invitación en Instagram.</p>
    </div>
  );
}
