-- Non-posting, append-only review registers. No ledger triggers or service credentials.
create table public.review_sources (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id),
 period_end date not null,
 kind text not null check(kind in ('mizan','banka','cari','pdf')),
 filename text not null check(length(filename) between 1 and 200),
 content64 text not null check(length(content64) between 4 and 2800000),
 digest text generated always as (encode(sha256(decode(content64,'base64')),'hex')) stored,
 mapping smallint[],
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid(),
 unique(company_id,id),
 unique(company_id,period_end,kind,digest),
 check(case when kind='mizan' then coalesce(cardinality(mapping)=6 and array_position(mapping,null) is null and 0<=all(mapping),false) else mapping is null end)
);
create table public.review_notes (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null,
 source_id uuid not null,
 official_code text not null check(length(official_code) between 1 and 128),
 erp_code text not null check(length(erp_code) between 1 and 128),
 note text not null check(length(trim(note)) between 1 and 1200),
 created_at timestamptz not null default now(),
 created_by uuid not null default auth.uid(),
 foreign key(company_id,source_id) references public.review_sources(company_id,id)
);
create index review_notes_source on public.review_notes(company_id,source_id);
create table public.item_aliases (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id),
 supplier text not null check(length(trim(supplier)) between 1 and 150),
 original text not null check(length(trim(original)) between 1 and 400),
 kind text not null check(kind in ('mal','hizmet','gider')),
 unit text not null check(length(trim(unit)) between 1 and 24),
 item_id uuid,
 service_name text,
 created_by uuid not null default auth.uid(),
 created_at timestamptz not null default now(),
 foreign key(company_id,item_id) references public.company_stock_items(company_id,id),
 check(case when kind='mal' then item_id is not null and service_name is null
 else item_id is null and service_name is not null and length(trim(service_name)) between 2 and 160 end)
);
create unique index item_alias_identity on public.item_aliases(company_id,lower(trim(supplier)),kind,lower(trim(original)),lower(trim(unit)));

alter table public.review_sources enable row level security;
revoke all on public.review_sources from public,anon,authenticated;
grant select on public.review_sources to authenticated;
grant insert (company_id,period_end,kind,filename,content64,mapping) on public.review_sources to authenticated;
create policy scoped_read on public.review_sources for select to authenticated using (public.can_access_finance_journal(company_id,false));
create policy scoped_create on public.review_sources for insert to authenticated with check (
 created_by=(select auth.uid()) and public.can_access_finance_journal(company_id,true)
);

alter table public.review_notes enable row level security;
revoke all on public.review_notes from public,anon,authenticated;
grant select on public.review_notes to authenticated;
grant insert (company_id,source_id,official_code,erp_code,note) on public.review_notes to authenticated;
create policy scoped_read on public.review_notes for select to authenticated using (public.can_access_finance_journal(company_id,false));
create policy scoped_create on public.review_notes for insert to authenticated with check (
 created_by=(select auth.uid()) and public.can_access_finance_journal(company_id,true)
);

alter table public.item_aliases enable row level security;
revoke all on public.item_aliases from public,anon,authenticated;
grant select on public.item_aliases to authenticated;
grant insert (company_id,supplier,original,kind,unit,item_id,service_name) on public.item_aliases to authenticated;
create policy scoped_read on public.item_aliases for select to authenticated using (public.can_access_company_stock(company_id,false));
create policy scoped_create on public.item_aliases for insert to authenticated with check (
 created_by=(select auth.uid()) and public.can_access_company_stock(company_id,true) and (kind <> 'mal' or exists (
   select 1 from public.company_stock_items s where s.company_id=item_aliases.company_id and s.id=item_aliases.item_id and s.unit=item_aliases.unit and s.is_active
 ))
);
