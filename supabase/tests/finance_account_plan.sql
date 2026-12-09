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
    entry_id uuid;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
    entry_id := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','120','10.50','Eski hesap fişi','PLAN-FIX-1');
    PERFORM public.save_finance_account(company_a,'102','Banka','asset',true);
    PERFORM public.save_finance_account(company_a,'102','Banka hesabı','asset',false);
    IF NOT EXISTS (SELECT FROM public.finance_accounts WHERE company_id=company_a
                   AND code='102' AND name='Banka hesabı' AND NOT is_active)
       OR (SELECT count(*) FROM public.audit_logs WHERE company_id=company_a
           AND action='finance_account_saved') <> 2 THEN
        RAISE EXCEPTION 'Unexpected saved account or audit';
    END IF;

    BEGIN
        PERFORM public.save_finance_account(company_a,'102','Gelir','revenue',true);
        RAISE EXCEPTION 'Expected immutable account class';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
            '102','120','1.00','Pasif hesap fişi','PLAN-FIX-2');
        RAISE EXCEPTION 'Expected inactive account rejection';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    IF public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','120','10.50','Eski hesap fişi','PLAN-FIX-1') IS DISTINCT FROM entry_id THEN
        RAISE EXCEPTION 'Expected original entry for identical retry';
    END IF;
    PERFORM public.reverse_finance_journal_entry(company_a,entry_id,'Pasif hesap düzeltmesi');

    BEGIN
        PERFORM public.save_finance_account(company_b,'102','Başka şirket','asset',true);
        RAISE EXCEPTION 'Expected other company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
    IF (SELECT count(*) FROM public.finance_accounts WHERE company_id=company_a) <> 1 THEN
        RAISE EXCEPTION 'Expected authorized viewer to see account plan';
    END IF;
    BEGIN
        PERFORM public.save_finance_account(company_a,'120','Alıcılar','asset',true);
        RAISE EXCEPTION 'Expected read-only denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Account classification, audit, inactive posting, reversal and roles verified' AS result;
