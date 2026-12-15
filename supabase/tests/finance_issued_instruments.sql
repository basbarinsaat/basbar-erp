-- Run with the finance-instruments migration inside BEGIN/ROLLBACK in test Supabase.
INSERT INTO auth.users(id,email) VALUES
 ('91000000-0000-4000-8000-000000000001','instrument-owner-a@example.test'),
 ('91000000-0000-4000-8000-000000000002','instrument-viewer-a@example.test'),
 ('91000000-0000-4000-8000-000000000003','instrument-owner-b@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('92000000-0000-4000-8000-000000000001','INS-A','Finance Instruments A'),
 ('92000000-0000-4000-8000-000000000002','INS-B','Finance Instruments B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000001','owner'),
 ('92000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000002','viewer'),
 ('92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000003','owner');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
 ca uuid:='92000000-0000-4000-8000-000000000001';
 cb uuid:='92000000-0000-4000-8000-000000000002';
 instrument uuid;
 result_id uuid;
 current_day date:=(now() AT TIME ZONE 'Europe/Istanbul')::date;
 denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
 instrument:=public.register_finance_instrument(
   ca,'cheque','issued','INS-000001','Müşteri A','Örnek Banka',
   current_day,current_day+30,'TRY',125000.50,'Tahsil edilmemiş çek');
 IF instrument IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.finance_issued_instruments
    WHERE company_id=ca AND id=instrument AND status='open'
 ) THEN RAISE EXCEPTION 'Received cheque not recorded'; END IF;
 result_id:=public.register_finance_instrument(
    ca,'promissory_note','issued','SEN-000001','Tedarikçi A',null,
    current_day,current_day+60,'USD',5500.25,'Henüz ödenmemiş senet');
 IF result_id IS NULL THEN RAISE EXCEPTION 'Promissory note missing'; END IF;
 IF (SELECT count(*) FROM public.finance_journal_entries WHERE company_id=ca)<>0
 THEN RAISE EXCEPTION 'Registry must not post journal entries'; END IF;
 IF (SELECT count(*) FROM public.project_cost_payments WHERE company_id=ca)<>0
 THEN RAISE EXCEPTION 'Registry must not create project payments'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.register_finance_instrument(
     ca,'cheque','issued','INS-000001','Müşteri A','Örnek Banka',
     current_day,current_day+30,'TRY',125000.50,'Mükerrer');
 EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Duplicate cheque reference accepted'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.register_finance_instrument(
     ca,'cheque','issued','INS-000003','Müşteri A',null,
     current_day,current_day-1,'TRY',100,'Yanlış vade');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Invalid maturity accepted'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.register_finance_instrument(
     ca,'cheque','issued','INS-000005','Müşteri A',null,
     current_day,current_day+10,'TRY',100.001,'Küsurat kontrolü');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Fractional precision was silently rounded'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.register_finance_instrument(
     ca,'cheque','received','INS-000006','Müşteri A',null,
     current_day,current_day+10,'TRY',100.00,'Alınan çek farklı deftere girilmeli');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Incoming cheque was accepted in outgoing registry'; END IF;
 IF EXISTS(SELECT 1 FROM public.finance_received_instruments WHERE company_id=ca)
 THEN RAISE EXCEPTION 'Issued registry created received custody entry'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.cancel_finance_instrument(ca,instrument,'kısa');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Short cancel reason accepted'; END IF;
 result_id:=public.cancel_finance_instrument(ca,instrument,'Asıl çek iptal edilmiştir.');
 IF result_id IS DISTINCT FROM instrument OR
    (SELECT status FROM public.finance_issued_instruments WHERE id=instrument)<>'cancelled'
 THEN RAISE EXCEPTION 'Cancellation not persisted'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.cancel_finance_instrument(ca,instrument,'İkinci kez iptal');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Double cancellation accepted'; END IF;
 IF (SELECT count(*) FROM public.audit_logs
   WHERE company_id=ca AND action IN ('finance_instrument_registered','finance_instrument_cancelled'))<>3
 THEN RAISE EXCEPTION 'Expected 3 audit records'; END IF;

 PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.finance_issued_instruments WHERE company_id=ca)
 THEN RAISE EXCEPTION 'Viewer saw bank finance instruments'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.register_finance_instrument(
     ca,'cheque','issued','INS-000004','Müşteri A',null,
     current_day,current_day+10,'TRY',100,'Yetkisiz');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Viewer created instrument'; END IF;

 PERFORM set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000003',true);
 IF EXISTS(SELECT 1 FROM public.finance_issued_instruments WHERE company_id=ca)
 THEN RAISE EXCEPTION 'Company B read company A instruments'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.cancel_finance_instrument(ca,result_id,'Başka şirket iptali');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross-company cancellation allowed'; END IF;

 IF has_function_privilege('anon','public.register_finance_instrument(uuid,text,text,text,text,text,date,date,text,numeric,text)','EXECUTE')
 OR has_function_privilege('anon','public.cancel_finance_instrument(uuid,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous write access exists'; END IF;
END
$test$;
