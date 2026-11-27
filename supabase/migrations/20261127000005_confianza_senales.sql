-- Manglar Alerta · la confianza mide la FIABILIDAD DEL DATO, no la cercanía al manglar.
--
-- Corrección: crear_reporte sumaba +10 por «dentro del manglar o a menos de 500 m». Eso penalizaba a los
-- reportes lejanos (p. ej. un caño tapado río arriba que afecta al manglar). La cercanía ya pesa en la
-- CRITICIDAD (criterio «conservación»); aquí se retira de la confianza.
--
-- Además se añaden señales de seguridad calculadas en el servidor, sin cambiar el frontend ni crear_reporte:
-- un disparador BEFORE INSERT ajusta confianza y confianza_razones. Las banderas llevan el prefijo «⚠».
-- Si algo falla dentro del disparador, el reporte se guarda igual con los valores originales.

create or replace function public.ajustar_confianza_reporte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_cerca      constant text := 'Dentro del manglar o a menos de 500 m (+10)';
  v_conf       integer := coalesce(new.confianza, 30);
  v_raz        jsonb   := coalesce(new.confianza_razones, '[]'::jsonb);
  v_validados  integer;
  v_rechazados integer;
  v_prev_geom  extensions.geometry;
  v_prev_obs   timestamptz;
  v_dist       numeric;
  v_horas      numeric;
  v_rafaga     integer;
begin
  begin
    -- 1. La cercanía al manglar NO es una señal de confianza.
    if jsonb_exists(v_raz, c_cerca) then
      v_conf := v_conf - 10;
      v_raz  := v_raz - c_cerca;
    end if;

    -- 2. Historial del celular (también para quien reporta sin cuenta).
    select count(*) filter (where r.estado = 'validado'),
           count(*) filter (where r.estado = 'no_confirmado')
      into v_validados, v_rechazados
      from public.reportes r
     where r.dispositivo_id = new.dispositivo_id and r.id <> new.id;
    if new.observador_id is null and v_validados >= 1 then
      v_conf := v_conf + 10;
      v_raz  := v_raz || to_jsonb('Celular con reportes validados antes (+10)'::text);
    elsif v_rechazados >= 2 and v_validados = 0 then
      v_conf := v_conf - 15;
      v_raz  := v_raz || to_jsonb('⚠ Celular con reportes no confirmados y ninguno validado (−15)'::text);
    end if;

    -- 3. Ubicación incompatible con el reporte más cercano en el tiempo del mismo celular (> 120 km/h).
    select r.geom, r.observado_en
      into v_prev_geom, v_prev_obs
      from public.reportes r
     where r.dispositivo_id = new.dispositivo_id and r.id <> new.id
       and abs(extract(epoch from (new.observado_en - r.observado_en))) <= 6 * 3600
     order by abs(extract(epoch from (new.observado_en - r.observado_en))) asc
     limit 1;
    if v_prev_geom is not null then
      v_dist  := extensions.st_distance(v_prev_geom::extensions.geography, new.geom::extensions.geography);
      v_horas := greatest(abs(extract(epoch from (new.observado_en - v_prev_obs))) / 3600.0, 1.0 / 60);
      if v_dist > 2000 and (v_dist / 1000.0) / v_horas > 120 then
        v_conf := v_conf - 25;
        v_raz  := v_raz || to_jsonb('⚠ Ubicación incompatible con otro reporte del mismo celular (−25)'::text);
      end if;
    end if;

    -- 4. Posible duplicado: misma categoría, mismo celular, a menos de 150 m y 60 min.
    if exists (
      select 1 from public.reportes r
       where r.dispositivo_id = new.dispositivo_id and r.id <> new.id
         and r.categoria = new.categoria
         and abs(extract(epoch from (new.observado_en - r.observado_en))) <= 3600
         and extensions.st_dwithin(r.geom::extensions.geography, new.geom::extensions.geography, 150)
    ) then
      v_conf := v_conf - 10;
      v_raz  := v_raz || to_jsonb('⚠ Posible duplicado de un reporte del mismo celular (−10)'::text);
    end if;

    -- 5. Ráfaga: 5 o más reportes del mismo celular en los últimos 10 minutos.
    select count(*) into v_rafaga
      from public.reportes r
     where r.dispositivo_id = new.dispositivo_id and r.id <> new.id
       and r.creado_en > now() - interval '10 minutes';
    if v_rafaga >= 5 then
      v_conf := v_conf - 10;
      v_raz  := v_raz || to_jsonb('⚠ Ráfaga de reportes desde el mismo celular (−10)'::text);
    end if;

    -- 6. Precisión de GPS poco realista (menos de 1 m suele ser una ubicación simulada).
    if new.precision_m is not null and new.precision_m < 1 then
      v_conf := v_conf - 10;
      v_raz  := v_raz || to_jsonb('⚠ Precisión de GPS poco realista (−10)'::text);
    end if;

    new.confianza         := greatest(0, least(100, v_conf));
    new.confianza_razones := v_raz;
  exception when others then
    return new;  -- el ajuste nunca bloquea un reporte
  end;
  return new;
end;
$$;

revoke execute on function public.ajustar_confianza_reporte() from public, anon, authenticated;

drop trigger if exists reportes_ajustar_confianza on public.reportes;
create trigger reportes_ajustar_confianza
  before insert on public.reportes
  for each row execute function public.ajustar_confianza_reporte();

-- Reportes ya guardados: se retira solo el bono por cercanía.
update public.reportes
   set confianza         = greatest(0, confianza - 10),
       confianza_razones = confianza_razones - 'Dentro del manglar o a menos de 500 m (+10)'
 where jsonb_exists(confianza_razones, 'Dentro del manglar o a menos de 500 m (+10)');
