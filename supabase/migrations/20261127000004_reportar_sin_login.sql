-- Manglar Alerta · reportar sin sesión (el inicio de sesión pasa a ser OPCIONAL).
-- Decisión del dueño del producto: el formulario ciudadano abre directo.
-- Con sesión y perfil de observador el reporte guarda el seudónimo; sin sesión es anónimo
-- y simplemente no suma los puntos de confianza por cuenta (+5 cuenta, +10 historial).
-- Para volver a exigir sesión: restaurar crear_reporte de 20261127000003_observadores.sql
-- y la política de Storage solo para authenticated.

-- Storage: anon y authenticated pueden subir la foto (misma ruta restringida).
drop policy if exists fotos_reportes_insert on storage.objects;
create policy fotos_reportes_insert on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'fotos-reportes'
    and name ~ '^pendientes/[0-9a-f-]{36}\.(jpg|webp)$'
  );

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
  v_obs      uuid;
begin
  -- Observador opcional: solo si hay sesión y perfil registrado.
  v_obs := case when v_uid is not null
                 and exists (select 1 from public.observadores o where o.user_id = v_uid)
                then v_uid else null end;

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

  -- Idempotencia: reenvío del mismo reporte desde el mismo dispositivo.
  select * into v_rep from public.reportes where id = p_id;
  if found then
    if v_rep.dispositivo_id <> p_dispositivo or v_rep.codigo_hash <> v_hash
       or (v_rep.observador_id is not null and v_rep.observador_id is distinct from v_obs) then
      raise exception 'Ese identificador de reporte ya está en uso.' using errcode = '23505';
    end if;
    return jsonb_build_object(
      'id', v_rep.id, 'estado', v_rep.estado,
      'dentro_manglar', v_rep.dentro_manglar, 'distancia_borde_m', v_rep.distancia_borde_m,
      'prioridad', coalesce(v_rep.prioridad, 'baja'), 'confianza', coalesce(v_rep.confianza, 0)
    );
  end if;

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

  if (select count(*) from public.reportes
       where dispositivo_id = p_dispositivo
         and creado_en > now() - interval '10 minutes') >= 10 then
    raise exception 'Demasiados reportes desde este dispositivo. Intenta de nuevo en unos minutos.' using errcode = '54000';
  end if;
  if v_obs is not null and (select count(*) from public.reportes
       where observador_id = v_obs
         and creado_en > now() - interval '10 minutes') >= 10 then
    raise exception 'Demasiados reportes desde esta cuenta. Intenta de nuevo en unos minutos.' using errcode = '54000';
  end if;
  if (select count(*) from public.reportes
       where creado_en > now() - interval '1 minute') >= 120 then
    raise exception 'El servicio está recibiendo demasiados reportes. Intenta de nuevo en un minuto.' using errcode = '54000';
  end if;

  v_punto := extensions.st_setsrid(extensions.st_makepoint(p_lon, p_lat), 4326);

  v_dentro := exists (
    select 1 from public.capa_manglar c where extensions.st_intersects(c.geom, v_punto)
  );

  select min(extensions.st_distance(
            extensions.st_boundary(c.geom)::extensions.geography,
            v_punto::extensions.geography))
    into v_dist
    from public.capa_manglar c
   where extensions.st_dwithin(c.geom, v_punto, 0.06)
     and extensions.st_dwithin(c.geom::extensions.geography, v_punto::extensions.geography, 5000);
  v_dist := round(v_dist, 1);

  v_crit := public.calcular_criticidad(p_categoria, v_punto, p_observado_en, p_dispositivo, p_id);
  v_prio := v_crit ->> 'nivel';
  select coalesce(jsonb_agg(d.e -> 'explicacion' order by (d.e ->> 'aporte')::numeric desc, d.n), '[]'::jsonb)
    into v_prio_r
    from jsonb_array_elements(v_crit -> 'desglose') with ordinality as d(e, n)
   where (d.e ->> 'aporte')::numeric > 0;

  v_corrob := public.interno_corroboraciones(v_punto, p_observado_en, p_dispositivo, p_id);
  v_previo := v_obs is not null and exists (
    select 1 from public.reportes r where r.observador_id = v_obs and r.estado = 'validado'
  );
  v_edad := v_ahora - p_observado_en;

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
  if v_obs is not null then
    v_conf := v_conf + 5;
    v_conf_r := v_conf_r || to_jsonb('Observador con cuenta verificada (+5)'::text);
  end if;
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
    v_hash, v_dentro, v_dist, p_dispositivo, v_obs,
    p_observado_en, v_sha, v_grupo,
    v_prio, v_prio_r, v_conf, v_conf_r,
    (v_crit ->> 'puntaje')::smallint, v_crit -> 'desglose',
    v_crit -> 'zona_conservacion' ->> 'prioridad', v_crit -> 'zona_conservacion' ->> 'accion'
  )
  on conflict do nothing;
  get diagnostics v_filas = row_count;

  select * into v_rep from public.reportes where id = p_id;
  if not found then
    raise exception 'El código de seguimiento ya está en uso. Genera uno nuevo.' using errcode = '23505';
  end if;
  if v_rep.dispositivo_id <> p_dispositivo
     or (v_rep.observador_id is not null and v_rep.observador_id is distinct from v_obs) then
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

revoke execute on function public.crear_reporte(uuid, text, text, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid, timestamptz, text, text)
  from public, anon, authenticated;
grant execute on function public.crear_reporte(uuid, text, text, text, double precision, double precision, numeric, public.origen_ubicacion, text, uuid, timestamptz, text, text)
  to anon, authenticated;
