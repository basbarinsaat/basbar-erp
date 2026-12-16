begin;
do $$ declare c1 uuid;u uuid;e uuid;begin
 select m.company_id,m.user_id into strict c1,u from public.company_memberships m join public.companies c on c.id=m.company_id where m.role='owner' and m.is_active and c.is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;
 e:=public.create_company_employee(c1,'TESTPAY','Test test','Office');
 insert into public.payroll_inputs(company_id,employee_id,occurred_on,kind,quantity,amount,reference) values(c1,e,current_date,'base',1,50000,'a');
 begin insert into public.payroll_inputs(company_id,employee_id,occurred_on,kind,quantity,amount,reference) values(c1,e,current_date,'base',1,50000,'b');raise exception 'duplicate';exception when unique_violation then null;end;
 insert into public.payroll_inputs(company_id,employee_id,occurred_on,kind,quantity,amount,reference) values(c1,e,current_date,'worked',0.5,0,'worked1');
 begin insert into public.payroll_inputs(company_id,employee_id,occurred_on,kind,quantity,amount,reference) values(c1,e,current_date,'worked',1,0,'worked2');raise exception 'duplicate day';exception when unique_violation then null;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if exists(select from public.payroll_inputs) then raise exception 'private';end if;
 begin insert into public.payroll_inputs(company_id,employee_id,occurred_on,kind,quantity,amount,reference) values(c1,e,current_date,'advance',1,500,'b');raise exception 'write';exception when insufficient_privilege then null;end;
end $$;
rollback;
