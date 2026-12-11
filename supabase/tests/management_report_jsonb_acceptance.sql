-- Isolated Supabase only. All fixtures are rolled back; never run on production.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('a1000000-0000-4000-8000-000000000001','mgmt-fx-a@example.test'),
 ('a1000000-0000-4000-8000-000000000002','mgmt-fx-b@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('a2000000-0000-4000-8000-000000000001','MGMTFX-A','Isolated management test A'),
 ('a2000000-0000-4000-8000-000000000002','MGMTFX-B','Isolated management test B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001','owner'),
 ('a2000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000002','owner');
DO $fixtures$
DECLARE
  company_a constant uuid := 'a2000000-0000-4000-8000-000000000001';
  t uuid; p uuid; l uuid; cur text;
  today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
  FOREACH cur IN ARRAY ARRAY['TRY','USD','EUR'] LOOP
    INSERT INTO public.tenants(company_id,tenant_code,tenant_type,name)
      VALUES (company_a,'MGMTFX-T-'||cur,'individual','FX tenant '||cur) RETURNING id INTO t;
    INSERT INTO public.properties(company_id,property_code,name,property_type,currency)
      VALUES (company_a,'MGMTFX-P-'||cur,'FX property '||cur,'residential',cur) RETURNING id INTO p;
    INSERT INTO public.lease_contracts(company_id,property_id,tenant_id,contract_code,start_date,monthly_rent,status,currency)
      VALUES (company_a,p,t,'MGMTFX-L-'||cur,today - 30,100,'active',cur) RETURNING id INTO l;
    INSERT INTO public.rent_accruals(company_id,lease_id,accrual_code,period_start,period_end,accrual_date,due_date,net_amount,vat_rate,vat_amount,status,posted_at,currency)
      VALUES (company_a,l,'MGMTFX-A-'||cur,today - 30,today - 1,today,today - 1,100,0,0,'posted',now(),cur);
  END LOOP;
END $fixtures$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
DO $checks$
DECLARE
 a constant uuid := 'a2000000-0000-4000-8000-000000000001';
 b constant uuid := 'a2000000-0000-4000-8000-000000000002';
 s jsonb; risks jsonb; hist jsonb; aging jsonb; receivables jsonb; cur text; fin jsonb; risk jsonb; age jsonb; receivable jsonb;
BEGIN
 s := public.get_rent_report_summary(a);
 risks := public.get_rent_tenant_risk_report(a);
 aging := public.get_rent_receivable_aging(a);
 receivables := public.get_rent_open_receivables(a);
 IF jsonb_array_length(aging) <> 3 OR jsonb_array_length(receivables) <> 3 THEN
   RAISE EXCEPTION 'Rental aging or receivable JSONB unexpectedly incomplete';
 END IF;
 IF jsonb_typeof(risks) <> 'array' OR jsonb_array_length(risks) <> 3 THEN
   RAISE EXCEPTION 'Risk JSONB contract invalid';
 END IF;
 FOREACH cur IN ARRAY ARRAY['TRY','USD','EUR'] LOOP
   SELECT x INTO STRICT fin FROM jsonb_array_elements(s->'financials') x WHERE x->>'currency'=cur;
   SELECT x INTO STRICT risk FROM jsonb_array_elements(risks) x WHERE x->>'currency'=cur;
   SELECT x INTO STRICT age FROM jsonb_array_elements(aging) x WHERE x->>'currency'=cur;
   SELECT x INTO STRICT receivable FROM jsonb_array_elements(receivables) x WHERE x->>'currency'=cur;
   IF (age->>'total_receivable')::numeric IS DISTINCT FROM 100
      OR (age->>'total_overdue')::numeric IS DISTINCT FROM 100
      OR (age->>'overdue_1_30')::numeric IS DISTINCT FROM 100
      OR (age->>'open_accrual_count')::integer IS DISTINCT FROM 1
      OR (receivable->>'remaining_amount')::numeric IS DISTINCT FROM 100
      OR (receivable->>'is_overdue')::boolean IS DISTINCT FROM true
      OR (receivable->>'overdue_days')::integer < 1 THEN
      RAISE EXCEPTION 'Aging and open accrual mismatch for %', cur;
   END IF;
   IF (fin->>'total_receivable')::numeric IS DISTINCT FROM 100
      OR (fin->>'overdue_receivable')::numeric IS DISTINCT FROM 100
      OR (risk->>'overdue_receivable')::numeric IS DISTINCT FROM 100
      OR (risk->>'max_overdue_days')::integer < 1 THEN
      RAISE EXCEPTION 'Management financial or tenant risk total mismatch for %', cur;
   END IF;
 END LOOP;
 hist:=public.get_rent_reporting_history(a,'USD');
 IF jsonb_array_length(hist->'months') <> 12 THEN RAISE EXCEPTION 'Invalid history month count'; END IF;
 BEGIN
   PERFORM public.get_rent_report_summary(b);
   RAISE EXCEPTION 'Other company report should be forbidden';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
   PERFORM public.get_rent_tenant_risk_report(b);
   RAISE EXCEPTION 'Other company risk should be forbidden';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
 IF jsonb_array_length(public.get_rent_tenant_risk_report(b)) <> 0 THEN
   RAISE EXCEPTION 'Unexpected B tenant risk';
 END IF;
 BEGIN
   PERFORM public.get_rent_report_summary(a);
   RAISE EXCEPTION 'A report should be forbidden to B';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $checks$;
ROLLBACK;
SELECT 'Management JSONB report: 2 companies, 3 currencies, risk reconciliation, monthly history and RLS verified' AS result,
 (SELECT count(*) FROM public.companies WHERE code LIKE 'MGMTFX-%') AS remaining_fixture_companies;
