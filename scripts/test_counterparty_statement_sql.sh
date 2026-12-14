#!/usr/bin/env bash
set -Eeuo pipefail

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
socket=${BASBAR_STATEMENT_DOCKER_SOCKET:-/var/run/docker.sock}
migrations="$repo/supabase/migrations"
statement_migration=("$migrations"/*_add_finance_counterparty_statement.sql)
[[ ${#statement_migration[@]} -eq 1 && -f "${statement_migration[0]}" ]]
[[ "$socket" == /* && -S "$socket" ]]

docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$socket" "$@"
)

container=$(docker_local run --detach --pull=never --network none \
  --read-only --cap-drop ALL --security-opt no-new-privileges --user postgres \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,mode=1777,size=256m \
  --tmpfs /var/run/postgresql:rw,nosuid,nodev,mode=1777,size=16m \
  -e PGDATA=/var/lib/postgresql/data/pgdata --entrypoint /bin/sh postgres:17 -eu -c '
    initdb --username=postgres --auth-local=trust --auth-host=reject --encoding=UTF8 --locale=C >/dev/null
    exec postgres -c listen_addresses= -c unix_socket_directories=/var/run/postgresql
  ')
[[ "$container" =~ ^[0-9a-f]{64}$ ]]
trap 'docker_local rm -f "$container" >/dev/null' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

ready=false
for ((attempt=0; attempt<30; attempt++)); do
  if docker_local exec "$container" pg_isready -q -h /var/run/postgresql -U postgres -d postgres; then
    ready=true
    break
  fi
  sleep 1
done
[[ "$ready" == true ]] || { printf '%s\n' 'Synthetic PostgreSQL test server did not start.' >&2; exit 1; }

sql() {
  docker_local exec -i "$container" psql -q -X --no-password -h /var/run/postgresql \
    -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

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

for migration in \
  20261209145312_basbar_public_schema_baseline.sql \
  20261209152106_add_finance_journal.sql \
  20261209152252_disambiguate_finance_journal_retry.sql \
  20261209152828_add_finance_journal_reversals.sql \
  20261209153131_add_finance_account_plan.sql \
  20261209153235_prevent_posting_to_inactive_finance_accounts.sql \
  20261209153857_add_finance_cash_accounts.sql \
  20261209194757_add_finance_counterparties.sql; do
  sql --single-transaction -f - < "$migrations/$migration"
done
sql --single-transaction -f - < "${statement_migration[0]}"
sql -f - < "$repo/supabase/tests/finance_counterparty_statement.sql"
printf '%s\n' 'PASS PostgreSQL 17 counterparty statement totals, roles and company isolation.'

sql --single-transaction -f - < "$migrations/20261213201759_add_department_operations.sql"
sql -f - < "$repo/supabase/tests/department_operations.sql"
printf '%s\n' 'PASS PostgreSQL 17 department operations, roles and audit.'
