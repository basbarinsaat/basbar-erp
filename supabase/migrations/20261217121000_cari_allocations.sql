create function public.cari_allocate(c uuid, code text, payment uuid, parts jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare p record; inv public.finance_invoices%rowtype; face numeric; reserved numeric; used numeric;
begin
 if auth.uid() is null or public.can_access_finance_journal(c,true) is not true or public.can_access_project_cost(c,true) is not true then raise insufficient_privilege;end if;
 if jsonb_typeof(parts) is distinct from 'array' or jsonb_array_length(parts) not between 1 and 200 then raise exception 'Fatura seçin';end if;
 perform 1 from public.finance_journal_entries j where j.company_id=c and j.id=payment and code in (j.debit_account,j.credit_account) for update;
 if not found then raise exception 'Cari ödeme fişi bulunamadı';end if;
 for p in select * from jsonb_to_recordset(parts) as x(invoice uuid,amount text,request uuid) order by invoice loop
 select * into strict inv from public.finance_invoices i where i.id=p.invoice and i.company_id=c and i.account_code=code;
 select j.amount into strict face from public.finance_journal_entries j where j.company_id=c and j.id=inv.journal_entry_id for update;
 if not exists(select from public.finance_invoice_allocations a where a.company_id=c and a.id=p.request) then
 select coalesce(sum(s.amount),0) into reserved from basbar_flow.promises s where s.company_id=c and s.invoice_id=p.invoice and
 not exists(select from basbar_flow.custody_events ce where ce.company_id=c and ce.promise=s.id and ce.status in ('returned','cancel'))
 and (s.payment is null or exists(select from public.finance_journal_entries r where r.company_id=c and r.reverses_entry_id=s.payment));
 select coalesce(sum(a.amount),0) into used from public.finance_effective_invoice_allocations a where a.company_id=c and a.invoice_id=p.invoice;
 if p.amount::numeric+used+reserved>face then raise exception 'Faturanın çeke veya senede bağlı kısmı kapatılamaz';end if;
 end if;
 perform public.allocate_finance_invoice_payment(c,p.invoice,payment,p.amount,p.request);
 end loop;
end$$;
revoke all on function public.cari_allocate(uuid,text,uuid,jsonb) from public,anon;
grant execute on function public.cari_allocate(uuid,text,uuid,jsonb) to authenticated;
create function public.cari_payment(c uuid,b jsonb,parts jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare posted jsonb;
begin
 if b->>'kind' not in ('collect','pay') or auth.uid() is null or public.can_access_finance_journal(c,true) is not true or public.can_access_project_cost(c,true) is not true then raise insufficient_privilege;end if;
 posted:=public.trade_desk(c,'move',b);
 if jsonb_array_length(parts)>0 then perform public.cari_allocate(c,b->>'party',(posted->>'id')::uuid,parts);end if;
 return posted;
end$$;
revoke all on function public.cari_payment(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.cari_payment(uuid,jsonb,jsonb) to authenticated;
