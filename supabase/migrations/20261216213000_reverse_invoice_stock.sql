create function basbar_trade.reverse_invoice_stock() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 invoice basbar_trade.records%rowtype;
 line record;
 movement public.company_stock_movements%rowtype;
begin
 select * into invoice from basbar_trade.records
 where company_id=new.company_id and id=new.reverses_entry_id
 and kind in ('purchase','sale','return_in','return_out');
 if not found then return new;end if;
 if jsonb_typeof(invoice.details->'lines') is distinct from 'array' then
  raise exception 'Fatura kalemleri doğrulanamadı';
 end if;
 for line in select value,ordinality from jsonb_array_elements(invoice.details->'lines') with ordinality order by value->>'id',ordinality loop
  select * into strict movement from public.company_stock_movements
  where company_id=new.company_id and item_id=(line.value->>'id')::uuid
    and reference='F-'||invoice.id||'-'||line.ordinality;
  if movement.quantity is distinct from (line.value->>'qty')::numeric
    or movement.kind<>(case when invoice.kind in ('purchase','return_in') then 'receipt' else 'issue' end) then
   raise exception 'Stok hareketi ile fatura kalemi uyuşmuyor';
  end if;
  perform public.post_company_stock_movement(new.company_id,movement.item_id,
   case when movement.kind='receipt' then 'issue' else 'receipt' end,
   movement.quantity::text,'F-TERS-'||new.id||'-'||line.ordinality,new.entry_date,'Fatura ters kaydı · '||invoice.ref);
 end loop;
 return new;
end $$;
revoke all on function basbar_trade.reverse_invoice_stock() from public,anon,authenticated;
create trigger trade_invoice_stock_reversal after insert on public.finance_journal_entries
for each row when (new.reverses_entry_id is not null) execute function basbar_trade.reverse_invoice_stock();
