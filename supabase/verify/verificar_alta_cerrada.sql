-- Verificación SOLO LECTURA después de aplicar 20261205100100_d01_alta_cerrada.sql. Todas las filas: ok = true.
select 'no queda el código GENERAL' chequeo, not exists (select 1 from public.cursos where codigo_invitacion = 'GENERAL') ok
union all
select 'todos los códigos con formato', not exists (select 1 from public.cursos where codigo_invitacion !~ '^[A-Z0-9]{6,12}$')
union all
select 'authenticated no lee la columna del código', not has_column_privilege('authenticated', 'public.cursos', 'codigo_invitacion', 'select')
union all
select 'authenticated no actualiza el código', not has_column_privilege('authenticated', 'public.cursos', 'codigo_invitacion', 'update')
union all
select 'authenticated sí lee nombre del curso', has_column_privilege('authenticated', 'public.cursos', 'nombre', 'select')
union all
select 'solicitudes_ingreso con RLS', (select relrowsecurity from pg_class where oid = 'public.solicitudes_ingreso'::regclass)
union all
select 'solicitudes: authenticated solo SELECT', has_table_privilege('authenticated', 'public.solicitudes_ingreso', 'select')
  and not has_table_privilege('authenticated', 'public.solicitudes_ingreso', 'insert')
  and not has_table_privilege('authenticated', 'public.solicitudes_ingreso', 'update')
  and not has_table_privilege('authenticated', 'public.solicitudes_ingreso', 'delete')
union all
select 'anon sin acceso a solicitudes', not has_table_privilege('anon', 'public.solicitudes_ingreso', 'select')
union all
select 'RPC nuevas SECURITY DEFINER con search_path vacío', (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and prosecdef
   and proconfig @> array['search_path=""'] and proname in ('codigo_curso','regenerar_codigo','unirse_a_curso','solicitar_ingreso','resolver_solicitud')) = 5
union all
select 'anon no ejecuta las RPC', not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
   and p.proname in ('codigo_curso','regenerar_codigo','unirse_a_curso','solicitar_ingreso','resolver_solicitud') and has_function_privilege('anon', p.oid, 'execute'))
union all
select 'intentos_union fuera de la API', not has_table_privilege('authenticated', 'private.intentos_union', 'select')
union all
select 'hay membresías (comparar con el conteo del backup)', (select count(*) from public.miembros_curso) > 0
union all
select 'schema private sigue sin anon', not has_schema_privilege('anon', 'private', 'usage');
