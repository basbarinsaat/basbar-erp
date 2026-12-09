-- Run only against an isolated test database. Fixture changes are rolled back.
begin;
insert into auth.users (id,email) values ('10000000-0000-4000-8000-000000000001','erp-fixture-a@example.test'),('10000000-0000-4000-8000-000000000002','erp-fixture-b@example.test');
insert into public.companies (id,code,name) values ('20000000-0000-4000-8000-000000000001','TESTA','Sentetik A'),('20000000-0000-4000-8000-000000000002','TESTB','Sentetik B');
insert into public.company_memberships (company_id,user_id,role) values ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','owner'),('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','owner');
set local role authenticated;select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $test$
declare own uuid := '20000000-0000-4000-8000-000000000001'; other uuid := '20000000-0000-4000-8000-000000000002'; fn text; result jsonb;
begin
 if (select array_agg(id) from public.companies) is distinct from array[own] then raise exception 'Company isolation check failed'; end if;
 foreach fn in array array['get_rent_report_summary','get_rent_receivable_aging','get_rent_open_receivables','get_rent_tenant_risk_report'] loop
   execute format('select public.%I($1)',fn) into result using own;
   if result is null then raise exception 'Expected report result: %',fn; end if;
   begin
     execute format('select public.%I($1)',fn) into result using other;
     raise exception 'Cross-company report unexpectedly returned: %',fn;
   exception when insufficient_privilege then null;
   end;
 end loop;
end $test$;select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $test$
declare own uuid := '20000000-0000-4000-8000-000000000002'; other uuid := '20000000-0000-4000-8000-000000000001'; fn text; result jsonb;
begin
 if (select array_agg(id) from public.companies) is distinct from array[own] then raise exception 'Company isolation check failed'; end if;
 foreach fn in array array['get_rent_report_summary','get_rent_receivable_aging','get_rent_open_receivables','get_rent_tenant_risk_report'] loop
   execute format('select public.%I($1)',fn) into result using own;
   if result is null then raise exception 'Expected report result: %',fn; end if;
   begin
     execute format('select public.%I($1)',fn) into result using other;
     raise exception 'Cross-company report unexpectedly returned: %',fn;
   exception when insufficient_privilege then null;
   end;
 end loop;
end $test$;
rollback;
select 'both companies; 4 permitted and 4 denied RPCs per role; rollback complete' as result, (select count(*) from public.companies) remaining_companies;
