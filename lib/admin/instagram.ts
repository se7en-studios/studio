// Instagram desde el panel, con «Instagram API with Instagram Login»
// (graph.instagram.com): conectar la cuenta, publicar carruseles y reels que
// alguien aprobó y traer sus métricas. Sólo servidor (usa la service role key y
// el token de la cuenta: NUNCA importar desde un componente de cliente).
//
// Publicar es en tres pasos de la API: un contenedor por archivo, el contenedor
// del carrusel con esos hijos, y media_publish. Los videos tardan en procesarse
// del lado de Instagram, así que publish() trabaja con un tiempo límite: si no
// llega, guarda el contenedor y la próxima llamada sigue desde ahí.
import { carouselForPublish, listCarousels } from "./carousels";
import { carouselLabel, isExtraFile, REEL, slideAltText } from "./carousel-shared";
import type { LeadOwner } from "./db";
import { client, failMissing } from "./panel";
import {
  duePublications,
  pubId,
  pubScore,
  todayAR,
  type IgMetrics,
  type IgPublication,
  type PubKind,
} from "./instagram-shared";

const API = "https://graph.instagram.com/v27.0";
export const IG_NOT_READY = "Falta correr supabase/instagram.sql en Supabase.";
const fail = failMissing(IG_NOT_READY);
/** Lo que pedimos al conectar: ver la cuenta, publicar y leer métricas. */
export const IG_SCOPES = [
  "instagram_business_basic",
  "instagram_business_content_publish",
  "instagram_business_manage_insights",
];
const DAY = 86_400_000;
/** La cookie del `state` del login de Instagram (conectar → callback). */
export const IG_STATE_COOKIE = "se7en_ig_state";

// --- La app de Meta y la cuenta conectada ------------------------------------------

/** null si la app de Meta está configurada; si no, qué falta. */
export function igAppMissing(): string | null {
  const missing = ["IG_APP_ID", "IG_APP_SECRET"].filter(
    (k) => !process.env[k]?.trim(),
  );
  return missing.length
    ? `Falta cargar ${missing.join(" y ")} en Vercel.`
    : null;
}

export type IgAccount = {
  ig_user_id: string;
  username: string;
  access_token: string;
  expires_at: string;
  updated_at: string;
};

/** La cuenta conectada, o null. */
export async function getAccount(): Promise<IgAccount | null> {
  const { data, error } = await client()
    .from("ig_account")
    .select("ig_user_id, username, access_token, expires_at, updated_at")
    .eq("id", 1)
    .maybeSingle();
  if (error) fail(error);
  return (data as IgAccount | null) ?? null;
}

/** Lo que el panel puede mostrar de la cuenta (sin el token). */
export async function accountInfo(): Promise<{
  username: string;
  expiresAt: string;
} | null> {
  const a = await getAccount();
  return a ? { username: a.username, expiresAt: a.expires_at } : null;
}

async function saveAccount(
  a: Omit<IgAccount, "updated_at">,
  by: LeadOwner | null,
) {
  const row: Record<string, unknown> = {
    id: 1,
    ...a,
    updated_at: new Date().toISOString(),
  };
  if (by) row.connected_by = by;
  const { error } = await client().from("ig_account").upsert(row);
  if (error) fail(error);
}

/** Una respuesta de Instagram, o un error con su mensaje (en español lo que podamos). */
async function igFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: "no-store" });
  const text = await res.text();
  let body: {
    error?: { message?: string; error_user_msg?: string } | string;
    error_message?: string;
  } & Record<string, unknown> = {};
  try {
    body = JSON.parse(text);
  } catch {
    // Instagram a veces responde HTML ante errores de red: se informa el código.
  }
  if (!res.ok || body.error) {
    const e = body.error;
    const msg =
      typeof e === "string"
        ? e
        : (e?.error_user_msg ??
          e?.message ??
          body.error_message ??
          `HTTP ${res.status}`);
    throw new Error(`Instagram: ${String(msg).slice(0, 300)}`);
  }
  return body as T;
}

/** Una llamada a la Graph API con el token de la cuenta. */
async function ig<T>(
  account: IgAccount,
  path: string,
  params: Record<string, string> = {},
  method: "GET" | "POST" = "GET",
): Promise<T> {
  const q = new URLSearchParams({
    ...params,
    access_token: account.access_token,
  });
  return method === "GET"
    ? igFetch<T>(`${API}/${path}?${q}`)
    : igFetch<T>(`${API}/${path}`, { method: "POST", body: q });
}

/** La URL para conectar la cuenta (Business Login for Instagram). */
export function authorizeUrl(redirectUri: string, state: string) {
  const q = new URLSearchParams({
    client_id: process.env.IG_APP_ID!.trim(),
    redirect_uri: redirectUri,
    response_type: "code",
    scope: IG_SCOPES.join(","),
    state,
  });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

/** Cambia el código de la vuelta del login por un token largo (60 días) y guarda la cuenta. */
export async function connectWithCode(
  code: string,
  redirectUri: string,
  by: LeadOwner,
): Promise<string> {
  const id = process.env.IG_APP_ID!.trim(),
    secret = process.env.IG_APP_SECRET!.trim();
  const short = await igFetch<{
    access_token: string;
    user_id: number | string;
  }>("https://api.instagram.com/oauth/access_token", {
    method: "POST",
    // Instagram agrega «#_» al final del código en la redirección.
    body: new URLSearchParams({
      client_id: id,
      client_secret: secret,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
      code: code.replace(/#_$/, ""),
    }),
  });
  const long = await igFetch<{ access_token: string; expires_in: number }>(
    `https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: secret, access_token: short.access_token })}`,
  );
  const me = await igFetch<{
    user_id?: string;
    id?: string;
    username?: string;
  }>(
    `${API}/me?${new URLSearchParams({ fields: "user_id,username", access_token: long.access_token })}`,
  );
  const username = me.username ?? "";
  await saveAccount(
    {
      ig_user_id: String(me.user_id ?? me.id ?? short.user_id),
      username,
      access_token: long.access_token,
      expires_at: new Date(Date.now() + long.expires_in * 1000).toISOString(),
    },
    by,
  );
  return username;
}

/**
 * Renueva el token si le quedan menos de 30 días (Instagram pide que tenga al
 * menos 24 h). La tarea diaria lo llama: así no vence nunca.
 */
export async function refreshTokenIfNeeded(): Promise<
  "renovado" | "al día" | "sin cuenta"
> {
  const a = await getAccount();
  if (!a) return "sin cuenta";
  const left = Date.parse(a.expires_at) - Date.now();
  if (left > 30 * DAY || Date.now() - Date.parse(a.updated_at) < DAY)
    return "al día";
  const r = await igFetch<{ access_token: string; expires_in: number }>(
    `https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: a.access_token })}`,
  );
  await saveAccount(
    {
      ...a,
      access_token: r.access_token,
      expires_at: new Date(Date.now() + r.expires_in * 1000).toISOString(),
    },
    null,
  );
  return "renovado";
}

export async function disconnect() {
  const { error } = await client().from("ig_account").delete().eq("id", 1);
  if (error) fail(error);
}

// --- Publicaciones (lo aprobado) ------------------------------------------------------

const COLUMNS =
  "id, carousel_id, kind, status, scheduled_for, approved_by, approved_at, container_id, ig_media_id, permalink, published_at, error, metrics, metrics_at";

export async function listPublications(
  carouselId?: string,
): Promise<IgPublication[]> {
  let q = client()
    .from("ig_publications")
    .select(COLUMNS)
    .order("approved_at", { ascending: false })
    .limit(500);
  if (carouselId) q = q.eq("carousel_id", carouselId);
  const { data, error } = await q;
  if (error) fail(error);
  return (data ?? []) as IgPublication[];
}

async function getPublication(id: string): Promise<IgPublication | null> {
  const { data, error } = await client()
    .from("ig_publications")
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) fail(error);
  return (data as IgPublication | null) ?? null;
}

async function patch(id: string, p: Partial<IgPublication>) {
  const { error } = await client()
    .from("ig_publications")
    .update(p)
    .eq("id", id);
  if (error) fail(error);
}

/**
 * Aprobar = dejarlo listo para publicar: con fecha lo publica la tarea diaria
 * ese día; sin fecha, el panel lo publica enseguida (publish()). Si ya existía y
 * no se publicó, se reprograma.
 */
export async function approve(
  carouselId: string,
  kind: PubKind,
  date: string | null,
  by: LeadOwner,
): Promise<IgPublication> {
  const id = pubId(carouselId, kind);
  const prev = await getPublication(id);
  if (prev?.status === "publicado")
    throw new Error("Ya está publicado en Instagram.");
  // Que se pueda publicar de verdad: generado, y con reel si es el reel.
  const c = await carouselForPublish(carouselId);
  if (!c) throw new Error("El carrusel ya no existe.");
  if (kind === "reel" && !c.files.some((f) => f.name === REEL))
    throw new Error("Este carrusel no tiene reel: volvé a generarlo.");
  const row = {
    id,
    carousel_id: carouselId,
    kind,
    status: "programado",
    scheduled_for: date,
    approved_by: by,
    approved_at: new Date().toISOString(),
    error: null,
    // Se arranca de cero: nada de contenedores ni candados de un intento anterior.
    container_id: null,
    ig_media_id: null,
  };
  const { data, error } = await client()
    .from("ig_publications")
    .upsert(row)
    .select(COLUMNS)
    .single();
  if (error) fail(error);
  return data as IgPublication;
}

/** Saca de la cola algo que todavía no salió. */
export async function cancel(id: string) {
  const p = await getPublication(id);
  if (!p) return;
  if (p.status === "publicado")
    throw new Error(
      "Ya está publicado: borralo desde Instagram si hace falta.",
    );
  const { error } = await client()
    .from("ig_publications")
    .delete()
    .eq("id", id);
  if (error) fail(error);
}

type Container = { id: string };
type Status = {
  status_code?: "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";
  status?: string;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera a que todos los contenedores estén listos (o hasta el límite). true si están todos. */
async function waitFinished(
  account: IgAccount,
  ids: string[],
  deadline: number,
): Promise<boolean> {
  const pending = new Set(ids);
  while (pending.size) {
    for (const id of [...pending]) {
      const s = await ig<Status>(account, id, { fields: "status_code,status" });
      if (s.status_code === "FINISHED" || s.status_code === "PUBLISHED")
        pending.delete(id);
      else if (s.status_code === "ERROR")
        throw new Error(
          `Instagram no pudo procesar un archivo${s.status ? ` (${s.status})` : ""}. Revisá que los videos duren entre 3 s y 60 s.`,
        );
      else if (s.status_code === "EXPIRED")
        throw new Error(
          "El contenedor de Instagram venció (pasaron más de 24 h): volvé a intentar.",
        );
    }
    if (!pending.size) return true;
    // Cada 10 s: los videos tardan, y la API limita las llamadas por hora.
    if (Date.now() + 10_000 > deadline) return false;
    await sleep(10_000);
  }
  return true;
}

/**
 * Publica una publicación aprobada, hasta `deadline` (ms epoch). Devuelve el
 * estado: "publicado", o "publicando" si Instagram sigue procesando (la
 * próxima llamada sigue desde el contenedor guardado). Los errores quedan en la
 * fila y también se tiran.
 */
export async function publish(
  id: string,
  deadline: number,
): Promise<IgPublication> {
  const pub = await getPublication(id);
  if (!pub) throw new Error("Esa publicación no existe.");
  if (pub.status === "publicado") return pub;
  const account = await getAccount();
  if (!account) throw new Error("Falta conectar la cuenta de Instagram.");
  await patch(id, { status: "publicando", error: null });
  try {
    let container = pub.container_id;
    // Los hijos del carrusel ya creados en un intento anterior («kids:id1,id2…»): se reusan si siguen vivos.
    let kids: string[] | null = null;
    if (container?.startsWith("kids:")) {
      kids = container.slice(5).split(",").filter(Boolean);
      container = null;
      const states = await Promise.all(
        kids.map((k) =>
          ig<Status>(account, k, { fields: "status_code" })
            .then((s) => s.status_code)
            .catch(() => "EXPIRED" as const),
        ),
      );
      if (!kids.length || states.some((s) => s === "EXPIRED" || s === "ERROR"))
        kids = null;
    }
    if (container) {
      // Un contenedor viejo puede haber vencido: se arranca de nuevo.
      const s = await ig<Status>(account, container, {
        fields: "status_code",
      }).catch(() => ({ status_code: "EXPIRED" as const }));
      if (s.status_code === "EXPIRED" || s.status_code === "ERROR")
        container = null;
    }
    if (!container) {
      const c = await carouselForPublish(pub.carousel_id);
      if (!c) throw new Error("El carrusel ya no existe.");
      const caption = c.spec.caption.slice(0, 2200);
      // En colaboración con el cliente: sale también en su perfil (tiene que aceptar la invitación en Instagram).
      const collab: Record<string, string> = c.spec.igCollab?.length ? { collaborators: JSON.stringify(c.spec.igCollab) } : {};
      if (pub.kind === "reel") {
        const reel = c.files.find((f) => f.name === REEL);
        if (!reel)
          throw new Error("Este carrusel no tiene reel: volvé a generarlo.");
        container = (
          await ig<Container>(
            account,
            `${account.ig_user_id}/media`,
            {
              media_type: "REELS",
              video_url: reel.url,
              caption,
              share_to_feed: "true",
              ...collab,
            },
            "POST",
          )
        ).id;
      } else {
        const slides = c.files.filter((f) => !isExtraFile(f.name));
        if (slides.some((f) => f.name.endsWith(".png")))
          throw new Error(
            "Instagram sólo acepta JPEG: volvé a generar el carrusel (los archivos son de antes de este cambio).",
          );
        if (slides.length < 2 || slides.length > 20)
          throw new Error("Un carrusel de Instagram lleva de 2 a 20 archivos.");
        const children = kids ?? await Promise.all(
          slides.map((f) =>
            ig<Container>(
              account,
              `${account.ig_user_id}/media`,
              f.mime.startsWith("video/")
                ? {
                    media_type: "VIDEO",
                    video_url: f.url,
                    is_carousel_item: "true",
                  }
                : {
                    image_url: f.url,
                    is_carousel_item: "true",
                    // El texto alternativo de la slide (accesibilidad y búsqueda en Instagram).
                    alt_text: slideAltText(c.spec, Number.parseInt(f.name, 10) - 1),
                  },
              "POST",
            ).then((r) => r.id),
          ),
        );
        // Guardados enseguida: si Instagram tarda, el próximo intento sigue con estos en vez de crear otros.
        if (!kids) await patch(id, { container_id: `kids:${children.join(",")}` });
        if (!(await waitFinished(account, children, deadline)))
          return (await getPublication(id))!;
        container = (
          await ig<Container>(
            account,
            `${account.ig_user_id}/media`,
            { media_type: "CAROUSEL", children: children.join(","), caption, ...collab },
            "POST",
          )
        ).id;
      }
      await patch(id, { container_id: container });
    }
    if (!(await waitFinished(account, [container], deadline)))
      return (await getPublication(id))!;
    // Candado: si el panel y la tarea diaria llegan juntos, publica uno solo (si no, sale dos veces).
    // Un candado de más de 10 min es de un intento que se cortó.
    const now = Date.now();
    const { data: claimed, error: claimError } = await client()
      .from("ig_publications")
      .update({ ig_media_id: `claim:${new Date(now).toISOString()}` })
      .eq("id", id)
      .neq("status", "publicado")
      .or(
        `ig_media_id.is.null,ig_media_id.lt."claim:${new Date(now - 10 * 60_000).toISOString()}"`,
      )
      .select("id");
    if (claimError) fail(claimError);
    if (!claimed?.length) return (await getPublication(id))!;
    const published = await ig<Container>(
      account,
      `${account.ig_user_id}/media_publish`,
      { creation_id: container },
      "POST",
    );
    const media = await ig<{ permalink?: string }>(account, published.id, {
      fields: "permalink",
    }).catch(() => ({ permalink: undefined }));
    await patch(id, {
      status: "publicado",
      ig_media_id: published.id,
      permalink: media.permalink ?? null,
      published_at: new Date().toISOString(),
      error: null,
    });
    return (await getPublication(id))!;
  } catch (e) {
    const message = e instanceof Error ? e.message : "No se pudo publicar.";
    await patch(id, { status: "error", error: message.slice(0, 500) }).catch(
      () => {},
    );
    throw new Error(message);
  }
}

/** Lo que le toca a la tarea diaria: publica lo de hoy (y lo que quedó a medio camino) hasta el límite. */
export async function publishDue(deadline: number) {
  const due = duePublications(await listPublications(), todayAR());
  const out: { id: string; carousel: string; kind: PubKind; status: string; error?: string }[] = [];
  for (const p of due) {
    if (Date.now() > deadline - 20_000) break;
    try {
      out.push({ id: p.id, carousel: p.carousel_id, kind: p.kind, status: (await publish(p.id, deadline)).status });
    } catch (e) {
      out.push({
        id: p.id,
        carousel: p.carousel_id,
        kind: p.kind,
        status: "error",
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
  return out;
}

// --- Métricas -----------------------------------------------------------------------

/** Las métricas que pedimos (las de posts del feed y las de reels no son iguales). */
const FEED_METRICS = [
  "reach",
  "saved",
  "shares",
  "likes",
  "comments",
  "total_interactions",
  "views",
  "profile_visits",
  "follows",
];
const REEL_METRICS = ["reach", "saved", "shares", "likes", "comments", "views"];

type InsightsResponse = {
  data?: {
    name: string;
    values?: { value: number }[];
    total_value?: { value: number };
  }[];
};

async function insights(
  account: IgAccount,
  mediaId: string,
  metrics: string[],
): Promise<IgMetrics> {
  let res: InsightsResponse;
  try {
    res = await ig<InsightsResponse>(account, `${mediaId}/insights`, {
      metric: metrics.join(","),
    });
  } catch {
    // Si Instagram rechaza alguna métrica (cambian seguido), se piden las básicas.
    res = await ig<InsightsResponse>(account, `${mediaId}/insights`, {
      metric: "reach,saved,shares,likes,comments",
    });
  }
  const out: IgMetrics = {};
  for (const d of res.data ?? []) {
    const v = d.total_value?.value ?? d.values?.[0]?.value;
    if (typeof v === "number") out[d.name as keyof IgMetrics] = v;
  }
  return out;
}

/**
 * Trae las métricas de lo publicado en los últimos 60 días que no se actualizó
 * en las últimas 20 h (Instagram las demora hasta 48 h: se van completando).
 */
export async function refreshMetrics(
  deadline: number,
  limit = 30,
): Promise<number> {
  const account = await getAccount();
  if (!account) return 0;
  const cutoff = Date.now() - 60 * DAY;
  const stale = (await listPublications())
    .filter(
      (p) =>
        p.status === "publicado" &&
        p.ig_media_id &&
        p.published_at &&
        Date.parse(p.published_at) > cutoff,
    )
    .filter(
      (p) =>
        !p.metrics_at || Date.now() - Date.parse(p.metrics_at) > 20 * 3600_000,
    )
    .slice(0, limit);
  let n = 0;
  for (const p of stale) {
    if (Date.now() > deadline) break;
    try {
      const m = await insights(
        account,
        p.ig_media_id!,
        p.kind === "reel" ? REEL_METRICS : FEED_METRICS,
      );
      await patch(p.id, { metrics: m, metrics_at: new Date().toISOString() });
      n++;
    } catch (e) {
      console.error(
        "[instagram] métricas",
        p.id,
        e instanceof Error ? e.message : e,
      );
    }
  }
  return n;
}

// --- Lo que aprendemos --------------------------------------------------------------

export type Performer = {
  carouselId: string;
  permalink: string | null;
  title: string;
  label: string;
  kind: PubKind;
  format: string | null;
  metrics: IgMetrics;
  score: number;
};

/** Los posts publicados con métricas, del mejor al peor puntaje. */
export async function performers(): Promise<Performer[]> {
  const pubs = (await listPublications()).filter(
    (p) => p.status === "publicado" && p.metrics?.reach,
  );
  if (!pubs.length) return [];
  const carousels = new Map((await listCarousels()).map((c) => [c.id, c]));
  return pubs
    .map((p) => {
      const c = carousels.get(p.carousel_id);
      return {
        carouselId: p.carousel_id,
        permalink: p.permalink,
        title: c?.title ?? p.carousel_id,
        label: c ? carouselLabel(c.spec) : "",
        kind: p.kind,
        format: (c?.spec.format as string | null) ?? null,
        metrics: p.metrics!,
        score: pubScore(p.metrics) ?? 0,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/** Para el pedido a la IA: los que mejor funcionaron en la cuenta, en una línea cada uno. */
export async function performersBrief(n = 5): Promise<string> {
  const top = (await performers().catch(() => [])).slice(0, n);
  return top
    .map(
      (p) =>
        `- «${p.title}» (${p.kind === "reel" ? "reel" : p.label}): alcance ${p.metrics.reach ?? 0}, guardados ${p.metrics.saved ?? 0}, compartidos ${p.metrics.shares ?? 0}, comentarios ${p.metrics.comments ?? 0}`,
    )
    .join("\n");
}

/** Puntaje medio de cada plantilla de tema libre (para que el piloto priorice las que rinden). */
export async function formatScores(): Promise<Record<string, number>> {
  const by = new Map<string, number[]>();
  for (const p of await performers().catch(() => []))
    if (p.format && p.kind === "carrusel")
      by.set(p.format, [...(by.get(p.format) ?? []), p.score]);
  return Object.fromEntries(
    [...by].map(([f, s]) => [f, s.reduce((a, b) => a + b, 0) / s.length]),
  );
}
