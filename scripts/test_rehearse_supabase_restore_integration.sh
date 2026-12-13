#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Opt-in test using only synthetic rows and a preloaded, local PostgreSQL 17 image.
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
runner="$script_dir/rehearse_supabase_restore.sh"
docker_socket=${BASBAR_BACKUP_DOCKER_SOCKET:-/var/run/docker.sock}

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$docker_socket" "$@"
)

command -v docker >/dev/null && [[ "$docker_socket" == /* && -S "$docker_socket" ]] ||
  fail 'A local Unix Docker socket is required.'
docker_local image inspect postgres:17 >/dev/null 2>&1 ||
  fail 'The postgres:17 image must already be available locally.'

scratch=$(mktemp -d /tmp/basbar-restore-integration.XXXXXX)
origin_id=
cleanup() {
  local status=$?
  if [[ -n "$origin_id" ]] && ! docker_local rm -f "$origin_id" >/dev/null; then
    printf '%s\n' 'Could not confirm removal of the synthetic source container.' >&2
    status=1
  fi
  rm -rf -- "$scratch" || status=1
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

origin_id=$(docker_local run --rm --detach --pull=never --network none --log-driver none \
  --label com.basbar.purpose=rental-restore-fixture \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,nodev,size=256m \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17 postgres -c listen_addresses=)

wait_for_postgres() {
  local attempt
  for ((attempt=0; attempt<30; attempt++)); do
    if docker_local exec "$origin_id" sh -c 'test "$(cat /proc/1/comm)" = postgres' >/dev/null 2>&1 &&
       docker_local exec "$origin_id" pg_isready -q -U postgres -d postgres; then
      return 0
    fi
    sleep 1
  done
  fail 'The synthetic PostgreSQL source did not become ready.'
}
wait_for_postgres

source_sql() {
  docker_local exec -i "$origin_id" psql -X --no-password -U postgres -d postgres \
    -v ON_ERROR_STOP=1 "$@" >/dev/null
}

source_sql <<'SQL'
CREATE ROLE authenticated NOLOGIN;
CREATE TABLE public.companies (id int PRIMARY KEY);
CREATE TABLE public.company_memberships (company_id int REFERENCES public.companies);
CREATE TABLE public.properties (
  id int,
  company_id int REFERENCES public.companies,
  PRIMARY KEY (id, company_id)
);
CREATE TABLE public.tenants (
  id int,
  company_id int REFERENCES public.companies,
  PRIMARY KEY (id, company_id)
);
CREATE TABLE public.lease_contracts (
  id int,
  company_id int REFERENCES public.companies,
  property_id int,
  tenant_id int,
  PRIMARY KEY (id, company_id),
  CONSTRAINT lease_property_fk FOREIGN KEY (property_id, company_id) REFERENCES public.properties,
  FOREIGN KEY (tenant_id, company_id) REFERENCES public.tenants
);
CREATE TABLE public.rent_accruals (
  id int,
  company_id int REFERENCES public.companies,
  lease_id int,
  amount numeric,
  currency text,
  PRIMARY KEY (id, company_id),
  UNIQUE (id, company_id, lease_id, currency),
  FOREIGN KEY (lease_id, company_id) REFERENCES public.lease_contracts
);
CREATE TABLE public.rent_collections (LIKE public.rent_accruals INCLUDING ALL);
ALTER TABLE public.rent_collections
  ADD FOREIGN KEY (lease_id, company_id) REFERENCES public.lease_contracts;
CREATE TABLE public.rent_collection_allocations (
  company_id int REFERENCES public.companies,
  lease_id int,
  accrual_id int,
  collection_id int,
  currency text,
  FOREIGN KEY (accrual_id, company_id, lease_id, currency) REFERENCES public.rent_accruals(id, company_id, lease_id, currency),
  CONSTRAINT allocation_collection_fk FOREIGN KEY (collection_id, company_id, lease_id, currency)
    REFERENCES public.rent_collections(id, company_id, lease_id, currency)
);
CREATE TABLE public.rent_increases (
  company_id int REFERENCES public.companies,
  lease_id int,
  FOREIGN KEY (lease_id, company_id) REFERENCES public.lease_contracts
);
CREATE TABLE public.audit_logs (company_id int REFERENCES public.companies);
DO $enable$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'companies', 'company_memberships', 'properties', 'tenants', 'lease_contracts',
    'rent_accruals', 'rent_collections', 'rent_collection_allocations', 'rent_increases', 'audit_logs'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
  END LOOP;
END;
$enable$;
CREATE POLICY tenant_marker ON public.companies TO authenticated USING (id = 1);
INSERT INTO public.companies VALUES (1), (2);
INSERT INTO public.company_memberships VALUES (1), (2);
INSERT INTO public.properties VALUES (1, 1), (2, 2);
INSERT INTO public.tenants VALUES (1, 1), (2, 2);
INSERT INTO public.lease_contracts VALUES (1, 1, 1, 1), (2, 2, 2, 2);
INSERT INTO public.rent_accruals VALUES (1, 1, 1, 20.02, 'TRY'), (2, 2, 2, 700.01, 'USD');
INSERT INTO public.rent_collections VALUES (1, 1, 1, 20.02, 'TRY'), (2, 2, 2, 700.01, 'USD');
INSERT INTO public.rent_collection_allocations VALUES (1, 1, 1, 1, 'TRY'), (2, 2, 2, 2, 'USD');
INSERT INTO public.rent_increases VALUES (1, 1), (2, 2);
INSERT INTO public.audit_logs VALUES (1), (2);
SQL

create_archive() {
  local destination=$1
  mkdir -- "$destination"
  docker_local exec "$origin_id" pg_dump --no-password -U postgres -d postgres -Fc --no-owner --no-acl \
    >"$destination/database.dump"
  (
    cd -- "$destination"
    sha256sum database.dump >SHA256SUMS
    # The restore tool requires this project scope marker. The dump contains synthetic rows only.
    printf 'project=hpsyrxealsizqrxyjuoc\ndatabase=postgres\nformat=postgresql-custom\nverification=archive-list-full-decode-sha256\nbytes=%s\npg_dump=%s\n' \
      "$(stat -c '%s' database.dump)" "$(docker_local exec "$origin_id" pg_dump --version)" >BACKUP_SCOPE.txt
  )
}

expect_rejection() {
  local case_name=$1 expected=$2 output
  if output=$("$runner" --archive-dir "$scratch/$case_name" --scratch-mb 256 2>&1) ||
     [[ "$output" != *"$expected"* ]]; then
    printf '%s\n' "$output" >&2
    fail "Unexpected restore result for fixture $case_name."
  fi
  printf 'PASS rejected %s\n' "$case_name"
}

schema_message='Geri yüklenen kira tabloları, RLS veya şirket bağlantıları doğrulanamadı.'
create_archive "$scratch/valid"
valid_output=$("$runner" --archive-dir "$scratch/valid" --scratch-mb 256)
[[ "$valid_output" == 'RESTORE_DRILL_PASSED: PostgreSQL 17'* ]] ||
  fail 'The valid synthetic archive did not produce the PostgreSQL 17 success marker.'
printf '%s\n' "$valid_output"

cp -r -- "$scratch/valid" "$scratch/corrupt-checksum"
printf 'Z' | dd of="$scratch/corrupt-checksum/database.dump" bs=1 conv=notrunc status=none
expect_rejection corrupt-checksum 'Arşiv SHA-256 doğrulaması başarısız.'

source_sql -c 'ALTER TABLE public.rent_increases DISABLE ROW LEVEL SECURITY;'
create_archive "$scratch/missing-rls"
expect_rejection missing-rls "$schema_message"

source_sql <<'SQL'
ALTER TABLE public.rent_increases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lease_contracts DROP CONSTRAINT lease_property_fk;
UPDATE public.lease_contracts SET property_id = 2 WHERE company_id = 1;
SQL
create_archive "$scratch/cross-company-lease"
expect_rejection cross-company-lease "$schema_message"

source_sql <<'SQL'
UPDATE public.lease_contracts SET property_id = 1 WHERE company_id = 1;
ALTER TABLE public.lease_contracts ADD CONSTRAINT lease_property_fk
  FOREIGN KEY (property_id, company_id) REFERENCES public.properties;
ALTER TABLE public.rent_collection_allocations DROP CONSTRAINT allocation_collection_fk;
UPDATE public.rent_collections SET currency = 'EUR' WHERE company_id = 1;
SQL
create_archive "$scratch/allocation-currency-mismatch"
expect_rejection allocation-currency-mismatch "$schema_message"
