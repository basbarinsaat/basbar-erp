create table basbar_trade.cheque_identity (
 company_id uuid not null references public.companies(id), instrument_id uuid not null,
 bank text not null references basbar_money.banks(name), account_no text not null, serial text not null,
 snapshot jsonb not null, photos jsonb not null default '{}',
 primary key(company_id,instrument_id), unique(company_id,bank,account_no,serial)
);
alter table basbar_trade.cheque_identity enable row level security;
revoke all on basbar_trade.cheque_identity from public,anon,authenticated;
create function basbar_trade.cheque_fields(c uuid, instrument_id uuid, outgoing boolean, currency_code text, b jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare snap jsonb; bank_name text; number_text text; branch_code text; holder text; photos jsonb:=coalesce(b->'photos','{}'); item record; image_data bytea;
begin
 if outgoing then
  select p.info||jsonb_build_object('bank',p.bank,'iban',p.iban,'account_no',p.info->>'number','branch',p.info->>'branchCode','branchName',p.info->>'branch','bankAccount',p.code,'holder',coalesce(nullif(p.info->>'ownerName',''),nullif(co.legal_name,''),co.name),'legalOwner',coalesce(nullif(co.legal_name,''),co.name))
  into snap from basbar_money.profiles p join public.companies co on co.id=c join public.finance_accounts a on a.company_id=c and a.code=p.code
  where p.company_id=c and p.code=b->>'bankAccount' and a.is_active and a.cash_kind='bank' and p.currency=currency_code for share of p,a;
  if not found then raise exception 'Aktif şirkete ve dövize ait banka hesabı seçin';end if;
 else
  snap:=jsonb_build_object('bank',b->>'bank','branch',b->>'branch','account_no',b->>'account_no','holder',b->>'holder');
 end if;
 bank_name:=snap->>'bank';number_text:=regexp_replace(coalesce(snap->>'account_no',''),'[[:space:]]','','g');branch_code:=snap->>'branch';holder:=trim(snap->>'holder');
 if not exists(select from basbar_money.banks where name=bank_name) or coalesce(branch_code,'') !~ '^[0-9]{1,15}$' or length(number_text) not between 1 and 64 or coalesce(length(holder),0) not between 1 and 160 then raise exception 'Bankayı, sayısal şube kodunu, hesap numarasını ve keşideciyi tamamlayın';end if;
 if jsonb_typeof(photos)<>'object' or octet_length(photos::text)>4100000 then raise exception 'Çek görselleri en fazla toplam 3 MB olabilir';end if;
 for item in select * from jsonb_each_text(photos) loop
  if item.key not in ('front','back') then raise exception 'Görsel yüzü geçersiz';end if;
  image_data:=decode(item.value,'base64');
  if substring(image_data from 1 for 3)<>decode('ffd8ff','hex') and substring(image_data from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'PNG veya JPEG kullanın';end if;
 end loop;
 snap:=snap||jsonb_build_object('account_no',number_text,'holder',holder,'hasPhotos',photos<>'{}');
 insert into basbar_trade.cheque_identity values(c,instrument_id,bank_name,number_text,upper(trim(b->>'ref')),snap,photos);
 return snap;
end $$;
revoke all on function basbar_trade.cheque_fields(uuid,uuid,boolean,text,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.finance_flow(c uuid, op text, body jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=auth.uid(); day_now date:=(now() at time zone 'Europe/Istanbul')::date;
 d date:=(body->>'day')::date; ref text:=upper(trim(body->>'ref')); cat text:=body->>'kind';
 party text:=body->>'party'; other_code text:=body->>'other'; project uuid; iid uuid;
 rid uuid:=(body->>'request')::uuid; value numeric; buying boolean; j uuid; unit text:=body->>'currency';
 destination uuid:=nullif(body->>'destination','')::uuid; dest record; custody basbar_flow.custody_events%rowtype; promise basbar_flow.promises%rowtype; bill record; pending numeric; paid numeric; cash text;
begin
 if actor is null or public.can_access_finance_journal(c,op<>'read') is not true or public.can_access_project_cost(c,op<>'read') is not true then raise insufficient_privilege;end if;
 if op='read' then
  if d is null or d>day_now or unit is null or unit not in ('TRY','EUR','USD') then raise exception 'Geçersiz dönem';end if;
  if (select count(*) from basbar_flow.documents where company_id=c)>10000 then raise exception 'Rapor sınırı aşıldı';end if;
  return jsonb_build_object(
   'write',public.can_access_finance_journal(c,true) and public.can_access_project_cost(c,true),
   'accounts',coalesce((select jsonb_agg(jsonb_build_object('code',a.code,'name',a.name,'type',case when cp.is_active then case when a.kind='asset' then 'customer' else 'supplier' end else coalesce(a.cash_kind,a.kind) end) order by a.code)
     from public.finance_accounts a left join public.finance_counterparties cp on cp.company_id=c and cp.account_code=a.code
     where a.company_id=c and a.is_active),'[]'),
   'projects',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'active',is_active) order by name) from public.construction_projects where company_id=c),'[]'),
   'invoices',coalesce((select jsonb_agg(jsonb_build_object(
    'id',i.id,'party',i.account_code,'project',f.project_id,'kind',f.category,'number',i.number,'day',e.entry_date,'due',i.due_date,'amount',e.amount::text,'withheld',coalesce((select amount::text from basbar_trade.invoice_taxes where company_id=c and invoice_entry=e.id),'0'),
    'payments',coalesce((select jsonb_agg(jsonb_build_object('day',p.entry_date,'reference',p.source_reference,'noncash',exists(select from basbar_flow.endorsements where company_id=c and entry=p.id),'amount',a.amount::text,'cash',case when p.debit_account=i.account_code then p.credit_account else p.debit_account end))
     from public.finance_invoice_allocations a join public.finance_journal_entries p on p.company_id=c and p.id=a.payment_entry_id
     where a.company_id=c and a.invoice_id=i.id and p.entry_date<=d and not exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=p.id and r.entry_date<=d)),'[]'),
    'promises',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'type',s.instrument,'ref',s.reference,'day',s.issued,'due',s.due,'amount',s.amount::text))
     from basbar_flow.promises s where s.company_id=c and s.invoice_id=i.id and s.issued<=d and not exists(select from basbar_flow.custody_events ce where ce.company_id=c and ce.promise=s.id and ce.status in ('returned','cancel') and ce.day<=d) and not exists(
      select from public.finance_journal_entries p where p.company_id=c and p.id=s.payment and p.entry_date<=d and not exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=p.id and r.entry_date<=d))),'[]')
    ) order by e.entry_date desc,i.number) from basbar_flow.documents f
    join public.finance_invoices i on i.company_id=c and i.id=f.invoice_id
    join public.finance_journal_entries e on e.id=i.journal_entry_id and e.company_id=c
    where f.company_id=c and e.entry_date<=d and e.currency=unit and not exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=e.id and r.entry_date<=d)),'[]'));
 end if;
 if op='account' then
  if cat is null or cat not in ('expense','revenue','bank','cash','customer','supplier','asset','liability','equity') then raise exception 'Hesap türünü kontrol edin';end if;
  perform pg_advisory_xact_lock(hashtextextended(c::text||ref,0));
  if exists(select from public.finance_accounts where company_id=c and code=ref) then raise unique_violation;end if;
  perform public.save_finance_account(c,ref,body->>'name',case when cat in ('customer','bank','cash') then 'asset' when cat='supplier' then 'liability' else cat end,true);
  if cat in ('bank','cash') then perform public.set_finance_cash_account(c,ref,cat);
  elsif cat in ('customer','supplier') then perform public.save_finance_counterparty(c,ref,body->>'name',true);end if;
  return jsonb_build_object('code',ref);
 end if;
 if rid is null or d is null or d>day_now or coalesce(length(ref),0) not between 1 and 110 then raise exception 'Tarih ve referans gerekli';end if;
 if op not in ('settle','endorse','custody') then
  if coalesce(body->>'amount','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then raise exception 'Tutar geçersiz';end if;
  value:=(body->>'amount')::numeric;
  if value<=0 then raise exception 'Tutar sıfır olamaz';end if;
 end if;
 if op='invoice' then
  if cat is null or cat not in ('purchase','sale','service_in','service_out') then raise exception 'Fatura türü geçersiz';end if;
  buying:=cat in ('purchase','service_in');
  if body->>'project' is distinct from 'general' then
   project:=(body->>'project')::uuid;
   if not exists(select from public.construction_projects where company_id=c and id=project and is_active) then raise exception 'Aktif proje seçin';end if;
  end if;
  if exists(select from public.project_cost_documents where company_id=c and upper(trim(reference))=ref) or exists(select from public.finance_invoices where company_id=c and account_code=party and upper(trim(number))=ref) then raise unique_violation;end if;
  if not exists(select from public.finance_accounts where company_id=c and code=other_code and is_active and kind=case when buying then 'expense' else 'revenue' end)
   or not exists(select from public.finance_counterparties cp join public.finance_accounts a on a.company_id=c and a.code=cp.account_code
    where cp.company_id=c and cp.account_code=party and cp.is_active and a.is_active and a.kind=case when buying then 'liability' else 'asset' end)
   then raise exception 'Cari veya gelir/gider hesabı uyumsuz';end if;
  if exists(select from public.finance_journal_entries where company_id=c and source_reference='F-'||md5(party||':'||ref)) then raise unique_violation;end if;
  j:=public.post_finance_journal_entry(c,rid,d,unit,case when buying then other_code else party end,case when buying then party else other_code end,value::text,body->>'description','F-'||md5(party||':'||ref));
  iid:=public.register_finance_invoice(c,j,party,ref,(body->>'due')::date);
  insert into basbar_flow.documents(company_id,invoice_id,project_id,category) values(c,iid,project,cat);
 elsif op in ('pay','promise','settle','endorse','custody') then
  iid:=(body->>'invoice')::uuid;
  select i.account_code,e.amount,e.currency,e.entry_date,f.category,e.id as entry_id into bill from basbar_flow.documents f
   join public.finance_invoices i on i.id=f.invoice_id and i.company_id=c
   join public.finance_journal_entries e on e.id=i.journal_entry_id and e.company_id=c
   where f.company_id=c and f.invoice_id=iid for update of e,f;
  if not found or d<bill.entry_date or exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=bill.entry_id) then raise exception 'Kaynak faturayı kontrol edin';end if;
  party:=bill.account_code;buying:=bill.category in ('purchase','service_in');
  select coalesce(sum(a.amount),0) into paid from public.finance_invoice_allocations a where a.company_id=c and a.invoice_id=iid and not exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=a.payment_entry_id);
  select coalesce(sum(s.amount),0) into pending from basbar_flow.promises s where s.company_id=c and s.invoice_id=iid and not exists(select from basbar_flow.custody_events ce where ce.company_id=c and ce.promise=s.id and ce.status in ('returned','cancel') and ce.day<=d) and (s.payment is null or exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=s.payment));
  if op in ('settle','endorse','custody') then
   select * into promise from basbar_flow.promises s where s.company_id=c and s.invoice_id=iid and s.id=(body->>'promise')::uuid and s.payment is null for update;
   if not found or d<promise.issued then raise exception 'Açık belge bulunamadı';end if;
   select * into custody from basbar_flow.custody_events where company_id=c and basbar_flow.custody_events.promise=promise.id order by seq desc limit 1;
   if d<coalesce(custody.day,promise.issued) or (body ? 'seq' and (body->>'seq')::integer is distinct from coalesce(custody.seq,1)) then raise exception 'Hareket tarihi veya belge sırası değişti';end if;
   if custody.status in ('returned','cancel') then raise exception 'Belge iade veya iptal edilmiş';end if;
   if op='endorse' and coalesce(custody.status,'held')<>'held' then raise exception 'Ciro için belge önce portföye alınmalı';end if;
   if op='settle' and custody.status in ('bank','pledge') and other_code is distinct from custody.account then raise exception 'Tahsil için belgenin teslim edildiği hesabı seçin';end if;
   if op='settle' and custody.status='bounce' then raise exception 'Tahsilattan önce belgeyi portföye alın';end if;
   if op='custody' then
    if cat is null or not ((cat in ('returned','cancel') and coalesce(custody.status,'held') in ('held','bounce')) or
    (not buying and ((coalesce(custody.status,'held')='held' and cat in ('bank','pledge','bounce')) or (coalesce(custody.status,'held') in ('bank','pledge') and cat in ('held','bounce')) or (coalesce(custody.status,'held')='bounce' and cat='held')))) then raise exception 'Belge durumu bu işleme uygun değil';end if;
    if cat in ('bank','pledge') and not exists(select from public.finance_accounts a where a.company_id=c and a.code=other_code and a.is_active and a.cash_kind='bank' and not exists(select from basbar_money.profiles p where p.company_id=c and p.code=a.code and p.currency<>bill.currency)) then raise exception 'Belge dövizine uygun banka hesabı seçin';end if;
    insert into basbar_flow.custody_events values(c,promise.id,coalesce(custody.seq,1)+1,rid,d,coalesce(custody.status,'held'),cat,case when cat in ('bank','pledge') then other_code else custody.account end,actor,coalesce(nullif(left(body->>'description',500),''),promise.reference));
    insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'promise_custody','custody_events',promise.id::text,jsonb_build_object('request',rid,'status',cat,'date',d));
    return jsonb_build_object('id',promise.id);
   end if;
   if op='settle' then
 if exists(select from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=promise.id and x.snapshot->>'bankAccount' is not null and x.snapshot->>'bankAccount' is distinct from other_code) then raise exception 'Çekin düzenlendiği banka hesabını seçin';end if;
   end if;
   value:=promise.amount;
  elsif value+paid+pending>bill.amount then raise exception 'Açık tutar aşıldı';end if;
  if op='promise' then
   if cat='cheque' then perform basbar_trade.cheque_fields(c,rid,buying,bill.currency,body);end if;
   insert into basbar_flow.promises(id,company_id,invoice_id,instrument,reference,issued,due,amount) values(rid,c,iid,cat,ref,d,(body->>'due')::date,value);
  elsif op='endorse' then
   if buying or party=other_code or not exists(select from public.finance_counterparties cp join public.finance_accounts a on a.company_id=c and a.code=cp.account_code where cp.company_id=c and cp.account_code=other_code and cp.is_active and a.is_active and a.kind='liability') then raise exception 'Alınan belge ve aktif tedarikçi seçin';end if;
   if body->>'project' is distinct from 'general' then
    project:=(body->>'project')::uuid;
    if not exists(select from public.construction_projects where company_id=c and id=project and is_active) then raise exception 'Ciro projesini seçin';end if;
   end if;
   if destination is not null then
    select e.* into dest from basbar_flow.documents f join public.finance_invoices i on i.id=f.invoice_id and i.company_id=c join public.finance_journal_entries e on e.id=i.journal_entry_id and e.company_id=c
    where f.company_id=c and i.id=destination and i.account_code=other_code and f.project_id is not distinct from project and f.category in ('purchase','service_in') and e.entry_date<=d and e.currency=bill.currency for update of e,f;
    if not found or exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=dest.id) then raise exception 'Hedef fatura uyumsuz';end if;
    if value+(select coalesce(sum(amount),0) from public.finance_effective_invoice_allocations where company_id=c and invoice_id=destination)+(select coalesce(sum(s.amount),0) from basbar_flow.promises s where s.company_id=c and s.invoice_id=destination and not exists(select from basbar_flow.custody_events ce where ce.company_id=c and ce.promise=s.id and ce.status in ('returned','cancel') and ce.day<=d) and (s.payment is null or exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=s.payment)))>dest.amount then raise exception 'Hedef faturanın serbest bakiyesi yetersiz';end if;
   end if;
   j:=public.post_finance_journal_entry(c,rid,d,bill.currency,other_code,party,value::text,body->>'description','CIRO-'||promise.id);
   if j<>rid then raise unique_violation;end if;
   insert into basbar_flow.endorsements values(c,promise.id,j,project,other_code,destination);
   insert into public.finance_invoice_allocations(id,company_id,invoice_id,payment_entry_id,amount,recorded_by) values(rid,c,iid,j,value,actor);
   if destination is not null then insert into public.finance_invoice_allocations(id,company_id,invoice_id,payment_entry_id,amount,recorded_by) values(gen_random_uuid(),c,destination,j,value,actor);end if;
   update basbar_flow.promises set payment=j,settled_by=actor where id=promise.id;
  else
   select cash_kind into cash from public.finance_accounts where company_id=c and code=other_code and is_active;
   if cash is null or (promise.instrument='cheque' and cash<>'bank') then raise exception 'Uygun banka veya kasa seçin';end if;
   j:=public.post_finance_journal_entry(c,rid,d,bill.currency,case when buying then party else other_code end,case when buying then other_code else party end,value::text,body->>'description','P-'||ref);
   if j<>rid or exists(select from public.finance_invoice_allocations where company_id=c and payment_entry_id=j) then raise unique_violation;end if;
   perform public.allocate_finance_invoice_payment(c,iid,j,value::text,rid);
   if op='settle' then update basbar_flow.promises set payment=j,settled_by=actor where id=promise.id;end if;
  end if;
 else raise exception 'Geçersiz işlem';end if;
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 values(c,actor,'finance_flow_'||op,'finance_invoices',iid::text,jsonb_build_object('reference',ref,'request',rid,'date',d,'amount',value,'entry',j,'project',project));
 return jsonb_build_object('id',iid);
end $function$

;
CREATE OR REPLACE FUNCTION public.trade_desk(c uuid, op text, b jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Istanbul')::date;
 rid uuid:=(b->>'request')::uuid; d date:=(b->>'day')::date; unit text:=b->>'currency';
 ref text:=upper(trim(b->>'ref')); k text:=b->>'kind'; p text:=b->>'party'; a text:=b->>'other';
 descr text:=coalesce(nullif(trim(b->>'description'),''),ref); project uuid;
 j uuid; target uuid:=(b->>'id')::uuid; value numeric; debit boolean; buying boolean; ret boolean;
 bill basbar_trade.bills%rowtype; last_event basbar_trade.events%rowtype;
 line jsonb; item public.company_stock_items%rowtype; n int:=0; q numeric; price numeric; rate numeric; discount numeric;
 subtotal numeric:=0; vat numeric:=0; saved numeric:=0; gross numeric; reduction numeric; lines jsonb:='[]';
 excise numeric:=0; withheld numeric:=0; line_excise numeric;line_vat numeric; fraction int; tax_code text:=b->>'taxAccount'; tax_entry uuid; tax_record record;
 details jsonb:='{}'; info jsonb; cash text; old jsonb; outgoing boolean;
begin
 if actor is null or op is null or public.can_access_finance_journal(c,op not in ('read','files','cheque_photos')) is not true
 or public.can_access_project_cost(c,op not in ('read','files','cheque_photos')) is not true then raise insufficient_privilege;end if;
 if op='taxpay' then
 if rid is null or coalesce(length(ref),0) not between 1 and 100 then raise exception 'Ödeme belgesi numarası gerekli';end if;
 select t.*,e.entry_date,e.currency into tax_record from basbar_trade.invoice_taxes t join public.finance_journal_entries e on e.company_id=c and e.id=t.invoice_entry where t.company_id=c and t.invoice_entry=target for update of t,e;
 if not found or d is null or d<tax_record.entry_date or d>today or not tax_record.owed or exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=target) then raise exception 'Ödenecek geçerli vergi kaydı bulunamadı';end if;
 if not exists(select from public.finance_accounts where company_id=c and code=a and is_active and cash_kind in ('bank','cash')) then raise exception 'Banka veya kasa seçin';end if;
 if coalesce(b->>'amount','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then raise exception 'Ödeme tutarı gerekli';end if;
 if exists(select from basbar_money.profiles where company_id=c and code=a and currency<>tax_record.currency) then raise exception 'Vergi ödemesi ve banka hesabı aynı para biriminde olmalı';end if;
 value:=(b->>'amount')::numeric;
 if value<=0 or value+(select coalesce(sum(e.amount),0) from basbar_trade.tax_settlements s join public.finance_journal_entries e on e.company_id=c and e.id=s.entry where s.company_id=c and s.invoice_entry=target and not exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=e.id))>tax_record.amount then raise exception 'Vergi bakiyesini kontrol edin';end if;
 j:=public.post_finance_journal_entry(c,rid,d,tax_record.currency,tax_record.tax_account,a,value::text,'Tevkifat ödemesi','TAXPAY-'||ref);
 if j is distinct from rid then raise unique_violation;end if;
 insert into basbar_trade.tax_settlements values(c,target,j);
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'tax_payment','finance_journal_entries',j::text,jsonb_build_object('invoice_entry',target,'amount',value));
 return jsonb_build_object('id',j);
 end if;
 if op='cheque_photos' then return (select photos from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=target);end if;
 if op='files' then return (select content from basbar_trade.files where company_id=c and id=target);end if;
 if op='read' then
 info:=public.finance_flow(c,'read',jsonb_build_object('day',today,'currency','TRY'));
 return (info-'invoices')||jsonb_build_object(
 'org',(select jsonb_build_object('name',coalesce(nullif(legal_name,''),name),'phone',phone,'email',email,'website',website) from public.companies where id=c),
 'bankNames',(select jsonb_agg(name order by name) from basbar_money.banks),
 'bankProfiles',coalesce((select jsonb_agg(p.info||jsonb_build_object('bank',p.bank,'code',p.code,'name',a.name,'currency',p.currency,'iban',p.iban,'holder',coalesce(nullif(p.info->>'ownerName',''),nullif(co.legal_name,''),co.name),'legalOwner',coalesce(nullif(co.legal_name,''),co.name)) order by a.name) from basbar_money.profiles p join public.finance_accounts a on a.company_id=c and a.code=p.code join public.companies co on co.id=c where p.company_id=c and a.is_active and a.cash_kind='bank'),'[]'),
 'parties',coalesce((select jsonb_agg(jsonb_build_object('code',cp.account_code,'name',cp.name,'phone',ct.phone,'city',ct.city,'town',ct.town) order by cp.account_code)
 from public.finance_counterparties cp left join basbar_trade.contacts ct on ct.company_id=c and ct.code=cp.account_code where cp.company_id=c and cp.is_active),'[]'),
 'stock',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sku',sku,'name',name,'unit',company_stock_items.unit,'qty',quantity) order by sku) from public.company_stock_items where company_id=c and is_active and public.can_access_company_stock(c,false)),'[]'),
 'journal',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'day',e.entry_date,'clock',to_char(e.recorded_at at time zone 'Europe/Istanbul','HH24:MI'),'currency',e.currency,'amount',e.amount::text,'dr',e.debit_account,'cr',e.credit_account,'description',e.description,'ref',coalesce(r.ref,i.number,s.reference,e.source_reference),'kind',coalesce(r.kind,f.category),'project',coalesce(r.project,f.project_id,pf.project_id,ev.project,(select tr.project from basbar_trade.records tr where tr.company_id=c and tr.id=coalesce(tx.invoice_entry,ts.invoice_entry))),'details',r.details,'source',case when r.kind in ('sale','purchase','service_in','service_out','return_in','return_out') then 'Manuel' end,'taxSource',tx.invoice_entry,'taxSettlement',ts.invoice_entry,'party',coalesce(r.party,i.account_code),'invoice',i.id,'due',i.due_date,'bill',ev.bill,'reverses',e.reverses_entry_id,
 'paid',(select sum(alloc.amount) from public.finance_invoice_allocations alloc where alloc.company_id=c and alloc.invoice_id=i.id and not exists(select from public.finance_journal_entries x where x.company_id=c and x.reverses_entry_id=alloc.payment_entry_id)))
 order by e.entry_date,e.recorded_at,e.id)
 from public.finance_journal_entries e left join basbar_trade.invoice_taxes tx on tx.company_id=c and tx.accrual=e.id left join basbar_trade.tax_settlements ts on ts.company_id=c and ts.entry=e.id left join basbar_trade.records r on r.company_id=c and r.id=e.id
 left join public.finance_invoices i on i.company_id=c and i.journal_entry_id=e.id
 left join basbar_flow.documents f on f.company_id=c and f.invoice_id=i.id
 left join lateral (select invoice_id from public.finance_invoice_allocations where company_id=c and payment_entry_id=e.id order by invoice_id limit 1) pay on true
 left join basbar_flow.documents pf on pf.company_id=c and pf.invoice_id=pay.invoice_id
 left join basbar_flow.promises s on s.company_id=c and s.payment=e.id
 left join basbar_trade.events ev on ev.company_id=c and ev.entry=e.id where e.company_id=c),'[]'),
 'bills',coalesce((select jsonb_agg(to_jsonb(t)||coalesce((select x.snapshot from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=t.id),'{}')||jsonb_build_object('events',(select jsonb_agg(to_jsonb(h) order by seq) from basbar_trade.events h where h.company_id=c and h.bill=t.id)) order by issued desc) from basbar_trade.bills t where t.company_id=c),'[]'),
 'linked',coalesce((select jsonb_agg(coalesce((select x.snapshot from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=s.id),'{}')||jsonb_build_object('id',s.id,'instrument',s.instrument,'ref',s.reference,'issued',s.issued,'due',s.due,'amount',s.amount,'currency',e.currency,'party',i.account_code,'outgoing',i.account_code=e.credit_account,'project',f.project_id,'invoice',i.id,'payment',s.payment,'actor',s.created_by,'settled',s.settled_by,'custody',coalesce((select jsonb_agg(jsonb_build_object('seq',h.seq,'day',h.day,'prior',h.prior,'status',h.status,'actor',h.actor,'account',coalesce(h.account,''),'party',i.account_code,'project',f.project_id,'description',h.description) order by h.seq) from basbar_flow.custody_events h where h.company_id=c and h.promise=s.id),'[]'),'endorsement',(select jsonb_build_object('project',z.project,'party',z.recipient,'invoice',z.target_invoice) from basbar_flow.endorsements z where z.company_id=c and z.promise=s.id)))
 from basbar_flow.promises s join basbar_flow.documents f on f.company_id=c and f.invoice_id=s.invoice_id join public.finance_invoices i on i.company_id=c and i.id=s.invoice_id join public.finance_journal_entries e on e.company_id=c and e.id=i.journal_entry_id where s.company_id=c),'[]'));
 end if;
 if coalesce(length(ref),0) not between 1 and 100 or octet_length(b::text)>4500000 then raise exception 'Numara veya belge boyutunu kontrol edin';end if;
 perform pg_advisory_xact_lock(hashtextextended(c::text||ref,0));
 if op in ('create','edit','archive') then
 if op='create' then
 if k is null or k not in ('supplier','customer') then raise exception 'Cari türünü seçin';end if;
 perform public.finance_flow(c,'account',b);
 else
 select to_jsonb(cp)||coalesce(to_jsonb(ct),'{}') into old from public.finance_counterparties cp left join basbar_trade.contacts ct on ct.company_id=c and ct.code=ref where cp.company_id=c and cp.account_code=ref and cp.is_active for update of cp;
 if not found then raise exception 'Cari bulunamadı';end if;
 if op='archive' and (not exists(select 1 from public.company_memberships where company_id=c and user_id=actor and is_active and role in ('admin','owner')) or
 exists(select from public.finance_journal_entries where company_id=c and ref in (debit_account,credit_account)) or exists(select from basbar_trade.events where company_id=c and party=ref))
 then raise exception 'Silme yetkisi yok veya cariye bağlı hareket var';end if;
 perform public.save_finance_counterparty(c,ref,case when op='archive' then old->>'name' else b->>'name' end,op<>'archive');
 end if;
 if op<>'archive' then insert into basbar_trade.contacts values(c,ref,b->>'phone',b->>'city',b->>'town') on conflict(company_id,code) do update set phone=excluded.phone,city=excluded.city,town=excluded.town;end if;
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'trade_'||op,'finance_counterparties',ref,jsonb_build_object('previous',old,'name',b->>'name'));
 return jsonb_build_object('id',ref);
 end if;
 if rid is null or d is null or d>today then raise exception 'İşlem tarihini kontrol edin';end if;
 if b->>'project' is distinct from 'general' then
 project:=(b->>'project')::uuid;
 if not exists(select from public.construction_projects where company_id=c and id=project and is_active) then raise exception 'Aktif proje veya MERKEZ seçin';end if;end if;
 if op in ('bill','invoice') and (b->>'due')::date is null then raise exception 'Vade tarihi gerekli';end if;
 if op='bill' and nullif(b->>'invoice','') is not null then
 if not exists(select from basbar_flow.documents fd join public.finance_invoices fi on fi.company_id=c and fi.id=fd.invoice_id join public.finance_journal_entries je on je.company_id=c and je.id=fi.journal_entry_id where fd.company_id=c and fd.invoice_id=(b->>'invoice')::uuid and fi.account_code=p and je.currency=unit and fd.project_id is not distinct from project and ((fd.category in ('purchase','service_in'))=(k='out')) and k in ('in','out')) then raise exception 'Cari, proje veya fatura türü uyuşmuyor';end if;
 perform public.finance_flow(c,'promise',b||jsonb_build_object('kind',b->>'instrument'));return jsonb_build_object('id',rid);end if;
 if op='bill' and (b->>'due')::date<d and k not in ('old_in','old_out') then raise exception 'Vade kayıt tarihinden önce olamaz';end if;
 if op in ('bill','move') then
 if coalesce(b->>'amount','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' or (b->>'amount')::numeric<=0 then raise exception 'Tutar geçersiz';end if;
 value:=(b->>'amount')::numeric;end if;
 if op in ('status','revise') then
 select * into bill from basbar_trade.bills where company_id=c and id=target for update;
 if not found then raise exception 'Belge yok';end if;
 if bill.ref<>ref then raise exception 'Belge numarası değiştirilemez';end if;
 select * into last_event from basbar_trade.events where company_id=c and bill.id=basbar_trade.events.bill order by seq desc limit 1;
 if last_event.seq is distinct from (b->>'seq')::int or d<last_event.day or last_event.status not in ('held','bank','pledge','bounce') then raise exception 'Durum değişmiş veya işlem tarihi geçersiz';end if;
 unit:=bill.currency;value:=bill.amount;p:=bill.party;outgoing:=bill.outgoing;
 end if;
 if not exists(select from public.finance_counterparties cp join public.finance_accounts ac on ac.company_id=c and ac.code=cp.account_code where cp.company_id=c and cp.account_code=p and cp.is_active and ac.is_active for share of cp,ac) then raise exception 'Aktif cari seçin';end if;
 if op='invoice' then
 if k is null or k not in ('purchase','sale','service_in','service_out','return_in','return_out') or jsonb_typeof(b->'lines') is distinct from 'array' or jsonb_array_length(b->'lines') not between 1 and 500 then raise exception 'Fatura türü veya kalemler geçersiz';end if;
 buying:=k in ('purchase','service_in','return_out');ret:=k in ('return_in','return_out');
 if exists(select from public.finance_invoices where company_id=c and account_code=p and upper(trim(number))=ref) then raise unique_violation;end if;
 for line in select * from jsonb_array_elements(b->'lines') loop
 n:=n+1;
 if coalesce(line->>'qty','') !~ '^[0-9]{1,10}([.][0-9]{1,3})?$' or coalesce(line->>'price','') !~ '^[0-9]{1,12}([.][0-9]{1,4})?$'
 or coalesce(line->>'vat','') !~ '^[0-9]{1,3}([.][0-9]{1,2})?$' or coalesce(line->>'discount','') !~ '^[0-9]{1,3}([.][0-9]{1,2})?$' then raise exception 'Kalem değerleri geçersiz';end if;
 q:=(line->>'qty')::numeric;price:=(line->>'price')::numeric;rate:=(line->>'vat')::numeric;discount:=(line->>'discount')::numeric;
 if q<=0 or rate>100 or discount>100 then raise exception 'Miktar veya oran hatalı';end if;
 gross:=round(q*price,2); reduction:=round(gross*discount/100,2);
 if coalesce(nullif(line->>'excise',''),'0') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' or coalesce(nullif(line->>'tenths',''),'0') !~ '^(10|[0-9])$' then raise exception 'Vergi oran veya tutarı hatalı';end if;
 line_excise:=coalesce(nullif(line->>'excise',''),'0')::numeric;
 fraction:=coalesce(nullif(line->>'tenths',''),'0')::int;
 line_vat:=round((gross-reduction+line_excise)*rate/100,2);
 excise:=excise+line_excise;withheld:=withheld+round(line_vat*fraction/10,2);
 subtotal:=subtotal+gross;saved:=saved+reduction;vat:=vat+line_vat;

 if k not in ('service_in','service_out') then
 select * into item from public.company_stock_items where company_id=c and id=(line->>'id')::uuid and is_active for update;
 if not found or item.unit is distinct from line->>'unit' then raise exception 'Stok ve birim eşleşmedi';end if;
 perform public.post_company_stock_movement(c,item.id,case when k in ('purchase','return_in') then 'receipt' else 'issue' end,q::text,'F-'||rid::text||'-'||n,d,ref);
 line:=line||jsonb_build_object('sku',item.sku,'name',item.name);
 elsif nullif(trim(line->>'name'),'') is null or nullif(trim(line->>'unit'),'') is null then raise exception 'Hizmet adı ve birimi gerekli';end if;
 lines:=lines||jsonb_build_array(line);
 end loop;
 value:=subtotal-saved+excise+vat-withheld;
 if value<=0 or value is distinct from (b->>'amount')::numeric then raise exception 'Fatura toplamını kontrol edin';end if;
 details:=(b-'files'-'request')||jsonb_build_object('subtotal',subtotal,'excise',excise,'withheld',withheld,'discount',saved,'vat',vat,'lines',lines,'attachments',jsonb_array_length(coalesce(b->'files','[]')));
 if not ret then
 info:=public.finance_flow(c,'invoice',b||jsonb_build_object('description',descr,'amount',value::text));
 select journal_entry_id into strict j from public.finance_invoices where company_id=c and id=(info->>'id')::uuid;
 else
 if not exists(select from public.finance_accounts where company_id=c and code=p and kind=case when buying then 'liability' else 'asset' end and is_active) then raise exception 'İade için uygun cari seçin';end if;
 if not exists(select from public.finance_accounts where company_id=c and code=a and kind=case when buying then 'expense' else 'revenue' end and is_active) then raise exception 'Karşı hesap uyumsuz';end if;
 j:=public.post_finance_journal_entry(c,rid,d,unit,case when buying then p else a end,case when buying then a else p end,value::text,descr,'F-'||md5(p||':'||ref));
 end if;
 if withheld>0 then
 if tax_code is null or not exists(select from public.finance_accounts ac where ac.company_id=c and ac.code=tax_code and ac.is_active and ac.kind=case when buying then 'liability' else 'asset' end and ac.cash_kind is null and not exists(select from public.finance_counterparties cp where cp.company_id=c and cp.account_code=ac.code)) then raise exception 'Uygun tevkifat hesabı seçin';end if;
 tax_entry:=public.post_finance_journal_entry(c,gen_random_uuid(),d,unit,case when buying<>ret then a else tax_code end,case when buying<>ret then tax_code else a end,withheld::text,descr,'TAX-'||j);
 insert into basbar_trade.invoice_taxes values(c,j,tax_entry,tax_code,withheld,buying and not ret);
 end if;
 elsif op='move' then
 select cash_kind into cash from public.finance_accounts where company_id=c and code=a and is_active;
 if not found or p=a or k is null or k not in ('collect','pay','debit','credit','transfer','opening','opening_cr')
 or (k in ('collect','pay') and cash is distinct from 'cash') or (k not in ('collect','pay') and cash is not null)
 or (k='transfer' and not exists(select from public.finance_counterparties where company_id=c and account_code=a and is_active)) then raise exception 'Fiş türü veya karşı hesap hatalı';end if;
 debit:=k in ('pay','debit','transfer','opening');
 j:=public.post_finance_journal_entry(c,rid,d,unit,case when debit then p else a end,case when debit then a else p end,value::text,descr,'M-'||ref);
 elsif op='bill' then
 if k is null or k not in ('in','out','old_in','old_out') or exists(select from basbar_flow.promises where company_id=c and reference=ref) then raise exception 'Belge türü veya numarası hatalı';end if;
 target:=rid;outgoing:=k in ('out','old_out');
 if b->>'instrument'='cheque' then b:=b||basbar_trade.cheque_fields(c,rid,outgoing,unit,b);end if;
 insert into basbar_trade.bills values(c,rid,p,b->>'instrument',outgoing,k in ('old_in','old_out'),ref,d,(b->>'due')::date,value,unit,b->>'bank',b->>'branch',b->>'account_no',b->>'holder',descr);
 k:='held';a:=null;
 elsif op='revise' then
 if last_event.seq<>1 then raise exception 'Hareket gören belge düzenlenemez';end if;
 if exists(select from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=target) then b:=b||(select snapshot from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=target);end if;
 old:=to_jsonb(bill);k:=last_event.status;a:=null;
 update basbar_trade.bills set bank=b->>'bank',branch=b->>'branch',account_no=b->>'account_no',holder=b->>'holder',memo=descr,due=(b->>'due')::date where company_id=c and id=target;
 project:=last_event.project;
 elsif op='status' then
 if k is null or k not in ('endorse','paid','bank','pledge','returned','bounce','cancel','held') or k=last_event.status
 or (outgoing and k not in ('paid','returned','cancel','bounce'))
 or (last_event.status<>'held' and k in ('endorse','bank','pledge')) then raise exception 'Bu durum geçişine izin verilmiyor';end if;
 if k in ('paid','bank','pledge') then
 select cash_kind into cash from public.finance_accounts where company_id=c and code=a and is_active;
 if cash is null or (k<>'paid' and cash<>'bank') then raise exception 'Banka veya kasa seçin';end if;
 if k='paid' then
 if exists(select from basbar_trade.cheque_identity x where x.company_id=c and x.instrument_id=target and x.snapshot->>'bankAccount' is not null and x.snapshot->>'bankAccount' is distinct from a) then raise exception 'Çekin düzenlendiği banka hesabını seçin';end if;
 j:=public.post_finance_journal_entry(c,rid,d,unit,case when outgoing then p else a end,case when outgoing then a else p end,value::text,descr,'C-'||target::text);
 end if;
 elsif k='endorse' then
 if a=p or not exists(select from public.finance_counterparties where company_id=c and account_code=a and is_active for share) then raise exception 'Farklı bir cari seçin';end if;
 j:=public.post_finance_journal_entry(c,rid,d,unit,a,p,value::text,descr,'C-'||target::text);
 p:=a;a:=null;
 else a:=null;end if;
 else raise exception 'İşlem geçersiz';end if;
 if (op in ('move','invoice') or (op='status' and k in ('paid','endorse'))) and j is distinct from rid then raise unique_violation;end if;
 if op in ('move','invoice') then
 insert into basbar_trade.records(company_id,id,party,kind,ref,project,details) values(c,j,p,k,ref,project,details);
 if op='invoice' and jsonb_array_length(b->'files')>0 then insert into basbar_trade.files values(c,j,b->'files');end if;
 target:=j;
 else
 insert into basbar_trade.events(company_id,bill,seq,request,day,prior,status,party,account,project,description,entry)
 values(c,target,coalesce(last_event.seq,0)+1,rid,d,last_event.status,k,p,a,project,descr,j);
 end if;
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 values(c,actor,'trade_'||op,'basbar_trade',target::text,jsonb_build_object('request',rid,'project',project,'kind',k,'previous',old,'entry',j));
 return jsonb_build_object('id',target);
end $function$

;
CREATE OR REPLACE FUNCTION public.money_desk(c uuid, op text, b jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 actor uuid:=auth.uid(); hr boolean:=public.can_access_company_employees(c,true);
 k text:=b->>'kind'; ref text:=upper(trim(b->>'ref')); unit text:=b->>'currency';
 rid uuid:=(b->>'request')::uuid; target uuid:=(b->>'id')::uuid; pr uuid; d date:=(b->>'day')::date;
 ac text:=nullif(b->>'account',''); p text:=nullif(b->>'party',''); cat text:=nullif(b->>'category','');
 other text:=b->>'other'; dr text; cr text; val numeric; rate numeric:=coalesce((b->>'vat')::numeric,0); total numeric;
 old jsonb; x record; item jsonb; linked uuid; meta jsonb; incoming boolean; filedata text:=nullif(b->>'file','');
begin
 if actor is null or op is null or public.can_access_finance_journal(c,op not in ('read','file')) is not true
 or public.can_access_project_cost(c,op not in ('read','file')) is not true then raise insufficient_privilege;end if;
 if op='file' then return (select to_jsonb(receipt) from basbar_money.entries where company_id=c and id=target); end if;
 if op='read' then
 return (public.trade_desk(c,'read')-'stock')||jsonb_build_object(
 'banks',(select jsonb_agg(name order by name) from basbar_money.banks),
 'cards',coalesce((select jsonb_agg(coalesce(t.info,'{}')||jsonb_build_object('code',a.code,'type',coalesce(a.cash_kind,a.kind),'name',a.name,'active',a.is_active,'bank',t.bank,'currency',t.currency,'iban',t.iban) order by a.code)
 from public.finance_accounts a left join basbar_money.profiles t on t.company_id=c and t.code=a.code
 where a.company_id=c and (a.kind in ('expense','revenue') or a.cash_kind is not null)),'[]'),
 'meta',coalesce((select jsonb_object_agg(id,(to_jsonb(e)-'receipt')||jsonb_build_object('file',receipt is not null)) from basbar_money.entries e where company_id=c),'{}'),
 'alloc',coalesce((select jsonb_agg(jsonb_build_object('payment',payment_entry_id,'invoice',invoice_id,'amount',amount)) from public.finance_invoice_allocations where company_id=c),'[]'),
 'docs',coalesce((select jsonb_agg(to_jsonb(a)) from public.project_cost_documents a where company_id=c),'[]'),
 'payments',coalesce((select jsonb_agg(to_jsonb(a)) from public.project_cost_payments a where company_id=c),'[]'),
 'shares',coalesce((select jsonb_agg(jsonb_build_object('id',id,'project',project,'amount',amount)) from basbar_money.shares where company_id=c),'[]'),
 'people',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',e.full_name,'day',a.occurred_on,'kind',a.kind,'amount',a.amount,'ref',a.reference,'posted',(select s.id from basbar_money.shares s where s.company_id=c and s.payroll=a.id and not exists(select from public.finance_journal_entries j where j.company_id=c and j.reverses_entry_id=s.id) limit 1))) from public.payroll_inputs a join public.company_employees e on e.id=a.employee_id and e.company_id=c where hr and a.company_id=c and a.kind in ('salary_payment','advance','extra','bonus')),'[]'));
 end if;
 if op='project' then return to_jsonb(public.create_construction_project(c,ref,b->>'name'));end if;
 if op='card' then
 if k is null or k not in ('bank','expense','revenue','cash') or ref is null then raise exception 'Hesap türü ve kodu gerekli';end if;
 perform pg_advisory_xact_lock(hashtextextended(c::text||ref,0));
 select to_jsonb(a)||coalesce(to_jsonb(t),'{}') into old from public.finance_accounts a left join basbar_money.profiles t on t.company_id=c and t.code=a.code
 where a.company_id=c and a.code=ref for update of a;
 if found then
 if b->>'edit' is distinct from 'yes' or coalesce(old->>'cash_kind',old->>'kind')<>k then raise unique_violation;end if;
 else
 perform public.finance_flow(c,'account',b);
 end if;
 perform public.save_finance_account(c,ref,b->>'name',case when k in ('bank','cash') then 'asset' else k end,coalesce(b->>'active','yes')='yes');
 if k='bank' then
 if exists(select from public.finance_journal_entries where company_id=c and ref in (debit_account,credit_account) and currency<>unit) then raise exception 'Hesapta farklı para birimi var';end if;
 if nullif(b->>'branchCode','') is not null and b->>'branchCode' !~ '^[0-9]{1,15}$' then raise exception 'Şube kodu sadece rakam içerebilir';end if;
 insert into basbar_money.profiles values(c,ref,b->>'bank',unit,nullif(upper(replace(b->>'iban',' ','')),''),
 jsonb_build_object('ownerName',b->>'ownerName','branch',b->>'branch','branchCode',b->>'branchCode','number',b->>'number','accountType',b->>'accountType','address',b->>'address','description',b->>'description'))
 on conflict(company_id,code) do update set bank=excluded.bank,currency=excluded.currency,iban=excluded.iban,info=excluded.info;
 end if;
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'money_card','finance_accounts',ref,jsonb_build_object('old',old-'iban'-'info','name',b->>'name','active',b->>'active'));
 return to_jsonb(ref);
 end if;
 if op='match' then
 linked:=(b->>'parent')::uuid;
 select m.*,j.currency,j.amount,j.entry_date into x from basbar_money.entries m join public.finance_journal_entries j using(company_id,id)
 where m.company_id=c and m.id=linked and m.kind in ('expense','revenue') and m.party in (j.debit_account,j.credit_account) for update of m,j;
 if not found or exists(select from basbar_money.entries m where m.company_id=c and m.parent=linked and not exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=m.id)) then raise exception 'Açık fiş seçin';end if;
 perform 1 from basbar_money.entries m join public.finance_journal_entries j using(company_id,id)
 where m.company_id=c and m.id=target and m.parent is null and m.party=x.party and m.project is not distinct from x.project and j.currency=x.currency and j.amount=x.amount and j.entry_date>=x.entry_date
 and ((x.kind='revenue' and m.kind in ('wireIn','otherIn')) or (x.kind='expense' and m.kind in ('wireOut','otherOut'))) for update of m,j;
 if not found or exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id in (linked,target))
 or exists(select from public.finance_invoice_allocations where company_id=c and payment_entry_id=target)
 then raise exception 'Havale eşleşmedi';end if;
 update basbar_money.entries set parent=linked where company_id=c and id=target;
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'money_match','finance_journal_entries',target::text,jsonb_build_object('parent',linked));
 return to_jsonb(target);
 end if;
 if op in ('cancel','correct') then
 select * into x from basbar_money.entries where company_id=c and id=target for update;
 if not found or exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=target) or (x.kind in ('salary_payment','advance','extra','bonus') and hr is not true) or exists(select from basbar_money.entries m where m.company_id=c and m.parent=target and not exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=m.id)) or exists(select from public.finance_invoice_allocations where company_id=c and payment_entry_id=target)
 then raise exception 'Bağlı hareketi kontrol edin';end if;
 perform public.reverse_finance_journal_entry(c,target,b->>'reason');
 if op='cancel' then return to_jsonb(target);end if;
 if d is distinct from (now() at time zone 'Europe/Istanbul')::date then raise exception 'Düzeltmeyi ters kayıt tarihinde yapın';end if;
 if x.kind is distinct from k or x.parent is not null or x.kind in ('salary_payment','advance','extra','bonus') then raise exception 'Önce iptal edin';end if;
 filedata:=coalesce(filedata,x.receipt);
 elsif op<>'post' then raise exception 'Geçersiz işlem';end if;
 if rid is null or d is null or d>(now() at time zone 'Europe/Istanbul')::date or coalesce(length(ref),0) not between 1 and 100 or unit is null or k is null then raise exception 'Belge, tarih ve para birimi gerekli';end if;
 if coalesce(b->>'amount','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' or (b->>'amount')::numeric<=0 then raise exception 'Tutar girmelisiniz.';end if;
 if rate not between 0 and 100 or rate<>round(rate,2) or (rate<>0 and k not in ('expense','revenue','fee')) then raise exception 'KDV oranını kontrol edin';end if;
 val:=(b->>'amount')::numeric; total:=val+round(val*rate/100,2);
 if b->>'project' is distinct from 'general' then
 pr:=(b->>'project')::uuid;
 if not exists(select from public.construction_projects where company_id=c and id=pr and is_active) then raise exception 'Proje seçin';end if;end if;
 if p is not null and not exists(select from public.finance_counterparties where company_id=c and account_code=p and is_active) then raise exception 'Cari seçin';end if;
 if ac is not null and not exists(select from public.finance_accounts where company_id=c and code=ac and cash_kind is not null and is_active) then raise exception 'Banka veya kasa seçin';end if;
 if k in ('deposit','withdraw','wireIn','wireOut','transfer','fee','otherIn','otherOut') and not exists(select from public.finance_accounts where company_id=c and code=ac and cash_kind='bank' and is_active) then raise exception 'Banka seçin';end if;
 incoming:=k in ('deposit','wireIn','otherIn','revenue');
 if k in ('deposit','withdraw','transfer') then
 if not exists(select from public.finance_accounts where company_id=c and code=other and is_active and cash_kind=case when k='transfer' then 'bank' else 'cash' end and code<>ac) then raise exception 'Farklı karşı hesap seçin';end if;
 elsif k in ('wireIn','wireOut','otherIn','otherOut') then
 if p is null then raise exception 'Cari seçin';end if;
 other:=p;
 if nullif(b->>'invoice','') is not null then
 if not exists(select from basbar_flow.documents f join public.finance_invoices i on i.company_id=c and i.id=f.invoice_id where f.company_id=c and f.invoice_id=(b->>'invoice')::uuid and i.account_code=p and f.project_id is not distinct from pr and (f.category in ('sale','service_out'))=incoming)
 then raise exception 'Fatura, proje veya yön uyuşmuyor';end if;
 return public.finance_flow(c,'pay',b||jsonb_build_object('other',ac));
 end if;
 elsif k in ('expense','revenue','fee') then
 if not exists(select from public.finance_accounts where company_id=c and code=cat and is_active and kind=case when incoming then 'revenue' else 'expense' end) then raise exception 'Gelir veya gider kodunu seçin';end if;
 ac:=coalesce(ac,p);
 if ac is null then raise exception 'Açık hesap için cari seçin';end if;
 other:=cat;
 elsif k='close' then
 linked:=target;
 select m.*,j.entry_date,j.amount,j.currency,j.debit_account,j.credit_account into x from basbar_money.entries m join public.finance_journal_entries j using(company_id,id)
 where m.company_id=c and m.id=linked and m.kind in ('expense','revenue') and m.party in (j.debit_account,j.credit_account) for update of m,j;
 if not found or x.currency<>unit or x.amount<>total or x.entry_date>d or x.project is distinct from pr or ac is null
 or exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=linked)
 or exists(select from basbar_money.entries m where m.company_id=c and m.parent=linked and not exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=m.id)) then raise exception 'Açık fişi kontrol edin';end if;
 incoming:=x.kind='revenue'; p:=x.party; other:=p;
 elsif k in ('advance','salary_payment','bonus','extra') then
 if hr is not true or ac is null then raise insufficient_privilege;end if;
 select * into x from public.payroll_inputs where company_id=c and id=target and kind=k and amount=total and occurred_on=d and unit='TRY' for update;
 if not found or exists(select from basbar_money.shares s where s.company_id=c and s.payroll=target and not exists(select from public.finance_journal_entries where company_id=c and reverses_entry_id=s.id)) then raise exception 'Personel ödemesi eşleşmiyor veya önceden işlendi';end if;
 if not exists(select from public.finance_accounts where company_id=c and code=cat and is_active and cash_kind is null and kind=case when k='advance' then 'asset' else 'expense' end) then raise exception 'Karşı hesap seçin';end if;
 other:=cat;
 else raise exception 'İşlem türünü seçin';end if;
 dr:=case when incoming then ac else other end;
 cr:=case when incoming then other else ac end;
 if filedata is not null and (length(filedata)>2800000 or filedata !~ '^data:(application/pdf|image/png|image/jpeg);base64,') then raise exception 'PDF, PNG veya JPEG seçin (en çok 2 MB)';end if;
 if public.post_finance_journal_entry(c,rid,d,unit,dr,cr,total::text,b->>'description','M-'||ref) is distinct from rid then raise unique_violation;end if;
 meta:=jsonb_build_object('status',b->>'status','source',coalesce(b->>'source','Manuel'),'accounting',b->>'accounting','corrects',case when op='correct' then target end);
 insert into basbar_money.entries values(c,rid,k,pr,p,cat,val,rate,linked,meta,filedata);
 if k in ('advance','salary_payment','bonus','extra') then
 for item in select jsonb_array_elements(b->'shares') loop
 if item->>'project' is distinct from 'general' and not exists(select from public.construction_projects where company_id=c and id=(item->>'project')::uuid and is_active) then raise exception 'Aktif proje seçin';end if;
 insert into basbar_money.shares values(c,rid,target,nullif(item->>'project','general')::uuid,(item->>'amount')::numeric);
 end loop;
 if (select sum(amount) from basbar_money.shares where company_id=c and id=rid) is distinct from total then raise exception 'Proje dağılımı tutarı karşılamalı';end if;
 end if;
 insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'money_'||op,'finance_journal_entries',rid::text,meta||jsonb_build_object('project',pr,'kind',k,'amount',total,'parent',linked));
 return to_jsonb(rid);
end $function$

;
