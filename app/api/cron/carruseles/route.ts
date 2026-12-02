import { after, NextResponse } from "next/server";
import { getCarousel, renderUploadTargets, saveRender, setStatus, specForRender } from "@/lib/admin/carousels";
import { notifyTeam } from "@/lib/admin/notify";
import { authorizeGithubJob } from "@/lib/admin/cron";
import { PanelNotReady } from "@/lib/admin/panel";

// Carruseles de Instagram: la tarea de GitHub (.github/workflows/carruseles.yml)
// pide los textos (GET), avisa que empezó, pide dónde subir cada archivo, los
// sube directo a Storage (Vercel corta en 4,5 MB) y avisa que terminó o que
// falló (POST con ?step=). No está en vercel.json: Vercel no puede abrir un Chrome
// ni correr ffmpeg.
//
// Igual que capturas: la tarea se identifica con el token OIDC que GitHub le
// firma, sólo el de carruseles.yml en master. A mano sirve el CRON_SECRET.
export const dynamic = "force-dynamic";

const authorize = (request: Request) =>
  authorizeGithubJob(request, { audience: "se7en-carruseles", workflow: ".github/workflows/carruseles.yml" });

const ID = /^[a-z0-9-]{1,80}$/;
// Las slides (01.png, 02.mp4…) y el reel del carrusel.
const NAME = /^(\d{2}\.(jpg|png|mp4)|reel\.mp4|linkedin\.pdf)$/;

/** Aviso al celular: listo para revisar, o falló. */
async function tell(id: string, ok: boolean) {
  const c = await getCarousel(id).catch(() => null);
  const title = c?.title ?? "Carrusel";
  await notifyTeam(
    ok
      ? { title: `Carrusel listo: ${title}`, message: "Ya están las slides: revisalo y aprobalo para Instagram.", path: `/admin/carruseles/${id}`, tags: ["art"] }
      : { title: `Falló el carrusel: ${title}`, message: c?.error ?? "La generación falló: volvé a generar.", path: `/admin/carruseles/${id}`, tags: ["warning"] },
    ok ? 3 : 4,
  );
}

function errorResponse(e: unknown) {
  if (e instanceof PanelNotReady) return NextResponse.json({ error: e.message }, { status: 503 });
  console.error("[cron carruseles]", e instanceof Error ? e.message : e);
  return NextResponse.json({ error: e instanceof Error ? e.message : "Algo falló." }, { status: 500 });
}

export async function GET(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";
  if (!ID.test(id)) return NextResponse.json({ error: "Carrusel inválido." }, { status: 400 });
  try {
    const found = await specForRender(id, url.origin);
    if (!found) return NextResponse.json({ error: "Ese carrusel no existe." }, { status: 404 });
    return NextResponse.json(found);
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const q = new URL(request.url).searchParams;
  const id = q.get("id") ?? "";
  if (!ID.test(id)) return NextResponse.json({ error: "Carrusel inválido." }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    switch (q.get("step")) {
      case "empezo":
        await setStatus(id, "generando");
        return NextResponse.json({ ok: true });
      case "subir": {
        const names = Array.isArray(body.names) ? body.names.map(String) : [];
        if (!names.length || names.length > 30 || !names.every((n) => NAME.test(n)))
          return NextResponse.json({ error: "Nombres de archivo inválidos." }, { status: 400 });
        return NextResponse.json({ targets: await renderUploadTargets(id, names) });
      }
      case "listo": {
        const files = (Array.isArray(body.files) ? body.files : []).map((f) => {
          const o = (f ?? {}) as Record<string, unknown>;
          return { name: String(o.name ?? ""), path: String(o.path ?? ""), size: Number(o.size) || 0 };
        });
        if (!files.length || !files.every((f) => NAME.test(f.name)))
          return NextResponse.json({ error: "Archivos inválidos." }, { status: 400 });
        await saveRender(id, files);
        after(() => tell(id, true));
        return NextResponse.json({ ok: true });
      }
      case "error":
        await setStatus(id, "error", String(body.message ?? "La tarea falló.").slice(0, 500));
        after(() => tell(id, false));
        return NextResponse.json({ ok: true });
      default:
        return NextResponse.json({ error: "Paso desconocido." }, { status: 400 });
    }
  } catch (e) {
    return errorResponse(e);
  }
}
