-- SOLO PARA PRUEBAS LOCALES: informe de participación (20261205100400_d04_informe_participacion.sql).
\set ON_ERROR_STOP 1
\set A '''00000000-0000-0000-0000-00000000000a'''
\set ANA '''00000000-0000-0000-0000-000000000001'''
\set BETO '''00000000-0000-0000-0000-000000000002'''
\set CARLA '''00000000-0000-0000-0000-000000000003'''
\set DANI '''00000000-0000-0000-0000-000000000004'''
\set GEN '''20000000-0000-0000-0000-000000000001'''
\set OTRO '''20000000-0000-0000-0000-000000000002'''
\set T_ANA '''30000000-0000-0000-0000-000000000001'''
select tests.su();
-- Datos con fechas pasadas: sin triggers (solo en local) para poder fijar created_at
set session_replication_role = replica;
update textos set created_at = date_trunc('month', now()) + interval '2 days' where curso_id is not null;
update comentarios set created_at = date_trunc('month', now()) + interval '2 days';
insert into textos (title, author_username, author_name, type, body, curso_id, author_id, created_at, entregada_tarde) values
 ('Ana mes pasado', 'anaalumna', 'Ana', 'ensayo', 'x', :GEN, :ANA, date_trunc('month', now()) - interval '20 days', true),
 ('Ana hace 3 meses', 'anaalumna', 'Ana', 'ensayo', 'x', :GEN, :ANA, date_trunc('month', now()) - interval '80 days', false),
 ('Ana hace 1 año', 'anaalumna', 'Ana', 'ensayo', 'x', :GEN, :ANA, now() - interval '13 months', false),
 ('Ana sin curso', 'anaalumna', 'Ana', 'ensayo', 'x', null, :ANA, now(), false);
insert into comentarios (texto_id, author_username, author_name, body, author_id, created_at) values
 (:T_ANA, 'betoalumno', 'Beto', 'otra', :BETO, date_trunc('month', now()) - interval '10 days');
insert into foros (id, curso_id, titulo, creado_por) values ('40000000-0000-0000-0000-000000000001', :GEN, 'F', :A);
insert into foro_mensajes (foro_id, author_id, author_name, body) values ('40000000-0000-0000-0000-000000000001', :BETO, 'Beto', 'hola');
set session_replication_role = origin;

select tests.login(:A);
select tests.ok(tests.n($$select 1 from informe_participacion('20000000-0000-0000-0000-000000000001')$$) = 12, 'admin: 6 meses × 2 alumnos (el docente no aparece)');
select tests.ok(tests.n($$select distinct mes from informe_participacion('20000000-0000-0000-0000-000000000001', 3)$$) = 3, '3 meses pedidos = 3 meses');
select tests.ok(tests.n($$select distinct mes from informe_participacion('20000000-0000-0000-0000-000000000001', 99)$$) = 24, 'tope de 24 meses');
select tests.ok(tests.n($$select distinct mes from informe_participacion('20000000-0000-0000-0000-000000000001', 0)$$) = 1, 'mínimo 1 mes');
select tests.ok((select textos = 1 and tarde = 0 and comentarios = 0 from informe_participacion(:GEN) where nombre = 'Ana' and mes = date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date), 'Ana este mes: 1 texto (el sin curso no cuenta)');
select tests.ok((select textos = 1 and tarde = 1 from informe_participacion(:GEN) where nombre = 'Ana' and mes = (date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires') - interval '1 month')::date), 'Ana mes pasado: 1 texto entregado tarde');
select tests.ok((select sum(textos) = 3 from informe_participacion(:GEN) where nombre = 'Ana'), 'Ana: el de hace 1 año queda fuera de 6 meses');
select tests.ok((select sum(textos) = 4 from informe_participacion(:GEN, 24) where nombre = 'Ana'), 'Ana con 24 meses: 4 textos');
select tests.ok((select comentarios = 1 and intervenciones = 1 from informe_participacion(:GEN) where nombre = 'Beto' and mes = date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires')::date), 'Beto este mes: 1 devolución y 1 intervención en foro');
select tests.ok((select comentarios = 1 from informe_participacion(:GEN) where nombre = 'Beto' and mes = (date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires') - interval '1 month')::date), 'Beto mes pasado: 1 devolución');
select tests.ok((select bool_and(textos = 0) from informe_participacion(:GEN) where nombre = 'Beto' and mes < (date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires') )::date), 'meses sin actividad dan 0');
select tests.ok(tests.n($$select 1 from informe_participacion('20000000-0000-0000-0000-000000000002')$$) = 6, 'admin ve también OTRO (1 alumno)');

select tests.login(:CARLA);
select tests.ok((select sum(textos) = 1 from informe_participacion(:OTRO) where nombre = 'Dani'), 'Carla (docente de OTRO): Dani 1 texto');
select tests.falla($$select * from informe_participacion('20000000-0000-0000-0000-000000000001')$$, 'Carla no ve el informe de GENERAL');
select tests.login(:ANA);
select tests.falla($$select * from informe_participacion('20000000-0000-0000-0000-000000000001')$$, 'alumna no ve el informe de su curso');
select tests.login(:DANI);
select tests.falla($$select * from informe_participacion('20000000-0000-0000-0000-000000000002')$$, 'alumno de OTRO tampoco');
select tests.anon();
select tests.falla($$select * from informe_participacion('20000000-0000-0000-0000-000000000001')$$, 'anon no la ejecuta');
select tests.su();
