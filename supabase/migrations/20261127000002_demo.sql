-- Manglar Alerta · migración demo: reportes de demostración identificables.
-- Los reportes con es_demo = true se ven en el panel (con insignia) pero nunca
-- salen en datos abiertos ni en el resumen de grupo. crear_reporte no cambia:
-- anon nunca puede marcar un reporte como demo (solo el rol de servicio, vía seed).

alter table public.reportes add column if not exists es_demo boolean not null default false;

-- reportes_panel: igual que la v2 más es_demo.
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
           'es_demo',           r.es_demo
         )
    from public.reportes r
    join public.categorias c on c.codigo = r.categoria
   cross join lateral (select public.calcular_criticidad(r.categoria, r.geom, r.observado_en, r.dispositivo_id, r.id) as v) k
   where r.creado_en >= coalesce(p_desde, now() - interval '30 days')
   order by (k.v ->> 'puntaje')::integer desc, r.creado_en desc;
end;
$$;


-- resumen_grupo: excluye demo.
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
   where r.grupo_codigo = v_grupo
     and not r.es_demo;

  return v_res;
end;
$$;

-- observaciones_validadas_geojson: excluye demo.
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
  where r.estado = 'validado'
    and not r.es_demo;
$$;


-- Permisos (create or replace conserva los grants; se repiten de forma explícita).
revoke execute on function public.reportes_panel(timestamptz)        from public, anon, authenticated;
revoke execute on function public.resumen_grupo(text)                from public, anon, authenticated;
revoke execute on function public.observaciones_validadas_geojson()  from public, anon, authenticated;

grant execute on function public.reportes_panel(timestamptz)         to authenticated;
grant execute on function public.resumen_grupo(text)                 to anon, authenticated;
grant execute on function public.observaciones_validadas_geojson()   to anon, authenticated;
