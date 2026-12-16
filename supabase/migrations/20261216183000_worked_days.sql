alter table public.payroll_inputs drop constraint payroll_inputs_kind_check,
 add constraint payroll_inputs_kind_check check(kind in ('worked','base','paid_leave','unpaid_leave','annual_leave','sick','absence','overtime','advance','bonus','extra','deduction','salary_payment')),
 add constraint payroll_worked_quantity check(kind <> 'worked' or (amount=0 and quantity<=1));
create unique index payroll_worked_day on public.payroll_inputs(company_id,employee_id,occurred_on) where kind='worked';
