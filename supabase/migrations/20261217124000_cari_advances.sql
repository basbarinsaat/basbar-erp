create table basbar_cari.advances(company_id uuid not null,entry_id uuid not null,account_code text not null,actor uuid not null,created timestamptz not null default now(), primary key(company_id,entry_id),
 foreign key(company_id,account_code) references public.finance_counterparties(company_id,account_code),
 foreign key(company_id,entry_id) references public.finance_journal_entries(company_id,id));
alter table basbar_cari.advances enable row level security;
revoke all on basbar_cari.advances from public,anon,authenticated;
create function public.cari_advance(c uuid,code text,entry_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.can_access_finance_journal(c,true) is not true or public.can_access_project_cost(c,true) is not true then raise insufficient_privilege;end if;
 if not exists(select from public.finance_invoice_journal_legs j where j.company_id=c and j.id=entry_id and j.account_code=code and j.cash_counterpart
 and j.amount>(select coalesce(sum(a.amount),0) from public.finance_effective_invoice_allocations a where a.company_id=c and a.payment_entry_id=j.id)) then raise exception 'Mahsup edilmemiş banka veya kasa hareketi seçin';end if;
 insert into basbar_cari.advances values(c,entry_id,code,auth.uid(),now()) on conflict do nothing;
end$$;
revoke all on function public.cari_advance(uuid,text,uuid) from public,anon;
grant execute on function public.cari_advance(uuid,text,uuid) to authenticated;
do $$
declare d text;
begin
 d:=pg_get_functiondef('public.cari_desk(uuid,text,jsonb)'::regprocedure);
 if strpos(d,'''reconciliations'',case')=0 then raise exception 'Cari indeks sürümü farklı';end if;
 execute replace(d,'''reconciliations'',case','''advances'',coalesce((select jsonb_agg(entry_id) from basbar_cari.advances a where a.company_id=c),''[]''),''reconciliations'',case');
 d:=pg_get_functiondef('public.cari_payment(uuid,jsonb,jsonb)'::regprocedure);
 if strpos(d,' return posted;')=0 then raise exception 'Ödeme sürümü farklı';end if;
 execute replace(d,' return posted;',' if b->>''asAdvance''=''yes'' then perform public.cari_advance(c,b->>''party'',(posted->>''id'')::uuid);end if; return posted;');
end$$;
-- Expose only project and amount for split journal entries, scoped like the existing journal.
do $$
declare d text:=pg_get_functiondef('public.trade_desk(uuid,text,jsonb)'::regprocedure);
begin
 if strpos(d,'''originProject'',coalesce')=0 then raise exception 'Proje dağıtımı kaynağı farklı';end if;
 execute replace(d,'''originProject'',coalesce','''projectShares'',coalesce((select jsonb_agg(jsonb_build_object(''entry'',s.id,''project'',coalesce(s.project::text,''general''),''amount'',s.amount)) from basbar_money.shares s where s.company_id=c),''[]''),''originProject'',coalesce');
end$$;
