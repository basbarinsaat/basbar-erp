-- Rollback-only validation in the isolated Supabase project.
-- Can also run on a clean test database after finance core migrations.
BEGIN;

INSERT INTO auth.users(id,email) VALUES
 ('b1000000-0000-4000-8000-000000000011','cash-atomic-owner-a@example.test'),
 ('b1000000-0000-4000-8000-000000000012','cash-atomic-viewer-a@example.test'),
 ('b1000000-0000-4000-8000-000000000013','cash-atomic-owner-b@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('b2000000-0000-4000-8000-000000000011','ATOMIC-A','Atomik Kasa Test A'),
 ('b2000000-0000-4000-8000-000000000012','ATOMIC-B','Atomik Kasa Test B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('b2000000-0000-4000-8000-000000000011','b1000000-0000-4000-8000-000000000011','owner'),
 ('b2000000-0000-4000-8000-000000000011','b1000000-0000-4000-8000-000000000012','viewer'),
 ('b2000000-0000-4000-8000-000000000012','b1000000-0000-4000-8000-000000000013','owner');

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
  ca uuid := 'b2000000-0000-4000-8000-000000000011';
  cb uuid := 'b2000000-0000-4000-8000-000000000012';
  denied boolean;
  oldaudit bigint;
  changed_count integer;
BEGIN
  PERFORM set_config('request.jwt.claim.sub',
    'b1000000-0000-4000-8000-000000000011',true);

  changed_count := public.initialize_finance_cash_control_accounts(ca,false);
  IF changed_count <> 2
    OR EXISTS(SELECT 1 FROM public.finance_accounts WHERE company_id=ca)
  THEN
    RAISE EXCEPTION 'Dry-run must return missing count without any writes';
  END IF;

  changed_count := public.initialize_finance_cash_control_accounts(ca,true);
  IF changed_count <> 2
    OR (SELECT count(*) FROM public.finance_accounts
        WHERE company_id=ca AND code IN ('100','102'))<>2
  THEN
    RAISE EXCEPTION 'Atomic initialization must create two accounts';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM public.finance_accounts
    WHERE company_id=ca AND code='100' AND kind='asset'
      AND cash_kind='cash' AND is_active)
    OR NOT EXISTS(SELECT 1 FROM public.finance_accounts
    WHERE company_id=ca AND code='102' AND kind='asset'
      AND cash_kind='bank' AND is_active)
  THEN
    RAISE EXCEPTION 'Expected Kasa / Bankalar classification missing';
  END IF;

  SELECT count(*) INTO oldaudit FROM public.audit_logs
  WHERE company_id=ca AND action='finance_cash_control_initialized';

  changed_count := public.initialize_finance_cash_control_accounts(ca,true);
  IF changed_count <> 0 THEN
    RAISE EXCEPTION 'Repeated initialization created new data';
  END IF;
  changed_count := public.initialize_finance_cash_control_accounts(ca,false);
  IF oldaudit<>2 OR changed_count<>0
    OR (SELECT count(*) FROM public.audit_logs
        WHERE company_id=ca AND action='finance_cash_control_initialized')<>oldaudit
  THEN
    RAISE EXCEPTION 'Repeated initialization must not create extra audit or accounts';
  END IF;

  -- Non-owner viewer should not be able to probe or write any company.
  PERFORM set_config('request.jwt.claim.sub',
    'b1000000-0000-4000-8000-000000000012',true);
  denied:=false;
  BEGIN
    PERFORM public.initialize_finance_cash_control_accounts(ca,false);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Viewer was allowed to preview'; END IF;
  denied:=false;
  BEGIN
    PERFORM public.initialize_finance_cash_control_accounts(ca,true);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Viewer initialized finance accounts'; END IF;

  -- A's owner cannot modify B's accounts.
  PERFORM set_config('request.jwt.claim.sub',
    'b1000000-0000-4000-8000-000000000011',true);
  denied:=false;
  BEGIN
    PERFORM public.initialize_finance_cash_control_accounts(cb,true);
  EXCEPTION WHEN insufficient_privilege THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Cross-company setup succeeded'; END IF;

  -- Insert a conflicting liability account in B, then verify atomic rollback.
  PERFORM set_config('request.jwt.claim.sub',
    'b1000000-0000-4000-8000-000000000013',true);
  PERFORM public.save_finance_account(
    cb,'102','İnceleme Gerektiren Hesap','liability',true
  );
  denied:=false;
  BEGIN
    PERFORM public.initialize_finance_cash_control_accounts(cb,true);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN
    RAISE EXCEPTION 'Conflict must stop the transaction';
  END IF;
  IF EXISTS(SELECT 1 FROM public.finance_accounts WHERE company_id=cb AND code='100')
     OR NOT EXISTS(SELECT 1 FROM public.finance_accounts
                   WHERE company_id=cb AND code='102' AND kind='liability')
     OR EXISTS(SELECT 1 FROM public.audit_logs
               WHERE company_id=cb AND action='finance_cash_control_initialized')
  THEN
    RAISE EXCEPTION 'Conflict partially wrote account 100 or audit';
  END IF;
  denied:=false;
  BEGIN
    PERFORM public.initialize_finance_cash_control_accounts(cb,false);
  EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
  END;
  IF NOT denied THEN RAISE EXCEPTION 'Dry-run should report conflicting account'; END IF;

  -- RLS correctly hides company A from B's owner; switch back to A.
  PERFORM set_config('request.jwt.claim.sub',
    'b1000000-0000-4000-8000-000000000011',true);
  -- A's completed setup must remain independent of B's conflicting chart.
  IF (SELECT count(*) FROM public.finance_accounts WHERE company_id=ca)<>2
  THEN RAISE EXCEPTION 'Unrelated company records altered'; END IF;

  IF has_function_privilege('anon',
    'public.initialize_finance_cash_control_accounts(uuid,boolean)','EXECUTE')
  THEN RAISE EXCEPTION 'Anonymous principal can initialize finance chart'; END IF;
END
$test$;

ROLLBACK;
SELECT 'Atomic 100/102 initialization, idempotency, rollback and RLS passed' AS result;
