-- Run only against an isolated database. All fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
 ('f1000000-0000-4000-8000-000000000001', 'statement-owner@example.test'),
 ('f1000000-0000-4000-8000-000000000002', 'statement-cari@example.test'),
 ('f1000000-0000-4000-8000-000000000003', 'statement-other@example.test'),
 ('f1000000-0000-4000-8000-000000000004', 'statement-inactive@example.test'),
 ('f1000000-0000-4000-8000-000000000005', 'statement-finance@example.test');

INSERT INTO public.companies (id, code, name) VALUES
 ('f2000000-0000-4000-8000-000000000001', 'STMT-FIX-A', 'Sentetik ekstre şirketi A'),
 ('f2000000-0000-4000-8000-000000000002', 'STMT-FIX-B', 'Sentetik ekstre şirketi B');

INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
 ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'owner'),
 ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'viewer'),
 ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000003', 'owner'),
 ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000004', 'viewer'),
 ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000005', 'viewer');

INSERT INTO public.departments (id, company_id, code, name) VALUES
 ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'CARI', 'Sentetik cari departmanı'),
 ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'FIN', 'Sentetik finans departmanı');

INSERT INTO public.department_memberships (company_id, department_id, user_id, role, is_active) VALUES
 ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001',
  'f1000000-0000-4000-8000-000000000002', 'viewer', true),
 ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001',
  'f1000000-0000-4000-8000-000000000004', 'viewer', false),
 ('f2000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002',
  'f1000000-0000-4000-8000-000000000005', 'viewer', true);

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := 'f2000000-0000-4000-8000-000000000001';
    company_b constant uuid := 'f2000000-0000-4000-8000-000000000002';
    fixture_end constant date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    fixture_start constant date := fixture_end - 2;
    original_id uuid;
    reversal_id uuid;
    report jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000001', true);
    PERFORM public.save_finance_account(company_a, '102', 'Bankalar', 'asset', true);
    PERFORM public.set_finance_cash_account(company_a, '102', 'bank');
    PERFORM public.save_finance_account(company_a, '120', 'Alıcılar', 'asset', true);
    PERFORM public.save_finance_account(company_a, '120.02', 'Satır sınırı alıcısı', 'asset', true);
    PERFORM public.save_finance_account(company_a, '320', 'Satıcılar', 'liability', true);
    PERFORM public.save_finance_counterparty(company_a, '120', 'Sentetik müşteri', true);
    PERFORM public.save_finance_counterparty(company_a, '120.02', 'Sentetik sınır alıcısı', true);
    PERFORM public.save_finance_counterparty(company_a, '320', 'Sentetik tedarikçi', true);

    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_start - 1, 'TRY',
        '120', '600', '9007199254740993.01', 'Açılışa giren sentetik fiş', 'STMT-FIX-OPEN');
    original_id := public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_start, 'TRY',
        '120', '600', '120.45', 'İlk gün alacağı', 'STMT-FIX-FIRST');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_end, 'TRY',
        '102', '120', '12.56', 'Son gün tahsilatı', 'STMT-FIX-LAST');
    reversal_id := public.reverse_finance_journal_entry(company_a, original_id, 'Son gün ters kayıt');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_end, 'USD',
        '120', '600', '7.95', 'Ayrı para birimi alacağı', 'STMT-FIX-USD');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_end, 'TRY',
        '770', '320', '220.35', 'Tedarikçi borcu', 'STMT-FIX-PAYABLE');
    PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_end, 'TRY',
        '320', '102', '40.11', 'Tedarikçiye ödeme', 'STMT-FIX-SETTLE');
    PERFORM public.save_finance_counterparty(company_a, '120', 'Sentetik müşteri', false);

    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000003', true);
    PERFORM public.save_finance_account(company_b, '120', 'Diğer alıcılar', 'asset', true);
    PERFORM public.save_finance_counterparty(company_b, '120', 'Diğer şirket müşterisi', true);
    PERFORM public.post_finance_journal_entry(company_b, gen_random_uuid(), fixture_end, 'TRY',
        '120', '600', '999.99', 'Diğer şirketin alacağı', 'STMT-FIX-LAST');

    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000002', true);
    report := public.get_finance_counterparty_statement(company_a, '120', 'TRY', fixture_start, fixture_end);
    IF report->>'company_id' IS DISTINCT FROM company_a::text
       OR report->>'account_code' IS DISTINCT FROM '120'
       OR report->>'currency' IS DISTINCT FROM 'TRY'
       OR (report->>'start_date')::date IS DISTINCT FROM fixture_start
       OR (report->>'end_date')::date IS DISTINCT FROM fixture_end
       OR (report->>'movement_count')::integer IS DISTINCT FROM 3
       OR jsonb_array_length(report->'movements') IS DISTINCT FROM 3
       OR report->'movements'->0->>'id' IS DISTINCT FROM original_id::text
       OR jsonb_typeof(report->'opening') IS DISTINCT FROM 'string'
       OR jsonb_typeof(report->'debit') IS DISTINCT FROM 'string'
       OR jsonb_typeof(report->'credit') IS DISTINCT FROM 'string'
       OR jsonb_typeof(report->'closing') IS DISTINCT FROM 'string'
       OR (report->>'opening')::numeric IS DISTINCT FROM 9007199254740993.01
       OR (report->>'debit')::numeric IS DISTINCT FROM 120.45
       OR (report->>'credit')::numeric IS DISTINCT FROM 133.01
       OR (report->>'closing')::numeric IS DISTINCT FROM 9007199254740980.45 THEN
        RAISE EXCEPTION 'Expected company-scoped inactive party statement with exact opening and period amounts';
    END IF;

    IF NOT EXISTS (
        SELECT FROM jsonb_array_elements(report->'movements') AS m
        WHERE m->>'id' = original_id::text AND m->>'side' = 'debit'
          AND (m->>'date')::date = fixture_start AND (m->>'amount')::numeric = 120.45
          AND jsonb_typeof(m->'amount') = 'string'
          AND m->>'source_reference' = 'STMT-FIX-FIRST' AND m->>'description' = 'İlk gün alacağı'
    ) OR NOT EXISTS (
        SELECT FROM jsonb_array_elements(report->'movements') AS m
        WHERE m->>'id' = reversal_id::text AND m->>'side' = 'credit'
          AND (m->>'date')::date = fixture_end AND (m->>'amount')::numeric = 120.45
          AND m->>'description' = 'Son gün ters kayıt'
    ) OR NOT EXISTS (
        SELECT FROM jsonb_array_elements(report->'movements') AS m
        WHERE m->>'source_reference' = 'STMT-FIX-LAST' AND m->>'side' = 'credit'
          AND (m->>'date')::date = fixture_end AND (m->>'amount')::numeric = 12.56
    ) THEN
        RAISE EXCEPTION 'Expected inclusive dates, separate original and reversal, and source details';
    END IF;

    report := public.get_finance_counterparty_statement(company_a, '120', 'TRY', fixture_start, fixture_start);
    IF (report->>'closing')::numeric IS DISTINCT FROM 9007199254741113.46
       OR (report->>'movement_count')::integer IS DISTINCT FROM 1
       OR report->'movements'->0->>'id' IS DISTINCT FROM original_id::text THEN
        RAISE EXCEPTION 'A later reversal must not remove the original from an earlier statement';
    END IF;

    report := public.get_finance_counterparty_statement(company_a, '120', 'USD', fixture_start, fixture_end);
    IF (report->>'opening')::numeric IS DISTINCT FROM 0
       OR (report->>'closing')::numeric IS DISTINCT FROM 7.95
       OR (report->>'movement_count')::integer IS DISTINCT FROM 1
       OR report->'movements'->0->>'source_reference' IS DISTINCT FROM 'STMT-FIX-USD' THEN
        RAISE EXCEPTION 'USD statement must exclude TRY movements and opening balances';
    END IF;

    report := public.get_finance_counterparty_statement(company_a, '120', 'EUR', fixture_start, fixture_end);
    IF (report->>'closing')::numeric IS DISTINCT FROM 0
       OR (report->>'movement_count')::integer IS DISTINCT FROM 0
       OR report->'movements' IS DISTINCT FROM '[]'::jsonb THEN
        RAISE EXCEPTION 'An empty currency statement must have no movements';
    END IF;

    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000005', true);
    report := public.get_finance_counterparty_statement(company_a, '320', 'TRY', fixture_start, fixture_end);
    IF (report->>'opening')::numeric IS DISTINCT FROM 0
       OR (report->>'debit')::numeric IS DISTINCT FROM 40.11
       OR (report->>'credit')::numeric IS DISTINCT FROM 220.35
       OR (report->>'closing')::numeric IS DISTINCT FROM -180.24 THEN
        RAISE EXCEPTION 'Finance viewer must see the supplier balance as debit minus credit';
    END IF;

    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '120', 'TRY', fixture_end, fixture_start);
        RAISE EXCEPTION 'Expected reversed date range rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '120', 'TRY', '-infinity', fixture_end);
        RAISE EXCEPTION 'Expected nonfinite date rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '120', 'TRY', fixture_start, fixture_end + 1);
        RAISE EXCEPTION 'Expected future end date rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '120', 'GBP', fixture_start, fixture_end);
        RAISE EXCEPTION 'Expected unsupported currency rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '102', 'TRY', fixture_start, fixture_end);
        RAISE EXCEPTION 'Expected a non-party account to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000002', true);
    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_b, '120', 'TRY', fixture_start, fixture_end);
        RAISE EXCEPTION 'Expected cross-company denial for CARI viewer';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_journal(company_a, 'TRY');
        RAISE EXCEPTION 'Statement access must not grant a CARI viewer general journal access';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000004', true);
    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '120', 'TRY', fixture_start, fixture_end);
        RAISE EXCEPTION 'Expected inactive CARI membership denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

RESET ROLE;

-- Create 501 period movements and one earlier opening movement without
-- invoking the posting RPC hundreds of times in this reporting test.
INSERT INTO public.finance_journal_entries (
    id, company_id, entry_date, currency, debit_account, credit_account, amount,
    description, source_reference, recorded_by
)
SELECT gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001',
    (now() AT TIME ZONE 'Europe/Istanbul')::date
        - CASE WHEN n = 0 THEN 2 WHEN n <= 500 THEN 1 ELSE 0 END,
    'TRY', '120.02', '600', 0.01, 'Sentetik sınır hareketi', 'STMT-CAP-' || n,
    'f1000000-0000-4000-8000-000000000001'
FROM generate_series(0, 501) AS rows(n);

SET LOCAL ROLE authenticated;

DO $limit$
DECLARE
    company_a constant uuid := 'f2000000-0000-4000-8000-000000000001';
    fixture_end constant date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    report jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', 'f1000000-0000-4000-8000-000000000001', true);
    report := public.get_finance_counterparty_statement(company_a, '120.02', 'TRY', fixture_end - 1, fixture_end - 1);
    IF (report->>'movement_count')::integer IS DISTINCT FROM 500
       OR jsonb_array_length(report->'movements') IS DISTINCT FROM 500
       OR (report->>'opening')::numeric IS DISTINCT FROM 0.01
       OR (report->>'closing')::numeric IS DISTINCT FROM 5.01 THEN
        RAISE EXCEPTION 'Expected exactly 500 complete movements with earlier entries included only in opening';
    END IF;

    BEGIN
        PERFORM public.get_finance_counterparty_statement(company_a, '120.02', 'TRY', fixture_end - 1, fixture_end);
        RAISE EXCEPTION 'Expected refusal instead of a truncated 501-movement statement';
    EXCEPTION WHEN SQLSTATE '54000' THEN NULL;
    END;
END
$limit$;

RESET ROLE;

DO $grants$
BEGIN
    IF has_function_privilege(
        'anon', 'public.get_finance_counterparty_statement(uuid,text,text,date,date)', 'EXECUTE'
    ) THEN
        RAISE EXCEPTION 'Anonymous users must not be able to read counterparty statements';
    END IF;
END
$grants$;

ROLLBACK;
SELECT 'Counterparty statement balances, periods, reversals, currencies, roles and row limit verified' AS result;
