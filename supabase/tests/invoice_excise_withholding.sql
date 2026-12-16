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
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','360.'||code,'kind','liability','name','Test tevkifat'));
 b:=jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',today-1,'ref','T'||code,'kind','service_in','project',project,'other','740.'||code,'taxAccount','360.'||code,'party','320.'||code,'amount','11660','due',today,'description','Test','lines',jsonb_build_array(jsonb_build_object('name','Hizmet','unit','adet','qty','1','price','10000','vat','20','discount','0','excise','1000','tenths','7')));
 x:=(public.trade_desk(c1,'invoice',b)->>'id')::uuid;
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'journal') e where e->>'id'=x::text and (e->'details'->>'vat')::numeric=2200 and (e->'details'->>'withheld')::numeric=1540 and (e->>'amount')::numeric=11660) then raise exception 'Fatura vergileri hatalı';end if;
 if not exists(select from jsonb_array_elements(r->'journal') e where e->>'taxSource'=x::text and e->>'cr'='360.'||code and (e->>'amount')::numeric=1540) then raise exception 'Tevkifat tahakkuku hatalı';end if;
 b:=jsonb_build_object('id',x,'request',gen_random_uuid(),'other','102.'||code,'day',today,'ref','P'||code,'amount','500');
 perform public.trade_desk(c1,'taxpay',b);
 begin perform public.trade_desk(c1,'taxpay',b||jsonb_build_object('ref','D'||code,'request',gen_random_uuid(),'amount','1040.01'));raise exception 'Fazla ödeme kabul edildi';exception when others then if sqlerrm<>'Vergi bakiyesini kontrol edin' then raise;end if;end;
 perform public.trade_desk(c1,'taxpay',b||jsonb_build_object('request',gen_random_uuid(),'ref','Q'||code,'amount','1040'));
 r:=public.trade_desk(c1,'read');
 if (select sum((e->>'amount')::numeric) from jsonb_array_elements(r->'journal') e where e->>'taxSettlement'=x::text and e->>'project'=project::text) is distinct from 1540 then raise exception 'Vergi ödeme bağlantısı hatalı';end if;
 begin perform public.reverse_finance_journal_entry(c1,x,'Test');raise exception 'Ödeme varken iptal edildi';exception when others then if sqlerrm<>'Önce vergi ödemesini ters kaydedin' then raise;end if;end;
 for y in select (e->>'id')::uuid from jsonb_array_elements(r->'journal') e where e->>'taxSettlement'=x::text loop
 perform public.reverse_finance_journal_entry(c1,y,'Test');end loop;
 perform public.reverse_finance_journal_entry(c1,x,'Test');
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'journal') e join jsonb_array_elements(r->'journal') rev on rev->>'reverses'=e->>'id' where e->>'taxSource'=x::text) then raise exception 'Vergi tahakkuku ters kaydı eksik';end if;
end $$;
rollback;