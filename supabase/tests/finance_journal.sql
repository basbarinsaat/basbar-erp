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
    request_id constant uuid := '94000000-0000-4000-8000-000000000001';
    entry uuid;
    retry uuid;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
    entry := public.post_finance_journal_entry(company_a, request_id, fixture_day, 'TRY',
        '102','120','1234.56','Sentetik tahsilat','FIN-TEST-1');
    retry := public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'TRY',
        '102','120','1234.56','Sentetik tahsilat','FIN-TEST-1');
    IF entry IS DISTINCT FROM request_id OR retry IS DISTINCT FROM entry
       OR (public.get_finance_journal(company_a,'TRY')->0->>'amount') IS DISTINCT FROM '1234.56'
       OR public.get_finance_journal(company_a,'USD') IS DISTINCT FROM '[]'::jsonb
       OR (SELECT count(*) FROM public.audit_logs
           WHERE company_id = company_a AND action = 'finance_journal_posted') <> 1 THEN
        RAISE EXCEPTION 'Unexpected journal or audit result';
    END IF;

    BEGIN
        PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'TRY',
            '102','120','999','Farklı kayıt','FIN-TEST-1');
        RAISE EXCEPTION 'Expected duplicate source rejection';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    BEGIN
        PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'TRY',
            '102','102','1234.56','Geçersiz kayıt','FIN-TEST-2');
        RAISE EXCEPTION 'Expected validation rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    BEGIN
        UPDATE public.finance_journal_entries SET amount=10 WHERE id=entry;
        RAISE EXCEPTION 'Expected direct update denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    BEGIN
        PERFORM public.get_finance_journal(company_b, 'TRY');
        RAISE EXCEPTION 'Expected cross-company read denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    BEGIN
        PERFORM public.post_finance_journal_entry(company_b, gen_random_uuid(), fixture_day, 'TRY',
            '102','120','10','Yetkisiz şirket','FIN-TEST-B');
        RAISE EXCEPTION 'Expected cross-company posting denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
    IF jsonb_array_length(public.get_finance_journal(company_a,'TRY')) <> 1 THEN
        RAISE EXCEPTION 'Expected finance viewer to read own company';
    END IF;
    BEGIN
        PERFORM public.post_finance_journal_entry(company_a, gen_random_uuid(), fixture_day, 'TRY',
            '102','120','10','Salt okunur kullanıcı','FIN-TEST-3');
        RAISE EXCEPTION 'Expected viewer posting denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Journal posting, exact amount, idempotency, audit, roles and currency verified' AS result;
