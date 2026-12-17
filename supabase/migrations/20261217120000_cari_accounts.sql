create schema basbar_cari;
revoke all on schema basbar_cari from public,anon,authenticated;
create table basbar_cari.cards (
 company_id uuid not null, account_code text not null, business_code text not null,
 fields jsonb not null, protected jsonb not null default '{}', version int not null default 1,
 primary key(company_id,account_code),unique(company_id,business_code),
 foreign key(company_id,account_code) references public.finance_counterparties(company_id,account_code)
);
create unique index cari_vkn on basbar_cari.cards(company_id,(protected->>'vkn')) where nullif(protected->>'vkn','') is not null;
create unique index cari_tckn on basbar_cari.cards(company_id,(protected->>'tckn')) where nullif(protected->>'tckn','') is not null;
create table basbar_cari.series(company_id uuid references public.companies,kind text,prefix text not null,n bigint not null default 0,primary key(company_id,kind),unique(company_id,prefix));
create table basbar_cari.groups(company_id uuid references public.companies, label text not null, parent text not null default '', primary key(company_id,parent,label));
alter table basbar_cari.groups enable row level security;
create table basbar_cari.items(
 id uuid primary key default gen_random_uuid(),company_id uuid not null,account_code text not null,
 kind text not null,info jsonb not null, body bytea,actor uuid not null,created timestamptz not null default now(),
 foreign key(company_id,account_code) references public.finance_counterparties(company_id,account_code)
);
create index cari_item_card on basbar_cari.items(company_id,account_code,created);
alter table basbar_cari.cards enable row level security;
alter table basbar_cari.series enable row level security;
alter table basbar_cari.items enable row level security;
revoke all on all tables in schema basbar_cari from public,anon,authenticated;

create or replace function public.cari_desk(c uuid,op text,b jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
#variable_conflict use_variable
declare
 actor uuid:=auth.uid(); privileged boolean; code text:=b->>'code'; f jsonb:=coalesce(b->'fields','{}'); s jsonb:=b->'protected';
 k text:=coalesce(f->>'kind','customer'); prefix text; num bigint; display_code text; other text;
 card basbar_cari.cards%rowtype; rec jsonb; item basbar_cari.items%rowtype; amount numeric; official numeric;
begin
 if actor is null or public.can_access_finance_journal(c,op not in ('index','card','file')) is not true or public.can_access_project_cost(c,op not in ('index','card','file')) is not true then raise insufficient_privilege;end if;
 select exists(select from public.company_memberships where company_id=c and user_id=actor and role in ('owner','admin') and is_active) into privileged;
 if op='index' then
 return jsonb_build_object('admin',privileged,'cards',coalesce((select jsonb_object_agg(account_code,jsonb_build_object('display',business_code,'short',fields->>'short','group',fields->>'group','subgroup',fields->>'subgroup','vkn',case when privileged then protected->>'vkn' end,'limit',fields->>'risk','currency',fields->>'currency')) from basbar_cari.cards where company_id=c),'{}'),
 'reconciliations',case when privileged then coalesce((select jsonb_agg(jsonb_build_object('code',i.account_code,'id',i.id,'info',i.info) order by i.created desc) from basbar_cari.items i where i.company_id=c and i.kind='reconciliation'),'[]') else '[]'::jsonb end,
 'groups',coalesce((select jsonb_agg(jsonb_build_object('label',g.label,'parent',g.parent) order by g.parent,g.label) from basbar_cari.groups g where g.company_id=c),'[]'),
 'inactive',coalesce((select jsonb_agg(jsonb_build_object('code',cp.account_code,'name',cp.name) order by cp.name) from public.finance_counterparties cp where cp.company_id=c and not cp.is_active),'[]'),
 'next',coalesce((select jsonb_object_agg(kind,prefix||'-'||lpad((n+1)::text,greatest(5,length((n+1)::text)),'0')) from basbar_cari.series where company_id=c),'{}'),
 'series',coalesce((select jsonb_object_agg(kind,prefix) from basbar_cari.series where company_id=c),'{}'));
 end if;
 if op='group' then
 if not privileged then raise insufficient_privilege;end if;
 if length(coalesce(trim(b->>'label'),'')) not between 1 and 100 or length(trim(b->>'parent'))>100 then raise exception 'Grup adı geçersiz';end if;
 if nullif(trim(b->>'parent'),'') is not null then
 insert into basbar_cari.groups values(c,trim(b->>'parent'),'') on conflict do nothing;
 end if;
 insert into basbar_cari.groups values(c,trim(b->>'label'),coalesce(trim(b->>'parent'),'')) on conflict do nothing;
 return '{}';
 end if;
 if op='activate' then
 if not privileged or not exists(select from public.finance_counterparties cp where cp.company_id=c and cp.account_code=code and not cp.is_active) then raise insufficient_privilege;end if;
 perform public.save_finance_counterparty(c,code,(select cp.name from public.finance_counterparties cp where cp.company_id=c and cp.account_code=code),true);
 return '{}';
 end if;
 if op='series' then
 if not privileged then raise insufficient_privilege;end if;
 if b->>'kind' not in ('customer','supplier','contractor','tenant','owner','other') or coalesce(b->>'prefix','') !~ '^[A-Z]{2,8}$' then raise exception 'Kod öneki geçersiz';end if;
 insert into basbar_cari.series values(c,b->>'kind',b->>'prefix',0) on conflict(company_id,kind) do update set prefix=excluded.prefix;return '{}';
 end if;
 if op='save' then
 perform pg_advisory_xact_lock(hashtextextended(c::text||'/cari',0));
 if octet_length(b::text)>96000 or jsonb_typeof(f)<>'object' or nullif(trim(f->>'name'),'') is null then raise exception 'Cari unvanını girin';end if;
 if coalesce(f->>'currency','TRY') not in ('TRY','USD','EUR') or (nullif(f->>'risk','') is not null and f->>'risk' !~ '^[0-9]{1,14}([.][0-9]{1,2})?$') then raise exception 'Para birimi ve risk limitini kontrol edin';end if;
 if nullif(f->>'project','') is not null and f->>'project'<>'general' and not exists(select from public.construction_projects pr where pr.company_id=c and pr.id::text=f->>'project' and pr.is_active) then raise exception 'Şirket projesi seçin';end if;
 if s is not null and not privileged then raise insufficient_privilege;end if;
 if (coalesce(s->>'vkn','')<>'' and s->>'vkn' !~ '^[0-9]{10}$') or (coalesce(s->>'tckn','')<>'' and s->>'tckn' !~ '^[0-9]{11}$') then raise exception 'Vergi veya kimlik numarası geçersiz';end if;
 select account_code into other from basbar_cari.cards where company_id=c and account_code is distinct from code and
 (protected->>'vkn'=nullif(s->>'vkn','') or protected->>'tckn'=nullif(s->>'tckn','')) limit 1;
 if found then return jsonb_build_object('duplicate',other);end if;
 if s is not null then
 if exists(select 1 from jsonb_array_elements(coalesce(s->'banks','[]')) x where not exists(select from basbar_money.banks bnk where bnk.name=x->>'bank')) then raise exception 'Banka kataloğundan seçim yapın';end if;
 select cp.account_code into other from basbar_cari.cards cp cross join lateral jsonb_array_elements(cp.protected->'banks') existing
 where cp.company_id=c and cp.account_code is distinct from code and exists(select from jsonb_array_elements(s->'banks') incoming where upper(regexp_replace(incoming->>'iban','[[:space:]]','','g'))=nullif(upper(regexp_replace(existing->>'iban','[[:space:]]','','g')),'')) limit 1;
 if found and not coalesce((b->>'allowSharedIban')::boolean,false) then return jsonb_build_object('shared',other);end if;
 end if;
 if code is null then
 prefix:=case k when 'customer' then 'MUS' when 'supplier' then 'TED' when 'contractor' then 'TAS' when 'tenant' then 'KIR' when 'owner' then 'ARS' when 'other' then 'DIG' end;
 if prefix is null then raise exception 'Cari türü geçersiz';end if;
 insert into basbar_cari.series values(c,k,prefix,0) on conflict(company_id,kind) do nothing;
 loop
 update basbar_cari.series set n=n+1 where company_id=c and kind=k returning basbar_cari.series.prefix,n into prefix,num;
 display_code:=prefix||'-'||lpad(num::text,greatest(5,length(num::text)), '0');
 code:='9.'||display_code;
 exit when not exists(select from public.finance_accounts where company_id=c and finance_accounts.code=code) and not exists(select from basbar_cari.cards where company_id=c and business_code=display_code);
 end loop;
 else
 select * into card from basbar_cari.cards where company_id=c and account_code=code for update;
 if coalesce(card.version,0)<>coalesce((b->>'version')::int,-1) then raise exception 'Kart değişti. Yeniden açın';end if;
 display_code:=coalesce(card.business_code,code);
 end if;
 perform public.trade_desk(c,case when b->>'code' is null then 'create' else 'edit' end,jsonb_build_object('ref',code,'name',f->>'name','kind',case when k in ('supplier','contractor') or f->>'role'='supplier' then 'supplier' else 'customer' end,'phone',f->>'phone','city',f->>'city','town',f->>'town'));
 insert into basbar_cari.cards values(c,code,display_code,f,coalesce(s,card.protected,'{}'),1) on conflict(company_id,account_code) do update set fields=excluded.fields,protected=excluded.protected,version=basbar_cari.cards.version+1;
 insert into basbar_cari.items(company_id,account_code,kind,info,actor) values(c,code,'history',jsonb_build_object('title','Cari kart kaydedildi'),actor);
 return jsonb_build_object('id',code);
 end if;
 if not exists(select from public.finance_counterparties cp where cp.company_id=c and cp.account_code=code) then raise insufficient_privilege;end if;
 if op='contract' then
 if public.can_access_company_contracts(c,true) is not true then raise insufficient_privilege;end if;
 select jsonb_build_object('contract',ct.id,'title',ct.title,'category',ct.category,'number',ct.contract_no) into strict rec from public.company_contracts ct where ct.company_id=c and ct.id=(b->>'id')::uuid;
 insert into basbar_cari.items(company_id,account_code,kind,info,actor) values(c,code,'contract',rec,actor);
 return '{}';
 end if;
 if op='card' then
 select * into card from basbar_cari.cards where company_id=c and account_code=code;
 return jsonb_build_object('fields',coalesce(card.fields,'{}'),'protected',case when privileged then coalesce(card.protected,'{}') end,'version',coalesce(card.version,0),'items',coalesce((select jsonb_agg((to_jsonb(i)-'body'-'company_id'-'account_code') order by created desc) from (select id,kind,info,actor,created from basbar_cari.items where company_id=c and account_code=code and (privileged or kind not in ('document','reconciliation')) and (kind<>'contract' or public.can_access_company_contracts(c,false) is true)) i),'[]'));
 end if;
 if op='file' then
 if not privileged then raise insufficient_privilege;end if;
 select * into strict item from basbar_cari.items where company_id=c and account_code=code and id=(b->>'id')::uuid and body is not null;
 return jsonb_build_object('name',item.info->>'filename','bytes',encode(item.body,'base64'));
 end if;
 if op in ('document','reconciliation','note') then
 if op<>'note' and not privileged then raise insufficient_privilege;end if;
 rec:=b->'info';
 if length(coalesce(rec->>'title','')) not between 1 and 500 or octet_length(rec::text)>16000 or octet_length(b::text)>4250000 then raise exception 'Açıklamayı ve dosya boyutunu kontrol edin';end if;
 if op='document' and nullif(b->>'bytes','') is null then raise exception 'Belge seçin';end if;
 if op='reconciliation' then
 if nullif(rec->>'day','') is null or nullif(rec->>'from','') is null or rec->>'currency' is null or rec->>'status' is null or rec->>'currency' not in ('TRY','USD','EUR') or (rec->>'from')::date>(rec->>'day')::date or rec->>'status' not in ('Bekliyor','Mutabık','Mutabık değil','İnceleniyor') then raise exception 'Dönem ve durum geçersiz';end if;
 select coalesce(sum(case when j.credit_account=code then j.amount else -j.amount end),0) into amount from public.finance_journal_entries j where company_id=c and code in (debit_account,credit_account) and entry_date<=(rec->>'day')::date and currency=rec->>'currency';
 official:=(rec->>'official')::numeric;
 if official is null or amount<>official and rec->>'status'='Mutabık' then raise exception 'Bakiye farkını kontrol edin';end if;
 rec:=rec||jsonb_build_object('erp',amount,'difference',amount-official);
 end if;
 insert into basbar_cari.items(company_id,account_code,kind,info,body,actor) values(c,code,op,rec,case when op<>'note' then decode(nullif(b->>'bytes',''),'base64') end,actor);
 return '{}';
 end if;
 raise exception 'Cari işlemi tanınmadı';
end$$;
revoke all on function public.cari_desk(uuid,text,jsonb) from public,anon;
grant execute on function public.cari_desk(uuid,text,jsonb) to authenticated;
