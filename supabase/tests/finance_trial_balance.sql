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
    balance jsonb;
    row102 jsonb;
    row120 jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day - 1, 'TRY',
        '102','120','100.01','Açılış test fişi','BALANCE-1');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'TRY',
        '120','102','40.02','Dönem test fişi','BALANCE-2');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'USD',
        '102','120','12.56','USD test fişi','BALANCE-3');

    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
    balance := public.get_finance_trial_balance(company_a,'TRY',fixture_day,fixture_day);
    row102 := balance->'rows'->0;
    row120 := balance->'rows'->1;
    IF (balance->>'period_entry_count')::integer IS DISTINCT FROM 1
       OR (row102->>'opening')::numeric IS DISTINCT FROM 100.01
       OR (row102->>'credit')::numeric IS DISTINCT FROM 40.02
       OR (row102->>'closing')::numeric IS DISTINCT FROM 59.99
       OR (row120->>'opening')::numeric IS DISTINCT FROM -100.01
       OR (row120->>'debit')::numeric IS DISTINCT FROM 40.02
       OR (row120->>'closing')::numeric IS DISTINCT FROM -59.99
       OR (balance->'totals'->>'closing_debit')::numeric IS DISTINCT FROM 59.99
       OR (balance->'totals'->>'closing_credit')::numeric IS DISTINCT FROM 59.99 THEN
        RAISE EXCEPTION 'Unexpected trial balance';
    END IF;

    IF (public.get_finance_trial_balance(company_a,'USD',fixture_day,fixture_day)->'totals'->>'debit')::numeric
       IS DISTINCT FROM 12.56 THEN
        RAISE EXCEPTION 'Unexpected USD balance';
    END IF;

    IF public.get_finance_trial_balance(company_a,'EUR',fixture_day,fixture_day)->'rows'
       IS DISTINCT FROM '[]'::jsonb THEN
        RAISE EXCEPTION 'Unexpected EUR balance';
    END IF;

    BEGIN
        PERFORM public.get_finance_trial_balance(company_a,'TRY',fixture_day,fixture_day - 1);
        RAISE EXCEPTION 'Expected invalid period rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    BEGIN
        PERFORM public.get_finance_trial_balance(company_b,'TRY',fixture_day,fixture_day);
        RAISE EXCEPTION 'Expected cross-company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Trial balance opening, movement, closing, currencies and company access verified' AS result;
