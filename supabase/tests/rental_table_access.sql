-- Run only in the isolated test database. All fixture changes are rolled back.
BEGIN;

INSERT INTO auth.users (id, email)
SELECT ('61000000-0000-4000-8000-00000000000' || n)::uuid,
       'rental-table-access-' || n || '@example.test'
FROM generate_series(1, 4) AS n;

DO $fixtures$
DECLARE
  fixture_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
  company uuid;
  department uuid;
  property uuid;
  tenant uuid;
  lease uuid;
  accrual uuid;
  collection uuid;
BEGIN
  FOR n IN 1..2 LOOP
    company := ('62000000-0000-4000-8000-00000000000' || n)::uuid;

    INSERT INTO public.companies (id, code, name)
    VALUES (company, 'RLS-FIX-' || n, 'Rental RLS fixture ' || n);

    INSERT INTO public.company_memberships (company_id, user_id, role)
    VALUES (company, ('61000000-0000-4000-8000-00000000000' || n)::uuid, 'owner');

    INSERT INTO public.departments (company_id, code, name)
    VALUES (company, 'FIN', 'Fixture finance')
    RETURNING id INTO department;

    INSERT INTO public.department_memberships (company_id, department_id, user_id, role)
    VALUES (company, department, ('61000000-0000-4000-8000-00000000000' || n)::uuid, 'manager');

    IF n = 1 THEN
      INSERT INTO public.company_memberships (company_id, user_id, role)
      VALUES (company, '61000000-0000-4000-8000-000000000003', 'staff');
      INSERT INTO public.department_memberships (company_id, department_id, user_id, role)
      VALUES (company, department, '61000000-0000-4000-8000-000000000003', 'staff');
    END IF;

    INSERT INTO public.properties (company_id, property_code, name, property_type)
    VALUES (company, 'RLS-FIX-PROPERTY', 'Fixture property', 'residential')
    RETURNING id INTO property;

    INSERT INTO public.tenants (company_id, tenant_code, tenant_type, name)
    VALUES (company, 'RLS-FIX-TENANT', 'individual', 'Fixture tenant')
    RETURNING id INTO tenant;

    INSERT INTO public.lease_contracts
      (company_id, property_id, tenant_id, contract_code, start_date, monthly_rent, status)
    VALUES (company, property, tenant, 'RLS-FIX-LEASE', fixture_day, n * 100, 'active')
    RETURNING id INTO lease;

    INSERT INTO public.rent_accruals
      (company_id, lease_id, accrual_code, period_start, period_end, accrual_date,
       due_date, net_amount, vat_rate, vat_amount, status, posted_at)
    VALUES (company, lease, 'RLS-FIX-ACCRUAL', fixture_day, fixture_day + 29, fixture_day,
            fixture_day, n * 100, 20, n * 20, 'posted', now())
    RETURNING id INTO accrual;

    INSERT INTO public.rent_collections
      (company_id, lease_id, collection_code, collection_date, amount, payment_method, status, posted_at)
    VALUES (company, lease, 'RLS-FIX-COLLECTION', fixture_day, n * 80, 'bank_transfer', 'posted', now())
    RETURNING id INTO collection;

    INSERT INTO public.rent_collection_allocations
      (company_id, lease_id, collection_id, accrual_id, currency, amount)
    VALUES (company, lease, collection, accrual, 'TRY', n * 80);

    INSERT INTO public.rent_increases
      (company_id, lease_id, increase_code, effective_date, previous_rent, new_rent, increase_type)
    VALUES (company, lease, 'RLS-FIX-INCREASE', fixture_day + 30, n * 100, n * 135, 'manual');
  END LOOP;
END
$fixtures$;

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
  company_a constant uuid := '62000000-0000-4000-8000-000000000001';
  company_b constant uuid := '62000000-0000-4000-8000-000000000002';
  expected_company uuid;
  expected_companies uuid[];
  visible_companies uuid[];
  relation text;
  key_column text;
  financial jsonb;
  multiplier integer;
BEGIN
  FOR n IN 1..4 LOOP
    PERFORM set_config('request.jwt.claim.sub', '61000000-0000-4000-8000-00000000000' || n, true);
    expected_company := CASE n WHEN 1 THEN company_a WHEN 2 THEN company_b WHEN 3 THEN company_a END;

    FOREACH relation IN ARRAY ARRAY[
      'companies', 'company_memberships', 'departments', 'department_memberships',
      'properties', 'tenants', 'lease_contracts', 'rent_accruals', 'rent_collections',
      'rent_collection_allocations', 'rent_increases', 'audit_logs'
    ] LOOP
      key_column := CASE WHEN relation = 'companies' THEN 'id' ELSE 'company_id' END;
      expected_companies := CASE
        WHEN n = 4 OR (n = 3 AND relation = 'audit_logs') THEN ARRAY[]::uuid[]
        ELSE ARRAY[expected_company]
      END;

      EXECUTE format(
        'SELECT coalesce(array_agg(DISTINCT %1$I), ARRAY[]::uuid[])
         FROM public.%2$I WHERE %1$I IN ($1, $2)', key_column, relation
      ) INTO visible_companies USING company_a, company_b;

      IF visible_companies IS DISTINCT FROM expected_companies THEN
        RAISE EXCEPTION 'Unexpected visibility: account %, relation %', n, relation;
      END IF;
    END LOOP;

    IF expected_company IS NOT NULL THEN
      multiplier := CASE WHEN n = 2 THEN 2 ELSE 1 END;
      SELECT item INTO STRICT financial
      FROM jsonb_array_elements(public.get_rent_report_summary(expected_company)->'financials') AS item
      WHERE item->>'currency' = 'TRY';

      IF (financial->>'month_gross_accrual')::numeric IS DISTINCT FROM multiplier * 120
         OR (financial->>'month_collections')::numeric IS DISTINCT FROM multiplier * 80
         OR (financial->>'total_receivable')::numeric IS DISTINCT FROM multiplier * 40 THEN
        RAISE EXCEPTION 'Unexpected financial result: account %', n;
      END IF;
    END IF;
  END LOOP;
END
$checks$;

ROLLBACK;

SELECT '48 table visibility checks and 9 financial assertions passed' AS result,
       count(id) AS remaining_fixture_companies
FROM public.companies
WHERE code IN ('RLS-FIX-1', 'RLS-FIX-2');
