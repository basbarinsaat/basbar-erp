create table public.land_catalog(
 id uuid primary key default gen_random_uuid(),company_id uuid not null references public.companies(id),
 province varchar(100) not null check(length(trim(province))>0),
 district varchar(100) not null check(length(trim(district))>0),
 neighborhood varchar(160) not null check(length(trim(neighborhood))>0),
 block_number varchar(20) not null check(block_number ~ '^[0-9]+$'),
 parcel_number varchar(20) not null check(parcel_number ~ '^[0-9]+$'),
 building_block varchar(20) not null default '', independent_unit_number varchar(32) not null default '',
 source_reference varchar(180) not null check(length(trim(source_reference))>=4),
 verified_by uuid not null default auth.uid(),verified_at timestamptz not null default now(),
 unique(company_id,province,district,neighborhood,block_number,parcel_number,building_block,independent_unit_number)
);
alter table public.land_catalog enable row level security;
revoke all on public.land_catalog from public,anon,authenticated;
grant select on public.land_catalog to authenticated;
grant insert(company_id,province,district,neighborhood,block_number,parcel_number,building_block,independent_unit_number,source_reference) on public.land_catalog to authenticated;
create policy land_catalog_read on public.land_catalog for select to authenticated using(public.can_read_properties(company_id));
create policy land_catalog_add on public.land_catalog for insert to authenticated with check(public.can_manage_properties(company_id) and verified_by=(select auth.uid()));
