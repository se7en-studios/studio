# Carruseles: brief de mejoras (v3)

Prompt de trabajo para la siguiente tanda sobre `/admin/carruseles`. Contexto: el
panel ya arma carruseles con IA desde 6 perspectivas, con fotos y videos del
proyecto, los genera en GitHub (`scripts/carrusel.mjs` + `plantilla.html`) y los
agenda en Contenido en lote. Lo que sigue apunta a dos cosas: **ver el resultado
al instante** y **que el sistema avance solo** sin que nadie apriete botones.

## Rol

Sos el dev del panel de Se7en Studio. Next 16 (leer `node_modules/next/dist/docs/`
ante la duda), Supabase con service role sólo en servidor, sin dependencias nuevas,
español rioplatense en la UI y en los comentarios, el estilo del repo (comentarios
que explican el porqué, `kit.tsx` para botones e inputs).

## 1. Vista previa en vivo en el editor

Hoy cada cambio de texto exige «Generar» y esperar 3-5 minutos a GitHub.

- Un route handler `GET /admin/api/carruseles/plantilla` (con sesión) que devuelve
  `scripts/carrusel/plantilla.html` tal cual. Incluir el archivo en el bundle de
  Vercel (`outputFileTracingIncludes`).
- En el editor, una tira de miniaturas de todas las slides, renderizadas con la
  misma plantilla en iframes (`srcdoc` con `window.__CARRUSEL__` inyectado antes
  del script), escaladas a ~200 px de ancho, que se actualizan al editar (con
  debounce). Click en una miniatura abre esa slide en el formulario.
- Nuevo modo `"preview"` en la plantilla: igual que `"full"`, pero el hueco de los
  videos se ve: los videos subidos se reproducen (`<video autoplay muted loop>`) y
  las pantallas del sitio muestran un placeholder con la ruta («▶ /servicios»).
- Las referencias `panel:` se resuelven con las URLs firmadas que el editor ya
  tiene (`photos` y el material del proyecto); las rutas `/…` con el origen.
- El iframe va con `sandbox="allow-scripts"`: la plantilla no necesita más, y el
  panel tiene `frame-ancestors 'none'` sólo para ser incrustado, no para incrustar.

## 2. Piloto automático (opt-in)

Que los carruseles se armen, se generen y se agenden solos.

- `GET /api/cron/carruseles-piloto` en `vercel.json`, una vez por día. Sólo corre
  si `CARRUSELES_PILOTO=1` (gasta API de Claude: apagado por defecto).
- Cada corrida: (a) toma hasta 2 perspectivas que falten (en el orden de
  PERSPECTIVES, proyecto por proyecto, sólo proyectos con URL), las arma con la
  IA en paralelo y las manda a generar; (b) agenda en Contenido los listos sin
  agendar, uno cada 2 días desde mañana (`scheduleAllReady`).
- Reutilizar lo que ya existe: `draftCarousel`, `projectMedia`, `insertCarousel`,
  `dispatchRender`, `scheduleAllReady`. Extraer de la ruta del borrador la función
  que arma un borrador para que la usen la ruta y el cron (sin duplicar).
- Registrar en el feed lo que hizo (actor `"sistema"` o el que use el resto de
  los crons) y mostrar en «Por proyecto» si el piloto está prendido.

## 3. Caption usable

- Botón «Copiar caption» con aviso; contador de caracteres contra el límite de
  Instagram (2.200) y de hashtags (máximo 30, se recomiendan 5 a 8).

## Criterios de aceptación

- `npx tsc --noEmit`, `npm run lint`, `npm run check` y `next build` limpios.
- `scripts/check-carousel.mjs` cubre la lógica nueva que no es UI (elegir las
  perspectivas que faltan, contar hashtags).
- La vista previa mostrada en el navegador con un carrusel de ejemplo (captura).
- Nada que escriba en producción durante las pruebas.
