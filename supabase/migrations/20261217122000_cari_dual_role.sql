-- A dual-role party keeps one ledger account. Settlement direction follows the invoice.
create function basbar_cari.dual_role(c uuid,code text) returns boolean language sql stable set search_path='' as $$
 select exists(select from basbar_cari.cards where company_id=c and account_code=code and fields->>'role'='both')
$$;
revoke all on function basbar_cari.dual_role(uuid,text) from public,anon,authenticated;
do $$
declare x record; def text;
begin
 for x in select * from (values
 ('public.finance_flow(uuid,text,jsonb)','and a.kind=case when buying then ''liability'' else ''asset'' end)','and (a.kind=case when buying then ''liability'' else ''asset'' end or basbar_cari.dual_role(c,party)))'),
 ('public.trade_desk(uuid,text,jsonb)','code=p and kind=case when buying then ''liability'' else ''asset'' end and is_active','code=p and (kind=case when buying then ''liability'' else ''asset'' end or basbar_cari.dual_role(c,p)) and is_active'),
 ('public.register_finance_invoice(uuid,uuid,text,text,date)','AND j.account_code = p_account_code AND j.increases_balance','AND j.account_code = p_account_code AND (j.increases_balance or (basbar_cari.dual_role(p_company_id,p_account_code) and exists(select from public.finance_journal_entries e join public.finance_accounts a on a.company_id=e.company_id and a.code=case when e.debit_account=p_account_code then e.credit_account else e.debit_account end where e.company_id=p_company_id and e.id=j.id and a.kind=case when e.debit_account=p_account_code then ''revenue'' else ''expense'' end)))'),
 ('public.allocate_finance_invoice_payment(uuid,uuid,uuid,text,uuid)','AND NOT j.increases_balance AND j.cash_counterpart','AND j.cash_counterpart AND exists(select from public.finance_journal_entries p join public.finance_journal_entries i on i.company_id=p.company_id and i.id=invoice.journal_entry_id where p.company_id=p_company_id and p.id=j.id and (p.debit_account=invoice.account_code)<>(i.debit_account=invoice.account_code))')
 ) a(fn,old_part,new_part) loop
 def:=pg_get_functiondef(x.fn::regprocedure);
 if strpos(def,x.old_part)=0 then raise exception 'Kaynak fonksiyon değişti: %',x.fn;end if;
 execute replace(def,x.old_part,x.new_part);
 end loop;
end$$;
