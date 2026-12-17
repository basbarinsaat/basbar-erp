begin;
do $$
declare
 c uuid:=(select id from public.companies where code='CHREV-A');
 u uuid; pr uuid; inv uuid; ch uuid; x jsonb; fixture jsonb; opening date:=current_date-91;
begin
 select user_id into strict u from public.company_memberships where company_id=c and role='owner' and is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 for n in 1..5 loop
 pr:=public.create_construction_project(c,'FINAL-'||n,'Rapor testi '||n);
 perform public.trade_desk(c,'create',jsonb_build_object('kind','supplier','ref','320.F'||n,'name','Test tedarikçi '||n));
 perform public.money_desk(c,'card',jsonb_build_object('kind','bank','ref','102.F'||n,'name','Test banka '||n,'bank','AKBANK T.A.Ş.','currency','TRY','number','000912','branch','Test','branchCode','0015','ownerName','Deneme sahibi'));
 perform public.finance_flow(c,'account',jsonb_build_object('kind','expense','ref','770.F'||n,'name','Test maliyet '||n));
 x:=jsonb_build_object('day',opening,'due',current_date,'currency','TRY','party','320.F'||n,'project',pr,'description','Deneme hareketi');
 perform public.finance_flow(c,'invoice',x||jsonb_build_object('kind','purchase','amount','300000','other','770.F'||n,'request',gen_random_uuid(),'ref','FTEST-'||n));
 select id into strict inv from public.finance_invoices where company_id=c and number='FTEST-'||n;
 x:=x||jsonb_build_object('invoice',inv);
 perform public.finance_flow(c,'pay',x||jsonb_build_object('amount','100000','other','102.F'||n,'request',gen_random_uuid(),'ref','PTEST-'||n));
 ch:=gen_random_uuid();
 perform public.trade_desk(c,'bill',x||jsonb_build_object('ref','00090'||n,'kind','out','request',ch,'amount','150000','instrument','cheque','bankAccount','102.F'||n));
 perform public.finance_flow(c,'settle',x||jsonb_build_object('day',current_date,'ref','STEST-'||n,'promise',ch,'request',gen_random_uuid(),'other','102.F'||n));
 if (select sum(amount) from public.finance_invoice_allocations where company_id=c and invoice_id=inv)<>250000 then raise exception 'Hatalı ödeme tutarı';end if;
 end loop;
end $$;
select public.money_desk(id,'read') as book,current_date as ending,(current_date-91) as opening from public.companies where code='CHREV-A';
rollback;
