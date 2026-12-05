-- ROLLBACK de 20261205100200_d02_frases_arranque.sql. BORRA las frases propias de los cursos
-- (la app vuelve a las frases por defecto). Correr en UNA transacción. Idempotente.
drop table if exists public.frases_curso;
drop function if exists private.frases_proteger();
