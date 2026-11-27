-- =============================================================================
-- Manglar Alerta - esquema inicial (ManglarHack Atlantico 2026)
-- Postgres 17 + PostGIS en Supabase. Idempotente donde es razonable.
--
-- Modelo de seguridad (resumen):
--   * anon NO tiene acceso directo a public.reportes ni public.revisores.
--   * Toda escritura/lectura ciudadana pasa por funciones SECURITY DEFINER con
--     search_path vacio y validaciones propias.
--   * Los revisores (tabla public.revisores + Supabase Auth) leen reportes por
--     RLS y deciden mediante public.decidir_reporte().
--   * Las fotos viven en un bucket privado; solo revisores las leen.
-- =============================================================================

-- 1. Extensiones --------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists postgis  with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- 2. Enums --------------------------------------------------------------------
do $$ begin
  create type public.categoria_reporte as enum ('basura', 'corte_relleno', 'agua_obstruida', 'otro');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.estado_reporte as enum ('recibido', 'en_revision', 'validado', 'no_confirmado');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.origen_ubicacion as enum ('gps', 'manual');
exception when duplicate_object then null; end $$;

-- 3. Capa de referencia: manglar INVEMAR --------------------------------------
create table if not exists public.capa_manglar (
  id           bigserial primary key,
  fuente       text,
  fecha_imagen text,
  area_ha      numeric,
  geom         extensions.geometry(MultiPolygon, 4326) not null
);
create index if not exists capa_manglar_geom_gix on public.capa_manglar using gist (geom);

-- 4. Revisores ----------------------------------------------------------------
create table if not exists public.revisores (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  nombre    text,
  creado_en timestamptz not null default now()
);

-- 5. Reportes -----------------------------------------------------------------
create table if not exists public.reportes (
  id                uuid primary key,                       -- lo genera el cliente (idempotencia offline)
  creado_en         timestamptz not null default now(),
  categoria         public.categoria_reporte not null,
  nota              text,
  geom              extensions.geometry(Point, 4326) not null,
  precision_m       numeric,
  origen_ubicacion  public.origen_ubicacion not null,
  foto_path         text,                                   -- bucket privado fotos-reportes
  estado            public.estado_reporte not null default 'recibido',
  decision_nota     text,
  revisado_por      uuid references auth.users (id) on delete set null,
  revisado_en       timestamptz,
  codigo_hash       text not null,                          -- sha256 hex del codigo de seguimiento
  dentro_manglar    boolean,
  distancia_borde_m numeric,
  dispositivo_id    uuid not null,                          -- UUID aleatorio del navegador (limite de envios; falsificable)
  sector            text not null default 'atlantico',
  constraint reportes_nota_largo_chk      check (nota is null or char_length(nota) <= 500),
  constraint reportes_decision_largo_chk  check (decision_nota is null or char_length(decision_nota) <= 500),
  constraint reportes_precision_chk       check (precision_m is null or (precision_m >= 0 and precision_m <= 100000)),
  constraint reportes_estado_coherente_chk check (
    estado in ('recibido', 'en_revision')
    or (estado in ('validado', 'no_confirmado') and revisado_en is not null)
  )
);
create index if not exists reportes_geom_gix           on public.reportes using gist (geom);
create index if not exists reportes_estado_creado_idx  on public.reportes (estado, creado_en desc);
create index if not exists reportes_dispositivo_idx    on public.reportes (dispositivo_id, creado_en);
create unique index if not exists reportes_codigo_hash_uidx on public.reportes (codigo_hash);

-- 6. Helper de rol ------------------------------------------------------------
create or replace function public.es_revisor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.revisores r where r.user_id = (select auth.uid())
  );
$$;

-- 7. RLS y privilegios de tabla -----------------------------------------------
alter table public.capa_manglar enable row level security;
alter table public.revisores    enable row level security;
alter table public.reportes     enable row level security;

drop policy if exists capa_manglar_select_publico on public.capa_manglar;
create policy capa_manglar_select_publico on public.capa_manglar
  for select to anon, authenticated using (true);

drop policy if exists revisores_select_propio on public.revisores;
create policy revisores_select_propio on public.revisores
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists reportes_select_revisores on public.reportes;
create policy reportes_select_revisores on public.reportes
  for select to authenticated using ((select public.es_revisor()));

-- Sin politicas de INSERT/UPDATE/DELETE: todo pasa por funciones.
-- Supabase otorga privilegios amplios por defecto a anon/authenticated; se retiran.
revoke all on public.reportes, public.revisores from anon;
revoke insert, update, delete, truncate, references, trigger on public.reportes, public.revisores from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.capa_manglar from anon, authenticated;

-- 8. crear_reporte ------------------------------------------------------------
create or replace function public.crear_reporte(
  p_id          uuid,
  p_codigo      text,
  p_categoria   public.categoria_reporte,
  p_nota        text,
  p_lon         double precision,
  p_lat         double precision,
  p_precision_m numeric,
  p_origen      public.origen_ubicacion,
  p_foto_path   text,
  p_dispositivo uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hash     text;
  v_nota     text;
  v_punto    extensions.geometry(Point, 4326);
  v_dentro   boolean;
  v_dist     numeric;
  v_filas    integer;
  v_rep      public.reportes%rowtype;
begin
  -- Validaciones de entrada ---------------------------------------------------
  if p_id is null then
    raise exception 'Falta el identificador del reporte.' using errcode = '22023';
  end if;
  if p_dispositivo is null then
    raise exception 'Falta el identificador del dispositivo.' using errcode = '22023';
  end if;
  if p_codigo is null or p_codigo !~ '^[A-HJ-NP-Z2-9]{10}$' then
    raise exception 'El código de seguimiento no tiene un formato válido.' using errcode = '22023';
  end if;
  if p_categoria is null then
    raise exception 'Falta la categoría del reporte.' using errcode = '22023';
  end if;
  if p_origen is null then
    raise exception 'Falta el origen de la ubicación (gps o manual).' using errcode = '22023';
  end if;
  if p_lon is null or p_lat is null
     or p_lon < -75.35 or p_lon > -74.65
     or p_lat <  10.25 or p_lat >  11.12 then
    raise exception 'La ubicación está fuera del departamento del Atlántico.' using errcode = '22023';
  end if;
  if p_precision_m is not null and (p_precision_m < 0 or p_precision_m > 100000) then
    raise exception 'La precisión de la ubicación debe estar entre 0 y 100000 metros.' using errcode = '22023';
  end if;

  v_nota := nullif(btrim(coalesce(p_nota, '')), '');
  if v_nota is not null and char_length(v_nota) > 500 then
    raise exception 'La nota no puede superar los 500 caracteres.' using errcode = '22023';
  end if;

  if p_foto_path is not null then
    if p_foto_path !~ '^pendientes/[0-9a-f-]{36}\.(jpg|webp)$'
       or left(p_foto_path, 11 + 36) <> 'pendientes/' || p_id::text then
      raise exception 'La ruta de la foto no es válida o no corresponde al reporte.' using errcode = '22023';
    end if;
  end if;

  v_hash := encode(extensions.digest(p_codigo, 'sha256'), 'hex');

  -- Idempotencia: reenvio del mismo reporte desde el mismo dispositivo --------
  select * into v_rep from public.reportes where id = p_id;
  if found then
    if v_rep.dispositivo_id <> p_dispositivo or v_rep.codigo_hash <> v_hash then
      raise exception 'Ese identificador de reporte ya está en uso.' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'id', v_rep.id, 'estado', v_rep.estado,
      'dentro_manglar', v_rep.dentro_manglar, 'distancia_borde_m', v_rep.distancia_borde_m
    );
  end if;

  -- Limites de envio (solo para reportes nuevos) ------------------------------
  if (select count(*) from public.reportes
       where dispositivo_id = p_dispositivo
         and creado_en > now() - interval '10 minutes') >= 10 then
    raise exception 'Demasiados reportes desde este dispositivo. Intenta de nuevo en unos minutos.' using errcode = '54000';
  end if;
  if (select count(*) from public.reportes
       where creado_en > now() - interval '1 minute') >= 120 then
    raise exception 'El servicio está recibiendo demasiados reportes. Intenta de nuevo en un minuto.' using errcode = '54000';
  end if;

  -- Cruce con la capa INVEMAR --------------------------------------------------
  v_punto := extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326);

  v_dentro := exists (
    select 1 from public.capa_manglar c where extensions.st_intersects(c.geom, v_punto)
  );

  -- Distancia (m, geography) al borde del poligono mas cercano dentro de 5 km.
  -- El filtro en grados (0.06 ~ 6.6 km) aprovecha el indice GIST.
  select min(extensions.st_distance(
            extensions.st_boundary(c.geom)::extensions.geography,
            v_punto::extensions.geography))
    into v_dist
    from public.capa_manglar c
   where extensions.st_dwithin(c.geom, v_punto, 0.06)
     and extensions.st_dwithin(c.geom::extensions.geography, v_punto::extensions.geography, 5000);
  v_dist := round(v_dist, 1);

  insert into public.reportes (
    id, categoria, nota, geom, precision_m, origen_ubicacion, foto_path,
    codigo_hash, dentro_manglar, distancia_borde_m, dispositivo_id
  ) values (
    p_id, p_categoria, v_nota, v_punto, p_precision_m, p_origen, p_foto_path,
    v_hash, v_dentro, v_dist, p_dispositivo
  )
  on conflict do nothing;
  get diagnostics v_filas = row_count;

  select * into v_rep from public.reportes where id = p_id;
  if not found then
    -- Conflicto en codigo_hash con otro reporte.
    raise exception 'El código de seguimiento ya está en uso. Genera uno nuevo.' using errcode = '23505';
  end if;
  if v_rep.dispositivo_id <> p_dispositivo then
    raise exception 'Ese identificador de reporte ya está en uso.' using errcode = '23505';
  end if;

  return jsonb_build_object(
    'id', v_rep.id, 'estado', v_rep.estado,
    'dentro_manglar', v_rep.dentro_manglar, 'distancia_borde_m', v_rep.distancia_borde_m
  );
end;
$$;

-- 9. consultar_reporte --------------------------------------------------------
create or replace function public.consultar_reporte(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_codigo text := upper(btrim(coalesce(p_codigo, '')));
  v_res    jsonb;
begin
  if v_codigo !~ '^[A-HJ-NP-Z2-9]{10}$' then
    raise exception 'El código de seguimiento no tiene un formato válido.' using errcode = '22023';
  end if;

  select jsonb_build_object(
           'categoria',     r.categoria,
           'estado',        r.estado,
           'creado_en',     r.creado_en,
           'revisado_en',   r.revisado_en,
           'decision_nota', r.decision_nota)
    into v_res
    from public.reportes r
   where r.codigo_hash = encode(extensions.digest(v_codigo, 'sha256'), 'hex');

  return v_res;  -- null si no existe
end;
$$;

-- 10. decidir_reporte ---------------------------------------------------------
create or replace function public.decidir_reporte(
  p_id     uuid,
  p_estado public.estado_reporte,
  p_nota   text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nota text;
  v_rep  public.reportes%rowtype;
begin
  if not public.es_revisor() then
    raise exception 'No tienes permiso para decidir reportes.' using errcode = '42501';
  end if;
  if p_estado is null or p_estado not in ('en_revision', 'validado', 'no_confirmado') then
    raise exception 'Estado no permitido: use en_revision, validado o no_confirmado.' using errcode = '22023';
  end if;

  v_nota := nullif(btrim(coalesce(p_nota, '')), '');
  if v_nota is not null and char_length(v_nota) > 500 then
    raise exception 'La nota no puede superar los 500 caracteres.' using errcode = '22023';
  end if;

  update public.reportes r
     set estado        = p_estado,
         decision_nota = v_nota,
         revisado_por  = case when p_estado in ('validado', 'no_confirmado') then (select auth.uid()) else r.revisado_por end,
         revisado_en   = case when p_estado in ('validado', 'no_confirmado') then now() else r.revisado_en end
   where r.id = p_id
  returning * into v_rep;

  if not found then
    raise exception 'El reporte no existe.' using errcode = 'P0002';
  end if;

  return jsonb_build_object('id', v_rep.id, 'estado', v_rep.estado, 'revisado_en', v_rep.revisado_en);
end;
$$;

-- 11. GeoJSON publico de reportes validados -----------------------------------
create or replace function public.observaciones_validadas_geojson()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'type', 'FeatureCollection',
    'name', 'observaciones_validadas',
    'features', coalesce(json_agg(
      json_build_object(
        'type', 'Feature',
        'id', r.id,
        'geometry', json_build_object(
          'type', 'Point',
          'coordinates', json_build_array(
            round(extensions.st_x(r.geom)::numeric, 6),   -- longitud
            round(extensions.st_y(r.geom)::numeric, 6)    -- latitud
          )
        ),
        'properties', json_build_object(
          'id', r.id,
          'categoria', r.categoria,
          'fecha', r.creado_en::date,
          'estado', r.estado,
          'dentro_manglar', r.dentro_manglar,
          'distancia_borde_m', r.distancia_borde_m
        )
      ) order by r.creado_en
    ), '[]'::json)
  )
  from public.reportes r
  where r.estado = 'validado';
$$;

-- 12. Permisos de ejecucion ---------------------------------------------------
-- Supabase concede EXECUTE a anon/authenticated por privilegios por defecto,
-- asi que se revoca tambien de forma explicita, no solo de PUBLIC.
revoke execute on function public.es_revisor()                                   from public, anon, authenticated;
revoke execute on function public.consultar_reporte(text)                        from public, anon, authenticated;
revoke execute on function public.decidir_reporte(uuid, public.estado_reporte, text) from public, anon, authenticated;
revoke execute on function public.observaciones_validadas_geojson()              from public, anon, authenticated;
revoke execute on function public.crear_reporte(uuid, text, public.categoria_reporte, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid)
  from public, anon, authenticated;

grant execute on function public.crear_reporte(uuid, text, public.categoria_reporte, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid)
  to anon, authenticated;
grant execute on function public.consultar_reporte(text)            to anon, authenticated;
grant execute on function public.observaciones_validadas_geojson()  to anon, authenticated;
grant execute on function public.decidir_reporte(uuid, public.estado_reporte, text) to authenticated;
grant execute on function public.es_revisor()                       to authenticated;

-- 13. Storage: bucket privado de fotos ----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-reportes', 'fotos-reportes', false, 5242880, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists fotos_reportes_insert on storage.objects;
create policy fotos_reportes_insert on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'fotos-reportes'
    and name ~ '^pendientes/[0-9a-f-]{36}\.(jpg|webp)$'
  );

drop policy if exists fotos_reportes_select_revisores on storage.objects;
create policy fotos_reportes_select_revisores on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos-reportes' and (select public.es_revisor()));
-- Sin politicas de UPDATE ni DELETE: nadie puede modificar ni borrar fotos desde el cliente.

-- 14. Realtime ----------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'reportes'
     ) then
    alter publication supabase_realtime add table public.reportes;
  end if;
end $$;
