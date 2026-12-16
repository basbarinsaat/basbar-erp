begin;
do $$ declare c1 uuid;u uuid;e uuid;begin
 select m.company_id,m.user_id into strict c1,u from public.company_memberships m join public.companies c on c.id=m.company_id where m.role='owner' and m.is_active and c.is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 set local role authenticated;

 insert into public.land_catalog(company_id,province,district,neighborhood,block_number,parcel_number,source_reference) values(c1,'Test','Test','Test','0','0','test');
 if not exists(select from public.land_catalog where company_id=c1) then raise exception 'access';end if;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 if exists(select from public.land_catalog) then raise exception 'leak';end if;
end $$;
rollback;
