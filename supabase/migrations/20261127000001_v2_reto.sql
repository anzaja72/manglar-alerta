-- =============================================================================
-- Manglar Alerta - migracion v2 (reto oficial de la CRA)
-- Requiere la migracion 20261125000001 (esquema inicial) ya aplicada.
-- La tabla public.reportes debe estar vacia o con datos compatibles: las
-- categorias antiguas se convierten (corte_relleno -> construccion,
-- agua_obstruida -> taponamiento, basura -> contaminacion) y observado_en se rellena con creado_en.
--
-- Contenido:
--   1. categorias (9 codigos oficiales de la CRA, igual que el contrato) y reportes.categoria como text con FK.
--   2. Columnas nuevas de reportes (observado_en, foto_sha256, grupo, prioridad, confianza).
--   3. zonas_biodiversidad (celdas de 0,01 grados con especies amenazadas de GBIF),
--      zonas_conservacion (plan de manejo de la CRA, vacia por ahora) y los
--      parametros editables del modelo de criticidad (criticidad_criterios, criticidad_umbrales).
--   4. reportes_historial (auditoria; solo lectura para revisores).
--   5. Funciones internas de calculo, calcular_criticidad (modelo multicriterio), crear_reporte v2, reportes_panel,
--      historial_reporte, decidir_reporte, consultar_reporte, resumen_grupo y
--      observaciones_validadas_geojson.
--   6. Permisos explicitos.
-- La semilla de zonas_biodiversidad va aparte: supabase/seed/zonas_biodiversidad.sql
-- =============================================================================

-- 1. Categorias ---------------------------------------------------------------
create table if not exists public.categorias (
  codigo      text primary key,
  nombre      text not null,
  descripcion text not null default '',
  severidad   smallint not null check (severidad between 1 and 4),
  icono       text not null default '',
  orden       smallint not null default 0,
  activa      boolean not null default true,
  constraint categorias_codigo_chk check (codigo ~ '^[a-z_]{2,30}$')
);

alter table public.categorias enable row level security;

drop policy if exists categorias_select_publico on public.categorias;
create policy categorias_select_publico on public.categorias
  for select to anon, authenticated using (true);

revoke all on public.categorias from anon, authenticated;
grant select on public.categorias to anon, authenticated;

insert into public.categorias (codigo, nombre, descripcion, severidad, icono, orden, activa) values
  ('agroquimicos', 'Aplicación de agroquímicos', 'Fumigación con pesticidas, herbicidas o fertilizantes cerca del manglar', 3, '🧪', 1, true),
  ('tala', 'Tala de mangle o vegetación', 'Árboles cortados, troncos o ramas removidas', 4, '🪓', 2, true),
  ('taponamiento', 'Desvío o taponamiento de aguas', 'Caños tapados o desviados; el agua no entra ni sale', 3, '🚧', 3, true),
  ('contaminacion', 'Contaminación', 'Aguas domésticas, sustancias contaminantes, basura o escombros', 3, '🛢️', 4, true),
  ('incendio', 'Incendio o quema', 'Fuego, humo o vegetación quemada', 4, '🔥', 5, true),
  ('caza', 'Caza de fauna', 'Trampas, redes o animales cazados o capturados', 3, '🪤', 6, true),
  ('construccion', 'Construcción ilegal', 'Obras, rellenos o cercas sobre el manglar', 4, '🏗️', 7, true),
  ('aguas_servidas', 'Vertimiento de aguas servidas', 'Tubos o descargas de aguas negras al manglar', 4, '🚱', 8, true),
  ('otro', 'Otro cambio', 'Algo distinto que te preocupa', 1, '❓', 9, true)
on conflict (codigo) do update
  set nombre = excluded.nombre, descripcion = excluded.descripcion, severidad = excluded.severidad,
      icono = excluded.icono, orden = excluded.orden, activa = excluded.activa;

-- reportes.categoria: enum -> text con FK. Primero se elimina la funcion v1,
-- que depende del tipo enum, y despues el tipo.
drop function if exists public.crear_reporte(
  uuid, text, public.categoria_reporte, text, double precision, double precision,
  numeric, public.origen_ubicacion, text, uuid);

alter table public.reportes
  alter column categoria type text using (
    case categoria::text
      when 'corte_relleno'   then 'construccion'
      when 'agua_obstruida'  then 'taponamiento'
      when 'basura'          then 'contaminacion'
      else categoria::text
    end);

do $$ begin
  alter table public.reportes
    add constraint reportes_categoria_fk foreign key (categoria) references public.categorias (codigo);
exception when duplicate_object then null; end $$;

drop type if exists public.categoria_reporte;

-- 2. Columnas nuevas de reportes ------------------------------------------------
alter table public.reportes add column if not exists observado_en timestamptz;
update public.reportes set observado_en = creado_en where observado_en is null;
alter table public.reportes alter column observado_en set not null;

alter table public.reportes
  add column if not exists foto_sha256 text
    constraint reportes_foto_sha256_chk check (foto_sha256 is null or foto_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists grupo_codigo text
    constraint reportes_grupo_codigo_chk check (grupo_codigo is null or grupo_codigo ~ '^[A-Z0-9-]{3,20}$'),
  add column if not exists prioridad text
    constraint reportes_prioridad_chk check (prioridad is null or prioridad in ('alta', 'media', 'baja')),
  add column if not exists prioridad_razones jsonb,
  add column if not exists confianza smallint
    constraint reportes_confianza_chk check (confianza is null or confianza between 0 and 100),
  add column if not exists confianza_razones jsonb,
  add column if not exists criticidad_puntaje smallint
    constraint reportes_criticidad_puntaje_chk check (criticidad_puntaje is null or criticidad_puntaje between 0 and 100),
  add column if not exists criticidad_desglose jsonb,
  add column if not exists zona_prioridad text
    constraint reportes_zona_prioridad_chk check (zona_prioridad is null or zona_prioridad in ('alta', 'media', 'baja')),
  add column if not exists zona_accion text
    constraint reportes_zona_accion_chk check (zona_accion is null or zona_accion in ('Preservación', 'Restauración', 'Recuperación', 'Rehabilitación'));
-- `prioridad` guarda el NIVEL de criticidad (alta/media/baja) que calcula calcular_criticidad().

create index if not exists reportes_grupo_codigo_idx on public.reportes (grupo_codigo);

-- 3. Zonas de biodiversidad ------------------------------------------------------
create table if not exists public.zonas_biodiversidad (
  celda        text primary key,                       -- esquina SO en centesimas de grado: '<lon*100>_<lat*100>'
  geom         extensions.geometry(Polygon, 4326) not null,
  especies     jsonb not null default '[]'::jsonb,     -- [{especie, nombre, iucn, grupo}]
  n_amenazadas integer not null default 0 check (n_amenazadas >= 0)
);
create index if not exists zonas_biodiversidad_geom_gix on public.zonas_biodiversidad using gist (geom);

alter table public.zonas_biodiversidad enable row level security;

drop policy if exists zonas_biodiversidad_select_publico on public.zonas_biodiversidad;
create policy zonas_biodiversidad_select_publico on public.zonas_biodiversidad
  for select to anon, authenticated using (true);

revoke all on public.zonas_biodiversidad from anon, authenticated;
grant select on public.zonas_biodiversidad to anon, authenticated;

-- Plan de manejo de la CRA («Prioridades de conservacion»). Queda vacia hasta cargar la capa.
create table if not exists public.zonas_conservacion (
  id              bigserial primary key,
  prioridad       text not null check (prioridad in ('alta', 'media', 'baja')),
  accion          text not null check (accion in ('Preservación', 'Restauración', 'Recuperación', 'Rehabilitación')),
  zona_hidrografica text,
  figura_legal    text,
  fuente          text,
  geom            extensions.geometry(MultiPolygon, 4326) not null
);
create index if not exists zonas_conservacion_geom_gix on public.zonas_conservacion using gist (geom);

alter table public.zonas_conservacion enable row level security;
drop policy if exists zonas_conservacion_select_publico on public.zonas_conservacion;
create policy zonas_conservacion_select_publico on public.zonas_conservacion
  for select to anon, authenticated using (true);
revoke all on public.zonas_conservacion from anon, authenticated;
grant select on public.zonas_conservacion to anon, authenticated;
revoke all on sequence public.zonas_conservacion_id_seq from anon, authenticated;

-- Parametros del modelo de criticidad: la CRA los edita (SQL Editor) y el modelo los lee.
create table if not exists public.criticidad_criterios (
  codigo      text primary key check (codigo in ('severidad', 'conservacion', 'biodiversidad', 'recurrencia', 'inmediatez')),
  nombre      text not null,
  peso        numeric not null check (peso >= 0 and peso <= 1),
  descripcion text not null default ''
);
insert into public.criticidad_criterios (codigo, nombre, peso, descripcion) values
  ('severidad',     'Severidad de la amenaza',  0.30, 'Gravedad de la categoría de amenaza (tabla categorias)'),
  ('conservacion',  'Prioridad de conservación', 0.25, 'Zona del plan de manejo de la CRA o, si no hay, cercanía al manglar de INVEMAR'),
  ('biodiversidad', 'Biodiversidad amenazada',  0.15, 'Especies CR, EN, VU o NT de GBIF a 500 m o menos'),
  ('recurrencia',   'Recurrencia',              0.15, 'Reportes de otros dispositivos a 300 m en 48 h y reportes validados cercanos en 90 días'),
  ('inmediatez',    'Inmediatez',               0.15, 'Tiempo desde la observación')
on conflict (codigo) do nothing;  -- no pisa los pesos que la CRA haya ajustado

create table if not exists public.criticidad_umbrales (
  id    boolean primary key default true check (id),   -- una sola fila
  alta  numeric not null default 65,
  media numeric not null default 40,
  constraint criticidad_umbrales_orden_chk check (media >= 0 and media < alta and alta <= 100)
);
insert into public.criticidad_umbrales (id) values (true) on conflict (id) do nothing;

alter table public.criticidad_criterios enable row level security;
alter table public.criticidad_umbrales  enable row level security;
drop policy if exists criticidad_criterios_select on public.criticidad_criterios;
create policy criticidad_criterios_select on public.criticidad_criterios for select to authenticated using (true);
drop policy if exists criticidad_umbrales_select on public.criticidad_umbrales;
create policy criticidad_umbrales_select on public.criticidad_umbrales for select to authenticated using (true);
revoke all on public.criticidad_criterios, public.criticidad_umbrales from anon, authenticated;
grant select on public.criticidad_criterios, public.criticidad_umbrales to authenticated;

-- 4. Historial de estados (auditoria) --------------------------------------------
create table if not exists public.reportes_historial (
  id              bigserial primary key,
  reporte_id      uuid not null references public.reportes (id) on delete cascade,
  estado_anterior public.estado_reporte,
  estado_nuevo    public.estado_reporte not null,
  nota            text,
  actor           uuid,                                -- auth.uid() del revisor; null = sistema o ciudadano
  creado_en       timestamptz not null default now(),
  constraint reportes_historial_nota_largo_chk check (nota is null or char_length(nota) <= 500)
);
create index if not exists reportes_historial_reporte_idx on public.reportes_historial (reporte_id, creado_en);

alter table public.reportes_historial enable row level security;

drop policy if exists reportes_historial_select_revisores on public.reportes_historial;
create policy reportes_historial_select_revisores on public.reportes_historial
  for select to authenticated using ((select public.es_revisor()));

-- Sin politicas de escritura: solo las funciones SECURITY DEFINER insertan.
revoke all on public.reportes_historial from anon, authenticated;
grant select on public.reportes_historial to authenticated;
revoke all on sequence public.reportes_historial_id_seq from anon, authenticated;

-- 5a. Funciones internas (no expuestas a anon ni authenticated) -------------------

-- Reportes de OTROS dispositivos a <= 300 m y +-48 h (por hora de observacion),
-- sin contar los no confirmados. Cuenta dispositivos distintos.
create or replace function public.interno_corroboraciones(
  p_geom        extensions.geometry,
  p_observado   timestamptz,
  p_dispositivo uuid,
  p_excluir     uuid
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct r.dispositivo_id)::integer
    from public.reportes r
   where r.id is distinct from p_excluir
     and r.dispositivo_id <> p_dispositivo
     and r.estado <> 'no_confirmado'
     and r.observado_en between p_observado - interval '48 hours' and p_observado + interval '48 hours'
     and extensions.st_dwithin(r.geom, p_geom, 0.004)  -- ~440 m: filtro con indice GIST
     and extensions.st_dwithin(r.geom::extensions.geography, p_geom::extensions.geography, 300);
$$;

-- Especies de esas celdas, sin repetir, de mayor a menor amenaza (maximo 20).
create or replace function public.interno_especies_zona(p_geom extensions.geometry)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(s.e order by s.orden, s.e ->> 'nombre'), '[]'::jsonb)
    from (
      select d.e, d.orden
        from (
          select distinct on (x ->> 'especie')
                 x as e,
                 case x ->> 'iucn' when 'CR' then 1 when 'EN' then 2 when 'VU' then 3 else 4 end as orden
            from public.zonas_biodiversidad z
            cross join lateral jsonb_array_elements(z.especies) x
           where extensions.st_dwithin(z.geom, p_geom, 0.006)
             and extensions.st_dwithin(z.geom::extensions.geography, p_geom::extensions.geography, 500)
           order by x ->> 'especie', 2
        ) d
       order by d.orden, d.e ->> 'nombre'
       limit 20
    ) s;
$$;

-- Modelo de criticidad multicriterio y explicable. Cada criterio vale de 0 a 1;
-- aporte = valor x peso x 100; puntaje = suma (0-100); nivel segun criticidad_umbrales.
-- Pesos y umbrales se leen de las tablas que edita la CRA.
create or replace function public.calcular_criticidad(
  p_categoria     text,
  p_punto         extensions.geometry,
  p_observado_en  timestamptz,
  p_dispositivo   uuid,
  p_excluir_id    uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Referencia: hora de recepción del reporte (si ya existe), para que la criticidad
  -- no baje mientras el reporte espera en el panel. Para un reporte nuevo es now().
  v_ahora   timestamptz := coalesce((select r0.creado_en from public.reportes r0 where r0.id = p_excluir_id), now());
  v_cat     public.categorias%rowtype;
  v_pesos   jsonb;
  v_n       jsonb;       -- nombres de criterio
  v_um_alta numeric;
  v_um_med  numeric;
  z_prio    text;
  z_acc     text;
  z_fuente  text;
  v_dist    numeric;
  v_bio     record;
  v_corrob  integer;
  v_valid   boolean;
  v_edad    interval;
  v_min     integer;
  c_sev numeric; c_con numeric; c_bio numeric; c_rec numeric; c_ine numeric;
  e_sev text; e_con text; e_bio text; e_rec text; e_ine text;
  v_total   numeric;
  v_puntaje integer;
  v_nivel   text;
  v_desg    jsonb;
begin
  select * into v_cat from public.categorias where codigo = p_categoria;

  select coalesce(jsonb_object_agg(codigo, peso), '{}'::jsonb), coalesce(jsonb_object_agg(codigo, nombre), '{}'::jsonb)
    into v_pesos, v_n from public.criticidad_criterios;
  select coalesce(max(alta), 65), coalesce(max(media), 40) into v_um_alta, v_um_med from public.criticidad_umbrales;

  -- 1. Severidad -----------------------------------------------------------------
  c_sev := coalesce(v_cat.severidad, 1) / 4.0;
  e_sev := format('%s: severidad %s', coalesce(v_cat.nombre, 'Amenaza'),
                  case coalesce(v_cat.severidad, 1) when 4 then 'máxima' when 3 then 'alta' when 2 then 'media' else 'baja' end);

  -- 2. Prioridad de conservacion: zona del plan de manejo o respaldo INVEMAR ------------
  select z.prioridad, z.accion, z.fuente into z_prio, z_acc, z_fuente
    from public.zonas_conservacion z
   where extensions.st_intersects(z.geom, p_punto)
   order by case z.prioridad when 'alta' then 1 when 'media' then 2 else 3 end
   limit 1;
  if found then
    c_con := case z_prio when 'alta' then 1 when 'media' then 0.6 else 0.3 end;
    e_con := format('Zona de %s · prioridad %s', lower(z_acc), z_prio);
  else
    select min(extensions.st_distance(c.geom::extensions.geography, p_punto::extensions.geography)) into v_dist
      from public.capa_manglar c
     where extensions.st_dwithin(c.geom, p_punto, 0.006)
       and extensions.st_dwithin(c.geom::extensions.geography, p_punto::extensions.geography, 500);
    if v_dist is null then
      c_con := 0;   e_con := 'Fuera de la zona de manglar mapeada';
    elsif v_dist = 0 then
      c_con := 0.8; e_con := 'Dentro del polígono de manglar';
    elsif v_dist <= 100 then
      c_con := 0.5; e_con := format('A %s m del manglar', round(v_dist));
    else
      c_con := 0.3; e_con := format('A %s m del manglar', round(v_dist));
    end if;
  end if;

  -- 3. Biodiversidad amenazada (celdas a <= 500 m) -----------------------------------------
  select x ->> 'nombre' as nombre, x ->> 'iucn' as iucn,
         round(extensions.st_distance(z.geom::extensions.geography, p_punto::extensions.geography)) as d
    into v_bio
    from public.zonas_biodiversidad z
   cross join lateral jsonb_array_elements(z.especies) x
   where extensions.st_dwithin(z.geom, p_punto, 0.006)
     and extensions.st_dwithin(z.geom::extensions.geography, p_punto::extensions.geography, 500)
   order by case x ->> 'iucn' when 'CR' then 1 when 'EN' then 1 when 'VU' then 2 else 3 end,
            extensions.st_distance(z.geom::extensions.geography, p_punto::extensions.geography)
   limit 1;
  if found then
    c_bio := case v_bio.iucn when 'CR' then 1 when 'EN' then 1 when 'VU' then 0.7 else 0.4 end;
    e_bio := case when v_bio.d = 0 then format('%s (%s) registrado en la zona', v_bio.nombre, v_bio.iucn)
                  else format('%s (%s) registrado a %s m', v_bio.nombre, v_bio.iucn, v_bio.d) end;
  else
    c_bio := 0;   e_bio := 'Sin especies amenazadas registradas cerca';
  end if;

  -- 4. Recurrencia ------------------------------------------------------------------------------
  v_corrob := public.interno_corroboraciones(p_punto, p_observado_en, p_dispositivo, p_excluir_id);
  v_valid := exists (
    select 1 from public.reportes r
     where r.id is distinct from p_excluir_id
       and r.estado = 'validado'
       and r.observado_en > v_ahora - interval '90 days'
       and extensions.st_dwithin(r.geom, p_punto, 0.006)
       and extensions.st_dwithin(r.geom::extensions.geography, p_punto::extensions.geography, 500));
  c_rec := least(1, (case when v_corrob = 0 then 0 when v_corrob = 1 then 0.5 else 0.8 end)
                    + (case when v_valid then 0.2 else 0 end));
  e_rec := case when v_corrob = 0 then 'Sin reportes de otros celulares en 48 h'
                when v_corrob = 1 then '1 reporte de otro celular en 48 h'
                else format('%s reportes de otros celulares en 48 h', v_corrob) end
           || case when v_valid then ' · hubo un reporte validado cerca en 90 días' else '' end;

  -- 5. Inmediatez -------------------------------------------------------------------------------
  v_edad := v_ahora - p_observado_en;
  v_min := greatest(0, floor(extract(epoch from v_edad) / 60))::integer;
  if v_edad <= interval '1 hour' then
    c_ine := 1;   e_ine := case when v_min < 1 then 'Reportado al momento de observarlo' else format('Reportado %s min después de observarlo', v_min) end;
  elsif v_edad <= interval '24 hours' then
    c_ine := 0.6; e_ine := format('Reportado %s h después de observarlo', floor(v_min / 60.0));
  else
    c_ine := 0.2; e_ine := case when v_edad < interval '48 hours' then 'Reportado 1 día después de observarlo'
                                else format('Reportado %s días después de observarlo', floor(v_min / 1440.0)) end;
  end if;

  -- Desglose, puntaje y nivel ----------------------------------------------------------------------
  v_desg := '[]'::jsonb;
  declare
    k text; v numeric; e text; w numeric;
  begin
    v_total := 0;
    foreach k in array array['severidad', 'conservacion', 'biodiversidad', 'recurrencia', 'inmediatez'] loop
      v := case k when 'severidad' then c_sev when 'conservacion' then c_con when 'biodiversidad' then c_bio
                  when 'recurrencia' then c_rec else c_ine end;
      e := case k when 'severidad' then e_sev when 'conservacion' then e_con when 'biodiversidad' then e_bio
                  when 'recurrencia' then e_rec else e_ine end;
      w := coalesce((v_pesos ->> k)::numeric,
                    case k when 'severidad' then 0.30 when 'conservacion' then 0.25 else 0.15 end);
      v_total := v_total + v * w * 100;
      v_desg := v_desg || jsonb_build_array(jsonb_build_object(
        'criterio', k,
        'nombre', coalesce(v_n ->> k, k),
        'valor', round(v, 2),
        'peso', w,
        'aporte', round(v * w * 100, 1),
        'explicacion', e));
    end loop;
  end;
  v_puntaje := greatest(0, least(100, round(v_total)))::integer;
  v_nivel := case when v_puntaje >= v_um_alta then 'alta' when v_puntaje >= v_um_med then 'media' else 'baja' end;

  return jsonb_build_object(
    'puntaje', v_puntaje,
    'nivel', v_nivel,
    'desglose', v_desg,
    'zona_conservacion', jsonb_build_object('prioridad', z_prio, 'accion', z_acc, 'fuente', z_fuente));
end;
$$;

-- 5b. crear_reporte v2 ----------------------------------------------------------------
create or replace function public.crear_reporte(
  p_id           uuid,
  p_codigo       text,
  p_categoria    text,
  p_nota         text,
  p_lon          double precision,
  p_lat          double precision,
  p_precision_m  numeric,
  p_origen       public.origen_ubicacion,
  p_foto_path    text,
  p_dispositivo  uuid,
  p_observado_en timestamptz,
  p_foto_sha256  text,
  p_grupo_codigo text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora    timestamptz := now();
  v_hash     text;
  v_nota     text;
  v_sha      text;
  v_grupo    text;
  v_punto    extensions.geometry(Point, 4326);
  v_dentro   boolean;
  v_dist     numeric;
  v_filas    integer;
  v_rep      public.reportes%rowtype;
  v_cat      public.categorias%rowtype;
  v_crit     jsonb;
  v_corrob   integer;
  v_previo   boolean;
  v_prio     text;
  v_prio_r   jsonb := '[]'::jsonb;
  v_conf     integer;
  v_conf_r   jsonb := '[]'::jsonb;
  v_edad     interval;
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
  if p_observado_en is null then
    raise exception 'Falta la fecha y hora de la observación.' using errcode = '22023';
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

  v_sha := nullif(lower(btrim(coalesce(p_foto_sha256, ''))), '');
  if v_sha is not null and v_sha !~ '^[0-9a-f]{64}$' then
    raise exception 'La huella SHA-256 de la foto debe tener 64 caracteres hexadecimales.' using errcode = '22023';
  end if;

  v_grupo := nullif(upper(btrim(coalesce(p_grupo_codigo, ''))), '');
  if v_grupo is not null and v_grupo !~ '^[A-Z0-9-]{3,20}$' then
    raise exception 'El código de grupo debe tener de 3 a 20 letras, números o guiones.' using errcode = '22023';
  end if;

  v_hash := encode(extensions.digest(p_codigo, 'sha256'), 'hex');

  -- Idempotencia: reenvio del mismo reporte desde el mismo dispositivo --------
  -- (antes de las reglas que dependen del reloj o de la configuracion, para que
  -- el reintento de un reporte ya guardado nunca falle por ellas)
  select * into v_rep from public.reportes where id = p_id;
  if found then
    if v_rep.dispositivo_id <> p_dispositivo or v_rep.codigo_hash <> v_hash then
      raise exception 'Ese identificador de reporte ya está en uso.' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'id', v_rep.id, 'estado', v_rep.estado,
      'dentro_manglar', v_rep.dentro_manglar, 'distancia_borde_m', v_rep.distancia_borde_m,
      'prioridad', coalesce(v_rep.prioridad, 'baja'), 'confianza', coalesce(v_rep.confianza, 0)
    );
  end if;

  -- Categoria y hora de observacion (solo reportes nuevos) --------------------
  select * into v_cat from public.categorias where codigo = p_categoria and activa;
  if not found then
    raise exception 'La categoría no existe o no está activa.' using errcode = '22023';
  end if;
  if p_observado_en > v_ahora + interval '5 minutes' then
    raise exception 'La hora de observación no puede estar en el futuro.' using errcode = '22023';
  end if;
  if p_observado_en < v_ahora - interval '30 days' then
    raise exception 'La hora de observación no puede ser de hace más de 30 días.' using errcode = '22023';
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

  -- Cruce con la capa del manglar ---------------------------------------------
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

  -- Criticidad (modelo multicriterio) y contexto de confianza ------------------
  v_crit := public.calcular_criticidad(p_categoria, v_punto, p_observado_en, p_dispositivo, p_id);
  v_prio := v_crit ->> 'nivel';
  select coalesce(jsonb_agg(d.e -> 'explicacion' order by (d.e ->> 'aporte')::numeric desc, d.n), '[]'::jsonb)
    into v_prio_r
    from jsonb_array_elements(v_crit -> 'desglose') with ordinality as d(e, n)
   where (d.e ->> 'aporte')::numeric > 0;

  v_corrob := public.interno_corroboraciones(v_punto, p_observado_en, p_dispositivo, p_id);
  v_previo := exists (
    select 1 from public.reportes r where r.dispositivo_id = p_dispositivo and r.estado = 'validado'
  );
  v_edad := v_ahora - p_observado_en;

  -- Confianza: base 30 y suma/resta por evidencia -------------------------------
  v_conf := 30;
  v_conf_r := v_conf_r || to_jsonb('Punto de partida: 30'::text);
  if p_foto_path is not null and v_sha is not null then
    v_conf := v_conf + 20;
    v_conf_r := v_conf_r || to_jsonb('Foto con huella SHA-256 (+20)'::text);
  end if;
  if p_precision_m is not null and p_precision_m <= 30 then
    v_conf := v_conf + 15;
    v_conf_r := v_conf_r || to_jsonb(format('Ubicación precisa, ±%s m (+15)', round(p_precision_m)));
  elsif p_precision_m is not null and p_precision_m <= 100 then
    v_conf := v_conf + 5;
    v_conf_r := v_conf_r || to_jsonb(format('Ubicación aceptable, ±%s m (+5)', round(p_precision_m)));
  end if;
  if p_origen = 'gps' then
    v_conf := v_conf + 10;
    v_conf_r := v_conf_r || to_jsonb('Ubicación tomada por GPS (+10)'::text);
  end if;
  if v_edad <= interval '1 hour' then
    v_conf := v_conf + 10;
    v_conf_r := v_conf_r || to_jsonb('Observado hace menos de 1 hora (+10)'::text);
  elsif v_edad > interval '24 hours' then
    v_conf := v_conf - 15;
    v_conf_r := v_conf_r || to_jsonb('Observado hace más de 24 horas (−15)'::text);
  end if;
  if v_dentro or (v_dist is not null and v_dist <= 500) then
    v_conf := v_conf + 10;
    v_conf_r := v_conf_r || to_jsonb('Dentro del manglar o a menos de 500 m (+10)'::text);
  end if;
  if v_corrob >= 1 then
    v_conf := v_conf + 15;
    v_conf_r := v_conf_r || to_jsonb('Corroborado por otro dispositivo (+15)'::text);
  end if;
  if v_previo then
    v_conf := v_conf + 10;
    v_conf_r := v_conf_r || to_jsonb('Este dispositivo ya tiene reportes validados (+10)'::text);
  end if;
  v_conf := greatest(0, least(100, v_conf));

  insert into public.reportes (
    id, categoria, nota, geom, precision_m, origen_ubicacion, foto_path,
    codigo_hash, dentro_manglar, distancia_borde_m, dispositivo_id,
    observado_en, foto_sha256, grupo_codigo,
    prioridad, prioridad_razones, confianza, confianza_razones,
    criticidad_puntaje, criticidad_desglose, zona_prioridad, zona_accion
  ) values (
    p_id, p_categoria, v_nota, v_punto, p_precision_m, p_origen, p_foto_path,
    v_hash, v_dentro, v_dist, p_dispositivo,
    p_observado_en, v_sha, v_grupo,
    v_prio, v_prio_r, v_conf, v_conf_r,
    (v_crit ->> 'puntaje')::smallint, v_crit -> 'desglose',
    v_crit -> 'zona_conservacion' ->> 'prioridad', v_crit -> 'zona_conservacion' ->> 'accion'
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

  if v_filas = 1 then
    insert into public.reportes_historial (reporte_id, estado_anterior, estado_nuevo, nota, actor)
    values (p_id, null, 'recibido', null, null);
  end if;

  return jsonb_build_object(
    'id', v_rep.id, 'estado', v_rep.estado,
    'dentro_manglar', v_rep.dentro_manglar, 'distancia_borde_m', v_rep.distancia_borde_m,
    'prioridad', v_rep.prioridad, 'confianza', v_rep.confianza
  );
end;
$$;

-- 5c. reportes_panel (solo revisores) --------------------------------------------------
create or replace function public.reportes_panel(p_desde timestamptz default now() - interval '30 days')
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_revisor() then
    raise exception 'No tienes permiso para ver el panel de reportes.' using errcode = '42501';
  end if;

  -- La criticidad se recalcula en vivo: la recurrencia cambia cuando llegan mas reportes.
  return query
  select jsonb_build_object(
           'id',                r.id,
           'creado_en',         r.creado_en,
           'observado_en',      r.observado_en,
           'categoria',         r.categoria,
           'categoria_nombre',  c.nombre,
           'nota',              r.nota,
           'lon',               round(extensions.st_x(r.geom)::numeric, 6),
           'lat',               round(extensions.st_y(r.geom)::numeric, 6),
           'precision_m',       r.precision_m,
           'origen_ubicacion',  r.origen_ubicacion,
           'foto_path',         r.foto_path,
           'foto_sha256',       r.foto_sha256,
           'estado',            r.estado,
           'decision_nota',     r.decision_nota,
           'revisado_en',       r.revisado_en,
           'dentro_manglar',    coalesce(r.dentro_manglar, false),
           'distancia_borde_m', r.distancia_borde_m,
           'prioridad',         k.v ->> 'nivel',
           'prioridad_razones', (select coalesce(jsonb_agg(d.e -> 'explicacion' order by (d.e ->> 'aporte')::numeric desc, d.n), '[]'::jsonb)
                                   from jsonb_array_elements(k.v -> 'desglose') with ordinality as d(e, n)
                                  where (d.e ->> 'aporte')::numeric > 0),
           'criticidad_puntaje',  (k.v ->> 'puntaje')::integer,
           'criticidad_desglose', k.v -> 'desglose',
           'zona_conservacion',   k.v -> 'zona_conservacion',
           'accion_sugerida',   case
                                  when k.v ->> 'nivel' = 'alta' and coalesce(r.confianza, 0) >= 60 then 'operativo_inmediato'
                                  when k.v ->> 'nivel' = 'alta'                                    then 'verificar_en_campo'
                                  when k.v ->> 'nivel' = 'media'                                   then 'programar_verificacion'
                                  else 'registrar_y_monitorear' end,
           'confianza',         coalesce(r.confianza, 0),
           'confianza_razones', coalesce(r.confianza_razones, '[]'::jsonb),
           'corroboraciones',   public.interno_corroboraciones(r.geom, r.observado_en, r.dispositivo_id, r.id),
           'grupo_codigo',      r.grupo_codigo,
           'especies_zona',     public.interno_especies_zona(r.geom)
         )
    from public.reportes r
    join public.categorias c on c.codigo = r.categoria
   cross join lateral (select public.calcular_criticidad(r.categoria, r.geom, r.observado_en, r.dispositivo_id, r.id) as v) k
   where r.creado_en >= coalesce(p_desde, now() - interval '30 days')
   order by (k.v ->> 'puntaje')::integer desc, r.creado_en desc;
end;
$$;

-- 5d. historial_reporte (solo revisores) ---------------------------------------------
create or replace function public.historial_reporte(p_id uuid)
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.es_revisor() then
    raise exception 'No tienes permiso para ver el historial de reportes.' using errcode = '42501';
  end if;

  return query
  select jsonb_build_object(
           'estado_anterior', h.estado_anterior,
           'estado_nuevo',    h.estado_nuevo,
           'nota',            h.nota,
           'actor_email',     u.email,
           'creado_en',       h.creado_en
         )
    from public.reportes_historial h
    left join auth.users u on u.id = h.actor
   where h.reporte_id = p_id
   order by h.creado_en, h.id;   -- cronologico: del mas antiguo al mas reciente
end;
$$;

-- 5e. decidir_reporte (escribe tambien en el historial) ----------------------------------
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
  v_prev public.estado_reporte;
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

  select r.estado into v_prev from public.reportes r where r.id = p_id for update;
  if not found then
    raise exception 'El reporte no existe.' using errcode = 'P0002';
  end if;

  update public.reportes r
     set estado        = p_estado,
         decision_nota = v_nota,
         revisado_por  = case when p_estado in ('validado', 'no_confirmado') then (select auth.uid()) else r.revisado_por end,
         revisado_en   = case when p_estado in ('validado', 'no_confirmado') then now() else r.revisado_en end
   where r.id = p_id
  returning * into v_rep;

  insert into public.reportes_historial (reporte_id, estado_anterior, estado_nuevo, nota, actor)
  values (p_id, v_prev, p_estado, v_nota, (select auth.uid()));

  return jsonb_build_object('id', v_rep.id, 'estado', v_rep.estado, 'revisado_en', v_rep.revisado_en);
end;
$$;

-- 5f. consultar_reporte (seguimiento ciudadano) --------------------------------------------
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
           'categoria',        r.categoria,
           'categoria_nombre', c.nombre,
           'estado',           r.estado,
           'creado_en',        r.creado_en,
           'revisado_en',      r.revisado_en,
           'decision_nota',    r.decision_nota,
           'historial',        coalesce((
              select jsonb_agg(jsonb_build_object('estado', h.estado_nuevo, 'fecha', h.creado_en)
                               order by h.creado_en, h.id)
                from public.reportes_historial h
               where h.reporte_id = r.id), '[]'::jsonb))
    into v_res
    from public.reportes r
    join public.categorias c on c.codigo = r.categoria
   where r.codigo_hash = encode(extensions.digest(v_codigo, 'sha256'), 'hex');

  return v_res;  -- null si no existe
end;
$$;

-- 5g. resumen_grupo (solo agregados) ----------------------------------------------------------
create or replace function public.resumen_grupo(p_codigo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_grupo text := upper(btrim(coalesce(p_codigo, '')));
  v_res   jsonb;
begin
  if v_grupo !~ '^[A-Z0-9-]{3,20}$' then
    raise exception 'El código de grupo debe tener de 3 a 20 letras, números o guiones.' using errcode = '22023';
  end if;

  select jsonb_build_object(
           'grupo',     v_grupo,
           'reportes',  count(*),
           'validados', count(*) filter (where r.estado = 'validado'),
           'ultimo',    max(r.creado_en))
    into v_res
    from public.reportes r
   where r.grupo_codigo = v_grupo;

  return v_res;
end;
$$;

-- 5h. GeoJSON publico de reportes validados ------------------------------------------------------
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
          'categoria_nombre', c.nombre,
          'fecha', (r.observado_en at time zone 'America/Bogota')::date,
          'estado', r.estado,
          'prioridad', coalesce(r.prioridad, 'baja'),
          'criticidad_puntaje', coalesce(r.criticidad_puntaje, 0),
          'zona_accion', r.zona_accion,
          'confianza', coalesce(r.confianza, 0),
          'dentro_manglar', r.dentro_manglar,
          'distancia_borde_m', r.distancia_borde_m
        )
      ) order by r.observado_en, r.id
    ), '[]'::json)
  )
  from public.reportes r
  join public.categorias c on c.codigo = r.categoria
  where r.estado = 'validado';
$$;

-- 6. Permisos de ejecucion -------------------------------------------------------------------------
-- Supabase concede EXECUTE a anon/authenticated por privilegios por defecto,
-- asi que se revoca de forma explicita y se otorga solo lo necesario.
revoke execute on function public.interno_corroboraciones(extensions.geometry, timestamptz, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.interno_especies_zona(extensions.geometry)                            from public, anon, authenticated;

revoke execute on function public.calcular_criticidad(text, extensions.geometry, timestamptz, uuid, uuid) from public, anon, authenticated;
revoke execute on function public.crear_reporte(uuid, text, text, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid, timestamptz, text, text)
  from public, anon, authenticated;
revoke execute on function public.reportes_panel(timestamptz)                         from public, anon, authenticated;
revoke execute on function public.historial_reporte(uuid)                             from public, anon, authenticated;
revoke execute on function public.decidir_reporte(uuid, public.estado_reporte, text)  from public, anon, authenticated;
revoke execute on function public.consultar_reporte(text)                             from public, anon, authenticated;
revoke execute on function public.resumen_grupo(text)                                 from public, anon, authenticated;
revoke execute on function public.observaciones_validadas_geojson()                   from public, anon, authenticated;

grant execute on function public.crear_reporte(uuid, text, text, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid, timestamptz, text, text)
  to anon, authenticated;
grant execute on function public.consultar_reporte(text)                            to anon, authenticated;
grant execute on function public.resumen_grupo(text)                                to anon, authenticated;
grant execute on function public.observaciones_validadas_geojson()                  to anon, authenticated;
grant execute on function public.reportes_panel(timestamptz)                        to authenticated;
grant execute on function public.historial_reporte(uuid)                            to authenticated;
grant execute on function public.decidir_reporte(uuid, public.estado_reporte, text) to authenticated;
-- es_revisor() conserva los permisos de la v1 (solo authenticated).

-- 7. Realtime: public.reportes sigue publicada (v1). Las columnas nuevas viajan
-- solo a quienes pasan la RLS de revisores.
