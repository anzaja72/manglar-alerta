-- Las credenciales de los conectores solo ejecutan las RPC de lectura de este archivo.
create role manglar_mcp nologin noinherit;
grant manglar_mcp to authenticator;
grant usage on schema public to manglar_mcp;

create schema mcp_privado;
revoke all on schema mcp_privado from public;

create table mcp_privado.clientes (
  client_id uuid primary key,
  recurso text not null check (recurso ~ '^https?://[^/]+/functions/v1/mcp-panel$')
);

create function public.mcp_token_hook(event jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  recurso text;
begin
  select c.recurso into recurso from mcp_privado.clientes c
  where c.client_id::text = event #>> '{claims,client_id}';
  if recurso is not null then
    event := jsonb_set(event, '{claims,aud}', to_jsonb(recurso));
    event := jsonb_set(event, '{claims,role}', '"manglar_mcp"');
  end if;
  return event;
end;
$$;
revoke execute on function public.mcp_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.mcp_token_hook(jsonb) to supabase_auth_admin;

-- Si un cliente OAuth no tiene el hook configurado, tampoco hereda acceso de revisor.
create or replace function public.es_revisor()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (auth.jwt() ->> 'client_id' is null)
    and exists (select 1 from public.revisores r where r.user_id = (select auth.uid()));
$$;

create function public.mcp_es_revisor()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from mcp_privado.clientes c
    join public.revisores r on r.user_id = (select auth.uid())
    where c.client_id::text = auth.jwt() ->> 'client_id'
      and c.recurso = auth.jwt() ->> 'aud'
      and auth.jwt() ->> 'role' = 'manglar_mcp'
      and 'openid' = any (string_to_array(auth.jwt() ->> 'scope', ' '))
  );
$$;

create function public.mcp_cliente_autorizado(p_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.es_revisor() and exists (
    select 1 from mcp_privado.clientes where client_id = p_id
  );
$$;
revoke execute on function public.mcp_cliente_autorizado(uuid) from public, anon, authenticated;
grant execute on function public.mcp_cliente_autorizado(uuid) to authenticated;

create function mcp_privado.reportes(p_desde timestamptz, p_hasta timestamptz, p_id uuid default null)
returns table (
  id uuid, creado_en timestamptz, observado_en timestamptz, categoria text, categoria_nombre text,
  estado public.estado_reporte, es_demo boolean, prioridad text, puntaje integer,
  criticidad jsonb, confianza integer, dentro_manglar boolean, tiene_foto boolean, revisado_en timestamptz
)
language sql stable set search_path = ''
as $$
  select r.id, r.creado_en, r.observado_en, r.categoria, c.nombre, r.estado, r.es_demo,
         k.v ->> 'nivel', (k.v ->> 'puntaje')::integer, k.v -> 'desglose',
         coalesce(r.confianza, 0)::integer, coalesce(r.dentro_manglar, false),
         r.foto_path is not null, r.revisado_en
  from public.reportes r
  join public.categorias c on c.codigo = r.categoria
  cross join lateral (
    select public.calcular_criticidad(r.categoria, r.geom, r.observado_en, r.dispositivo_id, r.id) v
  ) k
  where (p_id is not null and r.id = p_id)
     or (p_id is null and r.creado_en >= p_desde and r.creado_en < p_hasta);
$$;

create function mcp_privado.hitos(
  p_id uuid, p_creado timestamptz, p_estado public.estado_reporte, p_revisado timestamptz
)
returns table (primera_respuesta timestamptz, primera_validacion timestamptz, primera_decision timestamptz)
language sql stable set search_path = ''
as $$
  select
    coalesce(min(h.creado_en), f.decision),
    coalesce(min(h.creado_en) filter (where h.estado_nuevo = 'validado'),
          case when p_estado = 'validado' then f.decision end),
    coalesce(min(h.creado_en) filter (where h.estado_nuevo in ('validado', 'no_confirmado')), f.decision)
  from (select case when p_estado in ('validado', 'no_confirmado')
                      and p_revisado between p_creado and now() then p_revisado end decision) f
  left join public.reportes_historial h on h.reporte_id = p_id
    and h.estado_nuevo in ('en_revision', 'validado', 'no_confirmado')
    and h.creado_en between p_creado and now()
  group by f.decision;
$$;

create function public.mcp_consultar_reportes(
  p_desde timestamptz, p_hasta timestamptz, p_categoria text, p_prioridad text,
  p_incluir_demo boolean, p_estado text, p_orden text, p_limite integer, p_pagina integer
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if not public.mcp_es_revisor() then
    raise exception 'Acceso restringido a revisores.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde
      or p_hasta - p_desde > interval '366 days'
      or p_limite is null or p_limite not between 1 and 25
      or p_pagina is null or p_pagina not between 1 and 1000
      or p_orden is null or p_orden not in ('criticidad', 'recientes', 'antiguos') then
    raise exception 'Período o paginación inválidos.' using errcode = '22023';
  end if;

  with filtrados as materialized (
    select id, creado_en, observado_en, categoria, categoria_nombre, estado, es_demo,
           prioridad, puntaje, confianza, dentro_manglar, tiene_foto
    from mcp_privado.reportes(p_desde, least(p_hasta, now())) r
    where (p_categoria is null or r.categoria = p_categoria)
      and (p_prioridad is null or r.prioridad = p_prioridad)
      and (p_estado is null or r.estado::text = p_estado)
      and (p_incluir_demo is true or not r.es_demo)
  ), pagina as (
    select f.* from filtrados f
    order by case when p_orden = 'criticidad' then puntaje end desc nulls last,
             case when p_orden = 'antiguos' then creado_en end asc, creado_en desc, id
    limit p_limite offset (p_pagina - 1) * p_limite
  )
  select jsonb_build_object(
    'total', (select count(*) from filtrados), 'pagina', p_pagina, 'tamano_pagina', p_limite,
    'reportes', coalesce((select jsonb_agg(to_jsonb(p)
      order by case when p_orden = 'criticidad' then puntaje end desc nulls last,
               case when p_orden = 'antiguos' then creado_en end asc, creado_en desc, id) from pagina p), '[]')
  ) into resultado;
  return resultado;
end;
$$;

create function public.mcp_detalle_reporte(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if not public.mcp_es_revisor() then
    raise exception 'Acceso restringido a revisores.' using errcode = '42501';
  end if;
  select to_jsonb(r) || to_jsonb(t) || jsonb_build_object('historial', (
    select coalesce(jsonb_agg(to_jsonb(h) - 'id' order by h.creado_en, h.id), '[]')
    from (
      select id, estado_anterior, estado_nuevo, creado_en
      from public.reportes_historial where reporte_id = r.id
      order by creado_en desc, id desc limit 20
    ) h
  )) into resultado
  from mcp_privado.reportes(null, null, p_id) r
  cross join lateral mcp_privado.hitos(r.id, r.creado_en, r.estado, r.revisado_en) t;
  return resultado;
end;
$$;

create function public.mcp_informe_reportes(
  p_desde timestamptz, p_hasta timestamptz, p_categoria text, p_prioridad text, p_incluir_demo boolean
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  resultado jsonb;
begin
  if not public.mcp_es_revisor() then
    raise exception 'Acceso restringido a revisores.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta <= p_desde or p_hasta - p_desde > interval '366 days' then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;

  with cohorte as materialized (
    select r.id, r.creado_en, r.categoria, r.estado, r.es_demo, r.prioridad, r.puntaje,
           t.primera_respuesta, t.primera_validacion, t.primera_decision
    from mcp_privado.reportes(p_desde, least(p_hasta, now())) r
    cross join lateral mcp_privado.hitos(r.id, r.creado_en, r.estado, r.revisado_en) t
    where (p_categoria is null or r.categoria = p_categoria)
      and (p_prioridad is null or r.prioridad = p_prioridad)
      and (p_incluir_demo is true or not r.es_demo)
  ), tiempos as (
    select v.hito, extract(epoch from v.duracion) / 3600 as horas
    from cohorte r
    cross join lateral (values
      ('primera_respuesta', r.primera_respuesta - r.creado_en),
      ('primera_validacion', r.primera_validacion - r.creado_en),
      ('primera_decision', r.primera_decision - r.creado_en),
      ('pendientes', case when r.estado in ('recibido', 'en_revision') then now() - r.creado_en end)
    ) v(hito, duracion)
  ), metricas as (
    select hito, count(horas) as casos, round(avg(horas), 2) as promedio_h,
      round((percentile_cont(0.5) within group (order by horas::double precision))::numeric, 2) as mediana_h,
      round((percentile_cont(0.9) within group (order by horas::double precision))::numeric, 2) as p90_h
    from tiempos group by hito
  ), pendientes as (
    select id, categoria, estado, prioridad, puntaje, creado_en,
           round(extract(epoch from now() - creado_en) / 3600, 2) as antiguedad_h
    from cohorte where estado in ('recibido', 'en_revision')
    order by puntaje desc nulls last, creado_en, id limit 10
  )
  select jsonb_build_object(
    'corte', now(), 'total', count(*), 'reportes_demo', count(*) filter (where es_demo),
    'pendientes', count(*) filter (where estado in ('recibido', 'en_revision')),
    'sin_primera_respuesta', count(*) filter (where primera_respuesta is null),
    'por_estado', coalesce((select jsonb_object_agg(clave, n) from
      (select estado::text clave, count(*) n from cohorte group by estado) grupos), '{}'),
    'por_prioridad', coalesce((select jsonb_object_agg(clave, n) from
      (select coalesce(prioridad, 'sin_prioridad') clave, count(*) n from cohorte group by 1) grupos), '{}'),
    'por_categoria', coalesce((select jsonb_object_agg(clave, n) from
      (select categoria clave, count(*) n from cohorte group by categoria) grupos), '{}'),
    'tiempos_horas', coalesce((select jsonb_object_agg(m.hito, to_jsonb(m) - 'hito') from metricas m), '{}'),
    'pendientes_prioritarios', coalesce((select jsonb_agg(to_jsonb(p)
      order by puntaje desc nulls last, creado_en, id) from pendientes p), '[]')
  ) into resultado from cohorte;
  return resultado;
end;
$$;

revoke execute on function public.mcp_es_revisor(), public.mcp_detalle_reporte(uuid),
  public.mcp_consultar_reportes(timestamptz, timestamptz, text, text, boolean, text, text, integer, integer),
  public.mcp_informe_reportes(timestamptz, timestamptz, text, text, boolean) from public, anon, authenticated;
grant execute on function public.mcp_es_revisor(), public.mcp_detalle_reporte(uuid),
  public.mcp_consultar_reportes(timestamptz, timestamptz, text, text, boolean, text, text, integer, integer),
  public.mcp_informe_reportes(timestamptz, timestamptz, text, text, boolean) to manglar_mcp;

notify pgrst, 'reload schema';
