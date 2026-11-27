-- Ejecutar tras aplicar las migraciones. Todas las filas de prueba se revierten.
begin;

insert into auth.users (id) values
  ('00000000-0000-4000-8000-000000000001'), ('00000000-0000-4000-8000-000000000002');
insert into public.revisores (user_id) values ('00000000-0000-4000-8000-000000000001');
insert into mcp_privado.clientes (client_id, recurso) values
  ('00000000-0000-4000-8000-000000000003', 'https://pruebas.example/functions/v1/mcp-panel');

insert into public.reportes (id, creado_en, observado_en, categoria, estado, es_demo, revisado_en,
  geom, origen_ubicacion, codigo_hash, dispositivo_id, nota)
select id::uuid, now() - interval '24 hours', now() - interval '24 hours', 'contaminacion',
  estado::public.estado_reporte, demo, now() - interval '13 hours',
  extensions.st_setsrid(extensions.st_makepoint(-74.85, 10.98), 4326), 'gps', id, gen_random_uuid(), 'nota privada'
from (values
  ('00000000-0000-4000-8000-000000000011', 'validado', false),
  ('00000000-0000-4000-8000-000000000012', 'recibido', false),
  ('00000000-0000-4000-8000-000000000013', 'en_revision', true),
  ('00000000-0000-4000-8000-000000000014', 'no_confirmado', false)
) f(id, estado, demo);

insert into public.reportes_historial (reporte_id, estado_nuevo, creado_en, nota) values
  ('00000000-0000-4000-8000-000000000011', 'recibido', now() - interval '24 hours', null),
  ('00000000-0000-4000-8000-000000000011', 'en_revision', now() - interval '22 hours', 'nota interna'),
  ('00000000-0000-4000-8000-000000000011', 'validado', now() - interval '18 hours', null),
  ('00000000-0000-4000-8000-000000000011', 'validado', now() - interval '13 hours', null);

set local role supabase_auth_admin;
do $$
declare
  token jsonb := public.mcp_token_hook('{"claims":{"role":"authenticated","client_id":"00000000-0000-4000-8000-000000000003"}}');
  nativo jsonb := public.mcp_token_hook('{"claims":{"role":"authenticated","aud":"authenticated"}}');
begin
  assert token #>> '{claims,role}' = 'manglar_mcp';
  assert token #>> '{claims,aud}' = 'https://pruebas.example/functions/v1/mcp-panel';
  assert nativo = '{"claims":{"role":"authenticated","aud":"authenticated"}}'::jsonb;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}', true) is not null;
do $$ begin
  assert public.es_revisor(), 'El revisor conserva su sesión normal';
  assert public.mcp_cliente_autorizado('00000000-0000-4000-8000-000000000003');
  assert not has_function_privilege(current_user, 'public.mcp_detalle_reporte(uuid)', 'EXECUTE');
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","client_id":"00000000-0000-4000-8000-000000000003"}', true) is not null;
do $$ begin
  assert not public.es_revisor(), 'OAuth sin rol dedicado no debe heredar permisos de revisor';
end $$;
reset role;

set local role manglar_mcp;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","aud":"https://pruebas.example/functions/v1/mcp-panel","role":"manglar_mcp","scope":"openid","client_id":"00000000-0000-4000-8000-000000000003"}', true) is not null;
do $$
declare
  informe jsonb := public.mcp_informe_reportes(now() - interval '25 hours', now(), null, null, false);
  detalle jsonb := public.mcp_detalle_reporte('00000000-0000-4000-8000-000000000011');
  busqueda jsonb := public.mcp_consultar_reportes(now() - interval '25 hours', now(), 'contaminacion', null,
    false, 'recibido', 'criticidad', 10, 1);
begin
  assert public.mcp_es_revisor();
  assert not has_table_privilege(current_user, 'public.reportes', 'SELECT');
  assert not has_function_privilege(current_user, 'public.decidir_reporte(uuid,public.estado_reporte,text)', 'EXECUTE');
  assert not has_function_privilege(current_user, 'public.historial_reporte(uuid)', 'EXECUTE');
  assert (informe ->> 'total')::int = 3 and (informe ->> 'pendientes')::int = 1;
  assert (informe ->> 'sin_primera_respuesta')::int = 1;
  assert (informe #>> '{tiempos_horas,primera_respuesta,promedio_h}')::numeric = 6.5;
  assert (informe #>> '{tiempos_horas,primera_validacion,mediana_h}')::numeric = 6;
  assert (informe #>> '{tiempos_horas,primera_decision,p90_h}')::numeric = 10.5;
  assert (busqueda ->> 'total')::int = 1;
  assert detalle ->> 'estado' = 'validado' and jsonb_array_length(detalle -> 'historial') = 4;
  assert not detalle ? 'nota' and not detalle ? 'foto_path' and not detalle #> '{historial,1}' ? 'nota';
  assert public.mcp_detalle_reporte('00000000-0000-4000-8000-000000000099') is null;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002","aud":"https://pruebas.example/functions/v1/mcp-panel","role":"manglar_mcp","scope":"openid","client_id":"00000000-0000-4000-8000-000000000003"}', true) is not null;
do $$ begin
  assert not public.mcp_es_revisor();
  begin
    perform public.mcp_detalle_reporte('00000000-0000-4000-8000-000000000011');
    raise exception 'Se dio acceso a un usuario no revisor';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
