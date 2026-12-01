-- Instagram desde el panel (/admin/carruseles): la cuenta conectada (con su
-- token, que el panel renueva solo antes de que venza a los 60 días) y lo que
-- se publica en ella (carruseles y reels), con sus métricas. Aplicar en el SQL
-- editor de Supabase después de carousel.sql. Se puede correr más de una vez.

-- Una sola fila: la cuenta de Instagram de Se7en.
create table if not exists ig_account (
  id smallint primary key default 1 check (id = 1),
  ig_user_id text not null,
  username text not null default '',
  -- Token largo de «Instagram API with Instagram Login». Nunca sale del servidor.
  access_token text not null,
  expires_at timestamptz not null,
  connected_by text check (connected_by in ('franco', 'federico')),
  updated_at timestamptz not null default now()
);

-- Una fila por cosa a publicar: el carrusel o su reel. Se crea al aprobarla
-- (nada se publica sin que alguien lo apruebe).
create table if not exists ig_publications (
  id text primary key check (id ~ '^[a-z0-9-]{1,100}$'),
  carousel_id text not null,
  kind text not null check (kind in ('carrusel', 'reel')),
  status text not null default 'programado'
    check (status in ('programado', 'publicando', 'publicado', 'error')),
  -- El día que sale (lo publica la tarea diaria); null = «ahora», desde el botón.
  scheduled_for date,
  approved_by text check (approved_by in ('franco', 'federico')),
  approved_at timestamptz not null default now(),
  -- El contenedor de Instagram ya creado: si la publicación no termina en una
  -- corrida (los videos tardan en procesarse), la siguiente sigue desde acá.
  container_id text,
  ig_media_id text,
  permalink text,
  published_at timestamptz,
  error text,
  -- { reach, saved, shares, likes, comments, total_interactions, views, ... } de Instagram.
  metrics jsonb,
  metrics_at timestamptz
);

-- Si las tablas ya existían a medio crear (por ejemplo, de una corrida
-- incompleta), `create table if not exists` no las toca: esto les agrega lo
-- que falte, sin borrar nada.
alter table ig_account add column if not exists username text not null default '';
alter table ig_account add column if not exists connected_by text check (connected_by in ('franco', 'federico'));
alter table ig_account add column if not exists updated_at timestamptz not null default now();
alter table ig_publications add column if not exists status text not null default 'programado';
alter table ig_publications add column if not exists scheduled_for date;
alter table ig_publications add column if not exists approved_by text check (approved_by in ('franco', 'federico'));
alter table ig_publications add column if not exists approved_at timestamptz not null default now();
alter table ig_publications add column if not exists container_id text;
alter table ig_publications add column if not exists ig_media_id text;
alter table ig_publications add column if not exists permalink text;
alter table ig_publications add column if not exists published_at timestamptz;
alter table ig_publications add column if not exists error text;
alter table ig_publications add column if not exists metrics jsonb;
alter table ig_publications add column if not exists metrics_at timestamptz;

create index if not exists ig_publications_carousel_idx on ig_publications (carousel_id);
create index if not exists ig_publications_status_idx on ig_publications (status, scheduled_for);
-- Un carrusel no se publica dos veces del mismo tipo.
create unique index if not exists ig_publications_once_idx on ig_publications (carousel_id, kind);

-- Igual que el resto del panel: RLS activo y sin policies. Sólo el servidor,
-- con la service role key, lee y escribe.
alter table ig_account enable row level security;
alter table ig_publications enable row level security;

-- Para deshacerlo: drop table ig_publications; drop table ig_account;
