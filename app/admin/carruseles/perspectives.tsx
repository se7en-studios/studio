"use client";

// «Por proyecto»: cada proyecto con sus perspectivas (caso, cliente, usuario…)
// y las acciones en lote para no tocar los carruseles de a uno:
//   1. Armar: la IA arma las perspectivas marcadas (o todas las que faltan) y,
//      si se pide, las manda directo a generar. Una request por carrusel, de a
//      CONCURRENCY a la vez (cada una tarda 1-2 min leyendo el sitio).
//   2. Reintentar las que fallaron al generar.
//   3. Agendar en Contenido todas las listas, repartidas en el calendario.
// Mientras algo se arma o se genera, la página se refresca sola.
import {
  CalendarPlus,
  Loader2,
  RotateCcw,
  Sparkles,
  Wand2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  PERSPECTIVES,
  STATUS_LABEL,
  type CarouselStatus,
  type PerspectiveId,
} from "@/lib/admin/carousel-shared";
import { btnPrimary, btnSecondary, cn, input } from "../kit";
import { useToast } from "../overlay";
import { retryFailed, scheduleReady } from "./actions";
import { TONE } from "./status";

export type Done = {
  id: string;
  perspective: PerspectiveId;
  status: CarouselStatus;
};
type Job = { slug: string; perspective: PerspectiveId };
type Props = {
  projects: { slug: string; name: string }[];
  done: Record<string, Done[]>;
  ai: boolean;
  canGenerate: boolean;
  /** Listos y sin agendar / con error / en cola o generando. */
  counts: { ready: number; failed: number; working: number };
  /** Si el piloto automático (cron diario) está prendido. */
  pilot: boolean;
};

const CONCURRENCY = 3;
const key = (j: Job) => `${j.slug}:${j.perspective}`;
const tomorrow = () =>
  new Date(Date.now() - 3 * 3600_000 + 86400_000).toISOString().slice(0, 10);

export function Perspectives({
  projects,
  done,
  ai,
  canGenerate,
  counts,
  pilot,
}: Props) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [generate, setGenerate] = useState(canGenerate);
  const [start, setStart] = useState(tomorrow());
  const [every, setEvery] = useState(2);
  const [pending, run] = useTransition();
  const flash = useToast();
  const router = useRouter();
  const queue = useRef<Job[]>([]);

  const missing: Job[] = projects.flatMap((p) =>
    PERSPECTIVES.filter(
      (pe) => !done[p.slug]?.some((d) => d.perspective === pe.id),
    ).map((pe) => ({ slug: p.slug, perspective: pe.id })),
  );
  const busy = running.size > 0;

  // Mientras la IA arma o GitHub genera, la lista se actualiza sola.
  useEffect(() => {
    if (!busy && !counts.working) return;
    const t = window.setInterval(() => router.refresh(), 8000);
    return () => window.clearInterval(t);
  }, [busy, counts.working, router]);

  // No cerrar la pestaña con borradores a medio armar (se cortarían).
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const toggle = (j: Job) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(key(j))) n.delete(key(j));
      else n.add(key(j));
      return n;
    });

  async function draftOne(j: Job) {
    const res = await fetch("/admin/api/carruseles/borrador", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...j, generate }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      error?: string;
      notice?: string | null;
    };
    if (!res.ok || !data.id)
      throw new Error(data.error ?? `Algo falló (${res.status}).`);
    return data.notice ?? null;
  }

  /** Arma la lista de a CONCURRENCY. Si ya hay una tanda corriendo, se suma a la cola. */
  async function draft(jobs: Job[]) {
    const fresh = jobs.filter((j) => !running.has(key(j)));
    if (!fresh.length) return;
    setPicked(
      (s) => new Set([...s].filter((k) => !fresh.some((j) => key(j) === k))),
    );
    setRunning((s) => new Set([...s, ...fresh.map(key)]));
    setProgress((p) => ({
      done: p?.done ?? 0,
      total: (p?.total ?? 0) + fresh.length,
    }));
    const startWorkers = queue.current.length === 0;
    queue.current.push(...fresh);
    if (!startWorkers) return;

    let ok = 0;
    let offline = 0;
    const errors: string[] = [];
    const worker = async () => {
      for (let j = queue.current.shift(); j; j = queue.current.shift()) {
        try {
          // Sin IA (o si falló) se arma con los datos del proyecto: se cuenta para avisar.
          if (await draftOne(j)) offline++;
          ok++;
        } catch (e) {
          errors.push(
            `${projects.find((p) => p.slug === j!.slug)?.name ?? j.slug} · ${PERSPECTIVES.find((p) => p.id === j!.perspective)?.label}: ${e instanceof Error ? e.message : "falló"}`,
          );
        }
        const k = key(j);
        setRunning((s) => {
          const n = new Set(s);
          n.delete(k);
          return n;
        });
        setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
        router.refresh();
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    setProgress(null);
    if (ok)
      flash(
        `${ok} carrusel${ok > 1 ? "es" : ""} armado${ok > 1 ? "s" : ""}${generate ? " y en cola para generar" : ""}`,
        "ok",
      );
    if (offline)
      flash(
        `${offline} se armaron con los datos de cada proyecto, sin IA (falta ANTHROPIC_API_KEY o la IA falló). Revisalos antes de publicar.`,
        "error",
      );
    if (errors.length)
      flash(
        errors.length === 1
          ? errors[0]
          : `${errors.length} fallaron. ${errors[0]}`,
        "error",
      );
  }

  function schedule() {
    run(async () => {
      const res = await scheduleReady(start, every);
      if (res.error) return flash(res.error, "error");
      flash(
        res.count
          ? `${res.count} agendado${res.count > 1 ? "s" : ""} en Contenido, hasta el ${res.last?.split("-").reverse().join("/")}`
          : "No había carruseles listos para agendar.",
        "ok",
      );
      router.refresh();
    });
  }
  function retry() {
    run(async () => {
      const res = await retryFailed();
      if (res.error) return flash(res.error, "error");
      flash(`${res.count} en cola de nuevo`, "ok");
      router.refresh();
    });
  }

  const pickedJobs = (slug?: string) =>
    [...picked]
      .map((k) => ({
        slug: k.split(":")[0],
        perspective: k.split(":")[1] as PerspectiveId,
      }))
      .filter((j) => !slug || j.slug === slug);

  return (
    <div className="space-y-4 p-4">
      {/* Lo de todos los proyectos junto */}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="rounded-xl border border-[var(--line)] bg-[var(--well)] p-3">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
            1 · Armar
          </p>
          <p className="mt-1 text-[13px] text-muted">
            {missing.length
              ? `Faltan ${missing.length} perspectivas en ${new Set(missing.map((m) => m.slug)).size} proyectos.`
              : "Todos los proyectos tienen todas las perspectivas."}
          </p>
          <label className="mt-2 flex items-center gap-2 text-[13px] text-muted">
            <input
              type="checkbox"
              checked={generate}
              disabled={!canGenerate}
              onChange={(e) => setGenerate(e.target.checked)}
            />
            Generar apenas estén
          </label>
          <p className="mt-2 text-[12px] text-muted">
            Piloto automático:{" "}
            {pilot ? (
              <span className="text-emerald-300">prendido · todos los días arma un caso que falte y un tema libre, los genera y agenda los listos</span>
            ) : (
              <>
                apagado · con <code className="rounded bg-white/[0.06] px-1">CARRUSELES_PILOTO=1</code> en Vercel se arma y agenda todo solo: un caso y un tema libre por día
              </>
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={btnPrimary}
              onClick={() => draft(missing)}
              disabled={!missing.length}
              title={ai ? undefined : "Sin ANTHROPIC_API_KEY se arman con los datos de cada proyecto"}
            >
              <Wand2 size={14} /> Armar todo lo que falta
            </button>
            {picked.size > 0 && (
              <button
                className={btnSecondary}
                onClick={() => draft(pickedJobs())}
              >
                <Sparkles size={14} /> Armar {picked.size} marcadas
              </button>
            )}
          </div>
          {progress && (
            <div className="mt-3">
              <div className="flex justify-between text-[12px] text-muted">
                <span className="flex items-center gap-1.5">
                  <Loader2 size={12} className="animate-spin" /> Armando{" "}
                  {Math.min(CONCURRENCY, running.size)} a la vez…
                </span>
                <span>
                  {progress.done}/{progress.total}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{
                    width: `${(progress.done / progress.total) * 100}%`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-[11.5px] text-muted">
                Cada uno tarda 1 o 2 minutos. Dejá esta pestaña abierta.
              </p>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--well)] p-3">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
            2 · Generar
          </p>
          <p className="mt-1 text-[13px] text-muted">
            {counts.working
              ? `${counts.working} generándose en GitHub (3 a 5 min cada uno).`
              : "Nada generándose ahora."}
            {counts.failed ? ` ${counts.failed} con error.` : ""}
          </p>
          <div className="mt-3">
            <button
              className={btnSecondary}
              onClick={retry}
              disabled={pending || !counts.failed || !canGenerate}
            >
              <RotateCcw size={14} /> Reintentar {counts.failed || ""} con error
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--line)] bg-[var(--well)] p-3">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
            3 · Agendar
          </p>
          <p className="mt-1 text-[13px] text-muted">
            {counts.ready
              ? `${counts.ready} listo${counts.ready > 1 ? "s" : ""} sin agendar. Se alternan los proyectos y se saltean los días que ya tienen carrusel.`
              : "No hay carruseles listos sin agendar."}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="date"
              className={cn(input, "w-auto")}
              value={start}
              onChange={(e) => setStart(e.target.value)}
              aria-label="Desde"
            />
            <select
              className={cn(input, "w-auto")}
              value={every}
              onChange={(e) => setEvery(Number(e.target.value))}
              aria-label="Frecuencia"
            >
              <option value={1}>todos los días</option>
              <option value={2}>cada 2 días</option>
              <option value={3}>cada 3 días</option>
              <option value={7}>una vez por semana</option>
            </select>
            <button
              className={btnSecondary}
              onClick={schedule}
              disabled={pending || !counts.ready}
            >
              <CalendarPlus size={14} /> Agendar {counts.ready || ""}
            </button>
          </div>
        </div>
      </div>

      {/* Proyecto por proyecto */}
      <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)]">
        {projects.map((p) => {
          const mine = done[p.slug] ?? [];
          const sel = pickedJobs(p.slug);
          return (
            <li
              key={p.slug}
              className="flex flex-wrap items-center gap-3 px-4 py-3"
            >
              <span className="w-full truncate text-[14px] text-foreground sm:w-36 sm:shrink-0">
                {p.name}
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {PERSPECTIVES.map((pe) => {
                  const j = { slug: p.slug, perspective: pe.id };
                  const have = mine.find((d) => d.perspective === pe.id);
                  const chip =
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] whitespace-nowrap transition-colors";
                  if (have)
                    return (
                      <Link
                        key={pe.id}
                        href={`/admin/carruseles/${have.id}`}
                        title={`${pe.hint} · ${STATUS_LABEL[have.status]}`}
                        className={cn(
                          chip,
                          "border-[var(--line-strong)] text-foreground hover:bg-white/[0.04]",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            TONE[have.status],
                          )}
                        />
                        {pe.label}
                      </Link>
                    );
                  if (running.has(key(j)))
                    return (
                      <span
                        key={pe.id}
                        className={cn(
                          chip,
                          "border-amber-400/40 text-amber-200",
                        )}
                      >
                        <Loader2 size={11} className="animate-spin" />{" "}
                        {pe.label}
                      </span>
                    );
                  const on = picked.has(key(j));
                  return (
                    <button
                      key={pe.id}
                      type="button"
                      title={pe.hint}
                      aria-pressed={on}
                      onClick={() => toggle(j)}
                      className={cn(
                        chip,
                        on
                          ? "border-accent bg-accent/10 text-foreground"
                          : "border-dashed border-[var(--line-strong)] text-muted hover:text-foreground",
                      )}
                    >
                      + {pe.label}
                    </button>
                  );
                })}
              </div>
              {sel.length > 0 && (
                <button
                  className={btnPrimary}
                  onClick={() => draft(sel)}
                    title={ai ? undefined : "Sin ANTHROPIC_API_KEY se arman con los datos de cada proyecto"}
                >
                  <Sparkles size={14} /> Armar {sel.length}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[12px] text-muted">
        Tocá una perspectiva para marcarla. Las que tienen punto ya existen: el
        color es su estado (gris borrador, amarillo generando, verde listo, rojo
        con error).
      </p>
    </div>
  );
}
