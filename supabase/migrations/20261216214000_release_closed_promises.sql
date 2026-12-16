alter table basbar_flow.custody_events drop constraint custody_events_status_check,
 add constraint custody_events_status_check check(status in ('held','bank','pledge','bounce','returned','cancel'));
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
