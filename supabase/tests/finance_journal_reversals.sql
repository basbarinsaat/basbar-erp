-- Run against the isolated Supabase project. Fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
 ('91000000-0000-4000-8000-000000000001','finance-fixture-owner@example.test'),
 ('91000000-0000-4000-8000-000000000002','finance-fixture-viewer@example.test');
INSERT INTO public.companies (id, code, name) VALUES
 ('92000000-0000-4000-8000-000000000001','FIN-FIX-A','Mali fiş test şirketi A'),
 ('92000000-0000-4000-8000-000000000002','FIN-FIX-B','Mali fiş test şirketi B');
INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','owner'),
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002','viewer');
INSERT INTO public.departments (id, company_id, code, name) VALUES
 ('93000000-0000-4000-8000-000000000001','92000000-0000-4000-8000-000000000001','FIN','Finans test departmanı');
INSERT INTO public.department_memberships (company_id, department_id, user_id, role) VALUES
 ('92000000-0000-4000-8000-000000000001','93000000-0000-4000-8000-000000000001',
  '91000000-0000-4000-8000-000000000002','viewer');

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := '92000000-0000-4000-8000-000000000001';
    company_b constant uuid := '92000000-0000-4000-8000-000000000002';
    fixture_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    original_id uuid;
    reversed_id uuid;
    listed jsonb;
    balance jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
    original_id := public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'TRY',
        '102','120','1234.56','Sentetik fiş','REVERSE-ORIGINAL');

    BEGIN
        PERFORM public.reverse_finance_journal_entry(company_a,original_id,' ');
        RAISE EXCEPTION 'Expected empty reason rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    reversed_id := public.reverse_finance_journal_entry(company_a,original_id,'Sentetik düzeltme');
    IF reversed_id IS DISTINCT FROM public.reverse_finance_journal_entry(company_a,original_id,'Yeniden gönderim') THEN
        RAISE EXCEPTION 'Expected retry to return existing reversal';
    END IF;

    listed := public.get_finance_journal(company_a,'TRY');
    IF jsonb_array_length(listed) <> 2
       OR NOT EXISTS (
          SELECT FROM jsonb_array_elements(listed) j
          WHERE j->>'id'=original_id::text AND j->>'debit_account'='102'
            AND j->>'is_reversed'='true'
       )
       OR NOT EXISTS (
          SELECT FROM jsonb_array_elements(listed) j
          WHERE j->>'id'=reversed_id::text AND j->>'reverses_entry_id'=original_id::text
            AND j->>'debit_account'='120' AND j->>'credit_account'='102'
            AND j->>'amount'='1234.56'
       )
       OR (SELECT count(*) FROM public.audit_logs
           WHERE company_id=company_a AND action='finance_journal_reversed') <> 1 THEN
        RAISE EXCEPTION 'Unexpected reversal or audit record';
    END IF;

    balance := public.get_finance_trial_balance(company_a,'TRY',fixture_day,fixture_day);
    IF (balance->'totals'->>'closing_debit')::numeric <> 0
       OR (balance->'totals'->>'closing_credit')::numeric <> 0 THEN
        RAISE EXCEPTION 'Expected zero balance after reversal';
    END IF;

    BEGIN
        PERFORM public.reverse_finance_journal_entry(company_a,reversed_id,'Ters fişi tersle');
        RAISE EXCEPTION 'Expected nested reversal rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    BEGIN
        PERFORM public.reverse_finance_journal_entry(company_b,original_id,'Yetkisiz şirket');
        RAISE EXCEPTION 'Expected cross-company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
    BEGIN
        PERFORM public.reverse_finance_journal_entry(company_a,original_id,'Yetkisiz kullanıcı');
        RAISE EXCEPTION 'Expected finance viewer denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Reversal, original preservation, duplicate prevention, audit, balance and permissions verified' AS result;
