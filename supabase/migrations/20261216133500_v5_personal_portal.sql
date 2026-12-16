-- No general household membership is created by personal invitations.
create schema basbar_personal;
revoke all on schema basbar_personal from public,anon,authenticated;
create table basbar_personal.cards(
 person uuid primary key, household uuid not null, first_name varchar(80) not null, surname varchar(80) not null,
 born date, phone varchar(32), mail varchar(254), identity_cipher bytea, last_two varchar(2),
 invited_until timestamptz, member uuid references auth.users(id), updated_at timestamptz not null default now(),
 foreign key(household,person) references public.family_people(household_id,id),
 unique(household,member)
);
create index personal_mail on basbar_personal.cards(mail);
create index personal_member on basbar_personal.cards(member);
create table basbar_personal.events(
 id uuid primary key default gen_random_uuid(), person uuid not null, actor uuid not null, action text not null, happened_at timestamptz not null default now()
);
alter table basbar_personal.cards enable row level security;
alter table basbar_personal.events enable row level security;
revoke all on all tables in schema basbar_personal from public,anon,authenticated;
do $$ begin
 perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'basbar_personal_v5_key');
end $$;

create function public.personal_portal(op text, person_id_input uuid default null, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); email_verified text; own boolean; h uuid; card basbar_personal.cards%rowtype;
 idno text; addr text; secret text; acc uuid; curr text; rid uuid; result jsonb; amt numeric; event_day date;
begin
 if actor is null then raise insufficient_privilege; end if;
 select lower(trim(u.email)) into email_verified from auth.users u where u.id=actor and email_confirmed_at is not null;
 if op='list' then
  return coalesce((select jsonb_agg(jsonb_build_object('key',c.person,'label',p.display_name,'accepted',c.member=actor and c.member is not null))
   from basbar_personal.cards c join public.family_people p on p.id=c.person and p.household_id=c.household
   where c.member=actor or (c.member is null and c.mail=email_verified and c.invited_until>now())), '[]');
 end if;
 select p.household_id, hh.owner_user_id=actor into h,own from public.family_people p
 join public.family_households hh on hh.id=p.household_id where p.id=person_id_input;
 if not found then raise insufficient_privilege; end if;
 select * into card from basbar_personal.cards c where c.person=person_id_input and c.household=h for update;
 if op='accept' then
  if email_verified is null or card.mail is distinct from email_verified or card.invited_until is null or card.invited_until<=now()
   or card.member is not null or exists(select 1 from public.family_access where household_id=h and user_id=actor)
   then raise insufficient_privilege;end if;
  update basbar_personal.cards set member=actor,invited_until=null,updated_at=now() where person=person_id_input;
 elsif op in ('save','invite','revoke') then
  if own is not true then raise insufficient_privilege;end if;
  if op='save' then
   addr:=nullif(lower(trim(payload->>'email')),'');
   if (addr is not null and addr !~ '^[^ @]+@[^ @]+[.][^ @]+$') or coalesce(trim(payload->>'first'),'')='' or coalesce(trim(payload->>'last'),'')=''
    or ((card.member is not null or card.invited_until>now()) and card.mail is distinct from addr)
    then raise exception 'Önce erişimi kaldırın veya kart alanlarını kontrol edin.';end if;
   idno:=nullif(trim(payload->>'identity'),'');
   if idno is not null then
    if idno !~ '^[1-9][0-9]{10}$' then raise exception 'Kimlik numarası 11 hane olmalı.';end if;
    select decrypted_secret into strict secret from vault.decrypted_secrets where name='basbar_personal_v5_key';
   end if;
   insert into basbar_personal.cards(person,household,first_name,surname,born,phone,mail,identity_cipher,last_two)
    values(person_id_input,h,trim(payload->>'first'),trim(payload->>'last'),nullif(payload->>'born','')::date,payload->>'phone',addr,
     coalesce(extensions.pgp_sym_encrypt(idno,secret,'cipher-algo=aes256'),card.identity_cipher),coalesce(right(idno,2),card.last_two))
    on conflict(person) do update set first_name=excluded.first_name,surname=excluded.surname,born=excluded.born,
    phone=excluded.phone,mail=excluded.mail,identity_cipher=excluded.identity_cipher,last_two=excluded.last_two,updated_at=now();
  elsif op='invite' then
   if card.mail is null or card.member is not null then raise insufficient_privilege;end if;
   update basbar_personal.cards set invited_until=now()+interval '7 days',updated_at=now() where person=person_id_input;
  else
   update basbar_personal.cards set invited_until=null,member=null,updated_at=now() where person=person_id_input;
  end if;
 elsif own is not true and card.member is distinct from actor then raise insufficient_privilege;
 elsif op='card' then
  return jsonb_build_object('first',card.first_name,'last',card.surname,'born',card.born,'phone',card.phone,'email',card.mail,
   'mask',case when card.last_two is not null then '•••••••••'||card.last_two end,
   'linked',card.member is not null,'pending',card.invited_until>now());
 elsif op='reveal' then
  select decrypted_secret into strict secret from vault.decrypted_secrets where name='basbar_personal_v5_key';
  result:=jsonb_build_object('value',extensions.pgp_sym_decrypt(card.identity_cipher,secret));
 elsif op='activity' then
  return jsonb_build_object('accounts',coalesce((select jsonb_agg(jsonb_build_object('id',id,'label',label,'kind',kind,'currency',currency))
    from public.family_accounts where household_id=h and owner_person_id=person_id_input and is_active),'[]'),
   'transactions',coalesce((select jsonb_agg(x) from (select t.occurred_on,t.kind,t.category,t.description,t.amount::text,t.currency,a.label
    from public.family_transactions t join public.family_accounts a on a.id=t.account_id and t.household_id=h and a.owner_person_id=person_id_input
    where t.person_id=person_id_input and t.household_id=h and t.reverses_transaction_id is null
    and not exists(select 1 from public.family_transactions rev where rev.household_id=h and rev.reverses_transaction_id=t.id)
    order by t.occurred_on desc,t.created_at desc limit 100) x),'[]'));
 elsif op='expense' then
  acc:=(payload->>'account')::uuid;
  rid:=(payload->>'request')::uuid;
  event_day:=(payload->>'day')::date;
  if rid is null or event_day is null or event_day>(now() at time zone 'Europe/Istanbul')::date or coalesce(payload->>'amount','') !~ '^[0-9]{1,12}([.][0-9]{1,2})?$' then raise exception 'Geçersiz hareket.';end if;
  amt:=(payload->>'amount')::numeric;
  select currency into curr from public.family_accounts where household_id=h and id=acc and owner_person_id=person_id_input and is_active and kind in ('credit_card','bank','cash') for share;
  if not found or amt<=0 then raise insufficient_privilege;end if;
  insert into public.family_transactions(household_id,person_id,account_id,occurred_on,kind,category,description,amount,currency,external_ref,recorded_by)
   values(h,person_id_input,acc,event_day,'expense',trim(payload->>'category'),coalesce(payload->>'description',''),amt,curr,'personal:'||rid,actor);
 else raise insufficient_privilege;end if;
 insert into basbar_personal.events(person,actor,action) values(person_id_input,actor,op);
 return coalesce(result,'{"ok":true}'::jsonb);
end $$;
revoke all on function public.personal_portal(text,uuid,jsonb) from public,anon;
grant execute on function public.personal_portal(text,uuid,jsonb) to authenticated;
