-- Carruseles de Instagram de los casos del estudio (/admin/carruseles): los
-- textos de cada slide (spec), en qué estado está y los archivos que dibujó la
-- tarea de GitHub (.github/workflows/carruseles.yml). Aplicar en el SQL editor
-- de Supabase después de panel.sql y content.sql. Se puede correr más de una vez.
-- Los archivos viven en el bucket privado `panel` bajo `carruseles/<id>/`.

create table if not exists carousels (
  id text primary key check (id ~ '^[a-z0-9-]{1,80}$'),
  -- Caso de data/projects.ts o fila de panel_projects: sin FK, igual que panel_files.
  project_slug text not null check (project_slug ~ '^[a-z0-9-]{1,64}$'),
  title text not null,
  status text not null default 'borrador'
    check (status in ('borrador', 'en_cola', 'generando', 'listo', 'error')),
  -- { client, accent, url, slides: [...], caption } — ver lib/admin/carousel-shared.ts.
  spec jsonb not null,
  -- [{ path, name, size, mime }] en el orden del carrusel (01.mp4, 02.png…).
  files jsonb not null default '[]',
  error text,
  created_by text check (created_by in ('franco', 'federico')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Cuándo se pidió la última generación y cuándo terminó.
  requested_at timestamptz,
  generated_at timestamptz,
  -- El post del calendario de Contenido que se armó con este carrusel.
  content_post_id text
);

create index if not exists carousels_project_idx on carousels (project_slug);

-- Igual que el resto del panel: RLS activo y sin policies. Sólo el servidor,
-- con la service role key, lee y escribe.
alter table carousels enable row level security;

-- Para deshacerlo: drop table carousels; y borrar la carpeta carruseles/ del bucket `panel`.
