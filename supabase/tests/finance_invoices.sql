-- Run against the isolated Supabase project. Fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
 ('a1000000-0000-4000-8000-000000000001','invoice-fixture-owner@example.test'),
 ('a1000000-0000-4000-8000-000000000002','invoice-fixture-fat@example.test'),
 ('a1000000-0000-4000-8000-000000000003','invoice-fixture-other@example.test');
INSERT INTO public.companies (id, code, name) VALUES
 ('a2000000-0000-4000-8000-000000000001','INVOICE-FIX-A','Fatura test şirketi A'),
 ('a2000000-0000-4000-8000-000000000002','INVOICE-FIX-B','Fatura test şirketi B');
INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','owner'),
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','viewer'),
 ('a2000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000003','owner');
INSERT INTO public.departments (id, company_id, code, name) VALUES
 ('a3000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','FAT','Fatura test departmanı');
INSERT INTO public.department_memberships (company_id, department_id, user_id, role) VALUES
 ('a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001',
  'a1000000-0000-4000-8000-000000000002','viewer');

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := 'a2000000-0000-4000-8000-000000000001';
    company_b constant uuid := 'a2000000-0000-4000-8000-000000000002';
    fixture_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    invoice_entry_a uuid;
    invoice_entry_b uuid;
    invoice_entry_usd uuid;
    supplier_invoice_entry uuid;
    invoice_a uuid;
    invoice_b uuid;
    supplier_invoice uuid;
    payment uuid;
    usd_payment uuid;
    supplier_payment uuid;
    noncash_payment uuid;
    unrelated_payment uuid;
    allocation_request uuid := gen_random_uuid();
    allocation uuid;
    invoice_reversal uuid;
    report jsonb;
    invoice_row jsonb;
BEGIN
    PERFORM set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
    PERFORM public.save_finance_account(company_a,'102','Banka','asset',true);
    PERFORM public.save_finance_account(company_a,'120','Alıcılar','asset',true);
    PERFORM public.save_finance_account(company_a,'320','Satıcılar','liability',true);
    PERFORM public.set_finance_cash_account(company_a,'102','bank');
    PERFORM public.save_finance_counterparty(company_a,'120','Sentetik alıcı',true);
    PERFORM public.save_finance_counterparty(company_a,'320','Sentetik satıcı',true);

    invoice_entry_a := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '120','600','100.50','Müşteri faturası A','INVOICE-FIX-1');
    invoice_entry_b := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '120','600','55.00','Müşteri faturası B','INVOICE-FIX-2');
    invoice_entry_usd := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'USD',
        '120','600','20.75','USD müşteri faturası','INVOICE-FIX-3');
    supplier_invoice_entry := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '770','320','80.10','Tedarikçi faturası','INVOICE-FIX-4');
    payment := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '102','120','120.00','Müşteri tahsilatı','INVOICE-FIX-5');
    usd_payment := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'USD',
        '102','120','10.00','USD tahsilatı','INVOICE-FIX-6');
    supplier_payment := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '320','102','25.10','Tedarikçi ödemesi','INVOICE-FIX-7');
    noncash_payment := public.post_finance_journal_entry(company_a,gen_random_uuid(),fixture_day,'TRY',
        '600','120','20.00','Nakit içermeyen hareket','INVOICE-FIX-8');

    invoice_a := public.register_finance_invoice(company_a,invoice_entry_a,'120','TEST-A1',fixture_day + 30);
    invoice_b := public.register_finance_invoice(company_a,invoice_entry_b,'120','TEST-A2',fixture_day + 30);
    PERFORM public.register_finance_invoice(company_a,invoice_entry_usd,'120','TEST-USD',fixture_day + 30);
    supplier_invoice := public.register_finance_invoice(company_a,supplier_invoice_entry,'320','TEST-S1',fixture_day + 30);

    IF public.register_finance_invoice(company_a,invoice_entry_a,'120','TEST-A1',fixture_day + 30)
       IS DISTINCT FROM invoice_a THEN
        RAISE EXCEPTION 'Expected identical invoice retry to return the same identifier';
    END IF;
    BEGIN
        PERFORM public.register_finance_invoice(company_a,invoice_entry_a,'120','TEST-CONFLICT',fixture_day + 30);
        RAISE EXCEPTION 'Expected a conflicting reuse of an invoice source to be rejected';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    BEGIN
        PERFORM public.register_finance_invoice(company_a,payment,'120','TEST-PAYMENT',fixture_day + 30);
        RAISE EXCEPTION 'Expected negative customer movement to be rejected as an invoice';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_a,payment,'100.51',gen_random_uuid());
        RAISE EXCEPTION 'Expected amount above invoice total to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_a,usd_payment,'1.00',gen_random_uuid());
        RAISE EXCEPTION 'Expected unmatched currency payment to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_a,supplier_payment,'1.00',gen_random_uuid());
        RAISE EXCEPTION 'Expected unmatched counterparty payment to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_a,noncash_payment,'1.00',gen_random_uuid());
        RAISE EXCEPTION 'Expected noncash payment to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    allocation := public.allocate_finance_invoice_payment(company_a,invoice_a,payment,'90.25',allocation_request);
    IF public.allocate_finance_invoice_payment(company_a,invoice_a,payment,'90.25',allocation_request)
       IS DISTINCT FROM allocation THEN
        RAISE EXCEPTION 'Expected retry to return the original allocation';
    END IF;
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_a,payment,'90.24',allocation_request);
        RAISE EXCEPTION 'Expected conflicting retry request to be rejected';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;

    PERFORM public.allocate_finance_invoice_payment(company_a,invoice_b,payment,'29.75',gen_random_uuid());
    PERFORM public.allocate_finance_invoice_payment(company_a,supplier_invoice,supplier_payment,'25.10',gen_random_uuid());

    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_b,payment,'0.01',gen_random_uuid());
        RAISE EXCEPTION 'Expected fully allocated payment to reject further allocation';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    report := public.get_finance_invoice_overview(company_a,'TRY');
    IF report->'can_edit' IS DISTINCT FROM 'true'::jsonb
       OR jsonb_array_length(report->'invoices') IS DISTINCT FROM 3
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'invoices') i
           WHERE i->>'id'=invoice_a::text AND i->>'number'='TEST-A1' AND i->>'account_code'='120'
             AND i->>'issue_date'=fixture_day::text AND i->>'due_date'=(fixture_day + 30)::text
             AND i->>'source_reference'='INVOICE-FIX-1' AND i->>'kind'='customer' AND i->>'status'='open'
             AND (i->>'amount')::numeric=100.50 AND (i->>'allocated')::numeric=90.25
             AND (i->>'remaining')::numeric=10.25
       )
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'invoices') i
           WHERE i->>'id'=supplier_invoice::text AND i->>'kind'='supplier'
             AND (i->>'allocated')::numeric=25.10 AND (i->>'remaining')::numeric=55.00
       ) THEN
        RAISE EXCEPTION 'Unexpected TRY report or allocation amounts';
    END IF;

    report := public.get_finance_invoice_overview(company_a,'USD');
    IF jsonb_array_length(report->'invoices') IS DISTINCT FROM 1
       OR report->'invoices'->0->>'number' IS DISTINCT FROM 'TEST-USD' THEN
        RAISE EXCEPTION 'Expected separate currency report';
    END IF;

    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_a,invoice_a,'USD','90.25','Yanlış para birimi');
        RAISE EXCEPTION 'Expected wrong currency denial';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;
    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_a,payment,'TRY','90.25','Kaynak fatura değil');
        RAISE EXCEPTION 'Expected a payment journal ID to be rejected as an invoice ID';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;
    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_a,invoice_a,'TRY','90.24','Önceki görünüm');
        RAISE EXCEPTION 'Expected the changed applied amount to be rejected';
    EXCEPTION WHEN serialization_failure THEN NULL;
    END;
    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_a,invoice_a,'TRY','90.25',E' \t\n');
        RAISE EXCEPTION 'Expected a whitespace-only reason to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    invoice_reversal := public.reverse_finance_invoice_source(
        company_a,invoice_a,'TRY','90.25',' Müşteri faturasını tersle '
    );
    IF public.reverse_finance_invoice_source(company_a,invoice_a,'TRY','90.25','Müşteri faturasını tersle')
       IS DISTINCT FROM invoice_reversal
       OR (SELECT count(*) FROM public.audit_logs WHERE company_id=company_a
           AND action='finance_journal_reversed' AND record_id=invoice_reversal::text
           AND new_data->>'reason'='Müşteri faturasını tersle') <> 1
       OR NOT EXISTS (
           SELECT 1 FROM public.finance_journal_entries j WHERE j.company_id=company_a
             AND j.id=invoice_reversal AND j.reverses_entry_id=invoice_entry_a
             AND j.debit_account='600' AND j.credit_account='120' AND j.amount=100.50
       ) THEN
        RAISE EXCEPTION 'Expected the same balanced reversal and a single audit record';
    END IF;
    report := public.get_finance_invoice_overview(company_a,'TRY');
    SELECT i INTO invoice_row FROM jsonb_array_elements(report->'invoices') i
    WHERE i->>'id'=invoice_a::text;
    IF invoice_row IS NULL OR invoice_row->>'status' IS DISTINCT FROM 'reversed'
       OR (invoice_row->>'allocated')::numeric IS DISTINCT FROM 0
       OR (invoice_row->>'remaining')::numeric IS DISTINCT FROM 0
       OR NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'payment_sources') p
           WHERE p->>'id'=payment::text AND (p->>'available')::numeric=90.25
       ) THEN
        RAISE EXCEPTION 'Expected invoice reversal to release allocated funds';
    END IF;
    PERFORM public.allocate_finance_invoice_payment(company_a,invoice_b,payment,'25.25',gen_random_uuid());
    report := public.get_finance_invoice_overview(company_a,'TRY');
    IF NOT EXISTS (
        SELECT FROM jsonb_array_elements(report->'invoices') i
        WHERE i->>'id'=invoice_b::text AND i->>'status'='settled'
          AND (i->>'allocated')::numeric=55.00 AND (i->>'remaining')::numeric=0
    ) THEN
        RAISE EXCEPTION 'Expected reallocated funds to settle the second invoice';
    END IF;
    PERFORM public.reverse_finance_journal_entry(company_a,payment,'Tahsilatı tersle');

    report := public.get_finance_invoice_overview(company_a,'TRY');
    IF NOT EXISTS (
           SELECT FROM jsonb_array_elements(report->'invoices') i
           WHERE i->>'id'=invoice_b::text AND (i->>'allocated')::numeric=0
             AND (i->>'remaining')::numeric=55.00
       )
       OR EXISTS (
           SELECT FROM jsonb_array_elements(report->'payment_sources') p WHERE p->>'id'=payment::text
       )
       OR (SELECT count(*) FROM public.audit_logs
           WHERE company_id=company_a AND action='finance_invoice_registered') <> 4
       OR (SELECT count(*) FROM public.audit_logs
           WHERE company_id=company_a AND action='finance_invoice_payment_allocated') <> 4 THEN
        RAISE EXCEPTION 'Unexpected payment reversal state or duplicate/missing audit events';
    END IF;

    PERFORM set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000003',true);
    PERFORM public.save_finance_account(company_b,'102','Diğer banka','asset',true);
    PERFORM public.save_finance_account(company_b,'120','Diğer alıcılar','asset',true);
    PERFORM public.set_finance_cash_account(company_b,'102','bank');
    PERFORM public.save_finance_counterparty(company_b,'120','Diğer şirket müşterisi',true);
    unrelated_payment := public.post_finance_journal_entry(company_b,gen_random_uuid(),fixture_day,'TRY',
        '102','120','999.99','Diğer şirket tahsilatı','INVOICE-FIX-5');

    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_b,invoice_b,'TRY','0','Diğer şirket faturası');
        RAISE EXCEPTION 'Expected the invoice outside the authorized company to be hidden';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;
    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_a,invoice_b,'TRY','0','Yetkisiz şirket');
        RAISE EXCEPTION 'Expected denial for an unauthorized company';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_b,unrelated_payment,'1.00',gen_random_uuid());
        RAISE EXCEPTION 'Expected cross-company payment to be rejected';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
    report := public.get_finance_invoice_overview(company_a,'TRY');
    IF report->'can_edit' IS DISTINCT FROM 'false'::jsonb
       OR report->'invoice_sources' IS DISTINCT FROM '[]'::jsonb
       OR report->'payment_sources' IS DISTINCT FROM '[]'::jsonb
       OR jsonb_array_length(report->'invoices') IS DISTINCT FROM 3 THEN
        RAISE EXCEPTION 'Expected FAT viewer to receive invoices without mutation sources';
    END IF;
    BEGIN
        PERFORM public.register_finance_invoice(company_a,invoice_entry_a,'120','TEST-DENIAL',fixture_day + 30);
        RAISE EXCEPTION 'Expected FAT invoice creation denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.allocate_finance_invoice_payment(company_a,invoice_b,usd_payment,'1.00',gen_random_uuid());
        RAISE EXCEPTION 'Expected FAT allocation denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.reverse_finance_invoice_source(company_a,invoice_b,'TRY','0','FAT görüntüleyici');
        RAISE EXCEPTION 'Expected FAT source reversal denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.get_finance_invoice_overview(company_b,'TRY');
        RAISE EXCEPTION 'Expected cross-company report denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

RESET ROLE;
DO $grants$
BEGIN
    IF has_function_privilege('anon','public.reverse_finance_invoice_source(uuid,uuid,text,text,text)','EXECUTE')
       OR has_function_privilege('service_role','public.reverse_finance_invoice_source(uuid,uuid,text,text,text)','EXECUTE')
       OR has_schema_privilege('anon','finance_invoice_internal','USAGE') THEN
        RAISE EXCEPTION 'Expected source reversal to be available only to authenticated callers';
    END IF;
END
$grants$;

ROLLBACK;
SELECT 'Invoice registration, matching, caps, idempotency, reversal, audit and role scope verified' AS result;
