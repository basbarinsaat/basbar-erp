-- Repeatable >100 finance invoice source validation.
-- Run on the isolated test Supabase project only, after both
-- 20261211082347 and 20261211082537 invoice upgrade migrations.
-- No synthetic accounting rows persist outside the transaction.
BEGIN;

INSERT INTO auth.users(id,email) VALUES
 ('f6500000-0000-4000-8000-000000000001','invoice-cap-owner-v3@example.test'),
 ('f6500000-0000-4000-8000-000000000002','invoice-cap-other-v3@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('f6600000-0000-4000-8000-000000000001','INVCAP3-A','Invoice cap test company A'),
 ('f6600000-0000-4000-8000-000000000002','INVCAP3-B','Invoice cap test company B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('f6600000-0000-4000-8000-000000000001','f6500000-0000-4000-8000-000000000001','owner'),
 ('f6600000-0000-4000-8000-000000000002','f6500000-0000-4000-8000-000000000002','owner');
INSERT INTO public.finance_accounts(company_id,code,name,kind) VALUES
 ('f6600000-0000-4000-8000-000000000001','120.99','Test customer','asset'),
 ('f6600000-0000-4000-8000-000000000001','600.99','Test revenue','revenue');
INSERT INTO public.finance_counterparties(company_id,account_code,name) VALUES
 ('f6600000-0000-4000-8000-000000000001','120.99','Synthetic 101 invoice party');

INSERT INTO public.finance_journal_entries(
  id,company_id,entry_date,currency,debit_account,credit_account,
  amount,description,source_reference,recorded_by
)
SELECT gen_random_uuid(),'f6600000-0000-4000-8000-000000000001',
  (now() AT TIME ZONE 'Europe/Istanbul')::date,'TRY','120.99','600.99',
  (100.25+g)::numeric(18,2),'Synthetic invoice source',
  'CAP3-FAT-'||g::text,'f6500000-0000-4000-8000-000000000001'
FROM generate_series(1,101) g;

INSERT INTO public.finance_invoices(
  company_id,account_code,journal_entry_id,number,due_date,recorded_by
)
SELECT company_id,'120.99',id,'CAP3-FATURA-'||source_reference,
  entry_date + 30,'f6500000-0000-4000-8000-000000000001'
FROM public.finance_journal_entries
WHERE company_id='f6600000-0000-4000-8000-000000000001';

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
  ca uuid := 'f6600000-0000-4000-8000-000000000001';
  cb uuid := 'f6600000-0000-4000-8000-000000000002';
  response jsonb;
  blocked boolean:=false;
BEGIN
  PERFORM set_config('request.jwt.claim.sub',
    'f6500000-0000-4000-8000-000000000001',true);
  response:=public.get_finance_invoice_overview(ca,'TRY');
  IF (response->>'source_row_limit')::int<>20000 THEN
    RAISE EXCEPTION 'Client cannot negotiate the new 20000 RPC limit';
  END IF;
  IF jsonb_array_length(response->'invoices')<>101 THEN
    RAISE EXCEPTION '101 rows were truncated to %',
      jsonb_array_length(response->'invoices');
  END IF;
  IF EXISTS(
    SELECT 1 FROM jsonb_array_elements(response->'invoices') row
    WHERE row->>'remaining' IS NULL OR
      (row->>'remaining')::numeric<>(row->>'amount')::numeric OR
      row->>'status'<>'open'
  ) THEN
    RAISE EXCEPTION 'Invoice amounts/statuses were altered';
  END IF;
  IF jsonb_array_length(response->'invoice_sources')<>0 THEN
    RAISE EXCEPTION 'Already registered invoice legs shown as available';
  END IF;
  PERFORM set_config('request.jwt.claim.sub',
    'f6500000-0000-4000-8000-000000000002',true);
  BEGIN
    PERFORM public.get_finance_invoice_overview(ca,'TRY');
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Cross-company invoice read allowed'; END IF;
  IF jsonb_array_length(
    public.get_finance_invoice_overview(cb,'TRY')->'invoices')<>0 THEN
    RAISE EXCEPTION 'Other company invoice balance leaked';
  END IF;
END
$checks$;

RESET ROLE;
ROLLBACK;
SELECT '101 invoices, 20000 capacity marker, amounts and RLS PASS' AS result;
