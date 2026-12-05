# Frases para arrancar (diciembre 2026)

PR `d4-frases` → `master`.

## Qué hace
- Arriba de cada campo de escritura aparecen **chips** ("💡 Para arrancar: Por ejemplo… · Sin embargo… · …"). Al tocar uno,
  se inserta el comienzo de la frase **donde está el cursor**. Los chips están en:
  - **Textos** (Publicar): el editor.
  - **Foros**: el mensaje y las respuestas.
  - **Debates**: el argumento y las réplicas.
- Hay **frases de siempre** para cada sección, ya incluidas en la app.
- El **docente de cada curso**, o el admin, las puede cambiar en 🎓 Cursos → *💡 Frases para arrancar*: agregar, quitar o
  "Volver a las de siempre". Al agregar la primera frase propia de una sección, se copian las de siempre para que se puedan editar.
  Cada sección se configura por separado.
- En el editor de textos, si el alumno cambia el curso elegido, los chips cambian a las frases de ese curso.

## Seguridad
- Tabla nueva `frases_curso` con RLS:
  - leen los miembros del curso y el admin;
  - agregan, editan y borran **solo** el docente de ese curso o el admin;
  - anon no tiene acceso.
- El servidor fija `creado_por` y no se puede mover una frase de curso ni de sección (grants por columna + trigger `private.frases_proteger`).
- Límites: de 1 a 120 caracteres, como mucho **20 frases por curso y sección**, y solo los contextos `textos`, `foros` y `debates`.
- Los chips y la gestión se arman con DOM y `textContent`, y lo que se inserta es texto plano. Hay una prueba con `<b>` en una frase.
- La CSP no cambia.

## Archivos
- `supabase/migrations/20261205100200_d02_frases_arranque.sql`, `supabase/rollback/rollback_frases_arranque.sql` (borra las frases
  propias; la app vuelve a las de siempre), `supabase/verify/verificar_frases_arranque.sql`, `supabase/tests/60_test_frases.sql`
  (paso 10 de `run_local.sh`).
- `frases.js` (nuevo), y cambios chicos en `index.js`, `conversacion.js`, `cursos.js`, `index.html` y `conversacion.css`.
- `tests/e2e/e2e_frases.js`.

## Pruebas
- `run_local.sh`: 22 asserts por rol (docente propio y ajeno, alumnos de cada curso, cuenta sin curso, admin y anon), más idempotencia,
  rollback con datos y re-aplicación. La regresión con todo aplicado da 69 + 99 + 61 + 22.
- E2E: `e2e_frases.js` 20 ok. Regresión: `e2e.js` 39, `e2e_foros.js` 58, `e2e_alta.js` 38 y `e2e_dictado.js` 19, sin CSP ni errores JS.
