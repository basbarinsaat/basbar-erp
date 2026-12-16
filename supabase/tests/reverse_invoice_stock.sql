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
 b:=jsonb_build_object('currency','TRY','request',gen_random_uuid(),'day',today,'ref','F'||code,'kind','purchase','project',project,'other','740.'||code,'party','320.'||code,'amount','30000','due',today,'description','Test','lines',jsonb_build_array(jsonb_build_object('id',item,'unit','adet','qty','5','price','5000','vat','20','discount','0')));
 x:=(public.trade_desk(c1,'invoice',b)->>'id')::uuid;
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'stock') z where z->>'id'=item::text and (z->>'qty')::numeric=5) then raise exception 'Fatura stok girişi eksik';end if;
 perform public.reverse_finance_journal_entry(c1,x,'Test stok iptali');
 perform public.reverse_finance_journal_entry(c1,x,'Test stok iptali');
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'stock') z where z->>'id'=item::text and (z->>'qty')::numeric=0) then raise exception 'Fatura iptalinde stok eski miktarına dönmedi';end if;
 b:=b||jsonb_build_object('request',gen_random_uuid(),'ref','G'||code);
 x:=(public.trade_desk(c1,'invoice',b)->>'id')::uuid;
 perform public.post_company_stock_movement(c1,item,'issue','1','K'||code,today,'Test');
 begin perform public.reverse_finance_journal_entry(c1,x,'Yetersiz miktar testi');raise exception 'Negatif stoklu iptal kabul edildi';
 exception when sqlstate '22023' then null;end;
 r:=public.trade_desk(c1,'read');
 if exists(select from jsonb_array_elements(r->'journal') z where z->>'reverses'=x::text) or not exists(select from jsonb_array_elements(r->'stock') z where z->>'id'=item::text and (z->>'qty')::numeric=4) then raise exception 'Kısmi iptal gerçekleşti';end if;
 perform public.finance_flow(c1,'account',jsonb_build_object('ref','600.'||code,'kind','revenue','name','Test satış'));
 b:=b||jsonb_build_object('kind','sale','request',gen_random_uuid(),'ref','S'||code,'party','120.'||code,'other','600.'||code,'amount','6000','lines',jsonb_build_array(jsonb_build_object('id',item,'unit','adet','qty','1','price','5000','vat','20','discount','0')));
 x:=(public.trade_desk(c1,'invoice',b)->>'id')::uuid;
 perform public.reverse_finance_journal_entry(c1,x,'Satış iptali');
 r:=public.trade_desk(c1,'read');
 if not exists(select from jsonb_array_elements(r->'stock') z where z->>'id'=item::text and (z->>'qty')::numeric=4) then raise exception 'Satış iptalinde stok geri gelmedi';end if;
end $$;
rollback;