-- Verificación SOLO LECTURA después de 20261205100200_d02_frases_arranque.sql. Todas las filas: ok = true.
select 'frases_curso con RLS' chequeo, (select relrowsecurity from pg_class where oid = 'public.frases_curso'::regclass) ok
union all
select '4 políticas', (select count(*) from pg_policies where tablename = 'frases_curso') = 4
union all
select 'anon sin acceso', not has_table_privilege('anon', 'public.frases_curso', 'select')
union all
select 'authenticated no fija creado_por', not has_column_privilege('authenticated', 'public.frases_curso', 'creado_por', 'insert')
union all
select 'trigger de protección', exists (select 1 from pg_trigger where tgname = 'trg_frases_proteger')
union all
select 'helper sin anon', not has_function_privilege('anon', 'private.frases_proteger()', 'execute');
