#!/usr/bin/env bash
# Ensayo de restauración en un Postgres LOCAL o temporal (nunca en producción).
# Uso:  BACKUP_PASSPHRASE=... scripts/backup/restaurar.sh letras-backup-AAAAMMDD-HHMMSS.tar.gpg [base_destino]
# Usa PGHOST/PGPORT/PGUSER (superusuario local). La base destino no tiene que existir.
# Pasos: verifica el sha256 (si está al lado), descifra, crea la base, roles y schemas mínimos de Supabase,
# restaura auth.dump y después app.dump, y compara los conteos de filas con conteos.json.
set -euo pipefail
umask 077
ARCH=${1:?Uso: restaurar.sh archivo.tar.gpg [base_destino]}
DB=${2:-letras_restore_$(date +%Y%m%d%H%M%S)}
: "${BACKUP_PASSPHRASE:?Falta BACKUP_PASSPHRASE}"
case "${PGHOST:-}${DATABASE_URL:-}" in *supabase.co*|*supabase.com*) echo "NO: esto es solo para una base local/temporal" >&2; exit 1;; esac
[[ "$DB" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Nombre de base inválido" >&2; exit 1; }
PSQL="psql -X -v ON_ERROR_STOP=1 -q"
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT

if [ -f "$ARCH.sha256" ]; then ( cd "$(dirname "$ARCH")" && sha256sum -c --quiet "$(basename "$ARCH").sha256" ) && echo "sha256 OK"; fi
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 -d "$ARCH" 3<<<"$BACKUP_PASSPHRASE" | tar -C "$WORK" -xf -
echo "backup tomado (UTC): $(cat "$WORK/tomado_utc.txt")"

if $PSQL -d postgres -Atc "select 1 from pg_database where datname = '$DB'" | grep -q 1; then echo "La base $DB ya existe; elegí otro nombre" >&2; exit 1; fi
$PSQL -d postgres -c "create database $DB"
# Roles y schemas que el dump espera encontrar (en Supabase ya existen)
$PSQL -d "$DB" <<'SQL'
do $$ declare r text; begin
  foreach r in array array['anon','authenticated','service_role','authenticator','supabase_admin','supabase_auth_admin',
    'dashboard_user','supabase_storage_admin','supabase_realtime_admin','supabase_replication_admin','pgbouncer',
    'supabase_privileged_role','supabase_etl_admin','supabase_read_only_user'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin noinherit', r); end if;
  end loop; end $$;
create schema if not exists auth; create schema if not exists supabase_migrations; create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create or replace function auth.uid() returns uuid language sql stable as
$f$ select nullif(coalesce(current_setting('request.jwt.claim.sub', true), (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub')), '')::uuid $f$;
create or replace function auth.role() returns text language sql stable as
$f$ select nullif(coalesce(current_setting('request.jwt.claim.role', true), (nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role')), '')::text $f$;
create or replace function auth.jwt() returns jsonb language sql stable as
$f$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $f$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid(), auth.role(), auth.jwt() to anon, authenticated, service_role;
SQL
restaurar(){ # tolera solo errores de objetos que ya existen o de roles/extensiones propios de Supabase
  local f=$1
  pg_restore --no-owner -d "$DB" "$WORK/$f" 2> "$WORK/$f.err" || true
  local graves; graves=$(grep -E '^pg_restore: error' "$WORK/$f.err" | grep -vE 'already exists|role ".*" does not exist|extension|schema "(public|auth|extensions|supabase_migrations)"' || true)
  echo "$f: $(grep -c '^pg_restore: error' "$WORK/$f.err" || true) avisos tolerados"
  if [ -n "$graves" ]; then echo "$graves" >&2; echo "FALLÓ la restauración de $f" >&2; exit 1; fi
}
restaurar auth.dump
restaurar app.dump

# Comparar conteos
python3 - "$WORK/conteos.json" "$DB" <<'PY'
import json, subprocess, sys
esperado = json.load(open(sys.argv[1])); db = sys.argv[2]; mal = 0
for t, n in sorted(esperado.items()):
    r = subprocess.run(['psql', '-X', '-A', '-t', '-d', db, '-c', f'select count(*) from {t}'], capture_output=True, text=True)
    real = int(r.stdout.strip()) if r.returncode == 0 and r.stdout.strip() else None
    estado = 'ok' if real == n else 'DIFERENTE'
    mal += estado != 'ok'
    print(f'  {t}: backup={n} restaurado={real} {estado}')
sys.exit(1 if mal else 0)
PY
$PSQL -d "$DB" -At <<'SQL'
select 'tablas de public con RLS: ' || count(*) filter (where relrowsecurity) || ' de ' || count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';
select 'políticas RLS: ' || count(*) from pg_policies where schemaname = 'public';
select 'funciones en private: ' || count(*) from pg_proc where pronamespace = 'private'::regnamespace;
SQL
echo "RESTAURACIÓN OK en la base local $DB"
