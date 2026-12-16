#!/usr/bin/env bash
# Offline-only acceptance of the guarded production candidate, not a deployment.
set -Eeuo pipefail

repo=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
socket=$(printenv BASBAR_RENTAL_RELEASE_DOCKER_SOCKET || printf '/var/run/docker.sock')
[[ "$socket" == /* && -S "$socket" ]] || {
  printf '%s\n' 'No local Docker socket; never connect to a remote database.' >&2
  exit 1
}
candidate="$repo/supabase/releases/rental_readonly_upgrade_candidate.sql"
baseline="$repo/supabase/migrations/20261209145312_basbar_public_schema_baseline.sql"
[[ -f "$candidate" && -f "$baseline" ]]
for name in rent_cash_flow_projection property_investment_report rent_reporting_history; do
  [[ -f "$repo/supabase/tests/$name.sql" ]]
done

docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$socket" "$@"
)

# Isolated PostgreSQL: no network, no TCP socket, no host data mount,
# tmpfs only. Sentinels below confirm the expected blank environment.
container=$(docker_local run --detach --pull=never --network none \
  --read-only --cap-drop ALL --security-opt no-new-privileges --user postgres \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,mode=1777,size=256m \
  --tmpfs /var/run/postgresql:rw,nosuid,nodev,mode=1777,size=16m \
  -e PGDATA=/var/lib/postgresql/data/pgdata \
  --entrypoint /bin/sh postgres:17 -eu -c '
    initdb --username=postgres --auth-local=trust --auth-host=reject --encoding=UTF8 --locale=C >/dev/null
    exec postgres -c listen_addresses= -c unix_socket_directories=/var/run/postgresql
  ')
[[ "$container" =~ ^[0-9a-f]{64}$ ]] || exit 1
trap 'docker_local rm -f "$container" >/dev/null 2>&1 || true' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

ready=false
for ((attempt=0; attempt<30; attempt++)); do
  if docker_local exec "$container" pg_isready -q \
    -h /var/run/postgresql -U postgres -d postgres; then
    ready=true
    break
  fi
  sleep 1
done
[[ "$ready" == true ]] || {
  printf '%s\n' 'Local PostgreSQL 17 did not become ready.' >&2
  exit 1
}

sql() {
  docker_local exec -i "$container" \
    psql -q -X --no-password -h /var/run/postgresql \
    -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

# Model the minimum managed-Supabase scaffolding used by the app baseline.
sql <<'SQL'
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA extensions;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon, service_role;
SQL

sql --single-transaction -f - < "$baseline"

# Confirm all candidate functions are initially absent, as in production.
sql <<'SQL'
DO $assert$
BEGIN
  IF to_regprocedure('public.get_rent_cash_flow_projection(uuid,text)') IS NOT NULL
     OR to_regprocedure('public.get_property_investment_report(uuid,text)') IS NOT NULL
     OR to_regprocedure('public.get_rent_reporting_history(uuid,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'Production-candidate prerequisite violated';
  END IF;
END
$assert$;
SQL

sql -f - < "$candidate"

# The candidate must block an accidental second installation rather than
# replacing functions which might have been modified on the server.
if sql -f - < "$candidate" >/dev/null 2>&1; then
  printf '%s\n' 'ERROR: rental release replay was unexpectedly accepted.' >&2
  exit 1
fi

sql <<'SQL'
DO $check$
DECLARE
  fname text;
  fn regprocedure;
BEGIN
  FOREACH fname IN ARRAY ARRAY[
    'get_rent_cash_flow_projection',
    'get_property_investment_report',
    'get_rent_reporting_history'
  ] LOOP
    fn := to_regprocedure('public.' || fname || '(uuid,text)');
    IF fn IS NULL
       OR has_function_privilege('anon',fn,'EXECUTE')
       OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
       OR (SELECT prosecdef FROM pg_proc WHERE oid=fn::oid) THEN
      RAISE EXCEPTION 'Permissions / invoker validation failed: %', fname;
    END IF;
  END LOOP;
END
$check$;
SQL

# Reuse rollback-protected production-shaped acceptance fixtures.
for name in rent_cash_flow_projection property_investment_report rent_reporting_history; do
  sql -f - < "$repo/supabase/tests/$name.sql"
done
printf '%s\n' 'PASS offline rental release candidate, denied replay, read permissions and 3 SQL fixtures.'
