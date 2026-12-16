-- Run only against an isolated database. All fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
 ('b7100000-0000-4000-8000-000000000001', 'budget-owner-a@example.test'),
 ('b7100000-0000-4000-8000-000000000002', 'budget-viewer-a@example.test'),
 ('b7100000-0000-4000-8000-000000000003', 'budget-owner-b@example.test');

INSERT INTO public.companies (id, code, name) VALUES
 ('b7200000-0000-4000-8000-000000000001', 'BUD-FIX-A', 'Sentetik bütçe şirketi A'),
 ('b7200000-0000-4000-8000-000000000002', 'BUD-FIX-B', 'Sentetik bütçe şirketi B');

INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
 ('b7200000-0000-4000-8000-000000000001', 'b7100000-0000-4000-8000-000000000001', 'owner'),
 ('b7200000-0000-4000-8000-000000000001', 'b7100000-0000-4000-8000-000000000002', 'viewer'),
 ('b7200000-0000-4000-8000-000000000002', 'b7100000-0000-4000-8000-000000000003', 'owner');

INSERT INTO public.departments (id, company_id, code, name) VALUES
 ('b7300000-0000-4000-8000-000000000001', 'b7200000-0000-4000-8000-000000000001', 'FIN', 'Sentetik bütçe departmanı');

INSERT INTO public.department_memberships (company_id, department_id, user_id, role) VALUES
 ('b7200000-0000-4000-8000-000000000001', 'b7300000-0000-4000-8000-000000000001',
  'b7100000-0000-4000-8000-000000000002', 'viewer');

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := 'b7200000-0000-4000-8000-000000000001';
    company_b constant uuid := 'b7200000-0000-4000-8000-000000000002';
    today constant date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    current_month constant date := date_trunc('month', today::timestamp)::date;
    previous_month constant date := (current_month - interval '1 month')::date;
    next_month constant date := (current_month + interval '1 month')::date;
    report jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'b7100000-0000-4000-8000-000000000001', true);
    PERFORM public.save_finance_account(company_a, '102', 'Bankalar', 'asset', true);
    PERFORM public.save_finance_account(company_a, '600', 'Gelir', 'revenue', true);
    PERFORM public.save_finance_account(company_a, '770', 'Gider', 'expense', true);
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), previous_month, 'TRY',
        '102', '600', '120.75', 'Sentetik dönem geliri', 'BUD-FIX-REV');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), current_month - 1, 'TRY',
        '770', '102', '40.25', 'Sentetik dönem gideri', 'BUD-FIX-EXP');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), today, 'TRY',
        '102', '600', '12.34', 'Sentetik cari ay geliri', 'BUD-FIX-CUR');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), previous_month, 'EUR',
        '999', '102', '15.00', 'Sentetik sınıflandırılmamış hareket', 'BUD-FIX-UNCLASS');

    report := public.get_finance_monthly_budget(company_a, 'TRY', previous_month);
    IF report->>'company_id' IS DISTINCT FROM company_a::text
       OR report->>'currency' IS DISTINCT FROM 'TRY'
       OR (report->>'month')::date IS DISTINCT FROM previous_month
       OR report->'can_edit' IS DISTINCT FROM 'true'::jsonb
       OR report->'plan' IS DISTINCT FROM 'null'::jsonb
       OR (report->>'actual_through')::date IS DISTINCT FROM current_month - 1
       OR (report->'actual'->>'entry_count')::integer IS DISTINCT FROM 2
       OR (report->'actual'->>'revenue')::numeric IS DISTINCT FROM 120.75
       OR (report->'actual'->>'expense')::numeric IS DISTINCT FROM 40.25
       OR (report->'actual'->>'result')::numeric IS DISTINCT FROM 80.50 THEN
        RAISE EXCEPTION 'Expected a missing budget and complete, company-scoped posted prior-month figures';
    END IF;

    IF public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
        '9007199254740993.01', '0.00', 'BUD-FIX-SRC', 0) IS DISTINCT FROM 1
       OR public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
        '9007199254740993.01', '0.00', 'BUD-FIX-SRC', 0) IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Expected one budget revision for an exact retry';
    END IF;

    report := public.get_finance_monthly_budget(company_a, 'TRY', previous_month);
    IF report->'plan'->>'planned_revenue' IS DISTINCT FROM '9007199254740993.01'
       OR jsonb_typeof(report->'plan'->'planned_revenue') IS DISTINCT FROM 'string'
       OR report->'plan'->>'planned_expense' IS DISTINCT FROM '0.00'
       OR report->'plan'->>'source_reference' IS DISTINCT FROM 'BUD-FIX-SRC'
       OR (report->'plan'->>'revision')::integer IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Expected exact cents, an explicit zero, and source metadata';
    END IF;

    IF public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
        '250.01', '50.09', 'BUD-FIX-REVISED', 1) IS DISTINCT FROM 2
       OR public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
        '250.01', '50.09', 'BUD-FIX-REVISED', 1) IS DISTINCT FROM 2 THEN
        RAISE EXCEPTION 'Expected one new revision for a changed plan';
    END IF;
    BEGIN
        PERFORM public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
            '251.01', '50.09', 'BUD-FIX-STALE', 1);
        RAISE EXCEPTION 'Expected a stale plan write to be rejected';
    EXCEPTION WHEN serialization_failure THEN NULL;
    END;

    IF (SELECT count(*) FROM public.audit_logs
        WHERE company_id = company_a AND action = 'finance_monthly_budget_saved') <> 2 THEN
        RAISE EXCEPTION 'Expected one audit event per actual budget revision';
    END IF;
    IF (SELECT count(*) FROM public.finance_journal_entries WHERE company_id = company_a) <> 4 THEN
        RAISE EXCEPTION 'Saving a budget must not create or modify a posted entry';
    END IF;

    report := public.get_finance_monthly_budget(company_a, 'USD', previous_month);
    IF report->'plan' IS DISTINCT FROM 'null'::jsonb
       OR (report->'actual'->>'entry_count')::integer IS DISTINCT FROM 0
       OR report->'actual'->'result' IS DISTINCT FROM 'null'::jsonb THEN
        RAISE EXCEPTION 'Expected separate currency scope and no net result for an empty actual period';
    END IF;
    report := public.get_finance_monthly_budget(company_a, 'EUR', previous_month);
    IF report->'actual'->'unclassified' IS DISTINCT FROM '["999"]'::jsonb
       OR report->'actual'->'result' IS DISTINCT FROM 'null'::jsonb THEN
        RAISE EXCEPTION 'Expected incomplete actuals to have no net result';
    END IF;
    report := public.get_finance_monthly_budget(company_a, 'TRY', current_month);
    IF (report->>'actual_through')::date IS DISTINCT FROM today
       OR (report->'actual'->>'revenue')::numeric IS DISTINCT FROM 12.34
       OR (report->'actual'->>'entry_count')::integer IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Expected current month to include only actuals through Istanbul today';
    END IF;
    PERFORM public.save_finance_monthly_budget(company_a, 'TRY', next_month,
        '25.05', '16.01', 'BUD-FIX-FUTURE', 0);
    report := public.get_finance_monthly_budget(company_a, 'TRY', next_month);
    IF report->'plan'->>'source_reference' IS DISTINCT FROM 'BUD-FIX-FUTURE'
       OR report->'actual' IS DISTINCT FROM 'null'::jsonb
       OR report->'actual_through' IS DISTINCT FROM 'null'::jsonb THEN
        RAISE EXCEPTION 'Expected future planning without manufactured actuals';
    END IF;

    BEGIN
        PERFORM public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
            '1.005', '0', 'BUD-FIX-PRECISION', 2);
        RAISE EXCEPTION 'Expected fractional cents to be rejected before numeric rounding';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
            '5.00', '0', U&'\00A0\3000', 2);
        RAISE EXCEPTION 'Expected source whitespace to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_monthly_budget(company_a, 'TRY', previous_month + 1);
        RAISE EXCEPTION 'Expected a date outside the first day of the month to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub', 'b7100000-0000-4000-8000-000000000003', true);
    PERFORM public.save_finance_monthly_budget(company_b, 'TRY', previous_month,
        '99.99', '11.11', 'BUD-FIX-B-SRC', 0);
    IF EXISTS (SELECT FROM public.finance_monthly_budgets WHERE company_id = company_a) THEN
        RAISE EXCEPTION 'Expected direct SELECT RLS to hide company A from the company B owner';
    END IF;

    PERFORM set_config('request.jwt.claim.sub', 'b7100000-0000-4000-8000-000000000002', true);
    report := public.get_finance_monthly_budget(company_a, 'TRY', previous_month);
    IF report->'can_edit' IS DISTINCT FROM 'false'::jsonb
       OR report->'plan'->>'source_reference' IS DISTINCT FROM 'BUD-FIX-REVISED'
       OR (report->'actual'->>'revenue')::numeric IS DISTINCT FROM 120.75 THEN
        RAISE EXCEPTION 'Expected company A finance viewer to read only their own plan and actuals';
    END IF;
    BEGIN
        PERFORM public.save_finance_monthly_budget(company_a, 'TRY', previous_month,
            '5.00', '0', 'BUD-FIX-DENIED', 2);
        RAISE EXCEPTION 'Expected finance viewer write denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_monthly_budget(company_b, 'TRY', previous_month);
        RAISE EXCEPTION 'Expected cross-company read denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.save_finance_monthly_budget(company_b, 'TRY', previous_month,
            '5.00', '0', 'BUD-FIX-CROSS', 1);
        RAISE EXCEPTION 'Expected cross-company write denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

RESET ROLE;
DO $grants$
BEGIN
    IF has_table_privilege('anon', 'public.finance_monthly_budgets', 'SELECT')
       OR has_table_privilege('authenticated', 'public.finance_monthly_budgets', 'INSERT')
       OR has_table_privilege('authenticated', 'public.finance_monthly_budgets', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.finance_monthly_budgets', 'DELETE')
       OR has_function_privilege('anon', 'public.get_finance_monthly_budget(uuid,text,date)', 'EXECUTE')
       OR has_function_privilege('anon',
            'public.save_finance_monthly_budget(uuid,text,date,text,text,text,integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Expected no direct browser DML or anonymous budget access';
    END IF;
END
$grants$;

ROLLBACK;
SELECT 'Monthly budget precision, revisions, actuals, and access scope verified' AS result;
