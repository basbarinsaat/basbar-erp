-- Test project only
begin;
do $$
declare c1 uuid; u uuid; project uuid; inv uuid; ch uuid:=gen_random_uuid(); today date:=(now() at time zone 'Europe/Istanbul')::date; startday date:=(today-interval '3 months')::date; b jsonb; result jsonb; row1 jsonb; pay jsonb; code text:=left(replace(gen_random_uuid()::text,'-',''),8);
begin
 select m.company_id,m.user_id into strict c1,u from public.company_memberships m join public.companies c on c.id=m.company_id where m.role='owner' and m.is_active and c.is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;
 project:=public.create_construction_project(c1,upper(code),'Test project');
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','320.'||code,'kind','supplier','name','Test supplier'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','740.'||code,'kind','expense','name','Test cost'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','102.'||code,'kind','bank','name','Test bank'));
 b:=jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',startday,'ref','A'||code,'kind','purchase','project',project,'other','740.'||upper(code),'party','320.'||upper(code),'amount','300000.00','due',today,'description','Test');
 inv:=(public.finance_flow(c1,'invoice',b)->>'id')::uuid;
 begin perform public.finance_flow(c1,'invoice',b);raise exception 'duplicated';exception when unique_violation then null;end;
 pay:=jsonb_build_object('invoice',inv,'day',startday,'request',gen_random_uuid(),'amount','100000','ref','P'||code,'other','102.'||upper(code),'description','Test payment');
 perform public.finance_flow(c1,'pay',pay);
 perform public.finance_flow(c1,'promise',pay||jsonb_build_object('request',ch,'kind','cheque','ref','C'||code,'due',today,'amount','200000'));
 begin perform public.finance_flow(c1,'pay',pay||jsonb_build_object('request',gen_random_uuid(),'ref','OVER'));raise exception 'excess';exception when raise_exception then if sqlerrm='excess' then raise;end if;end;
 perform public.finance_flow(c1,'settle',pay||jsonb_build_object('request',gen_random_uuid(),'day',today,'ref','S'||code,'promise',ch));
 foreach startday in array array[startday,today] loop
 result:=public.finance_flow(c1,'read',jsonb_build_object('day',startday,'currency','TRY'));
 select value into strict row1 from jsonb_array_elements(result->'invoices') where value->>'id'=inv::text;
 if (row1->>'amount')::numeric<>300000 or jsonb_array_length(row1->'promises')<>(case when startday=today then 0 else 1 end) or (select sum((value->>'amount')::numeric) from jsonb_array_elements(row1->'payments'))<>(case when startday=today then 300000 else 100000 end) then raise exception 'wrong totals';end if;
 end loop;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.finance_flow(c1,'read',b);raise exception 'leak';exception when insufficient_privilege then null;end;
end $$;reset role;do $$
declare c1 uuid; u uuid; project uuid; inv uuid; ch uuid:=gen_random_uuid(); today date:=(now() at time zone 'Europe/Istanbul')::date; startday date:=(today-interval '3 months')::date; b jsonb; result jsonb; row1 jsonb; pay jsonb; code text:=left(replace(gen_random_uuid()::text,'-',''),8);
begin
 select m.company_id,m.user_id into strict c1,u from public.company_memberships m join public.companies c on c.id=m.company_id where m.role='owner' and m.is_active and c.is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;
 project:=public.create_construction_project(c1,upper(code),'Test project');
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','320.'||code,'kind','customer','name','Test supplier'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','740.'||code,'kind','revenue','name','Test cost'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','102.'||code,'kind','bank','name','Test bank'));
 b:=jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',startday,'ref','A'||code,'kind','service_out','project',project,'other','740.'||upper(code),'party','320.'||upper(code),'amount','300000.00','due',today,'description','Test');
 inv:=(public.finance_flow(c1,'invoice',b)->>'id')::uuid;
 begin perform public.finance_flow(c1,'invoice',b);raise exception 'duplicated';exception when unique_violation then null;end;
 pay:=jsonb_build_object('invoice',inv,'day',startday,'request',gen_random_uuid(),'amount','100000','ref','P'||code,'other','102.'||upper(code),'description','Test payment');
 perform public.finance_flow(c1,'pay',pay);
 perform public.finance_flow(c1,'promise',pay||jsonb_build_object('request',ch,'kind','note','ref','C'||code,'due',today,'amount','200000'));
 begin perform public.finance_flow(c1,'pay',pay||jsonb_build_object('request',gen_random_uuid(),'ref','OVER'));raise exception 'excess';exception when raise_exception then if sqlerrm='excess' then raise;end if;end;
 perform public.finance_flow(c1,'settle',pay||jsonb_build_object('request',gen_random_uuid(),'day',today,'ref','S'||code,'promise',ch));
 foreach startday in array array[startday,today] loop
 result:=public.finance_flow(c1,'read',jsonb_build_object('day',startday,'currency','TRY'));
 select value into strict row1 from jsonb_array_elements(result->'invoices') where value->>'id'=inv::text;
 if (row1->>'amount')::numeric<>300000 or jsonb_array_length(row1->'promises')<>(case when startday=today then 0 else 1 end) or (select sum((value->>'amount')::numeric) from jsonb_array_elements(row1->'payments'))<>(case when startday=today then 300000 else 100000 end) then raise exception 'wrong totals';end if;
 end loop;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.finance_flow(c1,'read',b);raise exception 'leak';exception when insufficient_privilege then null;end;
end $$;
rollback;
