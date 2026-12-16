create table public.employee_wage_terms (
 id uuid primary key, company_id uuid not null, employee_id uuid not null,
 effective_month date not null check(extract(day from effective_month)=1),
 monthly_gross numeric(14,2) not null check(monthly_gross>0),
 pension_support boolean not null, exemption boolean not null,
 reference text not null check(length(trim(reference)) between 1 and 120),
 recorded_at timestamptz not null default clock_timestamp(),recorded_by uuid not null default auth.uid(),
 foreign key(company_id,employee_id) references public.company_employees(company_id,id),
 unique(company_id,employee_id,reference),unique(company_id,employee_id,id));
create index wage_term_lookup on public.employee_wage_terms(company_id,employee_id,effective_month desc,recorded_at desc);
create table public.employee_payroll_reviews (
 id uuid primary key, company_id uuid not null,employee_id uuid not null,period date not null check(extract(day from period)=1),term_id uuid not null,
 calculation jsonb not null check(jsonb_typeof(calculation)='object' and octet_length(calculation::text)<12000),
 reference text not null check(length(trim(reference)) between 1 and 120),
 official_net numeric(14,2) check(official_net>=0), filename text check(length(filename) between 1 and 180),
 document text, recorded_at timestamptz not null default clock_timestamp(),recorded_by uuid not null default auth.uid(),
 check((document is null and filename is null and official_net is null) or
 (document is not null and filename is not null and official_net is not null and length(document) between 8 and 2800000 and left(document,7)='JVBERi0')),
 foreign key(company_id,employee_id,term_id) references public.employee_wage_terms(company_id,employee_id,id),
 unique(company_id,employee_id,period,reference));
create index payroll_review_lookup on public.employee_payroll_reviews(company_id,employee_id,period,recorded_at desc);
alter table public.employee_wage_terms enable row level security;
revoke all on public.employee_wage_terms from public,anon,authenticated;
grant select on public.employee_wage_terms to authenticated;
grant insert(id,company_id,employee_id,effective_month,monthly_gross,pension_support,exemption,reference) on public.employee_wage_terms to authenticated;
create policy manager_select on public.employee_wage_terms for select to authenticated using(public.can_access_company_employees(company_id,true));
create policy manager_insert on public.employee_wage_terms for insert to authenticated with check(recorded_by=auth.uid() and public.can_access_company_employees(company_id,true));
alter table public.employee_payroll_reviews enable row level security;
revoke all on public.employee_payroll_reviews from public,anon,authenticated;
grant select on public.employee_payroll_reviews to authenticated;
grant insert(id,company_id,employee_id,period,term_id,calculation,reference,official_net,filename,document) on public.employee_payroll_reviews to authenticated;
create policy manager_select on public.employee_payroll_reviews for select to authenticated using(public.can_access_company_employees(company_id,true));
create policy manager_insert on public.employee_payroll_reviews for insert to authenticated with check(recorded_by=auth.uid() and public.can_access_company_employees(company_id,true));