#!/usr/bin/env bash
# Backup cifrado de Letras Académicas (lo usa .github/workflows/backup-semanal.yml; también corre a mano).
# Requiere: pg_dump/psql 17, gpg.
# Entorno:
#   SUPABASE_DB_URL     cadena de conexión (Session pooler, puerto 5432). NUNCA se imprime.
#   BACKUP_PASSPHRASE   frase para el cifrado simétrico (AES256). NUNCA se imprime.
#   OUT                 carpeta de salida (por defecto ./backup-out)
# Salida: OUT/letras-backup-<fecha UTC>.tar.gpg y su .sha256. Adentro del tar (cifrado):
#   app.dump   pg_dump -Fc de los schemas public y private (estructura, RLS, grants y datos)
#   auth.dump  pg_dump -Fc de auth.users, auth.identities y supabase_migrations.schema_migrations
#   conteos.json  filas por tabla al momento del backup (para verificar la restauración)
set -euo pipefail
umask 077
: "${SUPABASE_DB_URL:?Falta SUPABASE_DB_URL}"
: "${BACKUP_PASSPHRASE:?Falta BACKUP_PASSPHRASE}"
if [ "${#BACKUP_PASSPHRASE}" -lt 20 ]; then echo "BACKUP_PASSPHRASE tiene que tener al menos 20 caracteres" >&2; exit 1; fi
PG_DUMP=${PG_DUMP:-pg_dump}; PSQL=${PSQL:-psql}
OUT=${OUT:-backup-out}; mkdir -p "$OUT"
STAMP=$(date -u +%Y%m%d-%H%M%S)
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT

echo "pg_dump: $($PG_DUMP --version)"
$PG_DUMP --dbname="$SUPABASE_DB_URL" -Fc --no-owner -n public -n private -f "$WORK/app.dump"
$PG_DUMP --dbname="$SUPABASE_DB_URL" -Fc --no-owner -t auth.users -t auth.identities -t supabase_migrations.schema_migrations -f "$WORK/auth.dump"

# Conteos por tabla (solo números, nunca datos)
$PSQL --dbname="$SUPABASE_DB_URL" -X -A -t -v ON_ERROR_STOP=1 > "$WORK/conteos.json" <<'SQL'
select json_object_agg(t, n order by t) from (
  select format('%I.%I', schemaname, relname) t,
         (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, relname), false, true, '')))[1]::text::bigint n
  from pg_stat_user_tables
  where schemaname in ('public', 'private')
     or (schemaname = 'auth' and relname in ('users', 'identities'))
     or (schemaname = 'supabase_migrations' and relname = 'schema_migrations')
) x;
SQL
date -u +%FT%TZ > "$WORK/tomado_utc.txt"

ARCH="$OUT/letras-backup-$STAMP.tar.gpg"
tar -C "$WORK" -cf - app.dump auth.dump conteos.json tomado_utc.txt \
  | gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
        --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 \
        -o "$ARCH" 3<<<"$BACKUP_PASSPHRASE"
( cd "$OUT" && sha256sum "$(basename "$ARCH")" > "$(basename "$ARCH").sha256" )
echo "Listo: $(basename "$ARCH") ($(du -h "$ARCH" | cut -f1)), $(wc -c < "$WORK/conteos.json") bytes de conteos"
