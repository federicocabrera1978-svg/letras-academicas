-- d03 · Avisos de novedades + Realtime (diciembre 2026)
--   * public.lecturas: cuándo vio cada uno por última vez cada sección (solo filas propias).
--   * public.mis_novedades(): contadores para el menú, SECURITY INVOKER (cuenta solo lo que RLS deja ver):
--       mis_textos = devoluciones de otros en mis textos; foros = foros e hilos nuevos de otros en mis cursos;
--       debates = debates nuevos de otros en mis cursos.
--   * public.marcar_visto(seccion): pone la marca en now().
--   * Publicación supabase_realtime: foros, foro_mensajes, debates, debate_argumentos y comentarios, para que
--     el foro/debate abierto se actualice solo. Realtime (postgres_changes) evalúa RLS por suscriptor en
--     INSERT/UPDATE; en DELETE solo viaja la clave primaria (replica identity por defecto).
-- Idempotente. Rollback: supabase/rollback/rollback_avisos_realtime.sql

create table if not exists public.lecturas (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  seccion  text not null,
  visto_en timestamptz not null default now(),
  primary key (user_id, seccion),
  constraint lecturas_seccion check (seccion in ('mis-textos', 'foros', 'debates'))
);
alter table public.lecturas enable row level security;
revoke all on public.lecturas from public, anon, authenticated;
grant select on public.lecturas to authenticated;
grant all on public.lecturas to service_role;
drop policy if exists lecturas_propias on public.lecturas;
create policy lecturas_propias on public.lecturas for select to authenticated using (user_id = (select auth.uid()));

-- Escribir la marca: SECURITY DEFINER mínima (siempre la fila propia, siempre now()).
create or replace function public.marcar_visto(p_seccion text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sin sesión' using errcode = '42501'; end if;
  if p_seccion not in ('mis-textos', 'foros', 'debates') then raise exception 'Sección inválida'; end if;
  insert into public.lecturas (user_id, seccion, visto_en) values (auth.uid(), p_seccion, now())
  on conflict (user_id, seccion) do update set visto_en = excluded.visto_en;
end $$;

create or replace function public.mis_novedades() returns json
language sql stable security invoker set search_path = '' as $$
  with v as (
    select s.seccion, coalesce(l.visto_en, now() - interval '14 days') desde
      from unnest(array['mis-textos', 'foros', 'debates']) s(seccion)
      left join public.lecturas l on l.user_id = auth.uid() and l.seccion = s.seccion
  )
  select json_build_object(
    'mis_textos', (select count(*) from public.comentarios c join public.textos t on t.id = c.texto_id
                    where t.author_id = auth.uid() and c.author_id is distinct from auth.uid()
                      and c.created_at > (select desde from v where seccion = 'mis-textos')),
    'foros',      (select count(*) from public.foros f
                    where f.creado_por is distinct from auth.uid() and f.created_at > (select desde from v where seccion = 'foros'))
                + (select count(*) from public.foro_mensajes m
                    where m.parent_id is null and m.author_id is distinct from auth.uid()
                      and m.created_at > (select desde from v where seccion = 'foros')),
    'debates',    (select count(*) from public.debates d
                    where d.creado_por is distinct from auth.uid() and d.created_at > (select desde from v where seccion = 'debates')
                      and (private.es_miembro_curso(d.curso_id) or private.es_admin()))
  );
$$;

revoke all on function public.marcar_visto(text), public.mis_novedades() from public, anon;
grant execute on function public.marcar_visto(text), public.mis_novedades() to authenticated, service_role;

-- Realtime: agregar tablas a la publicación (si existe; en local no hay Supabase Realtime)
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'No existe la publicación supabase_realtime: se omite (entorno local)';
    return;
  end if;
  foreach t in array array['foros', 'foro_mensajes', 'debates', 'debate_argumentos', 'comentarios'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
