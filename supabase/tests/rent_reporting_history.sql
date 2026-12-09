-- Run against the isolated Supabase project; all fixtures are rolled back.
BEGIN;

DO $fixtures$
DECLARE
    company constant uuid := '72000000-0000-4000-8000-000000000001';
    account constant uuid := '71000000-0000-4000-8000-000000000001';
    last_month date := (date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul') - interval '1 month')::date;
    prior_year date := (last_month - interval '1 year')::date;
    property uuid;
    tenant uuid;
    lease uuid;
BEGIN
    INSERT INTO auth.users (id, email) VALUES (account, 'history-fixture@example.test');
    INSERT INTO public.companies (id, code, name) VALUES (company,'HISTORY-FIX','Projeksiyon test şirketi');
    INSERT INTO public.company_memberships (company_id, user_id, role) VALUES (company,account,'owner');
    INSERT INTO public.tenants (company_id, tenant_code, tenant_type, name)
    VALUES (company,'PROJECTION-T','individual','Projeksiyon test kiracısı') RETURNING id INTO tenant;

    INSERT INTO public.properties (company_id,property_code,name,property_type)
    VALUES (company,'HISTORY-P','Kira geçmişi test taşınmazı','residential') RETURNING id INTO property;
    INSERT INTO public.lease_contracts
        (company_id, property_id, tenant_id, contract_code, start_date, monthly_rent, status)
    VALUES (company,property,tenant,'HISTORY-L',prior_year,120,'active') RETURNING id INTO lease;
    INSERT INTO public.rent_accruals
        (company_id,lease_id,accrual_code,period_start,period_end,accrual_date,due_date,net_amount,vat_rate,vat_amount,status,posted_at)
    VALUES
        (company,lease,'HISTORY-A1',last_month,last_month + 20,last_month,last_month,120,20,24,'posted',now()),
        (company,lease,'HISTORY-A2',prior_year,prior_year + 20,prior_year,prior_year,100,20,20,'posted',now()),
        (company,lease,'HISTORY-ADRAFT',last_month + 21,last_month + 25,last_month + 21,last_month + 21,200,20,40,'draft',NULL);
    INSERT INTO public.rent_collections
        (company_id,lease_id,collection_code,collection_date,amount,payment_method,status,posted_at)
    VALUES
        (company,lease,'HISTORY-C1',last_month,80,'bank_transfer','posted',now()),
        (company,lease,'HISTORY-C2',prior_year,50,'bank_transfer','posted',now()),
        (company,lease,'HISTORY-CDRAFT',last_month,200,'bank_transfer','draft',NULL);
END
$fixtures$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);

DO $checks$
DECLARE
    company constant uuid := '72000000-0000-4000-8000-000000000001';
    report jsonb := public.get_rent_reporting_history(company,'TRY');
    point jsonb := report->'months'->0;
    totals jsonb := report->'totals';
BEGIN
    IF jsonb_array_length(report->'months') <> 12
       OR (point->>'gross')::numeric IS DISTINCT FROM 144
       OR (point->>'cash')::numeric IS DISTINCT FROM 80
       OR (point->>'last_year_gross')::numeric IS DISTINCT FROM 120
       OR (point->>'last_year_cash')::numeric IS DISTINCT FROM 50
       OR (totals->>'gross')::numeric IS DISTINCT FROM 144
       OR (totals->>'cash')::numeric IS DISTINCT FROM 80
       OR (totals->>'last_year_gross')::numeric IS DISTINCT FROM 120
       OR (totals->>'last_year_cash')::numeric IS DISTINCT FROM 50
       OR (public.get_rent_reporting_history(company,'USD')->'totals'->>'gross')::numeric IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Unexpected reporting history';
    END IF;
    BEGIN
        PERFORM public.get_rent_reporting_history('72000000-0000-4000-8000-000000000002','TRY');
        RAISE EXCEPTION 'Expected company permission denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'History periods, annual totals, draft exclusion, currency and permission verified' AS result;
