# Backup semanal propio (diciembre 2026)

El plan Free de Supabase no ofrece backups descargables. Este PR agrega un backup **cifrado** semanal con GitHub Actions.

## Qué hace
- `.github/workflows/backup-semanal.yml` corre los **lunes a las 03:00 (Mendoza)**. También se puede lanzar a mano
  desde *Actions → Backup semanal → Run workflow*.
- `scripts/backup/backup.sh` genera:
  - `app.dump`: `pg_dump -Fc` de `public` y `private`, con estructura, RLS, grants, funciones y datos.
  - `auth.dump`: `auth.users`, `auth.identities` y `supabase_migrations.schema_migrations`.
  - `conteos.json`: solo la cantidad de filas por tabla.
  Todo se empaqueta y se cifra con **GPG simétrico AES256**. Se sube **solo el archivo cifrado** (`.tar.gpg` + `.sha256`) como
  artefacto del run, que se guarda **35 días**.
- El log del Action no muestra datos ni la cadena de conexión. GitHub enmascara los secrets y los scripts nunca los imprimen.
- Efecto secundario útil: la conexión semanal cuenta como actividad para que Supabase no pause el proyecto.

## Secrets que tiene que cargar Federico (no los crea ningún bot)
*GitHub → repo → Settings → Secrets and variables → Actions → New repository secret*

| Secret | Qué poner |
|---|---|
| `SUPABASE_DB_URL` | En Supabase: **Connect → Session pooler** (puerto **5432**, host `aws-…pooler.supabase.com`, usuario `postgres.xjrdjesezseuofjoqpzn`), con la contraseña de la base. Hay que usar el pooler porque los runners de GitHub no tienen IPv6 y la conexión directa es solo IPv6. |
| `BACKUP_PASSPHRASE` | Una frase larga y aleatoria, de **20 caracteres o más** (ideal: 30 o más). **Guardala también fuera de GitHub**, por ejemplo en tu gestor de contraseñas: sin ella el backup no se puede abrir, y GitHub no deja volver a leer un secret. |

Hasta que estén los dos, el job termina en verde con un aviso ("Faltan los secrets…") y no hace nada.

> ⚠️ El repo es **público**. Cualquier persona con cuenta de GitHub puede descargar los artefactos de un repo público.
> Por eso el backup va **siempre cifrado** y la frase tiene que ser fuerte. Si alguna vez se filtra la frase, hay que cambiarla
> y borrar los artefactos viejos en *Actions*. Si se filtra la cadena de conexión, también hay que cambiar la contraseña de la base en Supabase.

## Ensayo de restauración (en una base local o temporal, nunca en producción)
1. Descargar el artefacto del run (*Actions → run → Artifacts*) y descomprimir el zip.
2. Con un Postgres 17 local (por ejemplo `docker run -d -p 5432:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17`):
   ```bash
   export PGHOST=localhost PGPORT=5432 PGUSER=postgres
   read -rs BACKUP_PASSPHRASE && export BACKUP_PASSPHRASE
   scripts/backup/restaurar.sh letras-backup-AAAAMMDD-HHMMSS.tar.gpg letras_restore
   ```
3. El script:
   - verifica el `sha256` y descifra;
   - crea la base y los roles/schemas mínimos de Supabase;
   - restaura `auth.dump` y después `app.dump`;
   - compara **fila por fila de conteo** cada tabla con `conteos.json`;
   - muestra cuántas tablas tienen RLS y cuántas políticas hay.
   Termina con `RESTAURACIÓN OK` o falla con el detalle. Se niega a correr si `PGHOST` apunta a Supabase.
4. Repetir el ensayo **una vez por mes**, o después de cada migración grande.

### Ensayado localmente (5/12/2026)
Sobre una base local con el esquema completo (baseline + todas las migraciones + datos sintéticos, con `auth.users`,
`auth.identities` y `schema_migrations`), se corrió `backup.sh` y después `restaurar.sh`:
- Las 19 tablas coinciden en filas.
- 15 de 15 tablas de `public` tienen RLS, con 53 políticas y 27 funciones en `private`.
- Comparando el catálogo (políticas, funciones, grants, triggers e índices), el original y el restaurado son **idénticos**. Solo cambia
  cómo Postgres pone los paréntesis en 4 `CHECK`, que son equivalentes.
- Con la frase equivocada falla sin restaurar nada.

## Restaurar de verdad (desastre)
Si se perdiera el proyecto:
1. Crear un proyecto nuevo de Supabase.
2. Restaurar `auth.dump` con `pg_restore --data-only` sobre `auth.users`/`auth.identities` del proyecto nuevo, que ya tiene el schema `auth`.
3. Restaurar `app.dump` (`pg_restore --no-owner`).
4. Volver a configurar Google OAuth.
5. Actualizar `SUPABASE_URL` y la publishable key en `index.js`.
Conviene hacerlo con calma y con este documento a mano. Los usuarios vuelven a entrar con Google y conservan su `id`.

## Archivos
- `.github/workflows/backup-semanal.yml`
- `scripts/backup/backup.sh`
- `scripts/backup/restaurar.sh`
