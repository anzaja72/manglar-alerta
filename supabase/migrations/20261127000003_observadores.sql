-- =============================================================================
-- Manglar Alerta - migracion observadores (inicio de sesion con seudonimo)
-- Requiere las migraciones 20261125000001, 20261127000001 y 20261127000002.
--
-- Los ciudadanos deben iniciar sesion (Supabase Auth: correo con codigo y/o
-- Google) para reportar, pero frente a la CRA el reporte sigue siendo anonimo:
-- el panel solo ve un SEUDONIMO ("Observador XXXXX") y conteos del observador.
--
-- IDENTIDAD RESERVADA: ninguna funcion ni vista de esta base devuelve el correo
-- ni el user_id de un observador. La identidad real (auth.users) solo es
-- accesible para el administrador de la base de datos, ante un requerimiento
-- legal de autoridad competente. Nadie mas puede relacionar un reporte con una
-- persona: no lo hacen los revisores ni la CRA desde el panel.
--
-- Tratamiento de datos (Ley 1581 de 2012): registrar_observador exige la
-- autorizacion expresa (p_acepto = true) y guarda la fecha en acepto_datos_en.
--
-- Contenido:
--   1. public.observadores (RLS: cada usuario solo lee su fila).
--   2. registrar_observador() y mi_perfil().
--   3. reportes.observador_id (on delete set null: borrar la cuenta conserva el
--      reporte, pero lo desvincula de la persona).
--   4. crear_reporte (misma firma): exige sesion y registro; limite por observador.
--   5. Politica de Storage solo para authenticated.
--   6. reportes_panel con seudonimo y conteos; mis_reportes().
--   7. Permisos explicitos.
-- =============================================================================

-- 1. Observadores ---------------------------------------------------------------
create table if not exists public.observadores (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  alias           text not null unique,
  creado_en       timestamptz not null default now(),
  acepto_datos_en timestamptz not null,
  constraint observadores_alias_chk check (alias ~ '^Observador [A-HJ-NP-Z2-9]{5}$')
);

alter table public.observadores enable row level security;

drop policy if exists observadores_select_propio on public.observadores;
create policy observadores_select_propio on public.observadores
  for select to authenticated using (user_id = (select auth.uid()));

-- Sin politicas de INSERT/UPDATE/DELETE: todo pasa por registrar_observador().
revoke all on public.observadores from anon, authenticated;
grant select on public.observadores to authenticated;

-- 2. reportes.observador_id -----------------------------------------------------
-- Los reportes demo y los anteriores a esta migracion quedan en null.
alter table public.reportes
  add column if not exists observador_id uuid references auth.users (id) on delete set null;
create index if not exists reportes_observador_idx on public.reportes (observador_id, creado_en);

-- 3. registrar_observador y mi_perfil -------------------------------------------
create or replace function public.registrar_observador(p_acepto boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_alias text;
  v_obs   public.observadores%rowtype;
  v_i     integer;
  v_intento integer := 0;
  v_bytes bytea;
  v_abc   constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 caracteres: sin sesgo con bytes
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para registrarte como observador.' using errcode = '42501';
  end if;
  if p_acepto is distinct from true then
    raise exception 'Debes aceptar el tratamiento de tus datos personales para reportar.' using errcode = '22023';
  end if;

  select * into v_obs from public.observadores where user_id = v_uid;

  if not found then
    loop
      v_intento := v_intento + 1;
      v_bytes := extensions.gen_random_bytes(5);
      v_alias := 'Observador ';
      for v_i in 0..4 loop
        v_alias := v_alias || substr(v_abc, (get_byte(v_bytes, v_i) % 32) + 1, 1);
      end loop;

      begin
        insert into public.observadores (user_id, alias, acepto_datos_en)
        values (v_uid, v_alias, now())
        returning * into v_obs;
        exit;
      exception when unique_violation then
        -- Alias repetido (reintenta) o registro simultaneo de la misma cuenta.
        select * into v_obs from public.observadores where user_id = v_uid;
        exit when found;
        if v_intento >= 20 then
          raise exception 'No se pudo asignar un alias. Intenta de nuevo.' using errcode = '54000';
        end if;
      end;
    end loop;
  end if;

  return jsonb_build_object(
    'alias',     v_obs.alias,
    'creado_en', v_obs.creado_en,
    'reportes',  (select count(*) from public.reportes r where r.observador_id = v_uid),
    'validados', (select count(*) from public.reportes r where r.observador_id = v_uid and r.estado = 'validado')
  );
end;
$$;

create or replace function public.mi_perfil()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_obs public.observadores%rowtype;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para ver tu perfil.' using errcode = '42501';
  end if;

  select * into v_obs from public.observadores where user_id = v_uid;
  if not found then
    return null;  -- sesion iniciada pero aun sin registrar
  end if;

  return jsonb_build_object(
    'alias',     v_obs.alias,
    'creado_en', v_obs.creado_en,
    'reportes',  (select count(*) from public.reportes r where r.observador_id = v_uid),
    'validados', (select count(*) from public.reportes r where r.observador_id = v_uid and r.estado = 'validado')
  );
end;
$$;

-- 4. crear_reporte (misma firma de 13 argumentos que la v2) -----------------------
-- Cambios respecto a la v2: exige sesion y fila en observadores (42501), guarda
-- observador_id, agrega el limite por observador (10 en 10 min, 54000) y cambia
-- el criterio de confianza "dispositivo con validado" por "observador con
-- validado" (+10) y suma +5 por cuenta verificada. Todo lo demas es igual.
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
  v_uid      uuid := (select auth.uid());
begin
  -- Sesion y autorizacion de tratamiento de datos --------------------------------
  if v_uid is null
     or not exists (select 1 from public.observadores o where o.user_id = v_uid) then
    raise exception 'Debes iniciar sesión y aceptar el tratamiento de datos para reportar.' using errcode = '42501';
  end if;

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
    if v_rep.dispositivo_id <> p_dispositivo or v_rep.codigo_hash <> v_hash
       or v_rep.observador_id is distinct from v_uid then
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
       where observador_id = v_uid
         and creado_en > now() - interval '10 minutes') >= 10 then
    raise exception 'Demasiados reportes desde esta cuenta. Intenta de nuevo en unos minutos.' using errcode = '54000';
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
    select 1 from public.reportes r where r.observador_id = v_uid and r.estado = 'validado'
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
  -- Reportar exige sesion: toda cuenta que llega aqui esta autenticada.
  v_conf := v_conf + 5;
  v_conf_r := v_conf_r || to_jsonb('Observador con cuenta verificada (+5)'::text);
  if v_previo then
    v_conf := v_conf + 10;
    v_conf_r := v_conf_r || to_jsonb('Observador con al menos un reporte validado (+10)'::text);
  end if;
  v_conf := greatest(0, least(100, v_conf));

  insert into public.reportes (
    id, categoria, nota, geom, precision_m, origen_ubicacion, foto_path,
    codigo_hash, dentro_manglar, distancia_borde_m, dispositivo_id, observador_id,
    observado_en, foto_sha256, grupo_codigo,
    prioridad, prioridad_razones, confianza, confianza_razones,
    criticidad_puntaje, criticidad_desglose, zona_prioridad, zona_accion
  ) values (
    p_id, p_categoria, v_nota, v_punto, p_precision_m, p_origen, p_foto_path,
    v_hash, v_dentro, v_dist, p_dispositivo, v_uid,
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
  if v_rep.dispositivo_id <> p_dispositivo or v_rep.observador_id is distinct from v_uid then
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

-- 5. Storage: solo usuarios con sesion suben fotos -------------------------------
drop policy if exists fotos_reportes_insert on storage.objects;
create policy fotos_reportes_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'fotos-reportes'
    and name ~ '^pendientes/[0-9a-f-]{36}\.(jpg|webp)$'
  );

-- 6. reportes_panel: igual que la version vigente (demo) + seudonimo del observador ----
-- Agrega observador_alias, observador_reportes y observador_validados (sin demo).
-- NUNCA el correo ni el user_id.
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
           'especies_zona',     public.interno_especies_zona(r.geom),
           'es_demo',           r.es_demo,
           -- Seudonimo del observador: nunca el correo ni el user_id.
           'observador_alias',      o.alias,
           'observador_reportes',   case when r.observador_id is null then null else
                                      (select count(*) from public.reportes x where x.observador_id = r.observador_id and not x.es_demo) end,
           'observador_validados',  case when r.observador_id is null then null else
                                      (select count(*) from public.reportes x where x.observador_id = r.observador_id and not x.es_demo and x.estado = 'validado') end
         )
    from public.reportes r
    join public.categorias c on c.codigo = r.categoria
    left join public.observadores o on o.user_id = r.observador_id
   cross join lateral (select public.calcular_criticidad(r.categoria, r.geom, r.observado_en, r.dispositivo_id, r.id) as v) k
   where r.creado_en >= coalesce(p_desde, now() - interval '30 days')
   order by (k.v ->> 'puntaje')::integer desc, r.creado_en desc;
end;
$$;

-- 7. mis_reportes: los reportes del propio observador -------------------------------
-- Sin criticidad ni confianza: eso es solo para los revisores.
create or replace function public.mis_reportes()
returns setof jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para ver tus reportes.' using errcode = '42501';
  end if;

  return query
  select jsonb_build_object(
           'id',               r.id,
           'categoria',        r.categoria,
           'categoria_nombre', c.nombre,
           'estado',           r.estado,
           'creado_en',        r.creado_en,
           'revisado_en',      r.revisado_en,
           'decision_nota',    r.decision_nota
         )
    from public.reportes r
    join public.categorias c on c.codigo = r.categoria
   where r.observador_id = v_uid
   order by r.creado_en desc, r.id;
end;
$$;

-- 8. Permisos de ejecucion ------------------------------------------------------------
-- Supabase concede EXECUTE a anon/authenticated por privilegios por defecto:
-- se revoca de forma explicita y se otorga solo lo necesario.
revoke execute on function public.registrar_observador(boolean) from public, anon, authenticated;
revoke execute on function public.mi_perfil()                   from public, anon, authenticated;
revoke execute on function public.mis_reportes()                from public, anon, authenticated;
revoke execute on function public.crear_reporte(uuid, text, text, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid, timestamptz, text, text)
  from public, anon, authenticated;
revoke execute on function public.reportes_panel(timestamptz)   from public, anon, authenticated;

grant execute on function public.registrar_observador(boolean) to authenticated;
grant execute on function public.mi_perfil()                   to authenticated;
grant execute on function public.mis_reportes()                to authenticated;
-- Ya no se reporta sin sesion: crear_reporte solo para authenticated.
grant execute on function public.crear_reporte(uuid, text, text, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid, timestamptz, text, text)
  to authenticated;
grant execute on function public.reportes_panel(timestamptz)   to authenticated;
