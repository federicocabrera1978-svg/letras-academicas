# Informe de participación por curso

Menú **📊 Participación** (solo aparece para docentes de algún curso y para admin).

## Qué muestra
- Período: últimos 3, 6 o 12 meses (la base acepta de 1 a 24). Meses en hora de Argentina.
- **Resumen mensual**: alumnos que escribieron (publicaron al menos un texto en el curso) sobre el total, alumnos que participaron de cualquier forma, textos, devoluciones (comentarios en textos del curso), intervenciones en foros y debates del curso y entregas tarde. Flechas ▲/▼ respecto del mes anterior.
- **Tendencia**: barras de "alumnos que escribieron" mes a mes.
- **Detalle por alumno** del mes elegido, con marca "sin actividad".
- Cuentan solo los miembros con rol alumno del curso (el docente no aparece). Los textos sin curso no cuentan.
- "Entregas tarde" usa `textos.entregada_tarde`; hoy no hay consignas con fecha límite, así que va a dar 0 hasta que existan.

## Exportar
- **⬇️ CSV**: una fila por mes y alumno (`mes;alumno;textos;devoluciones;foros_y_debates;entregas_tarde`), con `;` y BOM para que Excel en español lo abra bien. Los nombres que empiezan con `=`, `+`, `-` o `@` se exportan con `'` adelante (evita inyección de fórmulas).
- **🖨️ Imprimir / PDF**: abre el diálogo del navegador; elegí "Guardar como PDF". La versión impresa oculta menú y controles y agrega título con curso y período.

## Seguridad
- RPC `public.informe_participacion(curso, meses)`: SECURITY INVOKER (todo pasa por RLS) y además exige ser docente del curso o admin (si no, error 42501). anon no la puede ejecutar.
- Se pinta todo con `textContent` (sin innerHTML con datos).

## Base de datos
- Migración `supabase/migrations/20261205100400_d04_informe_participacion.sql` (solo una función, sin tablas).
- Rollback: `supabase/rollback/rollback_informe_participacion.sql`. Verificación: `supabase/verify/verificar_informe_participacion.sql`.
- Tests: `supabase/tests/80_test_informe.sql` (17) y `tests/e2e/e2e_informe.js` (26).
