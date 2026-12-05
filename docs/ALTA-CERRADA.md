# Alta cerrada (diciembre 2026)

PR `d1-alta-cerrada` → `master`.

## Qué cambia
- **Se terminó la unión automática al curso General.** Antes, cualquiera que entraba con Google quedaba en General
  y veía y participaba de todo.
- Se entra a un curso de dos maneras:
  1. **Código del docente.** Son 8 caracteres aleatorios y el docente o el admin los ve en 🎓 **Cursos**. Ahí también
     puede **generar uno nuevo**: el anterior deja de servir y nadie pierde el acceso.
  2. **Pedido de acceso al admin.** La persona escribe un mensaje corto. El admin lo ve en 🎓 Cursos → *Pedidos de acceso*,
     elige el curso y aprueba o rechaza.
- Quien no tiene curso ve una **pantalla de espera**, sin menú, para ingresar un código o pedir acceso.
- Los miembros actuales **no pierden nada**: `miembros_curso` no se toca.
- Con más de un curso, al publicar un texto se elige el curso.

## Seguridad
- El código `GENERAL` (adivinable) se reemplaza por uno aleatorio en la migración.
- La columna `cursos.codigo_invitacion` deja de poder leerse o editarse con la API (grants por columna).
  Solo la devuelven `codigo_curso(curso)` y `regenerar_codigo(curso)`, al docente de **ese** curso o al admin.
- `unirse_a_curso` devuelve `null` si el código no vale y registra el intento en `private.intentos_union`, que no está expuesto.
  Después de **10 intentos fallidos en una hora**, esa cuenta queda bloqueada por una hora, aunque use el código correcto.
- `solicitudes_ingreso` tiene RLS. Cada uno ve lo suyo y el admin ve todo. No hay escritura directa:
  todo pasa por `solicitar_ingreso` (una pendiente por persona, máximo 3 por día, mensaje de hasta 300 caracteres)
  y `resolver_solicitud` (solo el admin).
- Los comentarios y "me gusta" quedan limitados a quien **participa** del texto: el autor, un miembro del curso o el admin.
  Antes, cualquier cuenta podía comentar los textos destacados.
- Todas las RPC nuevas son `SECURITY DEFINER` con `search_path = ''`. anon no las ejecuta.
- Frontend: el mensaje del pedido y los nombres se muestran como texto (`esc`). La CSP queda **sin cambios**.

## Archivos
- `supabase/migrations/20261205100100_d01_alta_cerrada.sql`
- `supabase/rollback/rollback_alta_cerrada.sql`: borra solicitudes e intentos, conserva las membresías y le devuelve a General el código `GENERAL`.
- `supabase/verify/verificar_alta_cerrada.sql`: solo lectura, todas las filas en `true`.
- `supabase/tests/50_test_alta_cerrada.sql` y el paso 9 de `run_local.sh`.
- `cursos.js` (nuevo), y cambios en `index.js`, `index.html` y `conversacion.css`.
- `tests/e2e/e2e_alta.js` (nuevo). `e2e.js` acepta que una cuenta nueva vea la espera.

## Pruebas (locales)
- `run_local.sh`: 61 asserts nuevos por rol (admin, docente, alumna con curso, alumna sin curso, anon), con
  idempotencia, rollback con datos y re-aplicación. Siguen pasando los 69 de seguridad y los 99 de foros/debates con todo aplicado.
- E2E (Chrome headless + PostgREST 12): `e2e_alta.js` 38 ok, `e2e.js` 39 ok, `e2e_foros.js` 58 ok. Sin violaciones de CSP ni errores JS.

## Orden de despliegue
1. Backup.
2. Aplicar `20261205100100_d01_alta_cerrada.sql`.
3. Correr `verificar_alta_cerrada.sql` y los advisors.
4. Merge, en seguida, para minimizar la ventana: el frontend viejo, contra la base nueva, ya no une a General y
   publicaría textos sin curso.
5. Pasarles el **código nuevo de General** a los alumnos que se sumen. Está en 🎓 Cursos, como admin.

## Riesgos
- Quien quiera sumarse necesita el código nuevo o un pedido aprobado. Hay que avisarles a los docentes dónde ver el código.
- Un alumno puede pasarle el código a alguien de afuera. Si se filtra, se genera uno nuevo.
- El tope de intentos es por cuenta. Crear muchas cuentas de Google lo esquiva, pero cada cuenta igual necesita un código de 8 caracteres
  (16⁸ ≈ 4.300 millones de combinaciones).
