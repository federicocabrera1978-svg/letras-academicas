-- Verificación SOLO LECTURA después de 20261205100300_d03_avisos_realtime.sql. Todas las filas: ok = true.
select 'lecturas con RLS' chequeo, (select relrowsecurity from pg_class where oid = 'public.lecturas'::regclass) ok
union all
select 'lecturas: authenticated solo SELECT', has_table_privilege('authenticated', 'public.lecturas', 'select')
  and not has_table_privilege('authenticated', 'public.lecturas', 'insert') and not has_table_privilege('authenticated', 'public.lecturas', 'update')
union all
select 'anon sin acceso', not has_table_privilege('anon', 'public.lecturas', 'select')
  and not has_function_privilege('anon', 'public.mis_novedades()', 'execute') and not has_function_privilege('anon', 'public.marcar_visto(text)', 'execute')
union all
select 'mis_novedades es SECURITY INVOKER', (select not prosecdef from pg_proc where oid = 'public.mis_novedades()'::regprocedure)
union all
select 'marcar_visto con search_path vacío', (select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.marcar_visto(text)'::regprocedure)
union all
select '5 tablas en supabase_realtime', (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
   and tablename in ('foros', 'foro_mensajes', 'debates', 'debate_argumentos', 'comentarios')) = 5
union all
select 'las 5 tablas siguen con RLS', (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
   and relname in ('foros', 'foro_mensajes', 'debates', 'debate_argumentos', 'comentarios')) = 5;
