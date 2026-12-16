-- BDDK Kuruluşlar / Bankalar, https://www.bddk.org.tr/Kurulus/Liste/77
create schema basbar_money;
revoke all on schema basbar_money from public,anon,authenticated;
create table basbar_money.banks(name text primary key);
insert into basbar_money.banks values
('AKBANK T.A.Ş.'),
('ALTERNATİFBANK A.Ş.'),
('ANADOLUBANK A.Ş.'),
('ARAP TÜRK BANKASI A.Ş.'),
('BANK OF CHINA TURKEY A.Ş.'),
('BURGAN BANK A.Ş.'),
('CITIBANK A.Ş.'),
('COLENDİ BANK A.Ş.'),
('DENİZBANK A.Ş.'),
('DEUTSCHE BANK A.Ş.'),
('ENPARA BANK A.Ş.'),
('FİBABANKA A.Ş.'),
('FREEDOM BANK A.Ş.'),
('FUPS BANK A.Ş.'),
('HEPSİ BANK A.Ş.'),
('HSBC BANK A.Ş.'),
('ICBC TURKEY BANK A.Ş.'),
('ING BANK A.Ş.'),
('INTESA SANPAOLO S.P.A. İTALYA İSTANBUL MERKEZ ŞUBESİ'),
('JP MORGAN CHASE BANK, N.A. MERKEZİ COLUMBUS, OHİO-İSTANBUL TÜRKİYE ŞUBESİ'),
('MUFG BANK TURKEY A.Ş.'),
('ODEA BANK A.Ş.'),
('QNB BANK A.Ş.'),
('SOCIETE GENERALE (S.A.) PARİS MERKEZİ FRANSA İSTANBUL TÜRKİYE MERKEZ ŞUBESİ'),
('ŞEKERBANK T.A.Ş.'),
('TURKLAND BANK A.Ş.'),
('TÜRK EKONOMİ BANKASI A.Ş.'),
('TÜRK TİCARET BANKASI A.Ş.'),
('TÜRKİYE GARANTİ BANKASI A.Ş.'),
('TÜRKİYE HALK BANKASI A.Ş.'),
('TÜRKİYE İŞ BANKASI A.Ş.'),
('TÜRKİYE VAKIFLAR BANKASI T.A.O.'),
('YAPI VE KREDİ BANKASI A.Ş.'),
('ZİRAAT DİNAMİK BANKA A.Ş.'),
('T.C. ZİRAAT BANKASI A.Ş.'),
('AKTİF YATIRIM BANKASI A.Ş.'),
('AYTEMİZ YATIRIM BANKASI A.Ş.'),
('BANK OF AMERICA YATIRIM BANK A.Ş.'),
('BANKPOZİTİF KREDİ VE KALKINMA BANKASI A.Ş.'),
('D YATIRIM BANKASI A.Ş.'),
('DESTEK YATIRIM BANKASI A.Ş.'),
('DİLER YATIRIM BANKASI A.Ş.'),
('GSD YATIRIM BANKASI A.Ş.'),
('HEDEF YATIRIM BANKASI A.Ş.'),
('İLLER BANKASI A.Ş.'),
('İSTANBUL TAKAS VE SAKLAMA BANKASI A.Ş.'),
('MİSYON YATIRIM BANKASI A.Ş.'),
('NUROL YATIRIM BANKASI A.Ş.'),
('PASHA YATIRIM BANKASI A.Ş.'),
('Q YATIRIM BANKASI A.Ş.'),
('STANDARD CHARTERED YATIRIM BANKASI TÜRK A.Ş.'),
('TERA YATIRIM BANKASI A.Ş.'),
('TÜRKİYE İHRACAT KREDİ BANKASI A.Ş.'),
('TÜRKİYE KALKINMA VE YATIRIM BANKASI A.Ş.'),
('TÜRKİYE SINAİ KALKINMA BANKASI A.Ş.'),
('ALBARAKA TÜRK KATILIM BANKASI A.Ş.'),
('DÜNYA KATILIM BANKASI A.Ş.'),
('HADİ Katılım Bankası A.Ş.'),
('HAYAT FİNANS KATILIM BANKASI A.Ş.'),
('KUVEYT TÜRK KATILIM BANKASI A.Ş.'),
('TÜRKİYE EMLAK KATILIM BANKASI A.Ş.'),
('TÜRKİYE FİNANS KATILIM BANKASI A.Ş.'),
('VAKIF KATILIM BANKASI A.Ş.'),
('ZİRAAT KATILIM BANKASI A.Ş.'),
('ADİL KATILIM BANKASI A.Ş.'),
('BİRLEŞİK FON BANKASI A.Ş.');
create table basbar_money.profiles(
 company_id uuid,code text,bank text not null references basbar_money.banks(name),currency text not null check(currency in ('TRY','USD','EUR')),
 iban text check(iban ~ '^TR[0-9]{24}$'),info jsonb not null,
 primary key(company_id,code),unique(company_id,iban),
 foreign key(company_id,code) references public.finance_accounts(company_id,code));
create table basbar_money.entries(
 company_id uuid,id uuid,kind text not null,project uuid,party text,category text,base numeric(18,2),vat numeric(5,2),
 parent uuid,details jsonb not null,receipt text,
 primary key(company_id,id),
 foreign key(company_id,id) references public.finance_journal_entries(company_id,id),
 foreign key(company_id,parent) references basbar_money.entries(company_id,id),
 foreign key(company_id,project) references public.construction_projects(company_id,id),
 foreign key(company_id,party) references public.finance_counterparties(company_id,account_code),
 foreign key(company_id,category) references public.finance_accounts(company_id,code));
create table basbar_money.shares(
 company_id uuid,id uuid,payroll uuid not null references public.payroll_inputs(id),project uuid,amount numeric(18,2) not null check(amount>0),
 unique nulls not distinct(company_id,id,project),
 foreign key(company_id,id) references basbar_money.entries(company_id,id),
 foreign key(company_id,project) references public.construction_projects(company_id,id));
alter table basbar_money.banks enable row level security;
alter table basbar_money.profiles enable row level security;
alter table basbar_money.entries enable row level security;
alter table basbar_money.shares enable row level security;
revoke all on all tables in schema basbar_money from public,anon,authenticated;

create function public.money_desk(c uuid,op text,b jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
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
 insert into basbar_money.profiles values(c,ref,b->>'bank',unit,nullif(upper(replace(b->>'iban',' ','')),''),
 jsonb_build_object('branch',b->>'branch','branchCode',b->>'branchCode','number',b->>'number','accountType',b->>'accountType','address',b->>'address','description',b->>'description'))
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
end $$;
revoke all on function public.money_desk(uuid,text,jsonb) from public,anon;
grant execute on function public.money_desk(uuid,text,jsonb) to authenticated;

create function basbar_money.check_currency() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.reverses_entry_id is not null and exists(select from basbar_money.entries m where m.company_id=new.company_id and m.parent=new.reverses_entry_id and not exists(select from public.finance_journal_entries j where j.company_id=m.company_id and j.reverses_entry_id=m.id)) then raise exception 'Önce bağlı ödemeyi iptal edin';end if;
 if exists(select from basbar_money.profiles where company_id=new.company_id and code in (new.debit_account,new.credit_account) and currency<>new.currency)
 then raise exception 'Banka para birimi uyuşmuyor';end if;
 return new;
end $$;
revoke all on function basbar_money.check_currency() from public,anon,authenticated;
create trigger money_currency before insert on public.finance_journal_entries for each row execute function basbar_money.check_currency();
