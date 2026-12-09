-- Run against the isolated Supabase project; all fixtures are rolled back.
BEGIN;

DO $fixtures$
DECLARE
    company constant uuid := '72000000-0000-4000-8000-000000000001';
    account constant uuid := '71000000-0000-4000-8000-000000000001';
    first_month date := (date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul') + interval '1 month')::date;
    property uuid;
    tenant uuid;
    lease uuid;
    frequency text;
    months integer;
    tax_type text;
BEGIN
    INSERT INTO auth.users (id, email) VALUES (account, 'projection-fixture@example.test');
    INSERT INTO public.companies (id, code, name) VALUES (company,'PROJECTION-FIX','Projeksiyon test şirketi');
    INSERT INTO public.company_memberships (company_id, user_id, role) VALUES (company,account,'owner');
    INSERT INTO public.tenants (company_id, tenant_code, tenant_type, name)
    VALUES (company,'PROJECTION-T','individual','Projeksiyon test kiracısı') RETURNING id INTO tenant;

    FOR n IN 1..6 LOOP
        months := CASE n WHEN 2 THEN 3 WHEN 3 THEN 6 WHEN 4 THEN 12 ELSE 1 END;
        frequency := CASE n WHEN 2 THEN 'quarterly' WHEN 3 THEN 'semiannual' WHEN 4 THEN 'annual' ELSE 'monthly' END;
        tax_type := CASE n WHEN 2 THEN 'included' WHEN 3 THEN 'exempt' WHEN 6 THEN 'unknown' ELSE 'excluded' END;
        INSERT INTO public.properties (company_id,property_code,name,property_type)
        VALUES (company,'PROJECTION-P' || n,'Projeksiyon test taşınmazı ' || n,'residential') RETURNING id INTO property;
        INSERT INTO public.lease_contracts
            (company_id, property_id, tenant_id, contract_code, start_date, end_date, monthly_rent,
             payment_day, payment_frequency, vat_type, vat_rate, status, next_increase_date)
        VALUES (company,property,tenant,'PROJECTION-L' || n,first_month,
                (first_month + make_interval(months => months))::date - 1,120,
                1,frequency,tax_type,CASE WHEN n = 3 THEN 0 WHEN n = 6 THEN NULL ELSE 20 END,
                'active', CASE WHEN n = 1 THEN first_month END)
        RETURNING id INTO lease;

        IF n = 1 THEN
            INSERT INTO public.rent_increases
                (company_id,lease_id,increase_code,effective_date,previous_rent,new_rent,increase_type,status,approved_by,approved_at)
            VALUES (company,lease,'PROJECTION-I1',first_month,120,150,'manual','approved',account,now());
        ELSIF n = 2 THEN
            INSERT INTO public.rent_increases
                (company_id,lease_id,increase_code,effective_date,previous_rent,new_rent,increase_type)
            VALUES (company,lease,'PROJECTION-I2',first_month,120,900,'manual');
        ELSIF n = 5 THEN
            INSERT INTO public.rent_accruals
                (company_id,lease_id,accrual_code,period_start,period_end,accrual_date,due_date,net_amount,vat_rate,vat_amount,status,posted_at)
            VALUES (company,lease,'PROJECTION-A5',first_month,(first_month + interval '1 month')::date - 1,
                    first_month,first_month,120,20,24,'posted',now());
        END IF;
    END LOOP;
END
$fixtures$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','71000000-0000-4000-8000-000000000001',true);

DO $checks$
DECLARE
    company constant uuid := '72000000-0000-4000-8000-000000000001';
    horizon jsonb;
BEGIN
    SELECT row INTO STRICT horizon
    FROM jsonb_array_elements(public.get_rent_cash_flow_projection(company, 'TRY')->'horizons') AS row
    WHERE (row->>'days')::integer = 365;

    -- Monthly approved 150+30 VAT; quarterly 300+60; semiannual 720+0;
    -- annual 1440+288. Posted monthly is excluded and unknown VAT counted.
    IF (horizon->>'net')::numeric IS DISTINCT FROM 2610
       OR (horizon->>'vat')::numeric IS DISTINCT FROM 378
       OR (horizon->>'gross')::numeric IS DISTINCT FROM 2988
       OR (horizon->>'uncertain_periods')::integer IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'Unexpected forecast: %', horizon;
    END IF;

    SELECT row INTO STRICT horizon
    FROM jsonb_array_elements(public.get_rent_cash_flow_projection(company, 'USD')->'horizons') AS row
    WHERE (row->>'days')::integer = 365;

    IF (horizon->>'gross')::numeric IS DISTINCT FROM 0 THEN
        RAISE EXCEPTION 'Unexpected USD forecast';
    END IF;

    BEGIN
        PERFORM public.get_rent_cash_flow_projection('72000000-0000-4000-8000-000000000002', 'TRY');
        RAISE EXCEPTION 'Expected company permission denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
END
$checks$;

ROLLBACK;

SELECT 'Forecast periods, VAT, increases, posted accruals, currency and permission verified' AS result;
