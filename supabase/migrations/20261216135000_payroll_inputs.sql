create table public.payroll_inputs(
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null,employee_id uuid not null,
 occurred_on date not null,
 kind text not null check(kind in ('base','paid_leave','unpaid_leave','annual_leave','sick','absence','overtime','advance','bonus','extra','deduction','salary_payment')),
 quantity numeric(6,2) not null check(quantity>0 and quantity<=366),
 amount numeric(15,2) not null check(amount>=0 and (kind not in ('base','advance','salary_payment','bonus','extra','deduction') or amount>0)
 and (kind not in ('paid_leave','annual_leave') or amount=0)),
 reference text not null check(length(trim(reference)) between 1 and 120),
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null default auth.uid(),
 foreign key(company_id,employee_id) references public.company_employees(company_id,id),
 unique(company_id,employee_id,reference)
);
create index payroll_period on public.payroll_inputs(company_id,employee_id,occurred_on);
create unique index payroll_base on public.payroll_inputs(company_id,employee_id,date_trunc('month',occurred_on::timestamp)) where kind='base';
alter table public.payroll_inputs enable row level security;
revoke all on public.payroll_inputs from public,anon,authenticated;
grant select on public.payroll_inputs to authenticated;
grant insert(company_id,employee_id,occurred_on,kind,amount,quantity,reference) on public.payroll_inputs to authenticated;
create policy payroll_manager_read on public.payroll_inputs for select to authenticated using(public.can_access_company_employees(company_id,true));
create policy payroll_manager_add on public.payroll_inputs for insert to authenticated with check (
 recorded_by=(select auth.uid()) and public.can_access_company_employees(company_id,true) and occurred_on<=(now() at time zone 'Europe/Istanbul')::date);
