---
name: carrusel-ig
description: Arma un carrusel de Instagram de Se7en (slides fijas + videos del sitio, reel 9:16, caption y PDF de LinkedIn) con el motor del panel (scripts/carrusel.mjs) y lo entrega siempre en el mismo artefacto de vista previa con descargas. Usar cuando pidan un carrusel, un reel o un post de Instagram de un proyecto o tema del estudio, aunque no nombren la skill.
---

# Carrusel de Instagram de Se7en

Siempre el mismo método y la misma entrega. No improvises el formato: si algo de
acá no aplica, decilo en la respuesta final.

## Marca (no cambiar)

La plantilla `scripts/carrusel/plantilla.html` ya trae la identidad; no la toques
para un carrusel puntual.

- **Paleta Se7en:** tinta `#0a0a0a` (fondo), naranja `#FF4D2E` (logo, puntos, cierre),
  texto `#F4F2EE`, crema `#F2EFE8`. El **acento** de cada carrusel es el color del
  proyecto (`data/projects.ts` → `brand.accent`, en minúsculas en el spec); para
  contenido del estudio sin proyecto, `#ff4d2e`.
- **Tipografía:** Archivo (títulos y texto), IBM Plex Mono (etiquetas), Cormorant
  Garamond sólo si es la del cliente (slide de identidad).
- **Formato:** 1080×1350 (4:5). Reel 1080×1920.

## Estructura del carrusel

- **9 a 10 slides, alternando video y fija** (V · F · V · F …). Nunca dos videos ni
  dos fijas seguidas si se puede evitar.
- **01 siempre `portada`** (video: la home en el celular, `bg` con la mejor foto).
- **Última siempre `cta`** («¿Tu negocio necesita algo así?», lead «Escribinos por DM y lo charlamos.»).
- **Penúltima: `foto` con la landing grabada** (ver paso 3) titulada «La web, en producción.».
- En el medio, según el proyecto: `foto` del desafío (foto real del sitio), 2–3
  `funcion` en video (escritorio y celular mezclados, con `anchor` para arrancar en
  la parte buena y `side` chips/pasos/cifra), `identidad`, `pasos`, `cambios`
  (con la persona del cliente) o `cifras`.
- Eyebrows numerados sólo en las de contenido, en orden de aparición: `01 · Cartera privada`, `02 · Identidad`…
- `highlight` = el tramo final del `title` (va en el acento). Títulos cortos (≤ 6 palabras), leads de una línea.
- Tipos y campos: `lib/admin/carousel-shared.ts` (`Slide`). Ejemplo completo: `scripts/carrusel/ejemplo.json`.

## Paso a paso

Trabajá en el scratchpad: `$S/<slug>/` (spec, render, vista). Nada de esto se commitea.

1. **Leé el sitio en vivo** antes de escribir: textos de home y páginas internas
   (Playwright, `innerText`), y las fotos que usa (`/luxury/…`, etc.). Todo dato,
   cifra o nombre del carrusel tiene que estar en el sitio hoy. Nunca uses los
   videos/capturas de `public/projects/` del estudio: suelen mostrar versiones viejas.
2. **Escribí `spec.json`** con la estructura de arriba. Incluí `author` (Franco, como en
   `ejemplo.json`) para que salga el PDF de LinkedIn.
3. **Grabá la landing de verdad** (no uses `live:browser-video`: deja secciones en blanco):
   ```bash
   node .claude/skills/carrusel-ig/grabar-landing.mjs --url https://sitio/ --out $S/<slug>/landing.mp4 \
     --paradas "Título sección 1|Título sección 2|Título sección 3"
   ```
   Elegí 3 paradas lindas (hero ya está incluido). Poné la ruta absoluta del mp4
   como `media` de la slide «La web, en producción.».
4. **Renderizá** con el motor del panel. Como root, Chrome necesita `--no-sandbox`:
   ```bash
   printf '#!/bin/sh\nexec /opt/pw-browsers/chromium-1243/chrome-linux64/chrome --no-sandbox "$@"\n' > $S/chrome.sh && chmod +x $S/chrome.sh
   CHROME_PATH=$S/chrome.sh node scripts/carrusel.mjs --spec $S/<slug>/spec.json --out $S/<slug>/out
   ```
   (Buscá el binario con `find /opt/pw-browsers -name chrome -type f` si cambió la versión.)
5. **Revisá visualmente** (obligatorio): una grilla con un cuadro de cada slide y 4
   cuadros a lo largo de cada video (`ffmpeg -ss t -frames:v 1` + `hstack`). Buscá
   partes en blanco, texto pisado, menús encima de etiquetas, versiones viejas del
   sitio, anchors no encontrados (el script avisa con ⚠). Corregí y re-renderizá.
6. **Caption** en `out/caption.txt`: gancho de una línea con emoji, 2 líneas de
   contexto, «Lo que hicimos 👇» con 4–5 «→», «Deslizá para verla funcionando →»,
   el CTA a DM y **en la última línea** los hashtags (8–10, incluye `#se7enstudio`).
7. **Zip** para el chat: `out/` sin `.tmp` + `spec.json` + la grabación suelta → `SendUserFile`.
8. **Artefacto** (siempre este formato):
   ```bash
   node .claude/skills/carrusel-ig/armar-vista.mjs --spec $S/<slug>/spec.json --out $S/<slug>/out \
     --dest $S/<slug>/vista --place "<Cliente> · <Lugar>"
   ```
   Publicá `vista/<slug>-carrusel.html` con la herramienta Artifact: `root` = la
   carpeta `vista`, `files` = el mapa que imprime el script, `capabilities:
   {downloads: true}`, `icon: "image"`. Si actualizás un carrusel ya publicado, mismo
   `file_path` (mismo link). La página trae: post de Instagram deslizable con los
   videos andando, caption, grilla con descarga por slide, «Descargar todo (.zip)»
   (lo arma el navegador con JSZip: un `.zip` no se puede publicar), «Descargar
   caption» y el reel con «Descargar reel». Límite: 16 MB por archivo.

## Al terminar

Respondé con el link del artefacto, la lista de slides (# · video/fija · qué
muestra), qué verificaste contra el sitio y qué quedó sin probar. Si el usuario
quiere el carrusel también en el panel (`/admin/carruseles`), explicá que hay que
pegar los textos del `spec.json` en el editor y generar desde ahí: desde esta
sesión no hay acceso a la base del panel.
