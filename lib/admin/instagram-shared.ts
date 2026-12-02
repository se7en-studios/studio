// Instagram desde el panel: lo que comparten el servidor, el editor y los tests
// (sin llamadas a la API ni a la base). Ver lib/admin/instagram.ts.

export const PUB_STATUSES = [
  "programado",
  "publicando",
  "publicado",
  "error",
] as const;
export type PubStatus = (typeof PUB_STATUSES)[number];
export type PubKind = "carrusel" | "reel";

export const PUB_STATUS_LABEL: Record<PubStatus, string> = {
  programado: "Programado",
  publicando: "Publicando",
  publicado: "Publicado",
  error: "Con error",
};

/** Lo que guardamos de las métricas de un post (los nombres de Instagram). */
export type IgMetrics = Partial<
  Record<
    | "reach"
    | "saved"
    | "shares"
    | "likes"
    | "comments"
    | "total_interactions"
    | "views"
    | "profile_visits"
    | "follows",
    number
  >
>;

export type IgPublication = {
  id: string;
  carousel_id: string;
  kind: PubKind;
  status: PubStatus;
  scheduled_for: string | null;
  approved_by: string | null;
  approved_at: string;
  container_id: string | null;
  ig_media_id: string | null;
  permalink: string | null;
  published_at: string | null;
  error: string | null;
  metrics: IgMetrics | null;
  metrics_at: string | null;
};

/** El id de la publicación: un carrusel se publica una vez como carrusel y una como reel. */
export const pubId = (carouselId: string, kind: PubKind) =>
  `${carouselId}-${kind}`;

/** La hora a la que sale lo programado (la tarea diaria de vercel.json corre a las 21:00 UTC). */
export const PUBLISH_HOUR_AR = "18 h";

/**
 * Qué tan bien le fue a un post, para comparar entre sí (no es un número de
 * Instagram): lo que más vale para un estudio es que lo guarden y lo
 * compartan, después que comenten y den like, todo sobre la gente alcanzada.
 * null si todavía no hay alcance.
 */
export function pubScore(m: IgMetrics | null | undefined): number | null {
  if (!m?.reach) return null;
  const points =
    3 * (m.saved ?? 0) +
    3 * (m.shares ?? 0) +
    2 * (m.comments ?? 0) +
    (m.likes ?? 0) +
    4 * (m.follows ?? 0);
  return Math.round((points / m.reach) * 1000) / 10; // puntos cada 100 personas alcanzadas
}

export type GroupRow = {
  key: string;
  posts: number;
  reach: number;
  saved: number;
  shares: number;
  score: number | null;
};

/**
 * Los posts publicados agrupados (por plantilla, por perspectiva…), con los
 * promedios de alcance, guardados y compartidos y el puntaje medio. Los grupos
 * con mejor puntaje primero; los que todavía no tienen métricas, al final.
 */
export function groupResults(
  rows: { key: string; metrics: IgMetrics | null }[],
): GroupRow[] {
  const by = new Map<string, IgMetrics[]>();
  for (const r of rows)
    if (r.metrics?.reach) by.set(r.key, [...(by.get(r.key) ?? []), r.metrics]);
  const avg = (list: IgMetrics[], k: keyof IgMetrics) =>
    Math.round(list.reduce((s, m) => s + (m[k] ?? 0), 0) / list.length);
  return [...by.entries()]
    .map(([key, list]) => {
      const scores = list.map(pubScore).filter((x): x is number => x !== null);
      return {
        key,
        posts: list.length,
        reach: avg(list, "reach"),
        saved: avg(list, "saved"),
        shares: avg(list, "shares"),
        score: scores.length
          ? Math.round(
              (scores.reduce((a, b) => a + b, 0) / scores.length) * 10,
            ) / 10
          : null,
      };
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
}

/** Las que le tocan a la tarea diaria hoy: programadas para hoy o antes, o que quedaron a medio publicar. */
export function duePublications<
  T extends Pick<IgPublication, "status" | "scheduled_for">,
>(list: T[], today: string): T[] {
  return list.filter(
    (p) =>
      p.status === "publicando" ||
      (p.status === "programado" &&
        p.scheduled_for !== null &&
        p.scheduled_for <= today) ||
      // Lo programado que falló se reintenta en las tareas de los dos días siguientes (un corte de Instagram no lo pierde).
      (p.status === "error" &&
        p.scheduled_for !== null &&
        p.scheduled_for <= today &&
        p.scheduled_for >= daysBefore(today, 2)),
  );
}

const daysBefore = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

/** La hora en Argentina (0–23): pasadas las 18 la tarea de hoy ya corrió. */
export const hourAR = () => new Date(Date.now() - 3 * 3600_000).getUTCHours();

/** Una fecha YYYY-MM-DD válida, de hoy en adelante. */
export function validScheduleDate(date: string, today: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !Number.isNaN(Date.parse(date)) &&
    date >= today
  );
}

/** Hoy en Argentina (UTC-3), como YYYY-MM-DD. */
export const todayAR = () =>
  new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
