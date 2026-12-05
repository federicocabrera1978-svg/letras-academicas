-- SOLO PARA PRUEBAS LOCALES: frases para arrancar (20261205100200_d02_frases_arranque.sql).
\set ON_ERROR_STOP 1
\set A '''00000000-0000-0000-0000-00000000000a'''
\set ANA '''00000000-0000-0000-0000-000000000001'''
\set CARLA '''00000000-0000-0000-0000-000000000003'''
\set DANI '''00000000-0000-0000-0000-000000000004'''
\set EVA '''00000000-0000-0000-0000-000000000006'''
\set GEN '''20000000-0000-0000-0000-000000000001'''
\set OTRO '''20000000-0000-0000-0000-000000000002'''
select tests.su();
insert into perfiles (id, name, username, rol) values (:EVA, 'Eva', 'eva', 'alumno') on conflict (id) do nothing;

-- docente
select tests.login(:CARLA);
insert into frases_curso (curso_id, contexto, texto, orden) values (:OTRO, 'foros', '  Leí que…  ', 1);
select tests.ok((select texto = 'Leí que…' and creado_por = :CARLA from frases_curso), 'docente agrega frase en su curso; se recorta y creado_por lo fija el servidor');
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto) values (%L, 'foros', 'x')$$, :GEN), 'docente no agrega frases en un curso ajeno');
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto) values (%L, 'chat', 'x')$$, :OTRO), 'contexto inválido rechazado');
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto) values (%L, 'foros', '   ')$$, :OTRO), 'frase vacía rechazada');
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto) values (%L, 'foros', repeat('x', 121))$$, :OTRO), 'frase > 120 rechazada');
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto, creado_por) values (%L, 'foros', 'x', %L)$$, :OTRO, :A), 'no se puede fijar creado_por');
select tests.ok(tests.n($$update frases_curso set texto = 'Leí en el texto que…' returning 1$$) = 1, 'docente edita su frase');
select tests.falla(format($$update frases_curso set curso_id = %L$$, :GEN), 'no se mueve una frase a otro curso (sin UPDATE de curso_id)');
insert into frases_curso (curso_id, contexto, texto, orden) select :OTRO, 'debates', 'Frase ' || g, g from generate_series(1, 20) g;
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto) values (%L, 'debates', 'la 21')$$, :OTRO), 'tope de 20 frases por curso y sección');

-- alumnos
select tests.login(:DANI);
select tests.ok(tests.n($$select 1 from frases_curso$$) = 21, 'alumno de OTRO ve las frases de su curso');
select tests.falla(format($$insert into frases_curso (curso_id, contexto, texto) values (%L, 'foros', 'x')$$, :OTRO), 'alumno no agrega frases');
select tests.ok(tests.n($$update frases_curso set texto = 'hackeado' returning 1$$) = 0, 'alumno no edita frases');
select tests.ok(tests.n($$delete from frases_curso returning 1$$) = 0, 'alumno no borra frases');
select tests.login(:ANA);
select tests.ok(tests.n($$select 1 from frases_curso$$) = 0, 'alumna de General no ve las frases de OTRO');
select tests.login(:EVA);
select tests.ok(tests.n($$select 1 from frases_curso$$) = 0, 'cuenta sin curso no ve frases');

-- admin
select tests.login(:A);
select tests.ok(tests.n($$select 1 from frases_curso$$) = 21, 'admin ve todas');
insert into frases_curso (curso_id, contexto, texto) values (:GEN, 'textos', 'En este texto…');
select tests.ok(tests.n($$delete from frases_curso where contexto = 'debates' returning 1$$) = 20, 'admin borra frases de cualquier curso');

select tests.login(:CARLA);
select tests.ok(tests.n($$delete from frases_curso where curso_id = '20000000-0000-0000-0000-000000000001' returning 1$$) = 0, 'docente no borra frases de un curso ajeno');
select tests.ok(tests.n($$delete from frases_curso returning 1$$) = 1, 'docente borra las de su curso (restaurar las de siempre)');

-- anon
select tests.anon();
select tests.falla($$select 1 from frases_curso$$, 'anon no lee frases');
select tests.su();
select tests.ok((select count(*) from frases_curso) = 1, 'queda solo la frase de General');
-- borrar el curso borra sus frases
delete from cursos where id = :GEN;
select tests.ok((select count(*) from frases_curso) = 0, 'borrar el curso borra sus frases (cascada)');
