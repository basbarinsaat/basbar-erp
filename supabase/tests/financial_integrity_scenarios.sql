begin;
do $$
declare
 c uuid:=(select id from public.companies where code='CHREV-A');
 cp text;bk text;sup text;k text;pr2 uuid;si uuid;i2 uuid;payid uuid;je uuid;item uuid;u uuid; pr uuid; inv uuid; ch uuid; x jsonb; fixture jsonb; opening date:=current_date-91;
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
 -- Every operation below belongs to the disposable company inside this transaction.
 x:=x-'invoice';
 cp:='120.F'||n; bk:='102.F'||n; sup:='320.F'||n;
 perform public.trade_desk(c,'create',jsonb_build_object('kind','customer','ref',cp,'name','Test müşteri '||n));
 perform public.finance_flow(c,'account',jsonb_build_object('kind','cash','ref','100.F'||n,'name','Test kasa'));
 perform public.finance_flow(c,'account',jsonb_build_object('kind','revenue','ref','600.F'||n,'name','Test gelir'));
 perform public.money_desk(c,'card',jsonb_build_object('kind','bank','ref','102.T'||n,'name','Test virman','bank','AKBANK T.A.Ş.','currency','TRY','number','010000'||n,'branchCode','0015'));
 foreach k in array array['transfer','wireIn','wireOut'] loop
 perform public.money_desk(c,'post',x||jsonb_build_object('account',bk,'time',case when k='transfer' then '09:00' else '15:00' end,'kind',k,'other','102.T'||n,'party',case when k='wireIn' then cp when k='wireOut' then sup end,'amount','10','request',gen_random_uuid(),'ref',k||n));
 end loop;
 foreach k in array array['collect','pay'] loop
 perform public.trade_desk(c,'move',x||jsonb_build_object('other','100.F'||n,'party',case when k='pay' then sup else cp end,'kind',k,'amount','11','request',gen_random_uuid(),'ref',k||n));
 end loop;
 perform public.finance_flow(c,'invoice',x||jsonb_build_object('kind','sale','party',cp,'other','600.F'||n,'amount','1000','request',gen_random_uuid(),'ref','SALE'||n));
 select id into strict si from public.finance_invoices where company_id=c and number='SALE'||n;
 perform public.finance_flow(c,'pay',x||jsonb_build_object('invoice',si,'amount','100','other',bk,'request',gen_random_uuid(),'ref','COL'||n));
 foreach k in array array['endorse','bounce','returned','noteIn','noteOut'] loop
 ch:=gen_random_uuid();
 fixture:=x||jsonb_build_object('request',ch,'instrument',case when k like 'note%' then 'note' else 'cheque' end,'kind',case when k='noteOut' then 'out' else 'in' end,'party',case when k='noteOut' then sup else cp end,'amount','5','bank','AKBANK T.A.Ş.','branch','0015','holder','Test keşideci','account_no','0099','ref',k||n);
 perform public.trade_desk(c,'bill',fixture);
 if k in ('endorse','bounce','returned') then
 perform public.trade_desk(c,'status',fixture||jsonb_build_object('id',ch,'seq',1,'request',gen_random_uuid(),'other',sup,'kind',k));
 if not exists(select from basbar_trade.events where bill=ch and status=k and company_id=c) then raise exception 'Belge durumu eksik';end if;
 end if;
 end loop;
 -- Unallocated supplier transfer is a cash advance, not a recognised purchase.
 perform public.money_desk(c,'post',x||jsonb_build_object('account',bk,'kind','wireOut','party',sup,'amount','77','request',gen_random_uuid(),'ref','AVANS'||n,'description','Tedarikçi avansı'));
 pr2:=public.create_construction_project(c,'SPLIT-'||n,'İkinci proje '||n);
 perform public.finance_flow(c,'invoice',x||jsonb_build_object('project',pr2,'kind','purchase','other','770.F'||n,'amount','800','request',gen_random_uuid(),'ref','SPLIT'||n));
 select id into strict i2 from public.finance_invoices where company_id=c and number='SPLIT'||n;
 payid:=gen_random_uuid();
 perform public.money_desk(c,'post',x||jsonb_build_object('request',payid,'account',bk,'kind','wireOut','party',sup,'amount','50','ref','DAGIT'||n));
 perform public.allocate_finance_invoice_payment(c,inv,payid,'30',gen_random_uuid());
 perform public.allocate_finance_invoice_payment(c,i2,payid,'20',gen_random_uuid());
 if (select sum(amount) from public.finance_invoice_allocations where company_id=c and payment_entry_id=payid)<>50 then raise exception 'Dağıtım tutarsız';end if;
 perform public.finance_flow(c,'invoice',x||jsonb_build_object('kind','purchase','other','770.F'||n,'amount','12','request',gen_random_uuid(),'ref','IPT'||n));
 select journal_entry_id into strict je from public.finance_invoices where company_id=c and number='IPT'||n;
 perform public.reverse_finance_journal_entry(c,je,'Önceki dönem test düzeltmesi');
 item:=public.create_company_stock_item(c,'FIN-'||n,'Test malzeme','adet','0');
 perform public.trade_desk(c,'invoice',x||jsonb_build_object('kind','return_in','party',cp,'other','600.F'||n,'amount','12','ref','IADE'||n,'request',gen_random_uuid(),'lines',jsonb_build_array(jsonb_build_object('id',item,'unit','adet','qty','1','price','10','vat','20','discount','0'))));
 if not exists(select from jsonb_array_elements(public.trade_desk(c,'read')->'journal') r where r->>'ref'=upper('M-transfer'||n) and r->>'clock'='09:00:00') then raise exception 'Banka ekstresi işlem saatini göstermiyor';end if;
 -- Reproduce a pre-identity linked instrument and complete it through the current RPC.
 ch:=gen_random_uuid();
 insert into basbar_flow.promises(id,company_id,invoice_id,instrument,reference,issued,due,amount) values(ch,c,si,'cheque','00OLD'||n,opening,current_date,1);
 perform public.trade_desk(c,'identity',jsonb_build_object('id',ch,'bank','AKBANK T.A.Ş.','holder','Teyit edilen keşideci','account_no','0055','branch','0001'));
 if not exists(select from basbar_trade.cheque_identity where company_id=c and instrument_id=ch and serial='00OLD'||n and snapshot->>'branch'='0001') then raise exception 'Eski çek tamamlama hatası';end if;
 end loop;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin
  perform public.trade_desk(c,'identity',jsonb_build_object('id',ch));
  raise exception 'Yetkisiz kullanıcı çek kimliğine erişti';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
