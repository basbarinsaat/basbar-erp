create table basbar_flow.custody_events (
 company_id uuid not null, promise uuid not null references basbar_flow.promises(id),
 seq integer not null check(seq>=2), request uuid not null, day date not null,
 prior text not null, status text not null check(status in ('bank','pledge','held','bounce')),
 account text, actor uuid not null, description text not null,
 primary key(promise,seq), unique(company_id,request),
 foreign key(company_id,account) references public.finance_accounts(company_id,code)
);
alter table basbar_flow.custody_events enable row level security;
revoke all on basbar_flow.custody_events from public,anon,authenticated;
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
     from basbar_flow.promises s where s.company_id=c and s.invoice_id=i.id and s.issued<=d and not exists(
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
  select coalesce(sum(s.amount),0) into pending from basbar_flow.promises s where s.company_id=c and s.invoice_id=iid and (s.payment is null or exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=s.payment));
  if op in ('settle','endorse','custody') then
   select * into promise from basbar_flow.promises s where s.company_id=c and s.invoice_id=iid and s.id=(body->>'promise')::uuid and s.payment is null for update;
   if not found or d<promise.issued then raise exception 'Açık belge bulunamadı';end if;
   select * into custody from basbar_flow.custody_events where company_id=c and basbar_flow.custody_events.promise=promise.id order by seq desc limit 1;
   if d<coalesce(custody.day,promise.issued) or (body ? 'seq' and (body->>'seq')::integer is distinct from coalesce(custody.seq,1)) then raise exception 'Hareket tarihi veya belge sırası değişti';end if;
   if op='endorse' and coalesce(custody.status,'held')<>'held' then raise exception 'Ciro için belge önce portföye alınmalı';end if;
   if op='settle' and custody.status in ('bank','pledge') and other_code is distinct from custody.account then raise exception 'Tahsil için belgenin teslim edildiği hesabı seçin';end if;
   if op='settle' and custody.status='bounce' then raise exception 'Tahsilattan önce belgeyi portföye alın';end if;
   if op='custody' then
    if buying or cat is null or not ((coalesce(custody.status,'held')='held' and cat in ('bank','pledge','bounce')) or (coalesce(custody.status,'held') in ('bank','pledge') and cat in ('held','bounce')) or (coalesce(custody.status,'held')='bounce' and cat='held')) then raise exception 'Belge durumu bu işleme uygun değil';end if;
    if cat in ('bank','pledge') and not exists(select from public.finance_accounts a where a.company_id=c and a.code=other_code and a.is_active and a.cash_kind='bank' and not exists(select from basbar_money.profiles p where p.company_id=c and p.code=a.code and p.currency<>bill.currency)) then raise exception 'Belge dövizine uygun banka hesabı seçin';end if;
    insert into basbar_flow.custody_events values(c,promise.id,coalesce(custody.seq,1)+1,rid,d,coalesce(custody.status,'held'),cat,case when cat in ('bank','pledge') then other_code else custody.account end,actor,coalesce(nullif(left(body->>'description',500),''),promise.reference));
    insert into public.audit_logs(company_id,user_id,action,table_name,record_id,new_data) values(c,actor,'promise_custody','custody_events',promise.id::text,jsonb_build_object('request',rid,'status',cat,'date',d));
    return jsonb_build_object('id',promise.id);
   end if;
   value:=promise.amount;
  elsif value+paid+pending>bill.amount then raise exception 'Açık tutar aşıldı';end if;
  if op='promise' then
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
    if value+(select coalesce(sum(amount),0) from public.finance_effective_invoice_allocations where company_id=c and invoice_id=destination)+(select coalesce(sum(s.amount),0) from basbar_flow.promises s where s.company_id=c and s.invoice_id=destination and (s.payment is null or exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=s.payment)))>dest.amount then raise exception 'Hedef faturanın serbest bakiyesi yetersiz';end if;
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
 if actor is null or op is null or public.can_access_finance_journal(c,op not in ('read','files')) is not true
 or public.can_access_project_cost(c,op not in ('read','files')) is not true then raise insufficient_privilege;end if;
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
 if op='files' then return (select content from basbar_trade.files where company_id=c and id=target);end if;
 if op='read' then
 info:=public.finance_flow(c,'read',jsonb_build_object('day',today,'currency','TRY'));
 return (info-'invoices')||jsonb_build_object(
 'parties',coalesce((select jsonb_agg(jsonb_build_object('code',cp.account_code,'name',cp.name,'phone',ct.phone,'city',ct.city,'town',ct.town) order by cp.account_code)
 from public.finance_counterparties cp left join basbar_trade.contacts ct on ct.company_id=c and ct.code=cp.account_code where cp.company_id=c and cp.is_active),'[]'),
 'stock',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sku',sku,'name',name,'unit',company_stock_items.unit,'qty',quantity) order by sku) from public.company_stock_items where company_id=c and is_active and public.can_access_company_stock(c,false)),'[]'),
 'journal',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'day',e.entry_date,'currency',e.currency,'amount',e.amount::text,'dr',e.debit_account,'cr',e.credit_account,'description',e.description,'ref',coalesce(r.ref,i.number,s.reference,e.source_reference),'kind',coalesce(r.kind,f.category),'project',coalesce(r.project,f.project_id,pf.project_id,ev.project,(select tr.project from basbar_trade.records tr where tr.company_id=c and tr.id=coalesce(tx.invoice_entry,ts.invoice_entry))),'details',r.details,'taxSource',tx.invoice_entry,'taxSettlement',ts.invoice_entry,'party',coalesce(r.party,i.account_code),'invoice',i.id,'due',i.due_date,'bill',ev.bill,'reverses',e.reverses_entry_id,
 'paid',(select sum(alloc.amount) from public.finance_invoice_allocations alloc where alloc.company_id=c and alloc.invoice_id=i.id and not exists(select from public.finance_journal_entries x where x.company_id=c and x.reverses_entry_id=alloc.payment_entry_id)))
 order by e.entry_date,e.recorded_at,e.id)
 from public.finance_journal_entries e left join basbar_trade.invoice_taxes tx on tx.company_id=c and tx.accrual=e.id left join basbar_trade.tax_settlements ts on ts.company_id=c and ts.entry=e.id left join basbar_trade.records r on r.company_id=c and r.id=e.id
 left join public.finance_invoices i on i.company_id=c and i.journal_entry_id=e.id
 left join basbar_flow.documents f on f.company_id=c and f.invoice_id=i.id
 left join lateral (select invoice_id from public.finance_invoice_allocations where company_id=c and payment_entry_id=e.id order by invoice_id limit 1) pay on true
 left join basbar_flow.documents pf on pf.company_id=c and pf.invoice_id=pay.invoice_id
 left join basbar_flow.promises s on s.company_id=c and s.payment=e.id
 left join basbar_trade.events ev on ev.company_id=c and ev.entry=e.id where e.company_id=c),'[]'),
 'bills',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('events',(select jsonb_agg(to_jsonb(h) order by seq) from basbar_trade.events h where h.company_id=c and h.bill=t.id)) order by issued desc) from basbar_trade.bills t where t.company_id=c),'[]'),
 'linked',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'instrument',s.instrument,'ref',s.reference,'issued',s.issued,'due',s.due,'amount',s.amount,'currency',e.currency,'party',i.account_code,'outgoing',i.account_code=e.credit_account,'project',f.project_id,'invoice',i.id,'payment',s.payment,'actor',s.created_by,'settled',s.settled_by,'custody',coalesce((select jsonb_agg(jsonb_build_object('seq',h.seq,'day',h.day,'prior',h.prior,'status',h.status,'actor',h.actor,'account',coalesce(h.account,''),'party',i.account_code,'project',f.project_id,'description',h.description) order by h.seq) from basbar_flow.custody_events h where h.company_id=c and h.promise=s.id),'[]'),'endorsement',(select jsonb_build_object('project',z.project,'party',z.recipient,'invoice',z.target_invoice) from basbar_flow.endorsements z where z.company_id=c and z.promise=s.id)))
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
 insert into basbar_trade.bills values(c,rid,p,b->>'instrument',outgoing,k in ('old_in','old_out'),ref,d,(b->>'due')::date,value,unit,b->>'bank',b->>'branch',b->>'account_no',b->>'holder',descr);
 k:='held';a:=null;
 elsif op='revise' then
 if last_event.seq<>1 then raise exception 'Hareket gören belge düzenlenemez';end if;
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
