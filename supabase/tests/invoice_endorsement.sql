-- Isolated test project only
begin;
do $$
declare c1 uuid; u uuid; project uuid; item uuid; today date:=(now() at time zone 'Europe/Istanbul')::date; b jsonb; r jsonb; code text:=upper(left(replace(gen_random_uuid()::text,'-',''),8)); x uuid; y uuid; a text;
begin
 select m.company_id,m.user_id into strict c1,u from public.company_memberships m join public.companies c on c.id=m.company_id where m.role='owner' and m.is_active and c.is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;
 project:=public.create_construction_project(c1,code,'Test project');
 item:=public.create_company_stock_item(c1,code,'Ağaç','adet','0');
 perform public.trade_desk(c1,'create',jsonb_build_object('ref','320.'||code,'kind','supplier','name','Test supplier'));
 perform public.trade_desk(c1,'create',jsonb_build_object('ref','120.'||code,'kind','customer','name','Test customer'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','740.'||code,'kind','expense','name','Test cost'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','102.'||code,'kind','bank','name','Test bank'));
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','600.'||code,'kind','revenue','name','Test satış'));
 b:=jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',today-3,'ref','A'||code,'kind','purchase','project','general','other','740.'||code,'party','320.'||code,'amount','150000','due',today,'description','Test');
 x:=(public.finance_flow(c1,'invoice',b)->>'id')::uuid;
 b:=b||jsonb_build_object('kind','sale','project',project,'party','120.'||code,'other','600.'||code,'request',gen_random_uuid(),'ref','B'||code);
 y:=(public.finance_flow(c1,'invoice',b)->>'id')::uuid;
 b:=b||jsonb_build_object('request',gen_random_uuid(),'ref','C'||code,'invoice',y,'amount','100000','kind','cheque');
 perform public.finance_flow(c1,'promise',b);
 b:=b||jsonb_build_object('promise',b->>'request','day',today,'request',gen_random_uuid(),'ref','D'||code,'project','general','other','320.'||code,'destination',x);
 perform public.finance_flow(c1,'endorse',b);
 r:=public.money_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'linked') v where v->>'invoice'=y::text and v->>'project'=project::text and v->'endorsement'->>'party'='320.'||code and v->'endorsement'->>'project' is null) then raise exception 'Ciro geçmişi veya proje hatalı';end if;
 if (select count(*) from jsonb_array_elements(r->'alloc') v where v->>'payment'=b->>'request' and (v->>'amount')::numeric=100000)<>2 then raise exception 'Çift taraflı mahsup hatalı';end if;
 r:=public.finance_flow(c1,'read',b||jsonb_build_object('day',today-1));
 if not exists(select from jsonb_array_elements(r->'invoices') v where v->>'id'=y::text and jsonb_array_length(v->'promises')=1 and jsonb_array_length(v->'payments')=0) then raise exception 'Geçmiş dönem hatalı';end if;
 r:=public.finance_flow(c1,'read',b);
 if (select count(*) from jsonb_array_elements(r->'invoices') v where v->>'id' in (x::text,y::text) and v->'payments'->0->>'noncash'='true')<>2 then raise exception 'Nakit ayrımı hatalı';end if;
 begin perform public.finance_flow(c1,'endorse',b);raise exception 'Ciro tekrarlandı';exception when others then if sqlerrm<>'Açık belge bulunamadı' then raise;end if;end;
end $$;
rollback;