create schema basbar_trade;
revoke all on schema basbar_trade from public,anon,authenticated;
create table basbar_trade.contacts(
 company_id uuid, code text, phone varchar(40), city varchar(80), town varchar(80),
 primary key(company_id,code),foreign key(company_id,code) references public.finance_counterparties(company_id,account_code));
create table basbar_trade.records(
 company_id uuid, id uuid, party text not null, kind text not null, ref varchar(100) not null,
 project uuid, details jsonb not null, created_by uuid not null default auth.uid(), created_at timestamptz default now(),
 primary key(company_id,id), unique(company_id,party,ref),
 foreign key(company_id,id) references public.finance_journal_entries(company_id,id),
 foreign key(company_id,project) references public.construction_projects(company_id,id),
 foreign key(company_id,party) references public.finance_counterparties(company_id,account_code));
create table basbar_trade.files(company_id uuid,id uuid,content jsonb not null,primary key(company_id,id),
 foreign key(company_id,id) references basbar_trade.records(company_id,id));
create table basbar_trade.bills(
 company_id uuid, id uuid, party text not null, instrument text not null check(instrument in ('cheque','note')),
 outgoing boolean not null, carry boolean not null, ref varchar(100) not null, issued date not null, due date not null,
 amount numeric(18,2) not null check(amount>0), currency text not null check(currency in ('TRY','USD','EUR')),
 bank varchar(120), branch varchar(120), account_no varchar(80), holder varchar(180), memo varchar(500),
 primary key(company_id,id),unique(company_id,instrument,ref),
 foreign key(company_id,party) references public.finance_counterparties(company_id,account_code));
create table basbar_trade.events(
 company_id uuid, bill uuid, seq int, request uuid not null, day date not null, prior text, status text not null,
 party text not null, account text, project uuid, description varchar(500) not null, entry uuid,
 actor uuid not null default auth.uid(),created_at timestamptz not null default now(),
 primary key(company_id,bill,seq),unique(company_id,request),unique(company_id,entry),
 foreign key(company_id,bill) references basbar_trade.bills(company_id,id),
 foreign key(company_id,project) references public.construction_projects(company_id,id),
 foreign key(company_id,party) references public.finance_counterparties(company_id,account_code),
 foreign key(company_id,account) references public.finance_accounts(company_id,code),
 foreign key(company_id,entry) references public.finance_journal_entries(company_id,id));
alter table basbar_trade.contacts enable row level security;
alter table basbar_trade.records enable row level security;
alter table basbar_trade.files enable row level security;
alter table basbar_trade.bills enable row level security;
alter table basbar_trade.events enable row level security;
revoke all on all tables in schema basbar_trade from public,anon,authenticated;

create function public.trade_desk(c uuid,op text,b jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); today date:=(now() at time zone 'Europe/Istanbul')::date;
 rid uuid:=(b->>'request')::uuid; d date:=(b->>'day')::date; unit text:=b->>'currency';
 ref text:=upper(trim(b->>'ref')); k text:=b->>'kind'; p text:=b->>'party'; a text:=b->>'other';
 descr text:=coalesce(nullif(trim(b->>'description'),''),ref); project uuid;
 j uuid; target uuid:=(b->>'id')::uuid; value numeric; debit boolean; buying boolean; ret boolean;
 bill basbar_trade.bills%rowtype; last_event basbar_trade.events%rowtype;
 line jsonb; item public.company_stock_items%rowtype; n int:=0; q numeric; price numeric; rate numeric; discount numeric;
 subtotal numeric:=0; vat numeric:=0; saved numeric:=0; gross numeric; reduction numeric; lines jsonb:='[]';
 details jsonb:='{}'; info jsonb; cash text; old jsonb; outgoing boolean;
begin
 if actor is null or op is null or public.can_access_finance_journal(c,op not in ('read','files')) is not true
 or public.can_access_project_cost(c,op not in ('read','files')) is not true then raise insufficient_privilege;end if;
 if op='files' then return (select content from basbar_trade.files where company_id=c and id=target);end if;
 if op='read' then
 info:=public.finance_flow(c,'read',jsonb_build_object('day',today,'currency','TRY'));
 return (info-'invoices')||jsonb_build_object(
 'parties',coalesce((select jsonb_agg(jsonb_build_object('code',cp.account_code,'name',cp.name,'phone',ct.phone,'city',ct.city,'town',ct.town) order by cp.account_code)
 from public.finance_counterparties cp left join basbar_trade.contacts ct on ct.company_id=c and ct.code=cp.account_code where cp.company_id=c and cp.is_active),'[]'),
 'stock',coalesce((select jsonb_agg(jsonb_build_object('id',id,'sku',sku,'name',name,'unit',company_stock_items.unit,'qty',quantity) order by sku) from public.company_stock_items where company_id=c and is_active and public.can_access_company_stock(c,false)),'[]'),
 'journal',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'day',e.entry_date,'currency',e.currency,'amount',e.amount::text,'dr',e.debit_account,'cr',e.credit_account,'description',e.description,'ref',coalesce(r.ref,i.number,s.reference,e.source_reference),'kind',coalesce(r.kind,f.category),'project',coalesce(r.project,f.project_id,pf.project_id,ev.project),'details',r.details,'party',coalesce(r.party,i.account_code),'invoice',i.id,'due',i.due_date,'bill',ev.bill,'reverses',e.reverses_entry_id,
 'paid',(select sum(alloc.amount) from public.finance_invoice_allocations alloc where alloc.company_id=c and alloc.invoice_id=i.id and not exists(select from public.finance_journal_entries x where x.company_id=c and x.reverses_entry_id=alloc.payment_entry_id)))
 order by e.entry_date,e.recorded_at,e.id)
 from public.finance_journal_entries e left join basbar_trade.records r on r.company_id=c and r.id=e.id
 left join public.finance_invoices i on i.company_id=c and i.journal_entry_id=e.id
 left join basbar_flow.documents f on f.company_id=c and f.invoice_id=i.id
 left join lateral (select invoice_id from public.finance_invoice_allocations where company_id=c and payment_entry_id=e.id order by invoice_id limit 1) pay on true
 left join basbar_flow.documents pf on pf.company_id=c and pf.invoice_id=pay.invoice_id
 left join basbar_flow.promises s on s.company_id=c and s.payment=e.id
 left join basbar_trade.events ev on ev.company_id=c and ev.entry=e.id where e.company_id=c),'[]'),
 'bills',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('events',(select jsonb_agg(to_jsonb(h) order by seq) from basbar_trade.events h where h.company_id=c and h.bill=t.id)) order by issued desc) from basbar_trade.bills t where t.company_id=c),'[]'),
 'linked',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'instrument',s.instrument,'ref',s.reference,'issued',s.issued,'due',s.due,'amount',s.amount,'currency',e.currency,'party',i.account_code,'outgoing',i.account_code=e.credit_account,'project',f.project_id,'invoice',i.id,'payment',s.payment,'actor',s.created_by,'settled',s.settled_by))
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
 subtotal:=subtotal+gross;saved:=saved+reduction;vat:=vat+round((gross-reduction)*rate/100,2);
 if k not in ('service_in','service_out') then
 select * into item from public.company_stock_items where company_id=c and id=(line->>'id')::uuid and is_active for update;
 if not found or item.unit is distinct from line->>'unit' then raise exception 'Stok ve birim eşleşmedi';end if;
 perform public.post_company_stock_movement(c,item.id,case when k in ('purchase','return_in') then 'receipt' else 'issue' end,q::text,'F-'||rid::text||'-'||n,d,ref);
 line:=line||jsonb_build_object('sku',item.sku,'name',item.name);
 elsif nullif(trim(line->>'name'),'') is null or nullif(trim(line->>'unit'),'') is null then raise exception 'Hizmet adı ve birimi gerekli';end if;
 lines:=lines||jsonb_build_array(line);
 end loop;
 value:=subtotal-saved+vat;
 if value<=0 or value is distinct from (b->>'amount')::numeric then raise exception 'Fatura toplamını kontrol edin';end if;
 details:=(b-'files'-'request')||jsonb_build_object('subtotal',subtotal,'discount',saved,'vat',vat,'lines',lines,'attachments',jsonb_array_length(coalesce(b->'files','[]')));
 if not ret then
 info:=public.finance_flow(c,'invoice',b||jsonb_build_object('description',descr,'amount',value::text));
 select journal_entry_id into strict j from public.finance_invoices where company_id=c and id=(info->>'id')::uuid;
 else
 if not exists(select from public.finance_accounts where company_id=c and code=p and kind=case when buying then 'liability' else 'asset' end and is_active) then raise exception 'İade için uygun cari seçin';end if;
 if not exists(select from public.finance_accounts where company_id=c and code=a and kind=case when buying then 'expense' else 'revenue' end and is_active) then raise exception 'Karşı hesap uyumsuz';end if;
 j:=public.post_finance_journal_entry(c,rid,d,unit,case when buying then p else a end,case when buying then a else p end,value::text,descr,'F-'||md5(p||':'||ref));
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
end $$;
revoke all on function public.trade_desk(uuid,text,jsonb) from public,anon;
grant execute on function public.trade_desk(uuid,text,jsonb) to authenticated;
