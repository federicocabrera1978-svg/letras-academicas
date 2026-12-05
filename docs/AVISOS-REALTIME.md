# Avisos de novedades y actualización en vivo

## Qué hace
- **Contadores en el menú** (Mis textos, Foros, Debates): cantidad de novedades desde la última vez que entraste a esa sección.
  - Mis textos: comentarios de otras personas en mis textos.
  - Foros: foros nuevos y mensajes nuevos (de otros) en foros de mis cursos.
  - Debates: debates nuevos y argumentos nuevos (de otros) en debates de mis cursos.
  - Al entrar a la sección, el contador se limpia (`marcar_visto`, guardado en la tabla `lecturas`, así persiste entre dispositivos).
  - Sin marca previa se miran los últimos 14 días.
- **Foro/debate abierto se actualiza solo** con Supabase Realtime (`postgres_changes`).
  - Si estás escribiendo (foco en un campo o borrador sin enviar), no se recarga: aparece "Hay mensajes nuevos · Mostrar" y el borrador se conserva.
  - Si Realtime no conecta, hay respaldo por revisión periódica (vista abierta cada 30 s, contadores cada 60 s).

## Seguridad
- `mis_novedades()` es SECURITY INVOKER: cuenta solo lo que las políticas RLS dejan ver al usuario.
- `lecturas`: RLS, cada uno ve solo sus filas; se escribe solo vía `marcar_visto` (sección validada).
- Realtime aplica RLS a INSERT/UPDATE. Los eventos DELETE solo llevan la clave primaria (sin contenido); la app los usa solo como "algo cambió" y vuelve a leer con RLS.
- Todo el contenido se pinta como texto. La CSP ya permitía `wss://xjrdjesezseuofjoqpzn.supabase.co`; no hubo que cambiarla.

## Base de datos
- Migración `supabase/migrations/20261205100300_d03_avisos_realtime.sql` (tabla `lecturas`, `marcar_visto`, `mis_novedades`, alta de foros, foro_mensajes, debates, debate_argumentos y comentarios en la publicación `supabase_realtime`).
- Rollback: `supabase/rollback/rollback_avisos_realtime.sql`. Verificación: `supabase/verify/verificar_avisos_realtime.sql`.
- Tests: `supabase/tests/70_test_avisos.sql` y `tests/e2e/e2e_avisos.js` (Realtime simulado; en local no hay servidor de Realtime).

## Ajustes
`AVISOS.intervaloVista` y `AVISOS.intervaloContadores` en `avisos.js`.
