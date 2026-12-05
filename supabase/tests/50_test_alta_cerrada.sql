-- SOLO PARA PRUEBAS LOCALES: alta cerrada (20261205100100_d01_alta_cerrada.sql).
-- Roles: admin (Federico), docente (Carla, de OTRO), alumna con curso (Ana, de GENERAL),
-- alumna sin curso (Eva, perfil recién creado) y anon. Cubre lo permitido y lo denegado.
\set ON_ERROR_STOP 1
\set A '''00000000-0000-0000-0000-00000000000a'''
\set ANA '''00000000-0000-0000-0000-000000000001'''
\set BETO '''00000000-0000-0000-0000-000000000002'''
\set CARLA '''00000000-0000-0000-0000-000000000003'''
\set DANI '''00000000-0000-0000-0000-000000000004'''
\set EVA '''00000000-0000-0000-0000-000000000006'''
\set GEN '''20000000-0000-0000-0000-000000000001'''
\set OTRO '''20000000-0000-0000-0000-000000000002'''
\set T_BETO_DEST '''30000000-0000-0000-0000-000000000002'''

select tests.su();
select tests.ok(not exists (select 1 from cursos where codigo_invitacion = 'GENERAL'), 'el código adivinable GENERAL ya no existe');
select tests.ok((select codigo_invitacion ~ '^[0-9A-F]{8}$' from cursos where id = :GEN), 'General tiene un código aleatorio de 8 caracteres');
select tests.ok((select count(*) from miembros_curso) = 5, 'los miembros actuales se conservan (5 membresías del seed)');
select codigo_invitacion as cod_gen from cursos where id = :GEN \gset
-- Eva entra con Google por primera vez: tiene perfil pero ningún curso
delete from miembros_curso where user_id = :EVA;
insert into perfiles (id, name, username, rol) values (:EVA, 'Eva', 'eva', 'alumno') on conflict (id) do nothing;

-- ═════════════ alumna SIN curso ═════════════
select tests.login(:EVA);
select tests.ok(tests.n($$select 1 from cursos$$) = 0, 'sin curso: no ve ningún curso');
select tests.ok(tests.n($$select 1 from textos where destacado = false$$) = 0, 'sin curso: no ve textos no destacados');
select tests.ok(tests.n($$select 1 from perfiles where id <> auth.uid()$$) = 0, 'sin curso: no ve perfiles ajenos');
select tests.ok(tests.n($$select 1 from foros$$) = 0 and tests.n($$select 1 from debates$$) = 0, 'sin curso: no ve foros ni debates');
select tests.ok(tests.n($$select 1 from comentarios$$) = 0, 'sin curso: no ve comentarios (ni de los destacados)');
select tests.falla($$insert into comentarios (texto_id, author_username, author_name, body) values ('30000000-0000-0000-0000-000000000002','eva','Eva','hola')$$, 'sin curso: no comenta un texto destacado ajeno');
select tests.falla($$insert into likes (texto_id, user_username) values ('30000000-0000-0000-0000-000000000002','eva')$$, 'sin curso: no da me gusta a un destacado ajeno');
select tests.falla($$insert into textos (title, author_username, author_name, type, body, curso_id) values ('x','eva','Eva','ensayo','x','20000000-0000-0000-0000-000000000001')$$, 'sin curso: no publica en General');
select tests.falla($$insert into miembros_curso (curso_id, user_id, rol) values ('20000000-0000-0000-0000-000000000001', auth.uid(), 'alumno')$$, 'sin curso: no se agrega sola a miembros_curso');
select tests.falla($$select codigo_invitacion from cursos$$, 'sin curso: no puede leer la columna del código');
select tests.falla(format($$select codigo_curso(%L)$$, :GEN), 'sin curso: codigo_curso denegado');
select tests.ok(unirse_a_curso('GENERAL') is null, 'unirse con el código viejo GENERAL ya no funciona (devuelve null)');
select tests.ok(tests.n($$select 1 from cursos$$) = 0, 'código inválido no da acceso');
-- solicitud al admin
select solicitar_ingreso('Soy Eva, de 1° año') as sol \gset
select tests.ok(:'sol' is not null, 'sin curso: puede pedir acceso al admin');
select tests.ok(solicitar_ingreso('otra vez') = :'sol', 'pedir de nuevo devuelve la misma solicitud pendiente (no duplica)');
select tests.ok((select estado from solicitudes_ingreso where id = :'sol') = 'pendiente', 've su propia solicitud pendiente');
select tests.falla(format($$update solicitudes_ingreso set estado = 'aprobada' where id = %L$$, :'sol'), 'no puede auto-aprobarse (sin UPDATE)');
select tests.falla($$insert into solicitudes_ingreso (user_id, mensaje) values (auth.uid(), 'x')$$, 'no inserta solicitudes directo (solo por la función)');
select tests.falla(format($$select resolver_solicitud(%L, true, '20000000-0000-0000-0000-000000000001')$$, :'sol'), 'no puede resolver su propia solicitud');

-- ═════════════ alumna CON curso ═════════════
select tests.login(:ANA);
select tests.ok(tests.n($$select 1 from cursos$$) = 1, 'alumna: sigue viendo su curso (no pierde acceso)');
select tests.ok(tests.n($$select 1 from textos where curso_id = '20000000-0000-0000-0000-000000000001'$$) = 3, 'alumna: sigue viendo los textos de General');
select tests.ok(tests.n($$select 1 from comentarios$$) >= 1, 'alumna: sigue viendo comentarios de su curso');
select tests.ok(tests.n($$select 1 from solicitudes_ingreso$$) = 0, 'alumna: no ve solicitudes ajenas');
select tests.falla(format($$select codigo_curso(%L)$$, :GEN), 'alumna: no ve el código de su curso');
select tests.falla(format($$select regenerar_codigo(%L)$$, :GEN), 'alumna: no regenera el código');
select tests.ok(tests.n($$update cursos set nombre = 'x' where id = '20000000-0000-0000-0000-000000000001' returning 1$$) = 0, 'alumna: no edita el curso');
select tests.ok(unirse_a_curso(' otro01 ') = :OTRO, 'alumna: se une a otro curso con el código del docente (sin importar mayúsculas/espacios)');
select tests.ok(tests.n($$select 1 from cursos$$) = 2, 'alumna: ahora ve los dos cursos');
select tests.falla($$update cursos set codigo_invitacion = 'AAAAAA'$$, 'nadie fija el código a mano (sin UPDATE de la columna)');

-- ═════════════ docente ═════════════
select tests.login(:CARLA);
select tests.ok(codigo_curso(:OTRO) = 'OTRO01', 'docente: ve el código de SU curso');
select tests.falla(format($$select codigo_curso(%L)$$, :GEN), 'docente: no ve el código de un curso ajeno');
select regenerar_codigo(:OTRO) as cod_otro \gset
select tests.ok(:'cod_otro' ~ '^[0-9A-F]{8}$' and :'cod_otro' <> 'OTRO01', 'docente: regenera el código de su curso');
select tests.falla(format($$select regenerar_codigo(%L)$$, :GEN), 'docente: no regenera el código de un curso ajeno');
select tests.ok(tests.n($$select 1 from solicitudes_ingreso$$) = 0, 'docente: no ve solicitudes (las resuelve el admin)');
select tests.falla(format($$select resolver_solicitud(%L, true, '20000000-0000-0000-0000-000000000002')$$, :'sol'), 'docente: no resuelve solicitudes');
select tests.ok(tests.n($$update cursos set descripcion = 'Lengua 2' where id = '20000000-0000-0000-0000-000000000002' returning 1$$) = 1, 'docente: sigue editando su curso');
insert into cursos (institucion_id, nombre, creado_por) values ('10000000-0000-0000-0000-000000000000', 'Curso nuevo de Carla', :CARLA);
select tests.su();
select tests.ok((select codigo_invitacion ~ '^[0-9A-F]{8}$' from cursos where nombre = 'Curso nuevo de Carla'), 'curso nuevo: código aleatorio por defecto');
select tests.login(:ANA);
select tests.ok(unirse_a_curso('OTRO01') is null, 'el código viejo deja de servir al regenerarlo');

-- ═════════════ admin ═════════════
select tests.login(:A);
select tests.ok(tests.n($$select 1 from solicitudes_ingreso where estado = 'pendiente'$$) = 1, 'admin: ve las solicitudes pendientes');
select tests.ok(codigo_curso(:OTRO) = :'cod_otro', 'admin: ve el código de cualquier curso');
select tests.falla(format($$select resolver_solicitud(%L, true, null)$$, :'sol'), 'admin: aprobar exige elegir curso');
select resolver_solicitud(:'sol', true, :GEN);
select tests.ok((select estado = 'aprobada' and curso_id = :GEN and resuelta_por = :A from solicitudes_ingreso where id = :'sol'), 'admin: aprueba y queda registrado quién y a qué curso');
select tests.falla(format($$select resolver_solicitud(%L, false)$$, :'sol'), 'admin: no se resuelve dos veces');

select tests.login(:EVA);
select tests.ok(tests.n($$select 1 from cursos$$) = 1, 'aprobada: Eva ya ve General');
select tests.ok((select rol from miembros_curso where user_id = auth.uid()) = 'alumno', 'aprobada: entra como alumna');
select tests.ok(tests.n($$select 1 from comentarios$$) >= 1, 'aprobada: ya ve los comentarios de General');
insert into comentarios (texto_id, author_username, author_name, body) values (:T_BETO_DEST, 'eva', 'Eva', 'Muy bueno');
select tests.ok(tests.n($$select 1 from comentarios where body = 'Muy bueno'$$) = 1, 'aprobada: ya comenta en General');

-- rechazo
select tests.su(); delete from miembros_curso where user_id = :DANI;
select tests.login(:DANI);
select solicitar_ingreso('') as sol2 \gset
select tests.login(:A);
select resolver_solicitud(:'sol2', false);
select tests.login(:DANI);
select tests.ok((select estado from solicitudes_ingreso where id = :'sol2') = 'rechazada' and tests.n($$select 1 from cursos$$) = 0, 'rechazada: Dani ve el rechazo y sigue sin curso');
select tests.ok(solicitar_ingreso('segunda') is not null, 'rechazada: puede volver a pedir');
select tests.su(); update solicitudes_ingreso set estado = 'rechazada' where user_id = :DANI and estado = 'pendiente';
select tests.login(:DANI);
select solicitar_ingreso('tercera');
select tests.su(); update solicitudes_ingreso set estado = 'rechazada' where user_id = :DANI and estado = 'pendiente';
select tests.login(:DANI);
select tests.falla($$select solicitar_ingreso('cuarta')$$, 'tope: máximo 3 solicitudes por día');

-- fuerza bruta de códigos
select tests.su(); delete from private.intentos_union;
select tests.login(:DANI);
select unirse_a_curso('ZZZZZ' || g) from generate_series(1, 10) g;
select tests.falla(format($$select unirse_a_curso(%L)$$, :'cod_gen'), 'tope: tras 10 códigos inválidos en una hora, ni el correcto entra');
select tests.su(); update private.intentos_union set creado_en = now() - interval '2 hours';
select tests.login(:DANI);
select tests.ok(unirse_a_curso(:'cod_gen') = :GEN, 'tope: pasada la hora vuelve a poder unirse');

-- ═════════════ anon ═════════════
select tests.anon();
select tests.falla($$select 1 from solicitudes_ingreso$$, 'anon: sin acceso a solicitudes');
select tests.falla($$select solicitar_ingreso('x')$$, 'anon: no pide acceso');
select tests.falla($$select unirse_a_curso('X')$$, 'anon: no se une a cursos');
select tests.falla(format($$select codigo_curso(%L)$$, :GEN), 'anon: no ve códigos');
select tests.falla($$select 1 from cursos$$, 'anon: no lee cursos');
select tests.ok(tests.n($$select 1 from textos$$) = 1, 'anon: sigue viendo solo los destacados');
select tests.su();
