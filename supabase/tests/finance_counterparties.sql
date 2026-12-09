-- Run against the isolated Supabase project. Fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
 ('98000000-0000-4000-8000-000000000001','counterparty-fixture-owner@example.test'),
 ('98000000-0000-4000-8000-000000000002','counterparty-fixture-cari@example.test'),
 ('98000000-0000-4000-8000-000000000003','counterparty-fixture-other@example.test');
INSERT INTO public.companies (id, code, name) VALUES
 ('99000000-0000-4000-8000-000000000001','PARTY-FIX-A','Cari hesap test şirketi A'),
 ('99000000-0000-4000-8000-000000000002','PARTY-FIX-B','Cari hesap test şirketi B');
INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
 ('99000000-0000-4000-8000-000000000001','98000000-0000-4000-8000-000000000001','owner'),
 ('99000000-0000-4000-8000-000000000001','98000000-0000-4000-8000-000000000002','viewer'),
 ('99000000-0000-4000-8000-000000000002','98000000-0000-4000-8000-000000000003','owner');
INSERT INTO public.departments (id, company_id, code, name) VALUES
 ('9a000000-0000-4000-8000-000000000001','99000000-0000-4000-8000-000000000001','CARI','Cari hesap test departmanı');
INSERT INTO public.department_memberships (company_id, department_id, user_id, role) VALUES
 ('99000000-0000-4000-8000-000000000001','9a000000-0000-4000-8000-000000000001',
  '98000000-0000-4000-8000-000000000002','viewer');

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := '99000000-0000-4000-8000-000000000001';
    company_b constant uuid := '99000000-0000-4000-8000-000000000002';
    fixture_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    cancelled_entry uuid;
    reversed_entry uuid;
    report jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','98000000-0000-4000-8000-000000000001',true);
    PERFORM public.save_finance_account(company_a,'102','Banka','asset',true);
    PERFORM public.save_finance_account(company_a,'120','Alıcılar','asset',true);
    PERFORM public.save_finance_account(company_a,'320','Satıcılar','liability',true);
    PERFORM public.save_finance_account(company_a,'600','Gelir','revenue',true);
    PERFORM public.set_finance_cash_account(company_a,'102','bank');

    IF public.save_finance_counterparty(company_a,'120','Sentetik müşteri',true) IS DISTINCT FROM '120'
       OR public.save_finance_counterparty(company_a,'320','Sentetik tedarikçi',true) IS DISTINCT FROM '320' THEN
        RAISE EXCEPTION 'Expected customer and supplier account codes';
    END IF;
    PERFORM public.save_finance_counterparty(company_a,'120','Güncel müşteri adı',true);
    PERFORM public.save_finance_counterparty(company_a,'120','Güncel müşteri adı',true);

    IF (SELECT count(*) FROM public.audit_logs WHERE company_id=company_a
        AND action='finance_counterparty_saved') <> 3 THEN
        RAISE EXCEPTION 'Expected three counterparty audit events after an identical retry';
    END IF;

    BEGIN
        PERFORM public.save_finance_counterparty(company_a,'102','Banka cari hesabı',true);
        RAISE EXCEPTION 'Expected bank account rejection';
    EXCEPTION WHEN invalid_parameter_value OR check_violation THEN NULL;
    END;
    BEGIN
        PERFORM public.save_finance_counterparty(company_a,'600','Gelir cari hesabı',true);
        RAISE EXCEPTION 'Expected revenue account rejection';
    EXCEPTION WHEN invalid_parameter_value OR check_violation THEN NULL;
    END;
    BEGIN
        PERFORM public.set_finance_cash_account(company_a,'120','cash');
        RAISE EXCEPTION 'Expected existing counterparty to block cash classification';
    EXCEPTION WHEN invalid_parameter_value OR check_violation THEN NULL;
    END;

    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '120','600','150.45','Müşteri alacağı','PARTY-FIX-1');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','120','25.15','Müşteri tahsilatı','PARTY-FIX-2');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '770','320','220.35','Tedarikçi borcu','PARTY-FIX-3');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '320','102','40.11','Tedarikçi ödemesi','PARTY-FIX-4');
    cancelled_entry := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '120','600','20.01','Terslenecek alacak','PARTY-FIX-5');
    reversed_entry := public.reverse_finance_journal_entry(company_a,cancelled_entry,'Alacak düzeltmesi');
    PERFORM public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'USD',
        '770','320','7.95','USD tedarikçi borcu','PARTY-FIX-6');
    PERFORM public.save_finance_counterparty(company_a,'320','Sentetik tedarikçi',false);
    IF (SELECT count(*) FROM public.audit_logs WHERE company_id=company_a
        AND action='finance_counterparty_saved') <> 4 THEN
        RAISE EXCEPTION 'Expected inactive status change to be audited';
    END IF;

    report := public.get_finance_counterparties(company_a,'TRY');
    IF report->'can_edit' IS DISTINCT FROM 'true'::jsonb
       OR jsonb_typeof(report->'editable_accounts') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Expected finance owner to receive edit access';
    END IF;

    PERFORM set_config('request.jwt.claim.sub','98000000-0000-4000-8000-000000000003',true);
    PERFORM public.save_finance_account(company_b,'120','Diğer alıcılar','asset',true);
    PERFORM public.save_finance_counterparty(company_b,'120','Diğer şirket müşterisi',true);
    PERFORM public.post_finance_journal_entry(company_b,gen_random_uuid(),fixture_day,'TRY',
        '120','600','999.99','Diğer şirket alacağı','PARTY-FIX-1');

    PERFORM set_config('request.jwt.claim.sub','98000000-0000-4000-8000-000000000002',true);
    report := public.get_finance_counterparties(company_a,'TRY');
    IF report->'can_edit' IS DISTINCT FROM 'false'::jsonb
       OR report->'editable_accounts' IS DISTINCT FROM '[]'::jsonb
       OR jsonb_array_length(report->'parties') IS DISTINCT FROM 2
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'parties') p
           WHERE p->>'code'='120' AND p->>'kind'='customer'
             AND p->>'name'='Güncel müşteri adı' AND (p->>'balance')::numeric=125.30
       )
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'parties') p
           WHERE p->>'code'='320' AND p->>'kind'='supplier'
             AND p->'is_active'='false'::jsonb AND (p->>'balance')::numeric=180.24
       )
       OR jsonb_array_length(report->'movements') IS DISTINCT FROM 6
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'movements') j
           WHERE j->>'id'=reversed_entry::text AND j->>'code'='120' AND (j->>'amount')::numeric=-20.01
       )
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'movements') j
           WHERE j->>'source_reference'='PARTY-FIX-4' AND j->>'code'='320' AND (j->>'amount')::numeric=-40.11
       ) THEN
        RAISE EXCEPTION 'Unexpected counterparty signs, balances, moves or CARI report privileges';
    END IF;

    report := public.get_finance_counterparties(company_a,'USD');
    IF jsonb_array_length(report->'movements') IS DISTINCT FROM 1
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'parties') p
           WHERE p->>'code'='320' AND (p->>'balance')::numeric=7.95
       )
       OR public.get_finance_counterparties(company_a,'EUR')->'movements' IS DISTINCT FROM '[]'::jsonb THEN
        RAISE EXCEPTION 'Expected separate currency results';
    END IF;

    BEGIN
        PERFORM public.save_finance_counterparty(company_a,'120','Yetkisiz değişiklik',true);
        RAISE EXCEPTION 'Expected CARI viewer update denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_counterparties(company_b,'TRY');
        RAISE EXCEPTION 'Expected cross-company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_journal(company_a,'TRY');
        RAISE EXCEPTION 'Expected CARI viewer to lack general journal permissions';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Counterparty roles, classification, audit, currency, directions and reversals verified' AS result;
