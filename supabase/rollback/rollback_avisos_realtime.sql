-- ROLLBACK de 20261205100300_d03_avisos_realtime.sql. Borra las marcas de lectura (los contadores
-- desaparecen; el frontend nuevo los oculta si la función no existe). Correr en UNA transacción. Idempotente.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['foros', 'foro_mensajes', 'debates', 'debate_argumentos', 'comentarios'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
end $$;
drop function if exists public.mis_novedades(), public.marcar_visto(text);
drop table if exists public.lecturas;
