-- Test environment only
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); h uuid:=gen_random_uuid();p uuid:=gen_random_uuid();q uuid:=gen_random_uuid(); ac uuid:=gen_random_uuid(); req uuid:=gen_random_uuid(); x jsonb;
begin
begin
 insert into auth.users(id,email,email_confirmed_at) values(a,a||'@example.invalid',now()),(b,b||'@example.invalid',now());
 perform set_config('request.jwt.claim.sub',a::text,true);
 insert into public.family_households(id,name,owner_user_id) values(h,'TEST',a);
 insert into public.family_people(id,household_id,display_name,relationship) values(p,h,'AA','child'),(q,h,'BB','child');
 insert into public.family_accounts(id,household_id,owner_person_id,label,kind,currency) values(ac,h,p,'Test','bank','TRY');
 set local role authenticated;
 perform public.personal_portal('save',p,jsonb_build_object('first','AA','last','BB','email',b||'@example.invalid','identity','12345678901'));
 perform set_config('request.jwt.claim.sub',b::text,true);
 if public.personal_portal('list')<>'[]'::jsonb then raise exception 'email granted';end if;
 begin perform public.personal_portal('accept',p);raise exception 'accepted before invite';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform public.personal_portal('invite',p);
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.personal_portal('accept',p);
 if (public.personal_portal('reveal',p)->>'value') is distinct from '12345678901' then raise exception 'decrypt';end if;
 begin perform public.personal_portal('card',q);raise exception 'other member';exception when insufficient_privilege then null;end;
 x:=jsonb_build_object('account',ac,'request',req,'day','2026-01-02','amount','2000','category','Market');
 perform public.personal_portal('expense',p,x);
 begin perform public.personal_portal('expense',p,x);raise exception 'duplicate';exception when unique_violation then null;end;
 if exists(select from public.family_transactions where household_id=h) then raise exception 'household read';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 if jsonb_array_length(public.personal_portal('activity',p)->'transactions')<>1 then raise exception 'transaction count';end if;
 perform public.personal_statements(p,ac,'2026-01-01','request');
 perform set_config('request.jwt.claim.sub',b::text,true);
 perform public.personal_statements(p,ac,'2026-01-01','upload','[{"id":"ABC123","amount":"-2000","currency":"TRY","day":"2026-01-02","description":"test","category":"Market"},{"id":"KK0001","amount":"-3000","currency":"TRY","day":"2026-01-05","description":"card","category":"Card"}]');
 begin perform public.personal_statements(p,ac,'2026-01-01','complete');raise exception 'member approval';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 for x in select value from jsonb_array_elements(public.personal_statements(p,ac,'2026-01-01','lines')) loop
 if x->>'category'='Market' then perform public.personal_statements(p,ac,'2026-01-01','match',jsonb_build_object('ref',x->>'ref','target',x->'matches'->0->>'id'));
 else perform public.personal_statements(p,ac,'2026-01-01','card_payment',x);end if;end loop;
 perform public.personal_statements(p,ac,'2026-01-01','complete');
 if (select sum((value->>'amount')::numeric) from jsonb_array_elements(public.personal_portal('activity',p)->'transactions') where value->>'kind'='expense') is distinct from 2000 then raise exception 'duplicate expense';end if;
 perform public.personal_portal('revoke',p);
 perform set_config('request.jwt.claim.sub',b::text,true);
 begin perform public.personal_portal('activity',p);raise exception 'revoke';exception when insufficient_privilege then null;end;
 raise exception sqlstate 'ZX999';
exception when sqlstate 'ZX999' then null;end;
end $$;
