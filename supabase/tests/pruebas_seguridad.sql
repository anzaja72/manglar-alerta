-- =============================================================================
-- Pruebas de seguridad de Manglar Alerta. Se corren A MANO tras aplicar la
-- migracion y la semilla (SQL Editor de Supabase o psql, como rol postgres).
-- Cada bloque es una transaccion que termina en ROLLBACK: no deja datos.
-- Los bloques DO emiten NOTICE con "OK ..." o "FALLO ..."; cualquier FALLO es un
-- defecto. Las consultas sueltas traen el resultado esperado en comentarios.
-- Codigo de prueba valido: ABCDEFGH23 (sin 0, 1, I, L, O, U).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. anon no puede leer ni escribir reportes/revisores directamente
-- ---------------------------------------------------------------------------
begin;
set local role anon;
do $$
declare t text;
begin
  foreach t in array array['select count(*) from public.reportes',
                           'select count(*) from public.revisores',
                           'delete from public.reportes',
                           'update public.reportes set estado = ''validado''',
                           'insert into public.reportes (id) values (gen_random_uuid())'] loop
    begin
      execute t;
      raise notice 'FALLO anon pudo ejecutar: %', t;
    exception when insufficient_privilege then
      raise notice 'OK anon rechazado (permission denied): %', t;
    end;
  end loop;
end $$;
-- Esperado: cinco lineas "OK anon rechazado".
-- anon SI puede leer la capa de referencia:
select count(*) > 0 as anon_lee_capa_manglar from public.capa_manglar;  -- Esperado: true (con la semilla cargada)
rollback;

-- ---------------------------------------------------------------------------
-- 2. crear_reporte rechaza entradas invalidas
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
set local role authenticated;
do $$
declare
  v_id  uuid := gen_random_uuid();
  v_dev uuid := gen_random_uuid();
  caso  record;
begin
  for caso in
    select * from (values
      ('lon fuera del bbox',      'ABCDEFGH23', -76.00::float8, 10.96::float8, null::text),
      ('lat fuera del bbox',      'ABCDEFGH23', -74.80::float8,  9.50::float8, null),
      ('codigo con O/0/I/1',      'ABCDEFGH0O', -74.80::float8, 10.96::float8, null),
      ('codigo muy corto',        'ABC23',      -74.80::float8, 10.96::float8, null),
      ('codigo en minuscula',     'abcdefgh23', -74.80::float8, 10.96::float8, null),
      ('foto_path con otra ruta', 'ABCDEFGH23', -74.80::float8, 10.96::float8, 'otra/' || gen_random_uuid() || '.jpg'),
      ('foto_path de otro id',    'ABCDEFGH23', -74.80::float8, 10.96::float8, 'pendientes/' || gen_random_uuid() || '.jpg'),
      ('foto_path con extension', 'ABCDEFGH23', -74.80::float8, 10.96::float8, 'pendientes/' || v_id || '.png')
    ) as t(nombre, codigo, lon, lat, foto)
  loop
    begin
      perform public.crear_reporte(v_id, caso.codigo, 'contaminacion', 'nota', caso.lon, caso.lat, 12, 'gps', caso.foto, v_dev, now(), null, null);
      raise notice 'FALLO se acepto: %', caso.nombre;
    exception when sqlstate '22023' then
      raise notice 'OK rechazado (%): %', caso.nombre, sqlerrm;
    end;
  end loop;

  -- nota de 501 caracteres
  begin
    perform public.crear_reporte(v_id, 'ABCDEFGH23', 'contaminacion', repeat('x', 501), -74.80, 10.96, 12, 'gps', null, v_dev, now(), null, null);
    raise notice 'FALLO se acepto una nota de 501 caracteres';
  exception when sqlstate '22023' then
    raise notice 'OK rechazada nota de 501 caracteres';
  end;

  -- precision fuera de rango
  begin
    perform public.crear_reporte(v_id, 'ABCDEFGH23', 'contaminacion', 'n', -74.80, 10.96, 100001, 'gps', null, v_dev, now(), null, null);
    raise notice 'FALLO se acepto precision_m = 100001';
  exception when sqlstate '22023' then
    raise notice 'OK rechazada precision_m fuera de rango';
  end;
end $$;
-- Esperado: 10 lineas "OK rechazado/rechazada", ninguna "FALLO".
rollback;

-- ---------------------------------------------------------------------------
-- 3. Reporte valido, idempotencia, otro dispositivo, nota recortada
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
set local role authenticated;
do $$
declare
  v_id  uuid := gen_random_uuid();
  v_dev uuid := gen_random_uuid();
  r1 jsonb; r2 jsonb;
begin
  r1 := public.crear_reporte(v_id, 'ABCDEFGH23', 'construccion', '   hay relleno   ', -74.80, 10.96, 15, 'gps',
                             'pendientes/' || v_id || '.jpg', v_dev, now() - interval '5 minutes', repeat('a', 64), 'cole-1');
  r2 := public.crear_reporte(v_id, 'ABCDEFGH23', 'construccion', '   hay relleno   ', -74.80, 10.96, 15, 'gps',
                             'pendientes/' || v_id || '.jpg', v_dev, now() - interval '5 minutes', repeat('a', 64), 'cole-1');
  raise notice 'Primer envio: %', r1;
  raise notice 'Reenvio:      %', r2;
  if r1 = r2 and r1->>'estado' = 'recibido' then
    raise notice 'OK reenvio idempotente (mismo resultado, sin error)';
  else
    raise notice 'FALLO el reenvio no fue idempotente';
  end if;

  begin
    perform public.crear_reporte(v_id, 'ABCDEFGH23', 'construccion', 'x', -74.80, 10.96, 15, 'gps', null, gen_random_uuid(), now(), null, null);
    raise notice 'FALLO otro dispositivo pudo reutilizar el id';
  exception when sqlstate '23505' then
    raise notice 'OK otro dispositivo con el mismo id es rechazado';
  end;
end $$;
-- Esperado: r1 = r2 con claves id, estado, dentro_manglar, distancia_borde_m;
-- dentro_manglar es true/false (nunca null) y distancia_borde_m es numero o null.
rollback;

-- Verificacion de datos guardados (rol postgres): nota recortada y solo el hash.
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
select public.crear_reporte('11111111-1111-4111-8111-111111111111', 'ABCDEFGH23', 'contaminacion', '   hola   ',
                            -74.80, 10.96, 10, 'manual', null, '22222222-2222-4222-8222-222222222222', now(), null, null);
select nota,                                  -- Esperado: 'hola'
       codigo_hash = encode(extensions.digest('ABCDEFGH23', 'sha256'), 'hex') as guarda_hash,  -- Esperado: true
       codigo_hash <> 'ABCDEFGH23' as no_guarda_codigo,                                         -- Esperado: true
       estado, sector                                                                          -- Esperado: recibido, atlantico
  from public.reportes where id = '11111111-1111-4111-8111-111111111111';
rollback;

-- ---------------------------------------------------------------------------
-- 4. Limites de envio: 10 por dispositivo en 10 min (con observadores distintos)
-- ---------------------------------------------------------------------------
begin;
do $$
declare
  v_dev uuid := gen_random_uuid();
  v_id  uuid;
  v_obs uuid;
  i int;
begin
  for i in 1..11 loop
    v_id  := gen_random_uuid();
    v_obs := gen_random_uuid();
    insert into auth.users (id) values (v_obs);                  -- rol postgres
    perform set_config('request.jwt.claims', json_build_object('sub', v_obs, 'role', 'authenticated')::text, true);
    perform public.registrar_observador(true);
    begin
      perform public.crear_reporte(v_id, translate(upper(substr(md5(v_id::text), 1, 10)), '01', '23'),
                                   'otro', null, -74.80, 10.96, null, 'manual', null, v_dev, now(), null, null);
      if i = 11 then raise notice 'FALLO el reporte 11 fue aceptado'; end if;
    exception when sqlstate '54000' then
      if i = 11 and sqlerrm like '%este dispositivo%' then raise notice 'OK el reporte 11 del mismo dispositivo fue rechazado: %', sqlerrm;
      else raise notice 'FALLO rechazado antes de tiempo o por otro limite (reporte %): %', i, sqlerrm; end if;
    end;
  end loop;
end $$;
-- Esperado: una sola linea "OK el reporte 11 ...". (El limite global de 120/min se prueba igual con 121 dispositivos.)
rollback;

-- ---------------------------------------------------------------------------
-- 5. consultar_reporte no expone campos internos
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
select public.crear_reporte('33333333-3333-4333-8333-333333333333', 'ABCDEFGH23', 'taponamiento', 'secreto',
                            -74.80, 10.96, 10, 'gps', null, '44444444-4444-4444-8444-444444444444', now(), null, 'GRUPO-1');
set local role anon;
select public.consultar_reporte('ABCDEFGH23') as respuesta;
-- Esperado: JSON con EXACTAMENTE las claves categoria, categoria_nombre, estado, creado_en, revisado_en, decision_nota, historial.
select array(select jsonb_object_keys(public.consultar_reporte('ABCDEFGH23')) order by 1) as claves;
-- Esperado: {categoria,categoria_nombre,creado_en,decision_nota,estado,historial,revisado_en}
select public.consultar_reporte('ZZZZZZZZ99') is null as inexistente_devuelve_null;  -- Esperado: true
do $$
begin
  perform public.consultar_reporte('hola');
  raise notice 'FALLO se acepto un codigo mal formado';
exception when sqlstate '22023' then
  raise notice 'OK codigo mal formado rechazado';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- 6. GeoJSON publico: solo validados, sin nota/foto/dispositivo/hash
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
select public.crear_reporte('55555555-5555-4555-8555-555555555555', 'ABCDEFGH23', 'contaminacion', 'NOTA-PRIVADA',
                            -74.80, 10.96, 10, 'gps', 'pendientes/55555555-5555-4555-8555-555555555555.jpg',
                            '66666666-6666-4666-8666-666666666666', now(), repeat('b', 64), 'GRUPO-1');
select public.crear_reporte('77777777-7777-4777-8777-777777777777', 'BCDEFGH234', 'otro', 'NOTA-PRIVADA-2',
                            -74.81, 10.97, 10, 'gps', null, '66666666-6666-4666-8666-666666666666', now(), null, null);
-- Se valida el primero directamente (rol postgres) para la prueba:
update public.reportes set estado = 'validado', revisado_en = now()
 where id = '55555555-5555-4555-8555-555555555555';
set local role anon;
select jsonb_array_length(public.observaciones_validadas_geojson()::jsonb -> 'features') as n_features;  -- Esperado: 1 (el pendiente no aparece)
select public.observaciones_validadas_geojson()::jsonb -> 'features' -> 0 as feature;
-- Esperado: Feature Point [-74.8, 10.96] con propiedades id, categoria, categoria_nombre, fecha, estado, prioridad, confianza, dentro_manglar, distancia_borde_m.
select public.observaciones_validadas_geojson()::text ~* '(nota|foto|dispositivo|codigo|hash|NOTA-PRIVADA|pendientes/)' as filtra_datos_privados;  -- Esperado: false
rollback;

-- ---------------------------------------------------------------------------
-- 7. decidir_reporte: falla sin ser revisor; funciona para un revisor
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
select public.crear_reporte('88888888-8888-4888-8888-888888888888', 'ABCDEFGH23', 'contaminacion', null,
                            -74.80, 10.96, 10, 'gps', null, '99999999-9999-4999-8999-999999999999', now(), null, null);
-- Usuarios de prueba (auth.users admite insertar solo el id en Supabase; si tu version exige mas columnas, usa Auth > Add user).
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.revisores (user_id, nombre) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Revisor de prueba');

-- 7a. anon: no tiene EXECUTE
set local role anon;
do $$
begin
  perform public.decidir_reporte('88888888-8888-4888-8888-888888888888', 'validado', 'x');
  raise notice 'FALLO anon pudo decidir';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para decidir_reporte';
end $$;
reset role;

-- 7b. usuario autenticado que NO es revisor
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
select public.es_revisor() as es_revisor_no;                       -- Esperado: false
select count(*) as reportes_visibles_no_revisor from public.reportes;  -- Esperado: 0
do $$
begin
  perform public.decidir_reporte('88888888-8888-4888-8888-888888888888', 'validado', 'x');
  raise notice 'FALLO un no revisor pudo decidir';
exception when insufficient_privilege then
  raise notice 'OK no revisor rechazado: %', sqlerrm;
end $$;
reset role;

-- 7c. revisor
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select public.es_revisor() as es_revisor_si;                       -- Esperado: true
select count(*) >= 1 as revisor_ve_reportes from public.reportes; -- Esperado: true
select count(*) as filas_revisores_visibles from public.revisores; -- Esperado: 1 (solo la propia)
do $$
begin
  perform public.decidir_reporte('88888888-8888-4888-8888-888888888888', 'recibido', 'x');
  raise notice 'FALLO se permitio el estado recibido';
exception when sqlstate '22023' then
  raise notice 'OK estado recibido no permitido';
end $$;
select public.decidir_reporte('88888888-8888-4888-8888-888888888888', 'validado', 'Relleno confirmado en campo');
-- Esperado: {"id": ..., "estado": "validado", "revisado_en": <ahora>}
do $$
begin
  update public.reportes set estado = 'recibido';  -- UPDATE directo
  raise notice 'FALLO el revisor pudo hacer UPDATE directo';
exception when insufficient_privilege then
  raise notice 'OK UPDATE directo rechazado incluso para revisores';
end $$;
reset role;
select estado, revisado_por, revisado_en is not null as con_fecha
  from public.reportes where id = '88888888-8888-4888-8888-888888888888';
-- Esperado: validado, bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb, true
rollback;

-- ---------------------------------------------------------------------------
-- 8. Storage: subida solo con sesion a pendientes/<uuid>.(jpg|webp); sin lectura ni borrado
-- ---------------------------------------------------------------------------
begin;
set local role anon;
do $$
begin
  insert into storage.objects (bucket_id, name) values ('fotos-reportes', 'pendientes/' || gen_random_uuid() || '.jpg');
  raise notice 'FALLO anon pudo subir una foto';
exception when insufficient_privilege then
  raise notice 'OK anon ya no puede subir fotos (RLS)';
end $$;
reset role;
set local role authenticated;
do $$
begin
  insert into storage.objects (bucket_id, name) values ('fotos-reportes', 'pendientes/' || gen_random_uuid() || '.jpg');
  raise notice 'OK authenticated puede subir una ruta valida';
exception when others then
  raise notice 'FALLO subida valida rechazada: %', sqlerrm;
end $$;
do $$
begin
  insert into storage.objects (bucket_id, name) values ('fotos-reportes', 'otra-carpeta/x.jpg');
  raise notice 'FALLO authenticated subio una ruta invalida';
exception when insufficient_privilege then
  raise notice 'OK ruta invalida rechazada por RLS';
end $$;
do $$
begin
  insert into storage.objects (bucket_id, name) values ('otro-bucket', 'pendientes/' || gen_random_uuid() || '.jpg');
  raise notice 'FALLO authenticated subio a otro bucket';
exception when others then
  raise notice 'OK otro bucket rechazado';
end $$;
select count(*) as auth_ve_fotos from storage.objects where bucket_id = 'fotos-reportes';  -- Esperado: 0 (no es revisor)
delete from storage.objects where bucket_id = 'fotos-reportes';                             -- Esperado: DELETE 0 (sin politica)
rollback;

-- Configuracion del bucket (rol postgres). Esperado: public=false, 5242880, {image/jpeg,image/webp}
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'fotos-reportes';

-- ---------------------------------------------------------------------------
-- 9. Auditoria de privilegios (rol postgres)
-- ---------------------------------------------------------------------------
-- Esperado: filas vacias en ambas consultas.
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name in ('reportes', 'revisores') and grantee = 'anon';
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name in ('reportes', 'revisores') and grantee = 'authenticated'
   and privilege_type <> 'SELECT';
-- Esperado: anon ejecuta consultar_reporte, observaciones_validadas_geojson y resumen_grupo (true) y NO ejecuta crear_reporte (desde la migracion de observadores), es_revisor, decidir_reporte, reportes_panel ni historial_reporte (false).
select has_function_privilege('anon', 'public.crear_reporte(uuid,text,text,text,double precision,double precision,numeric,public.origen_ubicacion,text,uuid,timestamptz,text,text)', 'execute') as anon_crear,
       has_function_privilege('anon', 'public.consultar_reporte(text)', 'execute') as anon_consultar,
       has_function_privilege('anon', 'public.observaciones_validadas_geojson()', 'execute') as anon_geojson,
       has_function_privilege('anon', 'public.es_revisor()', 'execute') as anon_es_revisor,
       has_function_privilege('anon', 'public.decidir_reporte(uuid,public.estado_reporte,text)', 'execute') as anon_decidir,
       has_function_privilege('anon', 'public.reportes_panel(timestamptz)', 'execute') as anon_panel,
       has_function_privilege('anon', 'public.historial_reporte(uuid)', 'execute') as anon_historial,
       has_function_privilege('anon', 'public.resumen_grupo(text)', 'execute') as anon_resumen_grupo;
-- RLS activo en todas las tablas. Esperado: true en las 9 filas.
select relname, relrowsecurity from pg_class
 where oid in ('public.reportes'::regclass, 'public.revisores'::regclass, 'public.capa_manglar'::regclass,
                'public.categorias'::regclass, 'public.zonas_biodiversidad'::regclass, 'public.reportes_historial'::regclass,
                'public.zonas_conservacion'::regclass, 'public.criticidad_criterios'::regclass, 'public.criticidad_umbrales'::regclass);

-- =============================================================================
-- MIGRACION V2
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 10. crear_reporte v2: categoria, observado_en, grupo y huella invalidos
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
update public.categorias set activa = false where codigo = 'otro';  -- rol postgres
set local role authenticated;
do $$
declare
  v_id  uuid := gen_random_uuid();
  v_dev uuid := gen_random_uuid();
  caso  record;
begin
  for caso in
    select * from (values
      ('categoria inexistente',     'inexistente', now(),                          null::text,        null::text),
      ('categoria antigua (enum)',  'corte_relleno', now(),                        null,              null),
      ('categoria inactiva',        'otro',        now(),                          null,              null),
      ('observado_en +10 min',      'contaminacion',      now() + interval '10 minutes',  null,              null),
      ('observado_en hace 31 dias', 'contaminacion',      now() - interval '31 days',     null,              null),
      ('observado_en nulo',         'contaminacion',      null,                           null,              null),
      ('grupo con espacios',        'contaminacion',      now(),                          null,              'AB CD'),
      ('grupo muy corto',           'contaminacion',      now(),                          null,              'AB'),
      ('grupo muy largo',           'contaminacion',      now(),                          null,              repeat('A', 21)),
      ('grupo con simbolos',        'contaminacion',      now(),                          null,              'COLE_1!'),
      ('sha256 corto',              'contaminacion',      now(),                          repeat('a', 63),   null),
      ('sha256 no hexadecimal',     'contaminacion',      now(),                          repeat('g', 64),   null)
    ) as t(nombre, cat, obs, sha, grupo)
  loop
    begin
      perform public.crear_reporte(v_id, 'ABCDEFGH23', caso.cat, 'n', -74.80, 10.96, 12, 'gps', null, v_dev,
                                   caso.obs, caso.sha, caso.grupo);
      raise notice 'FALLO se acepto: %', caso.nombre;
    exception when sqlstate '22023' then
      raise notice 'OK rechazado (%): %', caso.nombre, sqlerrm;
    end;
  end loop;
end $$;
-- Esperado: 12 lineas "OK rechazado", ninguna "FALLO".
rollback;

-- ---------------------------------------------------------------------------
-- 11. crear_reporte v2: normalizacion, prioridad, confianza e historial inicial
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
set local role authenticated;
select public.crear_reporte('12121212-1212-4121-8121-121212121212', 'ABCDEFGH23', 'tala', 'n', -74.80, 10.96, 12, 'gps',
                            'pendientes/12121212-1212-4121-8121-121212121212.jpg',
                            '13131313-1313-4313-8313-131313131313', now() - interval '10 minutes',
                            repeat('A', 64), '  cole-1 ') as respuesta;
-- Esperado: claves id, estado, dentro_manglar, distancia_borde_m, prioridad, confianza.
--   prioridad media: tala fuera del manglar = 30 (severidad) + 15 (inmediatez) = 45 puntos; dentro del manglar sumaria 20 (conservacion 0,8 x 25) = 65 = alta.
--   confianza: 30 + 20 (foto+huella) + 15 (precision) + 10 (gps) + 10 (reciente) = 85 (+10 si esta a <= 500 m del manglar).
reset role;
select grupo_codigo,       -- Esperado: COLE-1 (upper + btrim)
       foto_sha256 ~ '^[0-9a-f]{64}$' as sha_en_minuscula,   -- Esperado: true
       prioridad in ('alta', 'media', 'baja') as prioridad_valida,  -- Esperado: true
       confianza between 0 and 100 as confianza_valida,             -- Esperado: true
       jsonb_array_length(prioridad_razones) >= 1 as con_razones_prio,   -- Esperado: true
       jsonb_array_length(confianza_razones) >= 1 as con_razones_conf    -- Esperado: true
  from public.reportes where id = '12121212-1212-4121-8121-121212121212';
select estado_anterior is null as sin_anterior, estado_nuevo, actor is null as sin_actor
  from public.reportes_historial where reporte_id = '12121212-1212-4121-8121-121212121212';
-- Esperado: una fila: true, recibido, true.
-- Corroboracion: otro dispositivo a <= 300 m en 48 h sube confianza (+15) y la prioridad (+1).
set local role authenticated;
select (public.crear_reporte('14141414-1414-4141-8141-141414141414', 'BCDEFGH234', 'tala', 'n', -74.8001, 10.9601, 12, 'gps',
                             null, '15151515-1515-4515-8515-151515151515', now(), null, null)) ->> 'confianza' as confianza_corroborada;
-- Esperado: 30 + 15 + 10 + 10 + 15 = 80 (+10 si esta a <= 500 m del manglar).
reset role;
select prioridad_razones ? '1 reporte de otro celular en 48 h' as razon_corroboracion
  from public.reportes where id = '14141414-1414-4141-8141-141414141414';  -- Esperado: true
-- Idempotencia: el reenvio devuelve tambien prioridad y confianza iguales.
set local role authenticated;
select public.crear_reporte('14141414-1414-4141-8141-141414141414', 'BCDEFGH234', 'tala', 'n', -74.8001, 10.9601, 12, 'gps',
                            null, '15151515-1515-4515-8515-151515151515', now() - interval '40 days', null, null) ->> 'prioridad' as reenvio_prioridad;
-- Esperado: igual a la prioridad original (el reenvio no revalida el reloj ni recalcula).
reset role;
select count(*) as filas_historial from public.reportes_historial
 where reporte_id = '14141414-1414-4141-8141-141414141414';  -- Esperado: 1 (el reenvio no duplica)
rollback;

-- ---------------------------------------------------------------------------
-- 12. reportes_panel e historial_reporte: negados a anon y a no revisores
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
select public.crear_reporte('16161616-1616-4161-8161-161616161616', 'ABCDEFGH23', 'contaminacion', 'privada',
                            -74.80, 10.96, 10, 'gps', null, '17171717-1717-4717-8717-171717171717', now(), null, null);
insert into auth.users (id) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.revisores (user_id, nombre) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Revisor de prueba');

-- 12a. anon: sin EXECUTE
set local role anon;
do $$
begin
  perform public.reportes_panel(null);
  raise notice 'FALLO anon pudo llamar reportes_panel';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para reportes_panel';
end $$;
do $$
begin
  perform public.historial_reporte('16161616-1616-4161-8161-161616161616');
  raise notice 'FALLO anon pudo llamar historial_reporte';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para historial_reporte';
end $$;
reset role;

-- 12b. autenticado que NO es revisor: 42501 desde la funcion
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}', true);
do $$
begin
  perform public.reportes_panel();
  raise notice 'FALLO un no revisor pudo ver el panel';
exception when sqlstate '42501' then
  raise notice 'OK no revisor rechazado en reportes_panel: %', sqlerrm;
end $$;
do $$
begin
  perform public.historial_reporte('16161616-1616-4161-8161-161616161616');
  raise notice 'FALLO un no revisor pudo ver el historial';
exception when sqlstate '42501' then
  raise notice 'OK no revisor rechazado en historial_reporte: %', sqlerrm;
end $$;
select count(*) as historial_visible_no_revisor from public.reportes_historial;  -- Esperado: 0 (RLS)
reset role;

-- 12c. revisor: ve el panel (con p_desde nulo y por defecto) y el historial; decidir escribe historial
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select count(*) as filas_panel_null from public.reportes_panel(null);   -- Esperado: 1
select count(*) as filas_panel_defecto from public.reportes_panel();    -- Esperado: 1
select array(select jsonb_object_keys(p) order by 1) as claves_panel from (select p from public.reportes_panel() p limit 1) x;
-- Esperado: 31 claves (las 28 anteriores + es_demo + observador_alias, observador_reportes, observador_validados; ver seccion 16): accion_sugerida, categoria, categoria_nombre, criticidad_desglose, criticidad_puntaje, zona_conservacion, confianza, confianza_razones, corroboraciones, creado_en,
--   decision_nota, distancia_borde_m, dentro_manglar, especies_zona, estado, foto_path, foto_sha256, grupo_codigo,
--   id, lat, lon, nota, observado_en, origen_ubicacion, precision_m, prioridad, prioridad_razones, revisado_en.
select public.decidir_reporte('16161616-1616-4161-8161-161616161616', 'validado', 'Confirmado');
select estado_anterior, estado_nuevo, nota, actor_email is null as email_nulo_en_prueba
  from (select (e ->> 'estado_anterior') as estado_anterior, (e ->> 'estado_nuevo') as estado_nuevo,
               (e ->> 'nota') as nota, (e ->> 'actor_email') as actor_email
          from public.historial_reporte('16161616-1616-4161-8161-161616161616') e) h;
-- Esperado: dos filas en orden cronologico: (null, recibido, null) y (recibido, validado, Confirmado).
do $$
begin
  insert into public.reportes_historial (reporte_id, estado_nuevo) values ('16161616-1616-4161-8161-161616161616', 'validado');
  raise notice 'FALLO el revisor pudo insertar en reportes_historial';
exception when insufficient_privilege then
  raise notice 'OK INSERT directo en reportes_historial rechazado';
end $$;
reset role;
rollback;

-- ---------------------------------------------------------------------------
-- 13. consultar_reporte con historial, resumen_grupo y GeoJSON sin campos sensibles
-- ---------------------------------------------------------------------------
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
select public.crear_reporte('18181818-1818-4181-8181-181818181818', 'ABCDEFGH23', 'incendio', 'NOTA-PRIVADA',
                            -74.80, 10.96, 10, 'gps', 'pendientes/18181818-1818-4181-8181-181818181818.jpg',
                            '19191919-1919-4919-8919-191919191919', now(), repeat('c', 64), 'colegio-7');
insert into auth.users (id) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.revisores (user_id, nombre) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Revisor de prueba');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select public.decidir_reporte('18181818-1818-4181-8181-181818181818', 'validado', 'NOTA-INTERNA');
reset role;
set local role anon;
select public.consultar_reporte('ABCDEFGH23') as seguimiento;
-- Esperado: historial con dos entradas {estado, fecha}: recibido y validado; sin actor ni notas internas.
select public.consultar_reporte('ABCDEFGH23')::text ~* '(actor|email|NOTA-PRIVADA|dispositivo|hash|grupo|sha256)' as filtra_consulta;  -- Esperado: false
select public.resumen_grupo(' colegio-7 ') as resumen;
-- Esperado: {"grupo": "COLEGIO-7", "reportes": 1, "validados": 1, "ultimo": <fecha>}
select array(select jsonb_object_keys(public.resumen_grupo('colegio-7')) order by 1) as claves_resumen;  -- Esperado: {grupo,reportes,ultimo,validados}
select public.resumen_grupo('NOEXISTE')->>'reportes' as grupo_vacio;  -- Esperado: 0
do $$
begin
  perform public.resumen_grupo('a');
  raise notice 'FALLO se acepto un grupo mal formado';
exception when sqlstate '22023' then
  raise notice 'OK grupo mal formado rechazado';
end $$;
select array(select jsonb_object_keys(public.observaciones_validadas_geojson()::jsonb -> 'features' -> 0 -> 'properties') order by 1) as claves_geojson;
-- Esperado: {categoria,categoria_nombre,confianza,criticidad_puntaje,dentro_manglar,distancia_borde_m,estado,fecha,id,prioridad,zona_accion}
select public.observaciones_validadas_geojson()::text ~* '(nota|foto|dispositivo|codigo|hash|grupo|sha256|colegio|NOTA-PRIVADA|NOTA-INTERNA|pendientes/)' as geojson_filtra;  -- Esperado: false
rollback;

-- ---------------------------------------------------------------------------
-- 14. categorias y zonas_biodiversidad: lectura publica, escritura negada
-- ---------------------------------------------------------------------------
begin;
set local role anon;
select count(*) as categorias_visibles from public.categorias;  -- Esperado: 9
select count(*) >= 0 as anon_lee_zonas from public.zonas_biodiversidad;  -- Esperado: true
do $$
declare t text;
begin
  foreach t in array array['update public.categorias set severidad = 1',
                           'delete from public.categorias',
                           'insert into public.categorias (codigo, nombre, severidad) values (''x'', ''x'', 1)',
                           'delete from public.zonas_biodiversidad',
                           'select count(*) from public.reportes_historial'] loop
    begin
      execute t;
      raise notice 'FALLO anon pudo ejecutar: %', t;
    exception when insufficient_privilege then
      raise notice 'OK anon rechazado (permission denied): %', t;
    end;
  end loop;
end $$;
-- Esperado: cinco lineas "OK anon rechazado".
reset role;
set local role authenticated;
do $$
begin
  update public.categorias set severidad = 1;
  raise notice 'FALLO authenticated pudo modificar categorias';
exception when insufficient_privilege then
  raise notice 'OK authenticated no modifica categorias';
end $$;
rollback;

-- Auditoria v2 (rol postgres). Esperado: filas vacias.
select grantee, table_name, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name in ('categorias', 'zonas_biodiversidad', 'reportes_historial', 'zonas_conservacion', 'criticidad_criterios', 'criticidad_umbrales')
   and grantee in ('anon', 'authenticated') and privilege_type <> 'SELECT';
-- Nadie (anon ni authenticated) ejecuta las funciones internas ni calcular_criticidad. Esperado: seis false.
select has_function_privilege(r, f, 'execute') as puede, r, f
  from (values ('anon'), ('authenticated')) roles(r)
  cross join (values ('public.interno_corroboraciones(extensions.geometry,timestamptz,uuid,uuid)'),
                     ('public.interno_especies_zona(extensions.geometry)'),
                     ('public.calcular_criticidad(text,extensions.geometry,timestamptz,uuid,uuid)')) fns(f);

-- ---------------------------------------------------------------------------
-- 15. Modelo de criticidad: parametros, permisos y calculo explicable
-- ---------------------------------------------------------------------------
begin;
-- Parametros (rol postgres). Esperado: pesos suman 1; umbrales 65 y 40.
select sum(peso) as suma_pesos, count(*) as criterios from public.criticidad_criterios;   -- Esperado: 1.00, 5
select alta, media, (select count(*) from public.criticidad_umbrales) as filas from public.criticidad_umbrales;  -- Esperado: 65, 40, 1
-- La CRA ajusta un umbral y el modelo lo respeta; una segunda fila y umbrales incoherentes se rechazan.
do $$
begin
  insert into public.criticidad_umbrales (id, alta, media) values (false, 70, 30);
  raise notice 'FALLO se acepto una segunda fila de umbrales';
exception when check_violation then
  raise notice 'OK segunda fila de umbrales rechazada';
end $$;
do $$
begin
  update public.criticidad_umbrales set alta = 30, media = 50;
  raise notice 'FALLO se acepto media >= alta';
exception when check_violation then
  raise notice 'OK umbrales incoherentes rechazados';
end $$;

-- anon no lee parametros ni ejecuta el modelo; authenticated lee parametros pero no ejecuta el modelo
set local role anon;
do $$
declare t text;
begin
  foreach t in array array['select * from public.criticidad_criterios',
                           'select * from public.criticidad_umbrales',
                           'select public.calcular_criticidad(''tala'', extensions.st_makepoint(-74.8, 10.96), now(), gen_random_uuid(), null)'] loop
    begin
      execute t;
      raise notice 'FALLO anon pudo ejecutar: %', t;
    exception when insufficient_privilege then
      raise notice 'OK anon rechazado: %', left(t, 60);
    end;
  end loop;
end $$;
select count(*) as anon_lee_zonas_conservacion from public.zonas_conservacion;  -- Esperado: 0 (vacia, pero legible)
reset role;
set local role authenticated;
select count(*) as auth_lee_criterios from public.criticidad_criterios;  -- Esperado: 5
do $$
begin
  perform public.calcular_criticidad('tala', extensions.st_setsrid(extensions.st_makepoint(-74.8, 10.96), 4326), now(), gen_random_uuid(), null);
  raise notice 'FALLO authenticated pudo ejecutar calcular_criticidad';
exception when insufficient_privilege then
  raise notice 'OK authenticated sin permiso para calcular_criticidad';
end $$;
do $$
begin
  update public.criticidad_criterios set peso = 1;
  raise notice 'FALLO authenticated pudo editar pesos';
exception when insufficient_privilege then
  raise notice 'OK authenticated no edita pesos';
end $$;
reset role;

-- Calculo (rol postgres), punto fuera de toda capa y sin vecinos: tala observada ahora
select k ->> 'puntaje' as puntaje, k ->> 'nivel' as nivel, jsonb_array_length(k -> 'desglose') as criterios,
       k -> 'zona_conservacion' as zona
  from (select public.calcular_criticidad('tala', extensions.st_setsrid(extensions.st_makepoint(-74.80, 10.96), 4326), now(), gen_random_uuid(), null) k) x;
-- Esperado: 45, media, 5, {"fuente": null, "accion": null, "prioridad": null}  (severidad 30 + inmediatez 15)
select e ->> 'criterio' as criterio, e ->> 'valor' as valor, e ->> 'aporte' as aporte, e ->> 'explicacion' as explicacion
  from jsonb_array_elements((public.calcular_criticidad('tala', extensions.st_setsrid(extensions.st_makepoint(-74.80, 10.96), 4326), now() - interval '2 days', gen_random_uuid(), null)) -> 'desglose') e;
-- Esperado: severidad 1.00/30.0, conservacion 0.00/0.0, biodiversidad 0.00/0.0, recurrencia 0.00/0.0, inmediatez 0.20/3.0 (puntaje 33 = baja)

-- Zona de conservacion cargada: el punto dentro de una zona alta sube conservacion a 1 (25 puntos)
insert into public.zonas_conservacion (prioridad, accion, fuente, geom)
values ('alta', 'Preservación', 'CRA prueba', extensions.st_multi(extensions.st_makeenvelope(-74.81, 10.95, -74.79, 10.97, 4326)));
select k ->> 'puntaje' as puntaje, k ->> 'nivel' as nivel, k -> 'zona_conservacion' as zona,
       (k -> 'desglose' -> 1 ->> 'explicacion') as explicacion
  from (select public.calcular_criticidad('tala', extensions.st_setsrid(extensions.st_makepoint(-74.80, 10.96), 4326), now(), gen_random_uuid(), null) k) x;
-- Esperado: 70, alta, {"fuente": "CRA prueba", "accion": "Preservación", "prioridad": "alta"}, "Zona de preservación · prioridad alta"

-- Un umbral editado cambia el nivel sin tocar codigo
update public.criticidad_umbrales set alta = 90, media = 80;
select public.calcular_criticidad('tala', extensions.st_setsrid(extensions.st_makepoint(-74.80, 10.96), 4326), now(), gen_random_uuid(), null) ->> 'nivel' as nivel_con_umbrales_altos;  -- Esperado: baja
rollback;

-- Panel: recalcula en vivo, ordena por puntaje y sugiere la accion segun criticidad x confianza
begin;
-- Fixture: observador de prueba con sesion (los reportes ahora exigen sesion y registro).
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as observador_listo;
insert into auth.users (id) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.revisores (user_id) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.zonas_conservacion (prioridad, accion, fuente, geom)
values ('alta', 'Preservación', 'CRA prueba', extensions.st_multi(extensions.st_makeenvelope(-74.81, 10.95, -74.79, 10.97, 4326)));
-- Dentro de la zona: tala con foto, GPS preciso y hace 10 min => alta con confianza alta
select public.crear_reporte('21212121-2121-4212-8212-212121212121', 'ABCDEFGH23', 'tala', null, -74.80, 10.96, 10, 'gps',
                            'pendientes/21212121-2121-4212-8212-212121212121.jpg', gen_random_uuid(),
                            now() - interval '10 minutes', repeat('d', 64), null) as dentro_zona;
-- Fuera de la zona: caza, manual, sin foto, hace 3 dias => baja, confianza baja
select public.crear_reporte('22222222-aaaa-4222-8222-222222222222', 'BCDEFGH234', 'caza', null, -74.70, 10.70, null, 'manual', null,
                            gen_random_uuid(), now() - interval '3 days', null, null) as fuera_zona;
-- Esperado: el primero con prioridad alta; el segundo con prioridad baja.
update public.reportes set criticidad_puntaje = criticidad_puntaje where false;  -- (sin efecto; solo deja claro que el panel NO usa lo guardado)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select p ->> 'categoria' as categoria, p ->> 'prioridad' as prioridad, p ->> 'criticidad_puntaje' as puntaje,
       p ->> 'accion_sugerida' as accion, p -> 'zona_conservacion' ->> 'accion' as zona_accion,
       jsonb_array_length(p -> 'criticidad_desglose') as criterios
  from public.reportes_panel() p;
-- Esperado: primero tala (alta, accion operativo_inmediato si confianza >= 60, zona Preservación, 5 criterios),
--           despues caza (baja, registrar_y_monitorear, zona null). Orden por puntaje descendente.
select (select sum((e ->> 'aporte')::numeric) from jsonb_array_elements(p -> 'criticidad_desglose') e)::int = (p ->> 'criticidad_puntaje')::int
       as desglose_suma_puntaje   -- Esperado: true en ambas filas (+-1 por redondeo de cada aporte)
  from public.reportes_panel() p;
reset role;
select prioridad, criticidad_puntaje is not null as con_puntaje, zona_accion, jsonb_array_length(prioridad_razones) > 0 as con_razones
  from public.reportes order by creado_en;
-- Esperado: lo guardado al crear: alta/true/Preservación/true y baja/true/null/true.
rollback;

-- =============================================================================
-- MIGRACION OBSERVADORES (inicio de sesion con seudonimo)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 16a. anon ya no puede reportar; authenticated sin registro tampoco
-- ---------------------------------------------------------------------------
begin;
insert into auth.users (id) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd');
set local role anon;
do $$
begin
  perform public.crear_reporte(gen_random_uuid(), 'ABCDEFGH23', 'otro', null, -74.80, 10.96, 10, 'gps', null,
                               gen_random_uuid(), now(), null, null);
  raise notice 'FALLO anon pudo crear un reporte';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para crear_reporte';
end $$;
do $$
begin
  perform public.registrar_observador(true);
  raise notice 'FALLO anon pudo registrarse como observador';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para registrar_observador';
end $$;
do $$
begin
  perform public.mi_perfil();
  raise notice 'FALLO anon pudo llamar mi_perfil';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para mi_perfil';
end $$;
do $$
begin
  perform public.mis_reportes();
  raise notice 'FALLO anon pudo llamar mis_reportes';
exception when insufficient_privilege then
  raise notice 'OK anon sin permiso para mis_reportes';
end $$;
reset role;

-- authenticated con sesion pero SIN fila en observadores
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}', true);
do $$
begin
  perform public.crear_reporte(gen_random_uuid(), 'ABCDEFGH23', 'otro', null, -74.80, 10.96, 10, 'gps', null,
                               gen_random_uuid(), now(), null, null);
  raise notice 'FALLO un usuario sin registro pudo reportar';
exception when sqlstate '42501' then
  raise notice 'OK sin registro de observador: %', sqlerrm;
end $$;
select public.mi_perfil() is null as sin_registro_perfil_null;  -- Esperado: true
-- authenticated sin sub en el token (auth.uid() nulo)
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
do $$
begin
  perform public.crear_reporte(gen_random_uuid(), 'ABCDEFGH23', 'otro', null, -74.80, 10.96, 10, 'gps', null,
                               gen_random_uuid(), now(), null, null);
  raise notice 'FALLO se creo un reporte sin auth.uid()';
exception when sqlstate '42501' then
  raise notice 'OK sin auth.uid() rechazado';
end $$;
do $$
begin
  perform public.registrar_observador(true);
  raise notice 'FALLO registrar_observador sin auth.uid()';
exception when sqlstate '42501' then
  raise notice 'OK registrar_observador sin sesion rechazado';
end $$;
reset role;
rollback;

-- ---------------------------------------------------------------------------
-- 16b. registrar_observador: exige p_acepto, alias con formato, idempotente, RLS propia
-- ---------------------------------------------------------------------------
begin;
insert into auth.users (id) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), ('ffffffff-ffff-4fff-8fff-ffffffffffff');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
do $$
begin
  perform public.registrar_observador(false);
  raise notice 'FALLO se registro sin aceptar el tratamiento de datos';
exception when sqlstate '22023' then
  raise notice 'OK p_acepto = false rechazado: %', sqlerrm;
end $$;
do $$
begin
  perform public.registrar_observador(null);
  raise notice 'FALLO se registro con p_acepto nulo';
exception when sqlstate '22023' then
  raise notice 'OK p_acepto nulo rechazado';
end $$;
select count(*) as filas_tras_rechazo from public.observadores;  -- Esperado: 0
do $$
declare r1 jsonb; r2 jsonb;
begin
  r1 := public.registrar_observador(true);
  r2 := public.registrar_observador(true);
  if r1 ->> 'alias' ~ '^Observador [A-HJ-NP-Z2-9]{5}$' then raise notice 'OK alias con formato: %', r1 ->> 'alias';
  else raise notice 'FALLO alias con formato invalido: %', r1 ->> 'alias'; end if;
  if r1 = r2 then raise notice 'OK registrar_observador idempotente (mismo alias)';
  else raise notice 'FALLO registrar_observador no es idempotente'; end if;
  if (select array(select jsonb_object_keys(r1) order by 1)) = array['alias', 'creado_en', 'reportes', 'validados']
     and (r1 ->> 'reportes') = '0' and (r1 ->> 'validados') = '0' then raise notice 'OK claves y conteos de registrar_observador';
  else raise notice 'FALLO claves/conteos de registrar_observador: %', r1; end if;
  if public.mi_perfil() = r1 then raise notice 'OK mi_perfil devuelve lo mismo';
  else raise notice 'FALLO mi_perfil difiere'; end if;
end $$;
-- Un segundo usuario recibe otro alias; cada uno solo ve su propia fila (RLS)
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
select public.registrar_observador(true) ->> 'alias' ~ '^Observador ' as segundo_registro;  -- Esperado: true
select count(*) as filas_visibles from public.observadores;  -- Esperado: 1 (solo la propia)
select user_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff' as es_la_propia from public.observadores;  -- Esperado: true
do $$
declare t text;
begin
  foreach t in array array['insert into public.observadores (user_id, alias, acepto_datos_en) values (gen_random_uuid(), ''Observador AAAAA'', now())',
                           'update public.observadores set alias = ''Observador BBBBB''',
                           'delete from public.observadores'] loop
    begin
      execute t;
      raise notice 'FALLO authenticated pudo ejecutar: %', left(t, 50);
    exception when insufficient_privilege then
      raise notice 'OK escritura directa rechazada: %', left(t, 50);
    end;
  end loop;
end $$;
reset role;
select acepto_datos_en is not null as con_fecha_aceptacion from public.observadores limit 1;  -- Esperado: true
-- Formato del alias forzado por constraint (rol postgres)
do $$
begin
  insert into public.observadores (user_id, alias, acepto_datos_en)
  values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'Observador 0OI1X', now());
  raise notice 'FALLO se acepto un alias con formato invalido';
exception when check_violation or unique_violation then
  raise notice 'OK alias invalido rechazado por constraint';
end $$;
rollback;

-- ---------------------------------------------------------------------------
-- 16c. Con registro se puede reportar: observador_id, confianza, limite por observador
-- ---------------------------------------------------------------------------
begin;
insert into auth.users (id) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), ('ffffffff-ffff-4fff-8fff-ffffffffffff');
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
select public.registrar_observador(true) ->> 'alias' as alias_e;
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
select public.registrar_observador(true) ->> 'alias' as alias_f;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  v_id uuid := gen_random_uuid(); v_dev uuid := gen_random_uuid(); r1 jsonb; r2 jsonb;
begin
  r1 := public.crear_reporte(v_id, 'ABCDEFGH23', 'tala', 'n', -74.80, 10.96, 10, 'gps', null, v_dev, now() - interval '10 minutes', null, null);
  r2 := public.crear_reporte(v_id, 'ABCDEFGH23', 'tala', 'n', -74.80, 10.96, 10, 'gps', null, v_dev, now() - interval '10 minutes', null, null);
  if r1 = r2 then raise notice 'OK reenvio idempotente con sesion'; else raise notice 'FALLO reenvio no idempotente'; end if;
  -- otro observador no puede reutilizar el id, ni siquiera con el mismo dispositivo y codigo
  perform set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
  begin
    perform public.crear_reporte(v_id, 'ABCDEFGH23', 'tala', 'n', -74.80, 10.96, 10, 'gps', null, v_dev, now() - interval '10 minutes', null, null);
    raise notice 'FALLO otro observador reutilizo el id';
  exception when sqlstate '23505' then
    raise notice 'OK otro observador con el mismo id es rechazado';
  end;
end $$;
reset role;
-- observador_id guardado y razones de confianza (rol postgres)
select observador_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee' as guarda_observador,           -- Esperado: true
       confianza_razones ? 'Observador con cuenta verificada (+5)' as razon_cuenta_verificada, -- Esperado: true
       not (confianza_razones ? 'Observador con al menos un reporte validado (+10)') as sin_validado_previo  -- Esperado: true
  from public.reportes;
-- Confianza: 30 + 15 (precision) + 10 (gps) + 10 (reciente) + 5 (cuenta) = 70 (+10 si esta a <= 500 m del manglar)
-- Con un reporte validado previo del observador suma +10
update public.reportes set estado = 'validado', revisado_en = now();
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select public.crear_reporte('a1000000-0000-4000-8000-000000000001', 'BCDEFGH234', 'tala', 'n', -74.80, 10.96, 10, 'gps', null, gen_random_uuid(),
                            now() - interval '10 minutes', null, null) ->> 'confianza' as confianza_con_validado;
-- Esperado: la anterior + 10 (el validado ya es de este OBSERVADOR; el dispositivo nuevo no cuenta)
reset role;
select confianza_razones ? 'Observador con al menos un reporte validado (+10)' as razon_validado
  from public.reportes where id = 'a1000000-0000-4000-8000-000000000001';  -- Esperado: true
-- Un validado de OTRO observador con el MISMO dispositivo ya no suma
select set_config('prueba.dispositivo', (select dispositivo_id::text from public.reportes order by creado_en limit 1), true);
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
set local role authenticated;
select public.crear_reporte('a2000000-0000-4000-8000-000000000002', 'CDEFGH2345', 'tala', 'n', -74.80, 10.96, 10, 'gps', null,
                            current_setting('prueba.dispositivo')::uuid, now() - interval '10 minutes', null, null) is not null as creado_f;
reset role;
select not (confianza_razones ? 'Observador con al menos un reporte validado (+10)') as sin_validado_ajeno
  from public.reportes where id = 'a2000000-0000-4000-8000-000000000002';  -- Esperado: true
rollback;

begin;
insert into auth.users (id) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
select public.registrar_observador(true) is not null as registrado;
set local role authenticated;
do $$
declare v_id uuid; i int;
begin
  for i in 1..11 loop
    v_id := gen_random_uuid();
    begin
      perform public.crear_reporte(v_id, translate(upper(substr(md5(v_id::text), 1, 10)), '01', '23'),
                                   'otro', null, -74.80, 10.96, null, 'manual', null, gen_random_uuid(), now(), null, null);
      if i = 11 then raise notice 'FALLO el reporte 11 del mismo observador fue aceptado'; end if;
    exception when sqlstate '54000' then
      if i = 11 and sqlerrm like '%esta cuenta%' then raise notice 'OK el reporte 11 del mismo observador fue rechazado: %', sqlerrm;
      else raise notice 'FALLO limite por observador (reporte %): %', i, sqlerrm; end if;
    end;
  end loop;
end $$;
-- Esperado: una sola linea "OK el reporte 11 del mismo observador ...".
rollback;

-- ---------------------------------------------------------------------------
-- 16d. reportes_panel: seudonimo y conteos, NUNCA correo ni user_id; mis_reportes solo lo propio
-- ---------------------------------------------------------------------------
begin;
insert into auth.users (id, email) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'ciudadano.e@ejemplo.test'),
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'ciudadano.f@ejemplo.test'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'revisor@ejemplo.test');
insert into public.revisores (user_id, nombre) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Revisor de prueba');
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
select public.registrar_observador(true);
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
select public.registrar_observador(true);

-- e crea 2 reportes; f crea 1
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select public.crear_reporte('e0000000-0000-4000-8000-000000000001', 'ABCDEFGH23', 'tala', 'nota-e1', -74.80, 10.96, 10, 'gps', null, gen_random_uuid(), now(), null, null) is not null as e1;
select public.crear_reporte('e0000000-0000-4000-8000-000000000002', 'BCDEFGH234', 'caza', 'nota-e2', -74.70, 10.70, null, 'manual', null, gen_random_uuid(), now(), null, null) is not null as e2;
reset role;
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","role":"authenticated"}', true);
set local role authenticated;
select public.crear_reporte('f0000000-0000-4000-8000-000000000001', 'CDEFGH2345', 'incendio', 'nota-f1', -74.75, 10.80, null, 'manual', null, gen_random_uuid(), now(), null, null) is not null as f1;
reset role;
-- Reporte heredado sin observador (como los demo o los antiguos) y uno demo del observador e (no debe contar)
insert into public.reportes (id, categoria, geom, origen_ubicacion, codigo_hash, dispositivo_id, observado_en, es_demo, observador_id)
values ('d0000000-0000-4000-8000-000000000001', 'otro', extensions.st_setsrid(extensions.st_makepoint(-74.8, 10.9), 4326), 'manual', 'hash-demo-1', gen_random_uuid(), now(), true, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'),
       ('d0000000-0000-4000-8000-000000000002', 'otro', extensions.st_setsrid(extensions.st_makepoint(-74.8, 10.9), 4326), 'manual', 'hash-legado-1', gen_random_uuid(), now(), false, null);
update public.reportes set estado = 'validado', revisado_en = now() where id = 'e0000000-0000-4000-8000-000000000001';

-- Panel como revisor
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select array(select jsonb_object_keys(p) order by 1) as claves_panel from (select p from public.reportes_panel() p limit 1) x;
-- Esperado: 31 claves (incluye observador_alias, observador_reportes, observador_validados; ni correo ni user_id ni observador_id).
select p ->> 'observador_alias' ~ '^Observador [A-HJ-NP-Z2-9]{5}$' as alias_con_formato,    -- Esperado: true
       p ->> 'observador_reportes' as reportes_e,                                           -- Esperado: 2 (el demo no cuenta)
       p ->> 'observador_validados' as validados_e                                          -- Esperado: 1
  from public.reportes_panel() p where p ->> 'id' = 'e0000000-0000-4000-8000-000000000001';
select p ->> 'observador_reportes' as reportes_f, p ->> 'observador_validados' as validados_f
  from public.reportes_panel() p where p ->> 'id' = 'f0000000-0000-4000-8000-000000000001';   -- Esperado: 1, 0
select p -> 'observador_alias' = 'null'::jsonb as legado_alias_null,                           -- Esperado: true
       p -> 'observador_reportes' = 'null'::jsonb as legado_conteo_null                        -- Esperado: true
  from public.reportes_panel() p where p ->> 'id' = 'd0000000-0000-4000-8000-000000000002';
do $$
declare v_txt text;
begin
  select string_agg(p::text, ' ') into v_txt from public.reportes_panel() p;
  if v_txt ~* '(ejemplo\.test|@|eeeeeeee-eeee|ffffffff-ffff|"observador_id"|user_id)' then
    raise notice 'FALLO reportes_panel expone correo o user_id';
  else
    raise notice 'OK reportes_panel no expone correo ni user_id';
  end if;
end $$;
reset role;

-- mis_reportes: solo los propios, sin criticidad ni confianza
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee","role":"authenticated"}', true);
set local role authenticated;
select count(*) as mis_reportes_e from public.mis_reportes();   -- Esperado: 3 (2 reales + el demo artificial asignado a este observador en la prueba)
select array(select jsonb_object_keys(m) order by 1) as claves_mis_reportes from (select m from public.mis_reportes() m limit 1) x;
-- Esperado: {categoria,categoria_nombre,creado_en,decision_nota,estado,id,revisado_en}
select (select count(*) from public.mis_reportes() m where m ->> 'id' like 'f0000000%') as reportes_ajenos;  -- Esperado: 0
select bool_and(m::text !~* '(criticidad|prioridad|confianza|dispositivo|observador|lon|lat)') as sin_datos_internos
  from public.mis_reportes() m;  -- Esperado: true
select public.mi_perfil() ->> 'validados' as perfil_validados;  -- Esperado: 1
reset role;
-- Un revisor sin fila de observador ve su lista vacia, y no ve reportes ajenos
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
set local role authenticated;
select count(*) as mis_reportes_revisor from public.mis_reportes();  -- Esperado: 0
reset role;
rollback;

-- ---------------------------------------------------------------------------
-- 16e. Auditoria de privilegios de la migracion de observadores (rol postgres)
-- ---------------------------------------------------------------------------
-- Esperado: anon: false en las cuatro; authenticated: true en las cuatro.
select has_function_privilege('anon', 'public.crear_reporte(uuid,text,text,text,double precision,double precision,numeric,public.origen_ubicacion,text,uuid,timestamptz,text,text)', 'execute') as anon_crear,
       has_function_privilege('anon', 'public.registrar_observador(boolean)', 'execute') as anon_registrar,
       has_function_privilege('anon', 'public.mi_perfil()', 'execute') as anon_perfil,
       has_function_privilege('anon', 'public.mis_reportes()', 'execute') as anon_mis_reportes;
select has_function_privilege('authenticated', 'public.crear_reporte(uuid,text,text,text,double precision,double precision,numeric,public.origen_ubicacion,text,uuid,timestamptz,text,text)', 'execute') as auth_crear,
       has_function_privilege('authenticated', 'public.registrar_observador(boolean)', 'execute') as auth_registrar,
       has_function_privilege('authenticated', 'public.mi_perfil()', 'execute') as auth_perfil,
       has_function_privilege('authenticated', 'public.mis_reportes()', 'execute') as auth_mis_reportes;
-- Esperado: anon sin privilegios sobre observadores; authenticated solo SELECT. Filas vacias.
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'public' and table_name = 'observadores'
   and (grantee = 'anon' or (grantee = 'authenticated' and privilege_type <> 'SELECT'));
select relrowsecurity as rls_observadores from pg_class where oid = 'public.observadores'::regclass;  -- Esperado: true
-- Ninguna funcion publica devuelve el correo de un observador. La unica que lee auth.users es
-- historial_reporte (solo revisores), y solo para el correo del REVISOR que decidio (actor), no del ciudadano.
select p.proname as funcion_que_lee_auth_users
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prosrc ~* 'auth\.users';   -- Esperado: solo historial_reporte
