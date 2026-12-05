-- SOLO PARA PRUEBAS LOCALES: avisos de novedades (20261205100300_d03_avisos_realtime.sql).
\set ON_ERROR_STOP 1
\set A '''00000000-0000-0000-0000-00000000000a'''
\set ANA '''00000000-0000-0000-0000-000000000001'''
\set BETO '''00000000-0000-0000-0000-000000000002'''
\set CARLA '''00000000-0000-0000-0000-000000000003'''
\set DANI '''00000000-0000-0000-0000-000000000004'''
\set EVA '''00000000-0000-0000-0000-000000000006'''
\set GEN '''20000000-0000-0000-0000-000000000001'''
\set OTRO '''20000000-0000-0000-0000-000000000002'''
\set T_ANA '''30000000-0000-0000-0000-000000000001'''
select tests.su();
insert into perfiles (id, name, username, rol) values (:EVA, 'Eva', 'eva', 'alumno') on conflict (id) do nothing;
select tests.ok(exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'foro_mensajes'), 'realtime: foro_mensajes en la publicación');
select tests.ok((select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public') = 5, 'realtime: exactamente 5 tablas publicadas');

-- Ana: el seed tiene 1 devolución de Beto en su texto
select tests.login(:ANA);
select tests.ok((mis_novedades()->>'mis_textos')::int = 1, 'Ana: 1 devolución nueva de otro en su texto');
select marcar_visto('mis-textos');
select tests.ok((mis_novedades()->>'mis_textos')::int = 0, 'Ana: tras ver Mis textos, 0');
insert into comentarios (texto_id, author_username, author_name, body) values (:T_ANA, 'x', 'x', 'mi propio comentario');
select tests.ok((mis_novedades()->>'mis_textos')::int = 0, 'Ana: sus propios comentarios no cuentan');
select tests.login(:BETO);
insert into comentarios (texto_id, author_username, author_name, body) values (:T_ANA, 'x', 'x', 'otra devolución');
select tests.login(:ANA);
select tests.ok((mis_novedades()->>'mis_textos')::int = 1, 'Ana: nueva devolución de Beto = 1');
select tests.ok(tests.n($$select 1 from lecturas$$) = 1, 'Ana ve su marca');
select tests.falla($$insert into lecturas (user_id, seccion) values ('00000000-0000-0000-0000-000000000002', 'foros')$$, 'no escribe marcas directo (ni ajenas)');
select tests.falla($$update lecturas set visto_en = now() + interval '1 year'$$, 'no edita la marca a mano');
select tests.falla($$select marcar_visto('admin')$$, 'sección inválida rechazada');

-- foros y debates: admin crea en GENERAL, Carla en OTRO
select tests.login(:A);
insert into foros (curso_id, titulo) values (:GEN, 'Foro nuevo GEN');
select crear_debate(:GEN, '¿Debate GEN?', '', array['Sí', 'No']);
select tests.login(:CARLA);
insert into foros (curso_id, titulo) values (:OTRO, 'Foro nuevo OTRO');
select crear_debate(:OTRO, '¿Debate OTRO?', '', array['Sí', 'No']);
update debates set estado = 'cerrado' where pregunta = '¿Debate OTRO?';
update debates set sintesis = 'Síntesis', sintesis_destacada = true where pregunta = '¿Debate OTRO?';
select tests.ok((mis_novedades()->>'foros')::int = 0 and (mis_novedades()->>'debates')::int = 0, 'Carla: lo suyo no cuenta como novedad');

select tests.login(:ANA);
select tests.ok((mis_novedades()->>'foros')::int = 1, 'Ana: 1 foro nuevo en su curso (no ve el de OTRO)');
select tests.ok((mis_novedades()->>'debates')::int = 1, 'Ana: 1 debate nuevo en su curso; el destacado de OTRO no cuenta');
select id as fg from foros where titulo = 'Foro nuevo GEN' \gset
select tests.login(:BETO);
insert into foro_mensajes (foro_id, body) values (:'fg', 'Hilo de Beto');
select id as hb from foro_mensajes where body = 'Hilo de Beto' \gset
insert into foro_mensajes (foro_id, parent_id, body) values (:'fg', :'hb', 'Respuesta (no cuenta como hilo)');
select tests.login(:ANA);
select tests.ok((mis_novedades()->>'foros')::int = 2, 'Ana: foro + hilo nuevo = 2 (las respuestas no suman)');
select marcar_visto('foros'); select marcar_visto('debates');
select tests.ok((mis_novedades()->>'foros')::int = 0 and (mis_novedades()->>'debates')::int = 0, 'Ana: tras ver Foros y Debates, 0');

select tests.login(:DANI);
select tests.ok((mis_novedades()->>'foros')::int = 1 and (mis_novedades()->>'debates')::int = 1, 'Dani (OTRO): ve solo lo de su curso');
select tests.login(:EVA);
select tests.ok((mis_novedades()->>'foros')::int = 0 and (mis_novedades()->>'debates')::int = 0 and (mis_novedades()->>'mis_textos')::int = 0, 'cuenta sin curso: 0 en todo');
select tests.login(:A);
select tests.ok((mis_novedades()->>'foros')::int >= 2, 'admin: ve novedades de todos los cursos');
select tests.ok(tests.n($$select 1 from lecturas$$) = 0, 'admin no ve marcas ajenas (solo las propias)');
select tests.anon();
select tests.falla($$select mis_novedades()$$, 'anon no ejecuta mis_novedades');
select tests.falla($$select marcar_visto('foros')$$, 'anon no marca');
select tests.falla($$select 1 from lecturas$$, 'anon no lee lecturas');
select tests.su();
