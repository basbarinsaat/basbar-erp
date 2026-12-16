#!/usr/bin/env bash
# Offline PG17 acceptance; only synthetic data, no network or production secrets.
set -Eeuo pipefail
umask 077
repo=$(cd -- "$(dirname -- "$0")/.." && pwd -P)
candidate="$repo/supabase/releases/bank_statement_unverified_upgrade_candidate.sql"
migration="$repo/supabase/migrations/20261210151821_add_bank_statement_import_ledger.sql"
cash_candidate="$repo/supabase/releases/finance_cash_control_first_run_candidate.sql"
cash_migration="$repo/supabase/migrations/20261210151735_initialize_finance_cash_control_accounts_atomically.sql"
[[ -f "$candidate" && -f "$migration" && -f "$cash_candidate" && -f "$cash_migration" ]] || exit 1
socket=$(printenv BASBAR_BANK_RELEASE_DOCKER_SOCKET || printf '/var/run/docker.sock')
[[ "$socket" == /* && -S "$socket" ]] || { echo 'Local Docker required' >&2; exit 1; }
docker_local() (
  unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
  exec docker --host "unix://$socket" "$@"
)
# Original migration body is retained verbatim; project cheque permissions are
# intentionally not altered by this independent bank-only release.
node - "$candidate" "$migration" "$cash_candidate" "$cash_migration" <<'NODE'
const fs=require('fs');
const [candidatePath,migrationPath,cashCandidatePath,cashMigrationPath]=process.argv.slice(2);
const content=fs.readFileSync(candidatePath,'utf8');
const body=fs.readFileSync(migrationPath,'utf8').split(
  '-- Important: the previous manual cheque-clearance RPC')[0].trim();
if (!content.includes(body) || !content.trimEnd().endsWith('COMMIT;') ||
  content.includes('REVOKE ALL ON FUNCTION public.clear_project_cost_cheque') ||
  (content.match(/CREATE TABLE public\./g)||[]).length!==2 ||
  (content.match(/CREATE FUNCTION public\./g)||[]).length!==2)
  throw Error('Bank-only SQL candidate differs from reviewed original');
const cashCore=fs.readFileSync(cashMigrationPath,'utf8')
  .split('CREATE OR REPLACE FUNCTION public.initialize_finance_cash_control_accounts(')[1];
const assembled='CREATE FUNCTION public.initialize_finance_cash_control_accounts('+cashCore.trimEnd();
const cashCandidate=fs.readFileSync(cashCandidatePath,'utf8');
if (!cashCandidate.includes(assembled) ||
    !cashCandidate.trimEnd().endsWith('COMMIT;') ||
    cashCandidate.includes('CREATE OR REPLACE')) {
  throw Error('Cash first-run candidate differs from reviewed source');
}
NODE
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
ready=false
for ((attempt=0; attempt<30; attempt++)); do
  if docker_local exec "$container" pg_isready -q -h /var/run/postgresql -U postgres -d postgres; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]] || { echo 'Local PG17 never ready' >&2; exit 1; }
sql() {
  docker_local exec -i "$container" psql -q -X --no-password \
    -h /var/run/postgresql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}
# Missing prerequisites must fail without creating partial objects.
if sql -f - <"$candidate" >/dev/null 2>&1; then echo 'Empty release succeeded' >&2; exit 1; fi
sql <<'SQL'
DO $$ BEGIN IF to_regclass('public.finance_bank_statement_rows') IS NOT NULL THEN
 RAISE EXCEPTION 'Failed preflight leaked a table'; END IF; END $$;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.companies(id uuid PRIMARY KEY,is_active bool DEFAULT true);
CREATE TABLE public.company_memberships(
  company_id uuid, user_id uuid, role text, is_active bool DEFAULT true);
CREATE TABLE public.departments(
  id uuid PRIMARY KEY,company_id uuid,code text,is_active bool DEFAULT true);
CREATE TABLE public.department_memberships(
  company_id uuid,department_id uuid,user_id uuid,role text,is_active bool DEFAULT true);
CREATE TABLE public.finance_accounts(
  company_id uuid,code text,name text NOT NULL DEFAULT 'TEST ACCOUNT',
  kind text NOT NULL DEFAULT 'asset',cash_kind text,is_active bool DEFAULT true,
  updated_at timestamptz DEFAULT now(),
  PRIMARY KEY(company_id,code));
CREATE TABLE public.finance_counterparties(
  company_id uuid,account_code text);
CREATE TABLE public.audit_logs(
  id uuid DEFAULT gen_random_uuid(),company_id uuid,user_id uuid,
  action text,table_name text,record_id text,old_data jsonb,new_data jsonb);
CREATE FUNCTION public.can_access_finance_journal(p_company_id uuid,p_post boolean)
RETURNS boolean LANGUAGE sql STABLE AS
$journal$ SELECT EXISTS (SELECT 1 FROM public.company_memberships cm
    WHERE cm.company_id=p_company_id AND cm.user_id=auth.uid()
    AND cm.role IN ('owner','admin') AND cm.is_active) $journal$;
GRANT USAGE ON SCHEMA public,auth TO authenticated,anon;
GRANT SELECT ON public.companies,public.company_memberships,
  public.departments,public.department_memberships,public.finance_accounts
  TO authenticated;
INSERT INTO public.companies(id) VALUES
 ('00000000-0000-4000-8000-000000000101'),
 ('00000000-0000-4000-8000-000000000102');
INSERT INTO auth.users(id) VALUES
 ('00000000-0000-4000-8000-000000000201'),
 ('00000000-0000-4000-8000-000000000202'),
 ('00000000-0000-4000-8000-000000000203');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000201','owner'),
 ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000202','owner'),
 ('00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000203','viewer');
INSERT INTO public.finance_accounts(company_id,code,cash_kind) VALUES
 ('00000000-0000-4000-8000-000000000101','102.01','bank'),
 ('00000000-0000-4000-8000-000000000102','102.01','bank');
SQL
sql -f - < "$candidate"
sql -f - < "$cash_candidate"
if sql -f - < "$candidate" >/dev/null 2>&1; then echo 'Bank candidate replay succeeded' >&2; exit 1; fi
if sql -f - < "$cash_candidate" >/dev/null 2>&1; then echo 'Cash candidate replay succeeded' >&2; exit 1; fi
sql <<'SQL'
DO $check$
BEGIN
 IF (SELECT count(*) FROM pg_class WHERE oid IN
   ('public.finance_bank_statement_imports'::regclass,
    'public.finance_bank_statement_rows'::regclass) AND relrowsecurity) <> 2
 THEN RAISE EXCEPTION 'RLS missing'; END IF;
 IF has_function_privilege('anon',
      'public.import_finance_bank_statement(uuid,text,text,text,text,jsonb)','EXECUTE')
    OR has_table_privilege('anon','public.finance_bank_statement_rows','SELECT')
    OR has_table_privilege('authenticated','public.finance_bank_statement_rows','INSERT')
 THEN RAISE EXCEPTION 'Incorrect bank permissions'; END IF;
END $check$;
SQL
sql <<'SQL'
BEGIN;
SET LOCAL ROLE authenticated;
DO $synthetic$
DECLARE
 ca uuid:='00000000-0000-4000-8000-000000000101';
 cb uuid:='00000000-0000-4000-8000-000000000102';
 rows jsonb;
 ack jsonb;
 denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000201',true);
 IF public.initialize_finance_cash_control_accounts(ca,false)<>2 THEN
   RAISE EXCEPTION 'Cash control preview did not identify 2 missing accounts'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_accounts WHERE code IN ('100','102')) THEN
   RAISE EXCEPTION 'Cash control preview wrote real rows'; END IF;
 IF public.initialize_finance_cash_control_accounts(ca,true)<>2 THEN
   RAISE EXCEPTION 'Atomic control account initialization failed'; END IF;
 IF (SELECT count(*) FROM public.finance_accounts
     WHERE company_id=ca AND code IN ('100','102')
       AND cash_kind IN ('cash','bank'))<>2 THEN
   RAISE EXCEPTION 'Atomic initialization missing expected control accounts'; END IF;
 IF public.initialize_finance_cash_control_accounts(ca,true)<>0 THEN
   RAISE EXCEPTION 'Control account setup was not idempotent'; END IF;
 rows:=jsonb_build_array(jsonb_build_object(
  'transaction_id','BANK-000001','date','2026-12-10',
  'signed_amount','-125.25','description','SYNTHETIC'));
 ack:=public.import_finance_bank_statement(
  ca,'102.01','TRY','TEST.csv',repeat('a',64),rows);
 IF (ack->>'inserted')::int<>1 OR (ack->>'reused')::int<>0 THEN
  RAISE EXCEPTION 'Initial archive counts wrong'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_bank_statement_imports
     WHERE source_status <> 'unverified') THEN
   RAISE EXCEPTION 'Unverified rows were marked confirmed'; END IF;
 ack:=public.import_finance_bank_statement(
  ca,'102.01','TRY','TEST.csv',repeat('a',64),rows);
 IF (ack->>'already_imported')::boolean IS DISTINCT FROM true OR
    (ack->>'inserted')::int<>0 THEN RAISE EXCEPTION 'Replay created duplicate'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102.01','TRY','TAMPER.csv',repeat('e',64),
     jsonb_build_array(jsonb_build_object(
       'transaction_id','BANK-000001','date','2026-12-10',
       'signed_amount','-125.26','description','CHANGED')));
 EXCEPTION WHEN unique_violation THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Conflicting bank transaction ID accepted'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.import_finance_bank_statement(cb,'102.01','TRY','CROSS.csv',repeat('b',64),rows);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross company owner wrote import'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000202',true);
 IF EXISTS (SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'B owner read A company bank row'; END IF;
 IF public.can_access_bank_statement(ca,true) IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'B owner gained A company import permission'; END IF;
 ack:=public.import_finance_bank_statement(cb,'102.01','USD','B_USD.csv',
   repeat('9',64),jsonb_build_array(jsonb_build_object(
     'transaction_id','BANK-000002','date','2026-12-10',
     'signed_amount','25.01','description','INDEPENDENT USD')));
 IF (ack->>'inserted')::int<>1 THEN RAISE EXCEPTION 'Company B USD import failed'; END IF;
 IF EXISTS (SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'B sees A while reading own USD bank archive'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000203',true);
 denied:=false;
 BEGIN
  PERFORM public.import_finance_bank_statement(ca,'102.01','TRY','VIEWER.csv',repeat('c',64),rows);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Viewer imported file'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.initialize_finance_cash_control_accounts(ca,true);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Viewer initialized cash accounts'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'Viewer read bank rows'; END IF;
END $synthetic$;
ROLLBACK;
SQL
if ! sql -At -c "SELECT count(*) FROM public.finance_bank_statement_imports" | grep -Fxq 0; then
  echo 'Synthetic bank records were not rolled back' >&2; exit 1
fi
if ! sql -At -c "SELECT count(*) FROM public.finance_accounts WHERE code IN ('100','102')" | grep -Fxq 0; then
  echo 'Synthetic cash control accounts were not rolled back' >&2; exit 1
fi
if sql >/dev/null 2>&1 <<'SQL'
BEGIN READ ONLY;
SET LOCAL ROLE anon;
SELECT public.import_finance_bank_statement(
 '00000000-0000-4000-8000-000000000101','102.01','TRY','TEST.csv',
 repeat('f',64),'[]'::jsonb);
ROLLBACK;
SQL
then echo 'Anonymous RPC execution unexpectedly succeeded' >&2; exit 1; fi
echo 'PASS offline bank and cash-control release candidates: independent preflight, denied replay, RLS, two-company/three-currency contract, atomic preview/apply rollback, viewer/anon-denied.'
