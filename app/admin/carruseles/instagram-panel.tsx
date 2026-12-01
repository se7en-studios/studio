"use client";

// Instagram en /admin/carruseles: conectar la cuenta (con la guía para crear la
// app de Meta la primera vez), lo que está en cola, lo listo para aprobar y los
// resultados (por post y por plantilla/perspectiva) que también ven la IA y el piloto.
import {
  BarChart3,
  CalendarClock,
  ExternalLink,
  Link2,
  Unplug,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import {
  PUB_STATUS_LABEL,
  PUBLISH_HOUR_AR,
  type GroupRow,
  type PubKind,
  type PubStatus,
} from "@/lib/admin/instagram-shared";
import { btnGhost, btnPrimary, cn } from "../kit";
import { useToast } from "../overlay";
import { disconnectInstagram } from "./actions";

export type IgPanelProps = {
  /** Falta correr supabase/instagram.sql (el mensaje), o null. */
  notReady: string | null;
  /** Falta configurar la app de Meta en Vercel (el mensaje), o null. */
  appMissing: string | null;
  /** La cuenta conectada y cuántos días le quedan al acceso (se renueva solo). */
  account: { username: string; daysLeft: number } | null;
  redirectUri: string;
  notice: { ok?: string; error?: string };
  queue: {
    carouselId: string;
    title: string;
    kind: PubKind;
    status: PubStatus;
    date: string | null;
    error: string | null;
  }[];
  toApprove: { id: string; title: string }[];
  top: {
    carouselId: string;
    title: string;
    label: string;
    kind: PubKind;
    reach: number;
    saved: number;
    shares: number;
    score: number;
    permalink: string | null;
  }[];
  groups: GroupRow[];
};

const dmy = (d: string) => d.split("-").reverse().slice(0, 2).join("/");
const n = (v: number) => v.toLocaleString("es-AR");

export function InstagramPanel(p: IgPanelProps) {
  const [pending, start] = useTransition();
  const flash = useToast();
  const router = useRouter();

  if (p.notReady)
    return (
      <div className="space-y-2 p-4 text-[13px] text-muted">
        <p className="text-amber-300">{p.notReady}</p>
        <p>
          Es un archivo que se pega una vez en el SQL editor de Supabase: crea
          la tabla de la cuenta conectada y la de las publicaciones.
        </p>
      </div>
    );

  const notice = (p.notice.ok || p.notice.error) && (
    <p
      className={cn(
        "rounded-lg border px-3 py-2 text-[13px]",
        p.notice.error
          ? "border-red-500/30 bg-red-500/[0.05] text-red-300"
          : "border-emerald-400/30 bg-emerald-400/[0.05] text-emerald-300",
      )}
    >
      {p.notice.error ??
        `Cuenta @${p.notice.ok} conectada: ya podés publicar y ver métricas.`}
    </p>
  );

  if (!p.account)
    return (
      <div className="space-y-4 p-4">
        {notice}
        <p className="text-[13px] text-muted">
          Conectá la cuenta del estudio para publicar los carruseles y reels
          desde el panel (siempre con aprobación) y traer sus métricas. La IA y
          el piloto automático usan esas métricas para hacer más de lo que
          funciona.
        </p>
        {p.appMissing ? (
          <ol className="list-decimal space-y-2 pl-5 text-[13px] text-muted [&_b]:text-foreground [&_code]:rounded [&_code]:bg-white/[0.06] [&_code]:px-1 [&_code]:text-foreground">
            <li>
              La cuenta de Instagram tiene que ser <b>profesional</b> (Empresa o
              Creador): en la app, Configuración → Tipo de cuenta y
              herramientas.
            </li>
            <li>
              En <b>developers.facebook.com</b> → Mis apps → Crear app (tipo
              Empresa). Agregale el producto <b>Instagram</b> y entrá a
              «Configuración de la API con inicio de sesión con Instagram».
            </li>
            <li>
              En «Configurar el inicio de sesión para empresas de Instagram»,
              cargá esta URL de redirección: <code>{p.redirectUri}</code>
            </li>
            <li>
              Mientras la app está en modo desarrollo, agregá la cuenta del
              estudio como <b>evaluador de Instagram</b> (Roles de la app) y
              aceptá la invitación desde Instagram (Configuración → Apps y
              sitios web).
            </li>
            <li>
              Copiá el <b>ID</b> y la <b>clave secreta</b> de la app de
              Instagram a Vercel como <code>IG_APP_ID</code> y{" "}
              <code>IG_APP_SECRET</code>, y volvé a deployar.
            </li>
          </ol>
        ) : null}
        {/* Navegación completa (no <Link>): es una ruta que redirige al login de Instagram. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/admin/api/instagram/conectar"
          className={cn(
            btnPrimary,
            p.appMissing && "pointer-events-none opacity-50",
          )}
          aria-disabled={Boolean(p.appMissing)}
        >
          <Link2 size={14} /> Conectar Instagram
        </a>
        {p.appMissing && (
          <p className="text-[12px] text-amber-300">{p.appMissing}</p>
        )}
      </div>
    );

  const daysLeft = p.account.daysLeft;

  function disconnect() {
    if (
      !window.confirm(
        `¿Desconectar @${p.account?.username}? Lo programado no se va a publicar hasta que la vuelvas a conectar.`,
      )
    )
      return;
    start(async () => {
      const res = await disconnectInstagram();
      if (res.error) return flash(res.error, "error");
      router.refresh();
    });
  }

  return (
    <div className="space-y-5 p-4">
      {notice}
      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        <span className="text-foreground">@{p.account.username}</span>
        <span className="text-muted">
          · lo programado sale a las {PUBLISH_HOUR_AR} · el acceso se renueva
          solo (vence en {daysLeft} días si no)
        </span>
        <button
          className={cn(btnGhost, "ml-auto")}
          onClick={disconnect}
          disabled={pending}
        >
          <Unplug size={13} /> Desconectar
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[var(--line)] bg-[var(--well)] p-3">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
            Listos para aprobar
          </p>
          {p.toApprove.length === 0 ? (
            <p className="mt-2 text-[13px] text-muted">
              Nada pendiente: lo generado ya está aprobado o publicado.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {p.toApprove.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/admin/carruseles/${c.id}`}
                    className="block truncate rounded-md px-2 py-1 text-[13px] text-foreground hover:bg-white/[0.04]"
                  >
                    → {c.title}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-[11.5px] text-muted">
            Se aprueba desde cada carrusel, mirando la vista previa: «Publicar
            ahora» o «Programar».
          </p>
        </section>

        <section className="rounded-xl border border-[var(--line)] bg-[var(--well)] p-3">
          <p className="text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
            En cola
          </p>
          {p.queue.length === 0 ? (
            <p className="mt-2 text-[13px] text-muted">
              No hay nada programado.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {p.queue.map((q) => (
                <li key={`${q.carouselId}-${q.kind}`}>
                  <Link
                    href={`/admin/carruseles/${q.carouselId}`}
                    className="flex items-center gap-2 rounded-md px-2 py-1 text-[13px] hover:bg-white/[0.04]"
                  >
                    <CalendarClock size={13} className="shrink-0 text-muted" />
                    <span className="w-12 shrink-0 font-mono text-[11.5px] text-muted">
                      {q.date ? dmy(q.date) : "ahora"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground">
                      {q.kind === "reel" ? "Reel · " : ""}
                      {q.title}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-[11.5px]",
                        q.status === "error" ? "text-red-300" : "text-muted",
                      )}
                      title={q.error ?? undefined}
                    >
                      {PUB_STATUS_LABEL[q.status]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section>
        <p className="flex items-center gap-2 text-[12px] font-medium tracking-[0.08em] text-muted uppercase">
          <BarChart3 size={13} /> Resultados
        </p>
        {p.top.length === 0 ? (
          <p className="mt-2 text-[13px] text-muted">
            Cuando haya publicaciones con métricas (Instagram las demora uno o
            dos días), acá vas a ver qué funciona mejor.
          </p>
        ) : (
          <div className="mt-2 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-[11px] text-muted">
                <tr>
                  <th className="py-1 font-normal">Post</th>
                  <th className="w-24 py-1 pl-3 text-right font-normal">Alcance</th>
                  <th className="w-24 py-1 pl-3 text-right font-normal">Guardados</th>
                  <th className="w-24 py-1 pl-3 text-right font-normal">Compartidos</th>
                  <th
                    className="w-24 py-1 pl-3 text-right font-normal"
                    title="Guardados y compartidos x3, comentarios x2, me gusta x1, seguidores x4, cada 100 personas alcanzadas"
                  >
                    Puntaje
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {p.top.slice(0, 10).map((t) => (
                  <tr key={`${t.carouselId}-${t.kind}`}>
                    <td className="max-w-0 py-1.5 pr-2">
                      <Link
                        href={`/admin/carruseles/${t.carouselId}`}
                        className="block truncate text-foreground hover:underline"
                      >
                        {t.kind === "reel" ? "Reel · " : ""}
                        {t.title}
                      </Link>
                      <span className="block truncate text-[11px] text-muted">
                        {t.label}
                      </span>
                    </td>
                    <td className="py-1.5 text-right font-mono">
                      {n(t.reach)}
                    </td>
                    <td className="py-1.5 text-right font-mono">
                      {n(t.saved)}
                    </td>
                    <td className="py-1.5 text-right font-mono">
                      {n(t.shares)}
                    </td>
                    <td className="py-1.5 text-right font-mono text-foreground">
                      {t.score}
                      {t.permalink && (
                        <a
                          href={t.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="ml-1.5 inline-block align-middle text-muted hover:text-foreground"
                          aria-label="Ver en Instagram"
                        >
                          <ExternalLink size={11} />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <p className="text-[11.5px] text-muted">
                Por plantilla o perspectiva (promedios)
              </p>
              <ul className="mt-1 divide-y divide-[var(--line)] text-[12.5px]">
                {p.groups.map((g) => (
                  <li key={g.key} className="flex items-center gap-2 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-foreground">
                      {g.key}
                    </span>
                    <span className="text-[11px] text-muted">
                      {g.posts} post{g.posts > 1 ? "s" : ""} · alcance{" "}
                      {n(g.reach)} · guardados {n(g.saved)}
                    </span>
                    <span className="w-10 text-right font-mono text-foreground">
                      {g.score ?? "—"}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11.5px] text-muted">
                El piloto arma primero las plantillas de mejor puntaje, y la IA
                usa los mejores posts como referencia de tono.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
