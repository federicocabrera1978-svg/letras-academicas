-- d04 · Informe de participación por curso (diciembre 2026)
--   public.informe_participacion(curso, meses): una fila por mes y por alumno del curso con
--   textos publicados en el curso, devoluciones escritas en textos del curso, intervenciones en
--   foros/debates del curso y entregas tarde. Meses en hora de Argentina; últimos 1..24 meses (6 por defecto).
--   Solo docente del curso o admin (si no, error 42501). SECURITY INVOKER: además, todo pasa por RLS.
--   Sin tablas nuevas. Idempotente. Rollback: supabase/rollback/rollback_informe_participacion.sql

create or replace function public.informe_participacion(p_curso uuid, p_meses int default 6)
returns table (mes date, user_id uuid, nombre text, textos int, comentarios int, intervenciones int, tarde int)
language plpgsql stable security invoker set search_path = '' as $$
declare
  n int := least(greatest(coalesce(p_meses, 6), 1), 24);
  desde date := (date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires') - make_interval(months => n - 1))::date;
begin
  if auth.uid() is null or not private.es_docente_curso(p_curso) then
    raise exception 'Solo docentes del curso o admin' using errcode = '42501';
  end if;
  return query
  with meses as (
    select generate_series(desde, (date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires'))::date, interval '1 month')::date m
  ), alumnos as (
    select mc.user_id, coalesce(nullif(p.name, ''), p.username, 'Sin nombre') nombre
      from public.miembros_curso mc left join public.perfiles p on p.id = mc.user_id
     where mc.curso_id = p_curso and mc.rol = 'alumno'
  ), t as (
    select x.author_id u, date_trunc('month', coalesce(x.created_at, x.date) at time zone 'America/Argentina/Buenos_Aires')::date m,
           count(*) n, count(*) filter (where x.entregada_tarde) tarde
      from public.textos x
     where x.curso_id = p_curso and coalesce(x.created_at, x.date) >= desde::timestamp at time zone 'America/Argentina/Buenos_Aires'
     group by 1, 2
  ), c as (
    select c.author_id u, date_trunc('month', c.created_at at time zone 'America/Argentina/Buenos_Aires')::date m, count(*) n
      from public.comentarios c join public.textos x on x.id = c.texto_id
     where x.curso_id = p_curso and c.created_at >= desde::timestamp at time zone 'America/Argentina/Buenos_Aires'
     group by 1, 2
  ), i as (
    select u, m, count(*) n from (
      select fm.author_id u, date_trunc('month', fm.created_at at time zone 'America/Argentina/Buenos_Aires')::date m
        from public.foro_mensajes fm join public.foros f on f.id = fm.foro_id
       where f.curso_id = p_curso and fm.created_at >= desde::timestamp at time zone 'America/Argentina/Buenos_Aires'
      union all
      select da.author_id, date_trunc('month', da.created_at at time zone 'America/Argentina/Buenos_Aires')::date
        from public.debate_argumentos da join public.debates d on d.id = da.debate_id
       where d.curso_id = p_curso and da.created_at >= desde::timestamp at time zone 'America/Argentina/Buenos_Aires'
    ) z group by 1, 2
  )
  select me.m, a.user_id, a.nombre,
         coalesce(t.n, 0)::int, coalesce(c.n, 0)::int, coalesce(i.n, 0)::int, coalesce(t.tarde, 0)::int
    from meses me cross join alumnos a
    left join t on t.u = a.user_id and t.m = me.m
    left join c on c.u = a.user_id and c.m = me.m
    left join i on i.u = a.user_id and i.m = me.m
   order by me.m, a.nombre, a.user_id;
end $$;

revoke all on function public.informe_participacion(uuid, int) from public, anon;
grant execute on function public.informe_participacion(uuid, int) to authenticated, service_role;
