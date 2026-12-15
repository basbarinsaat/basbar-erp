-- BAŞBAR ERP | BANK-STATEMENT-ONLY, UNVERIFIED ARCHIVE RELEASE CANDIDATE
-- NOT AN AUTOMATIC MIGRATION. Requires a new verified production backup,
-- isolated rollback proof, review and the user's explicit approval.
-- No bank-source verification, journal posting, cheque clearing or payouts.
-- Based on 20261210151821_add_bank_statement_import_ledger.sql,
-- deliberately excluding unrelated project-cheque permission mutations.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $bank_preflight$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'companies','company_memberships','departments','department_memberships',
    'finance_accounts','audit_logs'
  ] LOOP
    IF to_regclass('public.' || table_name) IS NULL THEN
      RAISE EXCEPTION 'Required finance core table missing: %',table_name;
    END IF;
  END LOOP;
  IF to_regclass('auth.users') IS NULL
     OR to_regprocedure('auth.uid()') IS NULL THEN
    RAISE EXCEPTION 'Supabase Auth prerequisites are missing';
  END IF;
  IF to_regclass('public.finance_bank_statement_imports') IS NOT NULL
     OR to_regclass('public.finance_bank_statement_rows') IS NOT NULL
     OR to_regprocedure('public.can_access_bank_statement(uuid,boolean)') IS NOT NULL
     OR to_regprocedure('public.import_finance_bank_statement(uuid,text,text,text,text,jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'Bank statement archive already exists: do not overwrite or replay';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute a
    WHERE a.attrelid = to_regclass('public.finance_accounts')
      AND a.attname='cash_kind' AND NOT a.attisdropped
  ) THEN
    RAISE EXCEPTION 'Finance accounts lack cash_kind: migration mismatch';
  END IF;
  -- Existing project cheque clearance must not remain callable with a
  -- user-typed bank reference. Never revoke permissions on unrelated
  -- functions here: block the release and reconcile separately instead.
  IF to_regprocedure('public.clear_project_cost_cheque(uuid,uuid,date,text)') IS NOT NULL THEN
    IF has_function_privilege('anon',
         'public.clear_project_cost_cheque(uuid,uuid,date,text)', 'EXECUTE')
       OR has_function_privilege('authenticated',
         'public.clear_project_cost_cheque(uuid,uuid,date,text)', 'EXECUTE') THEN
      RAISE EXCEPTION 'Unsafe historical manual cheque-clearance privilege; stop release';
    END IF;
  END IF;
END
$bank_preflight$;

-- Bank statement intake: unverified source records only. Never posts a journal
-- entry or marks an issued cheque as cleared. Apply only after isolated review.
CREATE TABLE public.finance_bank_statement_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  bank_account_code text NOT NULL,
  currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
  source_name text NOT NULL CHECK (char_length(source_name) BETWEEN 1 AND 180),
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  data_digest text NOT NULL CHECK (data_digest ~ '^[0-9a-f]{32}$'),
  source_status text NOT NULL DEFAULT 'unverified'
    CHECK (source_status = 'unverified'),
  imported_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id,bank_account_code)
    REFERENCES public.finance_accounts(company_id,code),
  UNIQUE (company_id,bank_account_code,id),
  UNIQUE (company_id,bank_account_code,source_sha256)
);

CREATE TABLE public.finance_bank_statement_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  bank_account_code text NOT NULL,
  import_id uuid NOT NULL,
  bank_transaction_id text NOT NULL
    CHECK (char_length(bank_transaction_id) BETWEEN 6 AND 120),
  transaction_date date NOT NULL,
  currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
  signed_amount numeric(18,2) NOT NULL CHECK (signed_amount <> 0),
  description text NOT NULL DEFAULT ''
    CHECK (char_length(description) <= 1000),
  imported_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id,bank_account_code,import_id)
    REFERENCES public.finance_bank_statement_imports(company_id,bank_account_code,id),
  UNIQUE (company_id,bank_account_code,id),
  UNIQUE (company_id,bank_account_code,bank_transaction_id)
);

CREATE INDEX finance_bank_statement_imports_company_idx ON
  public.finance_bank_statement_imports(company_id,bank_account_code,imported_at DESC);
CREATE INDEX finance_bank_statement_rows_outgoings_idx ON
  public.finance_bank_statement_rows(company_id,currency,transaction_date DESC)
  WHERE signed_amount < 0;

ALTER TABLE public.finance_bank_statement_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_bank_statement_rows ENABLE ROW LEVEL SECURITY;

-- Independent company membership and role check. A project department user
-- does not automatically gain company-wide bank statement access.
CREATE FUNCTION public.can_access_bank_statement(
  p_company_id uuid, p_write boolean DEFAULT false
)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $sql$
  SELECT EXISTS(
    SELECT 1 FROM public.company_memberships m
    JOIN public.companies c ON c.id = m.company_id
    WHERE m.company_id = p_company_id AND m.user_id = (SELECT auth.uid())
      AND m.is_active AND c.is_active
      AND (
        m.role IN ('owner','admin')
        OR EXISTS(
          SELECT 1 FROM public.department_memberships dm
          JOIN public.departments d
            ON d.id=dm.department_id AND d.company_id=dm.company_id
          WHERE dm.company_id=m.company_id AND dm.user_id=m.user_id
            AND dm.is_active AND d.is_active AND d.code IN ('FIN','BNK')
            AND (NOT p_write OR dm.role='manager')
        )
      )
  );
$sql$;

CREATE POLICY finance_bank_statement_imports_read ON
  public.finance_bank_statement_imports
  FOR SELECT TO authenticated
  USING (public.can_access_bank_statement(company_id,false));
CREATE POLICY finance_bank_statement_rows_read ON
  public.finance_bank_statement_rows
  FOR SELECT TO authenticated
  USING (public.can_access_bank_statement(company_id,false));

REVOKE ALL ON TABLE public.finance_bank_statement_imports,
  public.finance_bank_statement_rows FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.finance_bank_statement_imports,
  public.finance_bank_statement_rows TO authenticated;

CREATE FUNCTION public.import_finance_bank_statement(
  p_company_id uuid,
  p_bank_account_code text,
  p_currency text,
  p_source_name text,
  p_source_sha256 text,
  p_rows jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $plpgsql$
DECLARE
  v_code text := upper(btrim(p_bank_account_code));
  v_source_name text := btrim(p_source_name);
  v_sha text := lower(btrim(p_source_sha256));
  v_digest text;
  v_existing_digest text;
  v_import_id uuid;
  v_row jsonb;
  v_id text;
  v_date_str text;
  v_date date;
  v_amount_str text;
  v_amount numeric(18,2);
  v_description text;
  v_existing public.finance_bank_statement_rows%ROWTYPE;
  v_inserted uuid;
  v_inserted_count int := 0;
  v_reused_count int := 0;
  v_total int;
  v_seen_ids text[] := ARRAY[]::text[];
BEGIN
  IF auth.uid() IS NULL OR
     public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Banka ekstresi aktarım yetkiniz yok'
      USING ERRCODE='42501';
  END IF;

  IF coalesce(v_code,'') !~ '^[0-9][0-9A-Z.-]{0,31}$'
    OR p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
    OR char_length(coalesce(v_source_name,'')) NOT BETWEEN 1 AND 180
    OR coalesce(v_sha,'') !~ '^[0-9a-f]{64}$'
    OR p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array'
    OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 1000
  THEN
    RAISE EXCEPTION 'Banka ekstresi dosyası/formatı geçersiz'
      USING ERRCODE='22023';
  END IF;

  IF NOT EXISTS(
    SELECT 1 FROM public.finance_accounts
    WHERE company_id=p_company_id AND code=v_code
      AND cash_kind='bank' AND is_active
  ) THEN
    RAISE EXCEPTION 'Seçili şirkette aktif banka hesabı bulunamadı'
      USING ERRCODE='22023';
  END IF;

  v_total := jsonb_array_length(p_rows);
  v_digest := md5(p_rows::text);

  -- Unique key serializes concurrent identical files. Retried files are
  -- idempotent ONLY when their canonical row payload is identical.
  INSERT INTO public.finance_bank_statement_imports (
    company_id,bank_account_code,currency,source_name,source_sha256,
    data_digest,imported_by
  ) VALUES (
    p_company_id,v_code,p_currency,v_source_name,v_sha,
    v_digest,auth.uid()
  ) ON CONFLICT DO NOTHING
  RETURNING id INTO v_import_id;

  IF v_import_id IS NULL THEN
    SELECT id,data_digest INTO v_import_id,v_existing_digest
    FROM public.finance_bank_statement_imports
    WHERE company_id=p_company_id AND bank_account_code=v_code
      AND source_sha256=v_sha AND currency=p_currency;
    IF v_import_id IS NULL OR v_existing_digest<>v_digest THEN
      RAISE EXCEPTION 'Ekstre dosya özeti çelişiyor veya farklı para biriminde'
        USING ERRCODE='23505';
    END IF;
    RETURN jsonb_build_object('import_id',v_import_id,
      'inserted',0,'reused',v_total,'already_imported',true);
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    IF jsonb_typeof(v_row)<>'object' THEN
      RAISE EXCEPTION 'Ekstre satırı nesne olmalıdır' USING ERRCODE='22023';
    END IF;
    v_id := btrim(v_row->>'transaction_id');
    IF v_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'Tek dosyada mükerrer banka hareketi'
        USING ERRCODE='23505';
    END IF;
    v_seen_ids := array_append(v_seen_ids,v_id);
    v_date_str := v_row->>'date';
    v_amount_str := v_row->>'signed_amount';
    v_description := coalesce(v_row->>'description','');

    IF char_length(coalesce(v_id,'')) NOT BETWEEN 6 AND 120
      OR coalesce(v_date_str,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      OR coalesce(v_amount_str,'') !~ '^-?[0-9]{1,16}(\.[0-9]{1,2})?$'
      OR char_length(v_description)>1000
    THEN
      RAISE EXCEPTION 'Eksik veya hatalı ekstre işlem bilgisi'
        USING ERRCODE='22023';
    END IF;

    v_date := v_date_str::date;
    v_amount := v_amount_str::numeric;
    IF v_amount=0 OR v_date < '2005-01-01'::date
      OR v_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
    THEN
      RAISE EXCEPTION 'Ekstre tutarı veya tarihi geçersiz'
        USING ERRCODE='22023';
    END IF;

    INSERT INTO public.finance_bank_statement_rows(
      company_id,bank_account_code,import_id,bank_transaction_id,
      transaction_date,currency,signed_amount,description
    ) VALUES (
      p_company_id,v_code,v_import_id,v_id,v_date,p_currency,
      v_amount,v_description
    ) ON CONFLICT DO NOTHING RETURNING id INTO v_inserted;

    IF v_inserted IS NULL THEN
      SELECT * INTO v_existing
      FROM public.finance_bank_statement_rows
      WHERE company_id=p_company_id AND bank_account_code=v_code
        AND bank_transaction_id=v_id;
      IF NOT FOUND OR v_existing.currency<>p_currency
        OR v_existing.transaction_date<>v_date
        OR v_existing.signed_amount<>v_amount
        OR v_existing.description<>v_description
      THEN
        RAISE EXCEPTION 'Banka hareket no farklı içerikle yeniden gönderildi: %',v_id
          USING ERRCODE='23505';
      END IF;
      v_reused_count := v_reused_count + 1;
    ELSE
      v_inserted_count := v_inserted_count + 1;
    END IF;
  END LOOP;

  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES (p_company_id,auth.uid(),'finance_bank_statement_imported',
    'finance_bank_statement_imports',v_import_id::text,
    jsonb_build_object('bank_account_code',v_code,
      'currency',p_currency,'inserted',v_inserted_count,
      'reused',v_reused_count,'source_sha256',v_sha,
      'source_status','unverified'));

  RETURN jsonb_build_object('import_id',v_import_id,
    'inserted',v_inserted_count,'reused',v_reused_count,
    'already_imported',false);
END
$plpgsql$;

REVOKE ALL ON FUNCTION public.can_access_bank_statement(uuid,boolean)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.can_access_bank_statement(uuid,boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.import_finance_bank_statement(uuid,text,text,text,text,jsonb)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.import_finance_bank_statement(uuid,text,text,text,text,jsonb)
  TO authenticated;

DO $bank_postflight$
DECLARE
  fn regprocedure;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class
     WHERE oid='public.finance_bank_statement_imports'::regclass AND relrowsecurity)
     OR NOT EXISTS (SELECT 1 FROM pg_class
     WHERE oid='public.finance_bank_statement_rows'::regclass AND relrowsecurity)
  THEN
    RAISE EXCEPTION 'Bank archive RLS not active';
  END IF;
  IF has_table_privilege('anon','public.finance_bank_statement_imports','SELECT')
     OR has_table_privilege('anon','public.finance_bank_statement_rows','SELECT')
     OR has_table_privilege('authenticated','public.finance_bank_statement_imports','INSERT')
     OR has_table_privilege('authenticated','public.finance_bank_statement_rows','INSERT')
     OR NOT has_table_privilege('authenticated','public.finance_bank_statement_imports','SELECT')
     OR NOT has_table_privilege('authenticated','public.finance_bank_statement_rows','SELECT') THEN
    RAISE EXCEPTION 'Bank archive table privileges not secure';
  END IF;
  IF (SELECT count(*) FROM pg_policies
      WHERE schemaname='public'
        AND (tablename='finance_bank_statement_imports'
             OR tablename='finance_bank_statement_rows')
        AND roles='{authenticated}' AND cmd='SELECT') <> 2 THEN
    RAISE EXCEPTION 'Bank archive company-scoped RLS policies missing';
  END IF;
  fn:=to_regprocedure('public.can_access_bank_statement(uuid,boolean)');
  IF fn IS NULL OR has_function_privilege('anon',fn,'EXECUTE')
     OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid=fn::oid) THEN
    RAISE EXCEPTION 'Bank authorization function has unsafe privileges';
  END IF;
  fn:=to_regprocedure('public.import_finance_bank_statement(uuid,text,text,text,text,jsonb)');
  IF fn IS NULL OR has_function_privilege('anon',fn,'EXECUTE')
     OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
     OR NOT (SELECT prosecdef FROM pg_proc WHERE oid=fn::oid)
     OR NOT EXISTS (
       SELECT 1 FROM pg_proc
       WHERE oid=fn::oid AND 'search_path=""'=ANY(proconfig)
     ) THEN
    RAISE EXCEPTION 'Bank import RPC privileges or search_path unsafe';
  END IF;
  IF EXISTS (SELECT 1 FROM public.finance_bank_statement_imports)
     OR EXISTS (SELECT 1 FROM public.finance_bank_statement_rows) THEN
    RAISE EXCEPTION 'Unverified archive unexpectedly contains rows at installation';
  END IF;
END
$bank_postflight$;
COMMIT;
