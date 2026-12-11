-- Received cheque/note custody acceptance test.
-- Run ONLY on basbar-erp-test after migration 20261211190000.
-- Every synthetic company/user/financial row is rolled back.
BEGIN;

INSERT INTO auth.users(id,email) VALUES
  ('f7500000-0000-4000-8000-000000000001','custody-owner@example.test'),
  ('f7500000-0000-4000-8000-000000000002','custody-viewer@example.test'),
  ('f7500000-0000-4000-8000-000000000003','custody-other@example.test');
INSERT INTO public.companies(id,code,name) VALUES
  ('f7600000-0000-4000-8000-000000000001','CUSTODY-TEST-A','Alınan çek testi A'),
  ('f7600000-0000-4000-8000-000000000002','CUSTODY-TEST-B','Alınan çek testi B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
  ('f7600000-0000-4000-8000-000000000001','f7500000-0000-4000-8000-000000000001','owner'),
  ('f7600000-0000-4000-8000-000000000001','f7500000-0000-4000-8000-000000000002','viewer'),
  ('f7600000-0000-4000-8000-000000000002','f7500000-0000-4000-8000-000000000003','owner');

SET LOCAL ROLE authenticated;

DO $scenario$
DECLARE
  ca constant uuid := 'f7600000-0000-4000-8000-000000000001';
  cb constant uuid := 'f7600000-0000-4000-8000-000000000002';
  today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
  cheque uuid;
  note uuid;
  e uuid;
  blocked boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','f7500000-0000-4000-8000-000000000001',true);
  IF public.can_access_bank_statement(ca,true) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Owner must have company-scoped custody write access';
  END IF;

  cheque := public.register_received_instrument(
    ca,'received_cheque','CUSTODY-001','SYNTHETIC MAKER',
    today,today+30,'TRY',1500.25
  );
  note := public.register_received_instrument(
    ca,'received_note','CUSTODY-001','SYNTHETIC NOTE MAKER',
    today,today+60,'USD',400.10
  );
  IF cheque=note OR
    (SELECT count(*) FROM public.finance_received_instruments
      WHERE company_id=ca)<>2 THEN
    RAISE EXCEPTION 'Two distinct instruments of different kinds must exist';
  END IF;
  IF (SELECT count(*) FROM public.finance_received_instrument_events
      WHERE company_id=ca AND event_kind='registered')<>2 THEN
    RAISE EXCEPTION 'Atomic instrument registration event missing';
  END IF;

  e := public.note_received_instrument(
    ca,cheque,'custody_note','Physical cheque stored in test safe.'
  );
  IF (SELECT count(*) FROM public.finance_received_instrument_events
      WHERE id=e AND instrument_id=cheque AND company_id=ca)<>1 THEN
    RAISE EXCEPTION 'Appended custody event missing';
  END IF;
  PERFORM public.note_received_instrument(
    ca,note,'dispute_noted','Synthetic note dispute for regression test.'
  );

  blocked:=false;
  BEGIN
    PERFORM public.register_received_instrument(
      ca,'received_cheque','custody-001','DUPLICATE MAKER',
      today,today+30,'TRY',100
    );
  EXCEPTION WHEN unique_violation THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Case-insensitive duplicate allowed'; END IF;

  blocked:=false;
  BEGIN
    PERFORM public.note_received_instrument(
      ca,cheque,'settled','Never auto-accept payment.'
    );
  EXCEPTION WHEN invalid_parameter_value THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Unverified instrument settled'; END IF;

  blocked:=false;
  BEGIN
    UPDATE public.finance_received_instruments
      SET nominal_amount=9000.25 WHERE id=cheque;
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Direct financial update allowed'; END IF;

  PERFORM set_config('request.jwt.claim.sub','f7500000-0000-4000-8000-000000000002',true);
  IF public.can_access_bank_statement(ca,true) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Viewer unexpectedly gained bank write privilege';
  END IF;
  blocked:=false;
  BEGIN
    PERFORM public.register_received_instrument(
      ca,'received_note','VIEWER-REJECT','VIEWER',
      today,today+10,'TRY',10
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Viewer created instrument'; END IF;

  PERFORM set_config('request.jwt.claim.sub','f7500000-0000-4000-8000-000000000003',true);
  IF EXISTS(
    SELECT 1 FROM public.finance_received_instruments WHERE company_id=ca
  ) OR EXISTS(
    SELECT 1 FROM public.finance_received_instrument_events WHERE company_id=ca
  ) THEN RAISE EXCEPTION 'Cross-company custody RLS data leak'; END IF;
  blocked:=false;
  BEGIN
    PERFORM public.note_received_instrument(
      ca,cheque,'custody_note','Unauthorized other-company note.'
    );
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Other company wrote a custody event'; END IF;

  IF has_function_privilege('anon',
    'public.register_received_instrument(uuid,text,text,text,date,date,text,numeric)',
    'EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous registration privilege incorrectly enabled';
  END IF;
  IF has_table_privilege('authenticated',
    'public.finance_received_instruments','UPDATE') THEN
    RAISE EXCEPTION 'Direct UPDATE privilege incorrectly enabled';
  END IF;
  -- Finance invoice tables are intentionally not directly SELECT-granted
  -- to authenticated; use the company-authorized overview RPC instead.
  PERFORM set_config('request.jwt.claim.sub',
    'f7500000-0000-4000-8000-000000000001',true);
  IF jsonb_array_length(
    public.get_finance_invoice_overview(ca,'TRY')->'invoices'
  )<>0 THEN
    RAISE EXCEPTION 'Custody unexpectedly created a financial invoice';
  END IF;
END
$scenario$;

RESET ROLE;
ROLLBACK;
SELECT 'Received cheque/note custody company RLS, audit and cash-isolation PASS' AS result;
