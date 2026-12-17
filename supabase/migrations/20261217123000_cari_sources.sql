create table basbar_cari.external_ids(company_id uuid not null,provider text not null,external_id text not null,account_code text not null,
 primary key(company_id,provider,external_id), foreign key(company_id,account_code) references public.finance_counterparties(company_id,account_code));
alter table basbar_cari.external_ids enable row level security;
revoke all on basbar_cari.external_ids from public,anon,authenticated;
create function public.cari_source_match(c uuid,external_id text,vkn text default null,tckn text default null,confirmed_code text default null) returns text
language plpgsql security definer set search_path='' as $$
declare mapped text; matched text; matches int;
begin
 if auth.uid() is null or public.can_access_finance_journal(c,confirmed_code is not null) is not true or not exists(select from public.company_memberships where company_id=c and user_id=auth.uid() and is_active and role in ('owner','admin')) then raise insufficient_privilege;end if;
 if length(coalesce(trim(external_id),'')) not between 1 and 150 then raise exception 'Paraşüt cari kimliği gerekli';end if;
 perform pg_advisory_xact_lock(hashtextextended(c::text||'parasut'||external_id,0));
 select a.account_code into mapped from basbar_cari.external_ids a where a.company_id=c and a.provider='parasut' and a.external_id=cari_source_match.external_id;
 select count(*),min(a.account_code) into matches,matched from basbar_cari.cards a where a.company_id=c and (a.protected->>'vkn'=nullif(vkn,'') or a.protected->>'tckn'=nullif(tckn,''));
 if matches>1 or mapped is not null and matched is not null and mapped<>matched then raise exception 'Cari eşleşmesi çelişkili';end if;
 if confirmed_code is not null then
 if coalesce(mapped,matched,confirmed_code)<>confirmed_code or not exists(select from public.finance_counterparties where company_id=c and account_code=confirmed_code and is_active) then raise exception 'Cari eşleşmesini kontrol edin';end if;
 insert into basbar_cari.external_ids values(c,'parasut',external_id,confirmed_code) on conflict do nothing;
 end if;
 return coalesce(mapped,matched,confirmed_code);
end$$;
revoke all on function public.cari_source_match(uuid,text,text,text,text) from public,anon;
grant execute on function public.cari_source_match(uuid,text,text,text,text) to authenticated;

create function basbar_cari.document_version() returns trigger language plpgsql set search_path='' as $$
declare latest integer;
begin
 if new.kind='document' then
 perform pg_advisory_xact_lock(hashtextextended(new.company_id::text||new.account_code||coalesce(new.info->>'category','')||lower(trim(new.info->>'title')),0));
 select coalesce(max((i.info->>'version')::int),0) into latest from basbar_cari.items i where i.company_id=new.company_id and i.account_code=new.account_code and i.kind='document' and coalesce(i.info->>'category','')=coalesce(new.info->>'category','') and lower(trim(i.info->>'title'))=lower(trim(new.info->>'title'));
 new.info:=new.info||jsonb_build_object('version',latest+1);
 end if;
 return new;
end$$;
create trigger cari_document_revision before insert on basbar_cari.items for each row execute function basbar_cari.document_version();
