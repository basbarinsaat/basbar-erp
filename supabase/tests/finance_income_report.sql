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
    reversed_entry uuid;
    report jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
    PERFORM public.save_finance_account(company_a,'102','Banka','asset',true);
    PERFORM public.save_finance_account(company_a,'600','Gelir','revenue',true);
    PERFORM public.save_finance_account(company_a,'770','Gider','expense',true);
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','600','120.75','Gelir fişi','INCOME-FIX-1');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '770','102','40.25','Gider fişi','INCOME-FIX-2');
    reversed_entry := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','600','20','Terslenecek fiş','INCOME-FIX-3');
    PERFORM public.reverse_finance_journal_entry(company_a,reversed_entry,'Sentetik düzeltme');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day - 1,'TRY',
        '102','600','90','Önceki gün','INCOME-FIX-4');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'USD',
        '102','600','70','USD gelir','INCOME-FIX-5');

    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
    report := public.get_finance_income_report(company_a,'TRY',fixture_day,fixture_day);
    IF (report->>'revenue')::numeric IS DISTINCT FROM 120.75
       OR (report->>'expense')::numeric IS DISTINCT FROM 40.25
       OR (report->>'result')::numeric IS DISTINCT FROM 80.50
       OR (report->>'entry_count')::integer IS DISTINCT FROM 4
       OR jsonb_array_length(report->'rows') IS DISTINCT FROM 2
       OR (public.get_finance_income_report(company_a,'USD',fixture_day,fixture_day)->>'revenue')::numeric
          IS DISTINCT FROM 70
       OR public.get_finance_income_report(company_a,'EUR',fixture_day,fixture_day)->>'result' IS NOT NULL THEN
        RAISE EXCEPTION 'Unexpected classified income results';
    END IF;
    BEGIN
        PERFORM public.get_finance_income_report(company_b,'TRY',fixture_day,fixture_day);
        RAISE EXCEPTION 'Expected other company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '999','102','15','Sınıflandırılmamış fiş','INCOME-FIX-6');
    report := public.get_finance_income_report(company_a,'TRY',fixture_day,fixture_day);
    IF report->>'result' IS NOT NULL OR report->'unclassified' IS DISTINCT FROM '["999"]'::jsonb
       OR (report->>'expense')::numeric IS DISTINCT FROM 40.25 THEN
        RAISE EXCEPTION 'Expected partial report and no net result';
    END IF;
END
$checks$;

ROLLBACK;
SELECT 'Income, expense, reversals, dates, currency, missing classification and roles verified' AS result;
