-- Run against the isolated Supabase project. Fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
 ('95000000-0000-4000-8000-000000000001','cash-fixture-owner@example.test'),
 ('95000000-0000-4000-8000-000000000002','cash-fixture-bank@example.test'),
 ('95000000-0000-4000-8000-000000000003','cash-fixture-other@example.test');
INSERT INTO public.companies (id, code, name) VALUES
 ('96000000-0000-4000-8000-000000000001','CASH-FIX-A','Banka ve kasa test şirketi A'),
 ('96000000-0000-4000-8000-000000000002','CASH-FIX-B','Banka ve kasa test şirketi B');
INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
 ('96000000-0000-4000-8000-000000000001','95000000-0000-4000-8000-000000000001','owner'),
 ('96000000-0000-4000-8000-000000000001','95000000-0000-4000-8000-000000000002','viewer'),
 ('96000000-0000-4000-8000-000000000002','95000000-0000-4000-8000-000000000003','owner');
INSERT INTO public.departments (id, company_id, code, name) VALUES
 ('97000000-0000-4000-8000-000000000001','96000000-0000-4000-8000-000000000001','BNK','Banka test departmanı');
INSERT INTO public.department_memberships (company_id, department_id, user_id, role) VALUES
 ('96000000-0000-4000-8000-000000000001','97000000-0000-4000-8000-000000000001',
  '95000000-0000-4000-8000-000000000002','viewer');

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := '96000000-0000-4000-8000-000000000001';
    company_b constant uuid := '96000000-0000-4000-8000-000000000002';
    fixture_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    outflow_id uuid;
    transfer_id uuid;
    reversed_id uuid;
    report jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000001',true);
    PERFORM public.save_finance_account(company_a,'100','Kasa','asset',true);
    PERFORM public.save_finance_account(company_a,'102','Banka','asset',true);
    PERFORM public.save_finance_account(company_a,'120','Alıcılar','asset',true);
    PERFORM public.save_finance_account(company_a,'600','Gelir','revenue',true);

    IF public.set_finance_cash_account(company_a,'100','cash') IS DISTINCT FROM '100'
       OR public.set_finance_cash_account(company_a,'102','bank') IS DISTINCT FROM '102' THEN
        RAISE EXCEPTION 'Expected company cash and bank classifications';
    END IF;
    PERFORM public.set_finance_cash_account(company_a,'120','bank');
    PERFORM public.set_finance_cash_account(company_a,'120',NULL);

    IF (SELECT count(*) FROM public.audit_logs WHERE company_id=company_a
        AND action='finance_cash_account_configured') <> 4 THEN
        RAISE EXCEPTION 'Expected classification and removal audit records';
    END IF;

    BEGIN
        PERFORM public.set_finance_cash_account(company_a,'600','bank');
        RAISE EXCEPTION 'Expected non-asset classification rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.set_finance_cash_account(company_a,'102','other');
        RAISE EXCEPTION 'Expected invalid cash kind rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','120','100.25','Banka tahsilatı','CASH-FIX-1');
    transfer_id := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '100','102','20.10','Kasaya aktarım','CASH-FIX-2');
    outflow_id := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '770','102','10.15','Ödeme','CASH-FIX-3');
    reversed_id := public.reverse_finance_journal_entry(company_a,outflow_id,'Ödeme düzeltmesi');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'USD',
        '102','120','7.95','USD tahsilatı','CASH-FIX-4');

    PERFORM set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000003',true);
    PERFORM public.save_finance_account(company_b,'102','Diğer banka','asset',true);
    PERFORM public.set_finance_cash_account(company_b,'102','bank');
    PERFORM public.post_finance_journal_entry(company_b,gen_random_uuid(),fixture_day,'TRY',
        '102','120','999.99','Diğer şirket tahsilatı','CASH-FIX-1');

    PERFORM set_config('request.jwt.claim.sub','95000000-0000-4000-8000-000000000002',true);
    report := public.get_finance_cash_accounts(company_a,'TRY');
    IF jsonb_array_length(report->'accounts') IS DISTINCT FROM 2
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'accounts') AS a
           WHERE a->>'code'='102' AND a->>'kind'='bank' AND (a->>'balance')::numeric=80.15
       )
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'accounts') AS a
           WHERE a->>'code'='100' AND a->>'kind'='cash' AND (a->>'balance')::numeric=20.10
       )
       OR jsonb_array_length(report->'movements') IS DISTINCT FROM 5
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'movements') AS j
           WHERE j->>'id'=transfer_id::text AND j->>'code'='100' AND (j->>'amount')::numeric=20.10
       )
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'movements') AS j
           WHERE j->>'id'=transfer_id::text AND j->>'code'='102' AND (j->>'amount')::numeric=-20.10
       )
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'movements') AS j
           WHERE j->>'id'=reversed_id::text AND j->>'code'='102' AND (j->>'amount')::numeric=10.15
       ) THEN
        RAISE EXCEPTION 'Unexpected bank/cash movements or balances';
    END IF;

    report := public.get_finance_cash_accounts(company_a,'USD');
    IF jsonb_array_length(report->'movements') IS DISTINCT FROM 1
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'accounts') AS a
           WHERE a->>'code'='102' AND (a->>'balance')::numeric=7.95
       )
       OR public.get_finance_cash_accounts(company_a,'EUR')->'movements' IS DISTINCT FROM '[]'::jsonb THEN
        RAISE EXCEPTION 'Expected independent currency balances and movements';
    END IF;

    BEGIN
        PERFORM public.set_finance_cash_account(company_a,'102','cash');
        RAISE EXCEPTION 'Expected bank viewer classification denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_cash_accounts(company_b,'TRY');
        RAISE EXCEPTION 'Expected cross-company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_journal(company_a,'TRY');
        RAISE EXCEPTION 'Expected bank viewer to lack general journal permissions';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Bank and cash classification, audit, balances, currency, reversals and roles verified' AS result;
