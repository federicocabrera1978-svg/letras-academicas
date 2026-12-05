-- Verificación SOLO LECTURA después de 20261205100400_d04_informe_participacion.sql. Todas las filas: ok = true.
select 'informe_participacion existe' chequeo, to_regprocedure('public.informe_participacion(uuid,integer)') is not null ok
union all
select 'es SECURITY INVOKER', not prosecdef from pg_proc where oid = to_regprocedure('public.informe_participacion(uuid,integer)')
union all
select 'search_path vacío', proconfig @> array['search_path=""'] from pg_proc where oid = to_regprocedure('public.informe_participacion(uuid,integer)')
union all
select 'anon no la ejecuta', not has_function_privilege('anon', 'public.informe_participacion(uuid,integer)', 'execute')
union all
select 'authenticated la ejecuta', has_function_privilege('authenticated', 'public.informe_participacion(uuid,integer)', 'execute');
