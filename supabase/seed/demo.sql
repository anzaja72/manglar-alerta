-- Manglar Alerta · 20 reportes de demostración para el pitch.
-- Idempotente: re-ejecutar justo antes de presentar (rol de servicio / SQL editor).
-- Requiere la migración 20261127000002_demo.sql. Todos quedan con es_demo = true, así que
-- nunca salen en datos abiertos ni en el resumen de grupo.
--
-- Cómo se construye cada reporte (sin escribir puntajes a mano):
--   1. Se calcula el punto: «dentro» = punto interior (st_pointonsurface) del polígono INVEMAR más
--      cercano al sector; «fuera» = salida del polígono en un rumbo dado + N metros (geography).
--   2. crear_reporte() lo registra con observado_en = ahora - demora (la demora entre observar y reportar).
--   3. Se desplazan juntos observado_en, creado_en y la entrada «recibido» del historial hacia atrás,
--      conservando la demora, para repartir los casos en los últimos 7 días.
--   4. Se aplican los estados (en revisión / decisión de la CRA) con historial coherente.
--   5. Al final se refresca criticidad_* con calcular_criticidad() (el modelo, no valores a mano).
-- Se procesa del más antiguo al más reciente, así las corroboraciones se ven como en la vida real.

delete from public.reportes where es_demo;   -- el historial cae en cascada
-- (los usuarios demo y sus observadores NO se borran: se reutilizan entre ejecuciones)

-- Observadores de demostración (migración 20261127000003): crear_reporte exige sesión y registro.
-- Usuarios sin contraseña y no utilizables para iniciar sesión (proveedor 'demo', dominio .invalid).
insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('de000000-0000-4000-8000-0000000000fa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'demo-1@manglar-alerta.invalid', now(), '{"provider":"demo","providers":["demo"]}', '{}', now(), now()),
  ('de000000-0000-4000-8000-0000000000fb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'demo-2@manglar-alerta.invalid', now(), '{"provider":"demo","providers":["demo"]}', '{}', now(), now()),
  ('de000000-0000-4000-8000-0000000000fc', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'demo-3@manglar-alerta.invalid', now(), '{"provider":"demo","providers":["demo"]}', '{}', now(), now())
on conflict (id) do nothing;

do $$
declare
  s        record;
  v_ahora  timestamptz := now();
  v_id     uuid;
  v_crea   timestamptz;
  v_poly   extensions.geometry;
  v_ip     extensions.geometry;
  v_pt     extensions.geometry;
  v_ex     extensions.geometry;
  v_ray    extensions.geometry;
  v_far    extensions.geometry;
  v_rad    double precision;
  v_t_rev  timestamptz;
  v_t_dec  timestamptz;
  v_obs    uuid[] := array['de000000-0000-4000-8000-0000000000fa',
                           'de000000-0000-4000-8000-0000000000fb',
                           'de000000-0000-4000-8000-0000000000fc']::uuid[];
  v_u      uuid;
begin
  if (select count(*) from public.capa_manglar) = 0 then
    raise exception 'public.capa_manglar está vacía: carga primero la capa INVEMAR.';
  end if;

  -- Registro idempotente de los 3 observadores demo (identidad fijada como lo hace el JWT).
  foreach v_u in array v_obs loop
    perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
    perform public.registrar_observador(true);
  end loop;

  for s in
    select * from (values
    -- ord, ancla lon, ancla lat, modo, metros, rumbo°, categoría, nota, precisión m, demora min, hace min, estado, rev min, dec min, nota CRA, grupo
    ( 1, -74.8520, 11.0930, 'lit',    0,   0, 'agroquimicos', 'Me pareció ver a alguien fumigando un cultivo cerca del caño de Bocas de Ceniza ayer, no estoy seguro de qué echaban.', 31, 1800, 8640, 'no_confirmado', 480, 2400, 'En la visita no se encontraron evidencias de aplicación de agroquímicos; el reporte llegó con un día de retraso y el sitio estaba limpio.', null),
    ( 2, -75.0800, 10.8800, 'dentro', 0,   0, 'construccion', 'Metieron una retroexcavadora y están rellenando un pedazo de manglar en Tubará para levantar un rancho.', 12, 10, 7560, 'validado', 240, 1560, 'Confirmada obra con relleno sobre el manglar. Se ordenó suspender la actividad y se inició el trámite sancionatorio.', null),
    ( 3, -74.8350, 11.1000, 'fuera',  400, 45, 'otro', 'Parece que el agua cambió de color en el caño por Las Flores, no sé si es algo malo.', 38, 1800, 5880, 'no_confirmado', 360, 1800, 'La observación no pudo verificarse en el sitio y no se identificó un cambio asociado al manglar. Puede volver a reportar con una foto.', 'IED-LAS-FLORES'),
    ( 4, -75.0200, 10.9550, 'dentro', 0,   0, 'tala', 'Cortaron como diez palos de mangle rojo y dejaron los troncos tirados en la orilla de la Ciénaga de Balboa.', 9, 8, 5760, 'validado', 360, 1800, 'Visita técnica de la CRA confirmó la tala de mangle rojo. Se abrió expediente y se coordinó con la Policía Ambiental.', 'COLEGIO-DEMO'),
    ( 5, -74.8600, 11.0350, 'fuera',   90, 270, 'contaminacion', 'Un poco de basura, botellas y plásticos amontonados en la orilla de la Ciénaga de Mallorquín, llevan varios días ahí.', 17, 480, 4620, 'en_revision', 300, null, null, 'COLEGIO-DEMO'),
    ( 6, -75.0800, 10.8800, 'fuera',  800, 180, 'caza', 'Ayer encontré una red de pesca y varias trampas tendidas en la orilla del caño, en Tubará.', 22, 1800, 3480, 'validado', 300, 1320, 'Se verificaron las trampas y redes; fueron retiradas y se hizo sensibilización con los pescadores de la zona.', null),
    ( 7, -75.0500, 10.9850, 'fuera',  450, 90, 'taponamiento', 'Taparon el caño con tierra y bolsas de arena en Santa Verónica; el agua ya no entra a la ciénaga.', 14, 5, 3060, 'validado', 180, 1200, 'Se confirmó el taponamiento del caño con material de relleno. Se programó la limpieza con la comunidad para restablecer el flujo.', null),
    ( 8, -75.2400, 10.7400, 'dentro', 40, 200, 'incendio', 'Quemaron la maleza pegada al manglar del Totumo y el fuego ya chamuscó varios mangles.', 11, 7, 2160, 'validado', 120, 840, 'Verificado en campo: quema de vegetación en el borde del manglar. Se avisó a bomberos y al municipio, y quedó en monitoreo.', 'GUARDIANES-TOTUMO'),
    ( 9, -75.0800, 10.8800, 'fuera',  600, 0, 'incendio', 'Están quemando basura y monte seco en Tubará; el humo se va pa'' el lado del mangle.', 26, 10, 1920, 'validado', 120, 540, 'Quema confirmada con visita al sitio; no hubo daño directo al manglar. Se mantiene monitoreo semanal.', 'GUARDIANES-TOTUMO'),
    (10, -74.9550, 10.9900, 'fuera',   80, 90, 'agroquimicos', 'Ayer echaron veneno con bomba de espalda en el potrero pegado al manglar en Puerto Colombia y el viento lo empujó para el agua.', 19, 1560, 1560, 'recibido', null, null, null, null),
    (11, -74.8350, 11.1000, 'fuera',  300, 270, 'caza', 'Hay trampas con cuerda tendidas en la orilla en Las Flores para coger iguanas y garzas; vi animales amarrados.', 33, 4, 540, 'en_revision', 180, null, null, 'IED-LAS-FLORES'),
    (12, -75.0850, 10.9450, 'fuera',  300, 135, 'otro', 'Ayer vi algo raro en el agua en Puerto Velero, como una mancha que antes no estaba. No sé qué es.', 28, 1800, 420, 'recibido', null, null, null, null),
    (13, -75.0200, 10.9550, 'fuera',  250, 270, 'tala', 'Hace unas horas tumbaron un par de mangles en el borde de la Ciénaga de Balboa, junto al camino de los pescadores.', 8, 360, 360, 'en_revision', 120, null, null, 'COLEGIO-DEMO'),
    (14, -74.8480, 11.0990, 'lit',    0,   0, 'contaminacion', 'Ayer pasé por la playa de Bocas de Ceniza y había mucha basura y plásticos varados que trajo el mar.', 15, 1800, 300, 'recibido', null, null, null, 'IED-LAS-FLORES'),
    (15, -74.9550, 10.9900, 'dentro', 0,   0, 'aguas_servidas', 'Un tubo está botando aguas servidas hacia el mangle desde las casas de la orilla en Puerto Colombia; el agua huele fuerte.', 7, 5, 180, 'en_revision', 90, null, null, null),
    (16, -74.9400, 11.0500, 'fuera',  700, 180, 'construccion', 'Levantaron una cerca y echaron escombros en un lote al lado del manglar, saliendo de Sabanilla.', 24, 20, 120, 'recibido', null, null, null, null),
    (17, -74.9400, 11.0500, 'dentro', 0,   0, 'aguas_servidas', 'Una descarga de aguas sucias de un lavadero cae directo al caño en Sabanilla; el agua se ve grisácea y con espuma.', 13, 5, 50, 'recibido', null, null, null, null),
    (18, -75.2400, 10.7400, 'dentro', 0,   0, 'construccion', 'Están echando relleno y levantando una cerca nueva dentro del manglar del Totumo; llegaron volquetas esta mañana.', 10, 6, 40, 'recibido', null, null, null, 'GUARDIANES-TOTUMO'),
    (19, -74.8600, 11.0350, 'dentro', 50, 90, 'incendio', 'Hay humo saliendo del manglar en Mallorquín y huele a quema; se ve candela entre los palos secos.', 16, 5, 25, 'recibido', null, null, null, null),
    (20, -74.8600, 11.0350, 'dentro', 0,   0, 'tala', 'Están tumbando mangle rojo con machete al lado del caño en Mallorquín; ya hay varios palos en el suelo.', 6, 4, 12, 'recibido', null, null, null, 'COLEGIO-DEMO')
    ) as t(ord, ax, ay, modo, metros, rumbo, cat, nota, prec, demora, hace, estado, rev, dec, nota_cra, grupo)
    order by hace desc
  loop
    -- 1. Punto del reporte ------------------------------------------------------------
    if s.modo = 'lit' then
      v_pt := extensions.st_setsrid(extensions.st_makepoint(s.ax, s.ay), 4326);
    else
      select c.geom into v_poly from public.capa_manglar c
       order by c.geom <-> extensions.st_setsrid(extensions.st_makepoint(s.ax, s.ay), 4326) limit 1;
      v_ip  := extensions.st_pointonsurface(v_poly);
      v_rad := radians(s.rumbo);
      if s.modo = 'dentro' then
        v_pt := v_ip;
        if s.metros > 0 then
          v_pt := extensions.st_project(v_ip::extensions.geography, s.metros, v_rad)::extensions.geometry;
          if not extensions.st_intersects(v_poly, v_pt) then v_pt := v_ip; end if;
        end if;
      else
        -- sale del polígono por el rumbo indicado y se aleja `metros` m (medidos con geography)
        v_far := extensions.st_project(v_ip::extensions.geography, 5000, v_rad)::extensions.geometry;
        v_ray := extensions.st_makeline(v_ip, v_far);
        select d.geom into v_ex
          from extensions.st_dump(extensions.st_intersection(extensions.st_boundary(v_poly), v_ray)) d
         order by extensions.st_distance(d.geom, v_ip) desc limit 1;
        if v_ex is null then raise exception 'No se pudo salir del polígono (reporte %)', s.ord; end if;
        v_pt := extensions.st_project(v_ex::extensions.geography, s.metros, v_rad)::extensions.geometry;
      end if;
    end if;
    v_pt := extensions.st_setsrid(v_pt, 4326);

    -- 2. Creación por el flujo real (recién creado, observado hace `demora` minutos) ------------
    v_id := gen_random_uuid();
    -- Los 20 reportes se reparten entre los 3 observadores demo (ord mod 3).
    perform set_config('request.jwt.claims',
                       json_build_object('sub', v_obs[(s.ord % 3) + 1], 'role', 'authenticated')::text, true);
    perform public.crear_reporte(
      v_id,
      'DEMX' || repeat(substr('ABCDEFGHJKLMNPQRSTUV', s.ord, 1), 5) || ((s.ord % 8) + 2)::text,
      s.cat, '[DEMO] ' || s.nota,
      extensions.st_x(v_pt), extensions.st_y(v_pt), s.prec, 'gps', null,
      ('de000000-0000-4000-8000-0000000000' || lpad(s.ord::text, 2, '0'))::uuid,
      v_ahora - make_interval(mins => s.demora), null, s.grupo);

    update public.reportes set es_demo = true where id = v_id;

    -- 3. Desplazamiento en bloque (observación, recepción e historial «recibido») -------------
    v_crea := v_ahora - make_interval(mins => s.hace);
    update public.reportes
       set observado_en = v_crea - make_interval(mins => s.demora),
           creado_en    = v_crea
     where id = v_id;
    update public.reportes_historial set creado_en = v_crea
     where reporte_id = v_id and estado_nuevo = 'recibido';

    -- 4. Estados e historial coherente ----------------------------------------------------------
    if s.estado <> 'recibido' then
      v_t_rev := v_crea + make_interval(mins => s.rev);
      update public.reportes set estado = 'en_revision' where id = v_id;
      insert into public.reportes_historial (reporte_id, estado_anterior, estado_nuevo, nota, actor, creado_en)
      values (v_id, 'recibido', 'en_revision', 'Asignado al equipo técnico para verificación.', null, v_t_rev);

      if s.estado in ('validado', 'no_confirmado') then
        v_t_dec := v_crea + make_interval(mins => s.dec);
        update public.reportes
           set estado = s.estado::public.estado_reporte, decision_nota = s.nota_cra, revisado_en = v_t_dec
         where id = v_id;
        insert into public.reportes_historial (reporte_id, estado_anterior, estado_nuevo, nota, actor, creado_en)
        values (v_id, 'en_revision', s.estado::public.estado_reporte, s.nota_cra, null, v_t_dec);
      end if;
    end if;
  end loop;

  -- 5. Refresca criticidad con el modelo (referencia = recepción, ya desplazada) ---------------------
  update public.reportes r
     set criticidad_puntaje  = (k.v ->> 'puntaje')::smallint,
         prioridad           = k.v ->> 'nivel',
         criticidad_desglose = k.v -> 'desglose',
         zona_prioridad      = k.v -> 'zona_conservacion' ->> 'prioridad',
         zona_accion         = k.v -> 'zona_conservacion' ->> 'accion',
         prioridad_razones   = (select coalesce(jsonb_agg(d.e -> 'explicacion' order by (d.e ->> 'aporte')::numeric desc, d.n), '[]'::jsonb)
                                  from jsonb_array_elements(k.v -> 'desglose') with ordinality as d(e, n)
                                 where (d.e ->> 'aporte')::numeric > 0)
    from (select x.id, public.calcular_criticidad(x.categoria, x.geom, x.observado_en, x.dispositivo_id, x.id) as v
            from public.reportes x where x.es_demo) k
   where r.id = k.id;
end $$;

select categoria, estado, prioridad, criticidad_puntaje, confianza, dentro_manglar,
       round(distancia_borde_m) d, grupo_codigo, observado_en
  from public.reportes where es_demo order by criticidad_puntaje desc;
