create table basbar_personal.months(
 account uuid references public.family_accounts(id), person uuid references public.family_people(id), first_day date,
 requested timestamptz,received timestamptz,done timestamptz,
 primary key(account,first_day)
);
create table basbar_personal.lines(
 ref text primary key,account uuid not null,first_day date not null,
 day date not null,description varchar(500) not null,category varchar(100) not null,
 amount numeric(16,2) not null check(amount<>0),currency text not null,posted uuid unique references public.family_transactions(id),
 foreign key(account,first_day) references basbar_personal.months(account,first_day)
);
create index personal_period on basbar_personal.lines(account,first_day);
alter table basbar_personal.months enable row level security;
alter table basbar_personal.lines enable row level security;
revoke all on all tables in schema basbar_personal from public,anon,authenticated;
create function public.personal_statements(person_key uuid,account_key uuid,first_day_input date,op text,payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); own boolean; a public.family_accounts%rowtype; last_day date:=(first_day_input+interval '1 month')::date;
 m basbar_personal.months%rowtype; x basbar_personal.lines%rowtype; t jsonb; k text; target uuid; possible uuid; n int; possible_count int;
begin
 select aa.* into a from public.family_accounts aa where aa.id=account_key and aa.owner_person_id=person_key and aa.is_active and aa.kind in ('bank','credit_card');
 if actor is null or not found or first_day_input is null or extract(day from first_day_input)<>1 then raise insufficient_privilege;end if;
 select owner_user_id=actor into own from public.family_households where id=a.household_id;
 if own is not true and not exists(select from basbar_personal.cards where household=a.household_id and person=person_key and member=actor) then raise insufficient_privilege;end if;
 if op='quarter' then
 return coalesce((select jsonb_agg(jsonb_build_object('month',first_day,'requested',requested,'received',received,'done',done)) from basbar_personal.months
 where person=person_key and account=account_key and first_day>=first_day_input and first_day<(first_day_input+interval '3 months')),'[]');
 end if;
 if op='lines' then
 return coalesce((select jsonb_agg(jsonb_build_object('ref',l.ref,'day',l.day,'description',l.description,'category',l.category,'amount',l.amount::text,'posted',l.posted,
 'matches',(select coalesce(jsonb_agg(jsonb_build_object('id',tr.id,'label',tr.category||' · '||tr.description)),'[]') from public.family_transactions tr
 where tr.account_id=account_key and tr.household_id=a.household_id and tr.person_id=person_key and tr.occurred_on=l.day and tr.amount=abs(l.amount) and tr.currency=l.currency
 and tr.kind=case when a.kind='bank' then case when l.amount<0 then 'expense' else 'income' end else case when l.amount>0 then 'expense' else 'transfer_in' end end
 and tr.reverses_transaction_id is null and not exists(select from public.family_transactions r where r.reverses_transaction_id=tr.id)
 and not exists(select from basbar_personal.lines z where z.posted=tr.id)))) from basbar_personal.lines l
 join basbar_personal.months mm using(account,first_day) where account=account_key and first_day=first_day_input and mm.person=person_key),'[]');
 end if;
 if op='request' and own is true then
 insert into basbar_personal.months(account,person,first_day,requested) values(account_key,person_key,first_day_input,now()) on conflict do nothing;
 else
 select * into m from basbar_personal.months where account=account_key and first_day=first_day_input and person=person_key and done is null for update;
 if not found then raise insufficient_privilege;end if;
 if op='upload' and m.received is null then
 if coalesce(jsonb_array_length(payload),0) not between 1 and 1000 or last_day>(now() at time zone 'Europe/Istanbul')::date then raise exception 'Dönem henüz kapanmadı veya belge boş';end if;
 for t in select value from jsonb_array_elements(payload) loop
 if coalesce(length(t->>'id'),0) not between 6 and 120 or (t->>'day')::date not between first_day_input and last_day-1 or (t->>'currency') is distinct from a.currency
 or coalesce(t->>'amount','') !~ '^-?[0-9]{1,14}([.][0-9]{1,2})?$' then raise exception 'Satır geçersiz';end if;
 k:='FAM-'||encode(sha256(convert_to('FAMILY:'||account_key||':'||(t->>'id'),'UTF8')),'hex');
 if exists(select from public.family_transactions where household_id=a.household_id and external_ref=k) then raise unique_violation;end if;
 insert into basbar_personal.lines(ref,account,first_day,day,description,category,amount,currency) values(k,account_key,first_day_input,(t->>'day')::date,t->>'description',t->>'category',(t->>'amount')::numeric,a.currency);
 end loop;
 update basbar_personal.months set received=now() where account=account_key and first_day=first_day_input;
 elsif own is true and m.received is not null and op='complete' then
 select count(*),count(posted) into n,possible_count from basbar_personal.lines where account=account_key and first_day=first_day_input;
 if n=0 or n<>possible_count then raise exception 'Eksik hareket';end if;
 update basbar_personal.months set done=now() where account=account_key and first_day=first_day_input;
 elsif own is true and op in ('match','post','card_payment') then
 select * into x from basbar_personal.lines where ref=payload->>'ref' and account=account_key and first_day=first_day_input and posted is null and currency=a.currency for update;
 if not found then raise insufficient_privilege;end if;
 k:=case when a.kind='bank' then case when x.amount<0 then 'expense' else 'income' end else case when x.amount>0 then 'expense' else 'transfer_in' end end;
 select tr.id into possible from public.family_transactions tr where tr.household_id=a.household_id and tr.account_id=account_key and tr.occurred_on=x.day and tr.currency=a.currency and tr.amount=abs(x.amount) and tr.kind=k and tr.reverses_transaction_id is null
 and not exists(select from public.family_transactions r where r.reverses_transaction_id=tr.id) and not exists(select from basbar_personal.lines z where z.posted=tr.id)
 and (op<>'match' or (tr.id=(payload->>'target')::uuid and tr.person_id=person_key)) limit 1 for update;
 if op='match' then
 if possible is null then raise insufficient_privilege;end if;target:=possible;
 else
 if op='card_payment' then
 if a.kind<>'bank' or x.amount>=0 then raise insufficient_privilege;end if;k:='transfer_out';
 elsif possible is not null then raise exception 'Eşleşme kontrolü gerekli';end if;
 insert into public.family_transactions(household_id,account_id,person_id,occurred_on,kind,category,description,amount,currency,recorded_by,external_ref)
 values(a.household_id,account_key,person_key,x.day,k,case when k='transfer_out' then 'Kart borcu ödemesi' else x.category end,x.description,abs(x.amount),a.currency,actor,x.ref) returning id into target;
 end if;
 update basbar_personal.lines set posted=target where ref=x.ref;
 else raise insufficient_privilege;end if;
 end if;
 insert into basbar_personal.events(person,actor,action) values(person_key,actor,'statement_'||op);
 return '{"ok":true}'::jsonb;
end $$;
revoke all on function public.personal_statements(uuid,uuid,date,text,jsonb) from public,anon;
grant execute on function public.personal_statements(uuid,uuid,date,text,jsonb) to authenticated;
