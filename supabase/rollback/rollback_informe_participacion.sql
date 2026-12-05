-- ROLLBACK de 20261205100400_d04_informe_participacion.sql. No borra datos (solo la función). Idempotente.
drop function if exists public.informe_participacion(uuid, int);
