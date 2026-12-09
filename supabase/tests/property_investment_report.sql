-- Run against the isolated Supabase project. Fixture changes are rolled back.
BEGIN;

DO $fixtures$
DECLARE
    company_a constant uuid := '82000000-0000-4000-8000-000000000001';
    company_b constant uuid := '82000000-0000-4000-8000-000000000002';
    account constant uuid := '81000000-0000-4000-8000-000000000001';
    property uuid;
    tenant uuid;
BEGIN
    INSERT INTO auth.users (id,email) VALUES (account,'investment-fixture@example.test');
    INSERT INTO public.companies (id,code,name) VALUES
        (company_a,'INVEST-FIX-A','Yatırım test şirketi A'),
        (company_b,'INVEST-FIX-B','Yatırım test şirketi B');
    INSERT INTO public.company_memberships (company_id,user_id,role)
    VALUES (company_a,account,'owner');

    INSERT INTO public.properties
        (company_id,property_code,name,property_type,status,acquisition_cost,book_value,market_value,valuation_date)
    VALUES (company_a,'INV-A1','Kiralanan taşınmaz','residential','rented',600,750,1000,current_date)
    RETURNING id INTO property;
    INSERT INTO public.tenants (company_id,tenant_code,tenant_type,name)
    VALUES (company_a,'INV-T','individual','Yatırım test kiracısı') RETURNING id INTO tenant;
    INSERT INTO public.lease_contracts
        (company_id,property_id,tenant_id,contract_code,start_date,monthly_rent,vat_type,vat_rate,status)
    VALUES (company_a,property,tenant,'INV-L',current_date - 1,120,'included',20,'active');

    INSERT INTO public.properties
        (company_id,property_code,name,property_type,status,market_value,valuation_date,expected_monthly_rent)
    VALUES (company_a,'INV-A2','Boş taşınmaz','residential','vacant',500,current_date,35);
    INSERT INTO public.properties (company_id,property_code,name,property_type,currency)
    VALUES (company_a,'INV-U','Değerlemesiz USD taşınmazı','residential','USD'),
           (company_b,'INV-B1','Başka şirketin taşınmazı','residential','TRY');
END
$fixtures$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','81000000-0000-4000-8000-000000000001',true);

DO $checks$
DECLARE
    company_a constant uuid := '82000000-0000-4000-8000-000000000001';
    company_b constant uuid := '82000000-0000-4000-8000-000000000002';
    report jsonb := public.get_property_investment_report(company_a,'TRY');
    leased jsonb := report->0;
    vacant jsonb := report->1;
    usd jsonb := public.get_property_investment_report(company_a,'USD')->0;
BEGIN
    IF jsonb_array_length(report) <> 2 OR leased->>'code' IS DISTINCT FROM 'INV-A1'
       OR (leased->>'annual_rent')::numeric IS DISTINCT FROM 1200
       OR (leased->>'gross_yield')::numeric IS DISTINCT FROM 120
       OR (leased->>'gross_payback_years')::numeric IS DISTINCT FROM 0.5
       OR (leased->>'appreciation')::numeric IS DISTINCT FROM 400
       OR (leased->>'portfolio_share')::numeric IS DISTINCT FROM 66.67
       OR (vacant->>'monthly_vacancy_cost')::numeric IS DISTINCT FROM 35
       OR vacant->>'acquisition_cost' IS NOT NULL OR vacant->>'annual_rent' IS NOT NULL
       OR usd->>'code' IS DISTINCT FROM 'INV-U' OR usd->>'portfolio_share' IS NOT NULL THEN
        RAISE EXCEPTION 'Unexpected investment report result';
    END IF;

    BEGIN
        PERFORM public.get_property_investment_report(company_b,'TRY');
        RAISE EXCEPTION 'Expected company permission denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;
SELECT 'Investment amounts, unknown values, currency and permissions verified' AS result;
