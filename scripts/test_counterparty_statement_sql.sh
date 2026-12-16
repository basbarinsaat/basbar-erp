#!/usr/bin/env bash
set -Eeuo pipefail

repo=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
socket=${BASBAR_STATEMENT_DOCKER_SOCKET:-/var/run/docker.sock}
migrations="$repo/supabase/migrations"
statement_migration=("$migrations"/*_add_finance_counterparty_statement.sql)
image=${BASBAR_STATEMENT_POSTGRES_IMAGE:-postgres:17}
initdb_locale=(--locale=C)
if [[ "$image" =~ ^(supabase/postgres|public\.ecr\.aws/supabase/postgres)@sha256:[0-9a-f]{64}$ ]]; then
  initdb_locale=(--locale-provider=icu --icu-locale=en-US --locale=en_US.UTF-8)
elif [[ "$image" != postgres:17 ]]; then
  printf '%s\n' 'Use postgres:17 or an official Supabase PostgreSQL image pinned by SHA-256 digest.' >&2
  exit 1
fi
[[ ${#statement_migration[@]} -eq 1 && -f "${statement_migration[0]}" ]]
[[ "$socket" == /* && -S "$socket" ]]

docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$socket" "$@"
)

image_details=$(docker_local image inspect --format \
  '{{.Id}}{{range $path, $volume := index .Config "Volumes"}}{{println}}{{print $path}}{{end}}' "$image")
mapfile -t image_fields <<<"$image_details"
image_id=${image_fields[0]}
[[ "$image_id" =~ ^sha256:[0-9a-f]{64}$ ]]
for volume in "${image_fields[@]:1}"; do
  case "$volume" in
    /var/lib/postgresql/data|/var/run/postgresql|/tmp) ;;
    *) printf '%s\n' 'The PostgreSQL image declares a volume without an in-memory override.' >&2; exit 1 ;;
  esac
done

container=$(docker_local run --detach --pull=never --network none \
  --no-healthcheck --read-only --cap-drop ALL --security-opt no-new-privileges --user postgres \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,mode=1777,size=256m \
  --tmpfs /var/run/postgresql:rw,nosuid,nodev,mode=1777,size=16m \
  --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=64m \
  -e PGDATA=/var/lib/postgresql/data/pgdata --entrypoint /bin/sh "$image_id" -eu -c '
    initdb --username=postgres --auth-local=trust --auth-host=reject --encoding=UTF8 "$@" >/dev/null
    exec postgres -c listen_addresses= -c unix_socket_directories=/var/run/postgresql
  ' finance-test-init "${initdb_locale[@]}")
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
DO $$ BEGIN
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'Finance acceptance requires PostgreSQL 17';
  END IF;
END $$;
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
  20261209152500_add_finance_trial_balance.sql \
  20261209152828_add_finance_journal_reversals.sql \
  20261209153131_add_finance_account_plan.sql \
  20261209153235_prevent_posting_to_inactive_finance_accounts.sql \
  20261209153538_add_finance_income_report.sql \
  20261209153857_add_finance_cash_accounts.sql \
  20261209194757_add_finance_counterparties.sql \
  20261209195802_add_finance_invoice_tracking.sql \
  20261210151735_initialize_finance_cash_control_accounts_atomically.sql \
  20261210151817_add_construction_project_cost_ledger.sql \
  20261210151821_add_bank_statement_import_ledger.sql \
  20261210151825_add_cheque_match_review_queue.sql \
  20261211081838_add_received_instrument_custody_unverified.sql \
  20261211082347_expand_existing_finance_invoice_overview.sql \
  20261211082537_version_invoice_overview_source_limit.sql; do
  sql --single-transaction -f - < "$migrations/$migration"
done
sql --single-transaction -f - < "${statement_migration[0]}"
sql --single-transaction -f - < "$migrations/20261213201759_add_department_operations.sql"
sql --single-transaction -f - < "$migrations/20261215145843_add_finance_monthly_budget.sql"
sql --single-transaction -f - < "$migrations/20261215145914_add_finance_invoice_source_reversal.sql"

for scenario in finance_journal finance_journal_reversals finance_account_plan finance_trial_balance \
  finance_income_report finance_cash_accounts finance_cash_control_atomic finance_counterparties \
  finance_counterparty_statement finance_monthly_budget finance_invoices finance_invoice_limit_upgrade \
  construction_project_cost_ledger finance_bank_statement_imports project_cheque_match_reviews \
  received_instrument_custody department_operations; do
  sql -f - < "$repo/supabase/tests/$scenario.sql"
  printf 'PASS PostgreSQL 17 %s\n' "$scenario"
done
