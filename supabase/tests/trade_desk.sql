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
 b:=jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',today,'ref','A'||code,'kind','purchase','project',project,'other','740.'||code,'party','320.'||code,'amount','30000.00','due',today,'description','Test','lines',jsonb_build_array(jsonb_build_object('id',item,'unit','adet','qty',5,'price',5000,'discount',0,'vat',20)));
 perform public.trade_desk(c1,'invoice',b);
 begin perform public.trade_desk(c1,'invoice',b);raise exception 'duplicate';exception when unique_violation then null;end;
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'journal') where value->>'ref'='A'||code and (value->>'amount')::numeric=30000 and (value#>>'{details,vat}')::numeric=5000 and value->>'project'=project::text) or not exists(select from jsonb_array_elements(r->'stock') where value->>'id'=item::text and (value->>'qty')::numeric=5) then raise exception 'invoice';end if;
 foreach a in array array['endorse','bank'] loop
 x:=gen_random_uuid();
 b:=jsonb_build_object('currency','TRY','request',x,'day',today,'ref',a||code,'kind','in','project',project,'party','120.'||code,'amount','30000','due',today,'description','Test','instrument','cheque');
 perform public.trade_desk(c1,'bill',b);
 b:=b||jsonb_build_object('id',x,'seq',1,'request',gen_random_uuid(),'kind',a,'other',(case when a='bank' then '102.' else '320.' end)||code,'project','general');
 perform public.trade_desk(c1,'status',b);
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'bills') where value->>'id'=x::text and value#>>'{events,0,project}'=project::text and value#>>'{events,1,project}' is null and value#>>'{events,1,status}'=a) or exists(select from jsonb_array_elements(r->'journal') where value->>'dr'='102.'||code) then raise exception 'history or early payment';end if;
 if a='bank' then
 b:=b||jsonb_build_object('kind','paid','seq',2,'request',gen_random_uuid());
 perform public.trade_desk(c1,'status',b);
 begin perform public.trade_desk(c1,'status',b||jsonb_build_object('seq',3,'request',gen_random_uuid()));raise exception 'duplicate';exception when raise_exception then if sqlerrm='duplicate' then raise;end if;end;
 if (select count(*) from jsonb_array_elements(public.trade_desk(c1,'read')->'journal') where value->>'dr'='102.'||code and (value->>'amount')::numeric=30000)<>1 then raise exception 'collection';end if;
 end if;
 end loop;
 perform public.trade_desk(c1,'edit',jsonb_build_object('ref','120.'||code,'name','Edited customer','phone','123'));
 begin perform public.trade_desk(c1,'archive',jsonb_build_object('ref','120.'||code));raise exception 'archive';exception when raise_exception then if sqlerrm='archive' then raise;end if;end;
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','100.'||code,'kind','cash','name','Test cash'));
 perform public.trade_desk(c1,'move',jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',today,'ref','M'||code,'kind','collect','project',project,'other','100.'||code,'party','120.'||code,'amount','120','description','Test cash'));
 if not exists(select from jsonb_array_elements(public.trade_desk(c1,'read')->'journal') where value->>'dr'='100.'||code and value->>'cr'='120.'||code and value->>'project'=project::text) then raise exception 'cash';end if;
 begin perform public.trade_desk(gen_random_uuid(),'read');raise exception 'company leak';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.trade_desk(c1,'read');raise exception 'leak';exception when insufficient_privilege then null;end;
end $$;
rollback;
