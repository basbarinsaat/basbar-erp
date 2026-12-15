-- Run inside BEGIN...ROLLBACK on the isolated test project.
INSERT INTO auth.users(id,email) VALUES
 ('f1800000-0000-4000-8000-000000000001','vehicle-invoice-owner@synthetic.example'),
 ('f1800000-0000-4000-8000-000000000002','vehicle-invoice-outsider@synthetic.example');
INSERT INTO public.companies(id,code,name) VALUES
 ('f1800000-0000-4000-8000-000000000011','FVI-SYNTH','Synthetic vehicle invoice co');
INSERT INTO public.company_memberships(company_id,user_id,role)
 VALUES('f1800000-0000-4000-8000-000000000011',
 'f1800000-0000-4000-8000-000000000001','owner');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE company uuid:='f1800000-0000-4000-8000-000000000011';
 v uuid; x record; y record; n integer; denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1800000-0000-4000-8000-000000000001',true);
 INSERT INTO public.company_vehicles(company_id,plate,brand,model,model_year,
  license_holder,fuel_type)
 VALUES(company,'34 ABC 123','Togg','T10X',2025,'Synthetic owner','electric')
 RETURNING id INTO v;
 SELECT * INTO x FROM public.register_vehicle_invoice_line(
  company,'PARASUT-INV-001','1','2026-12-15','Trugo','ARAC_SARJ','Araç Şarj',
  'İşlem plaka: 34 ABC 123','',450.00,'TRY',32.5);
 IF x.result_status<>'matched' OR x.matched_vehicle_id IS DISTINCT FROM v THEN
  RAISE EXCEPTION 'Valid Trugo charge was not assigned to matching plate'; END IF;
 SELECT count(*) INTO n FROM public.company_vehicle_expenses
  WHERE vehicle_id=v AND source='invoice_import' AND expense_type='charging';
 IF n<>1 THEN RAISE EXCEPTION 'Expected one vehicle cost, received %',n; END IF;
 SELECT * INTO y FROM public.register_vehicle_invoice_line(
  company,'PARASUT-INV-001','1','2026-12-15','Trugo','ARAC_SARJ','Araç Şarj',
  'İşlem plaka: 34 ABC 123','',450.00,'TRY',32.5);
 IF y.line_id IS DISTINCT FROM x.line_id THEN RAISE EXCEPTION 'Reimport created duplicate'; END IF;
 SELECT count(*) INTO n FROM public.company_vehicle_expenses WHERE vehicle_id=v;
 IF n<>1 THEN RAISE EXCEPTION 'Repeated import doubled vehicle cost'; END IF;
 SELECT * INTO y FROM public.register_vehicle_invoice_line(
  company,'PARASUT-INV-002','1','2026-12-15','Trugo','ARAC_SARJ','Araç Şarj',
  'Plaka: 06 ABC 987','',125.00,'TRY',9.5);
 IF y.result_status<>'unmatched' OR y.matched_vehicle_id IS NOT NULL THEN
  RAISE EXCEPTION 'Unmatched plate was attributed to vehicle'; END IF;
 SELECT * INTO y FROM public.register_vehicle_invoice_line(
  company,'PARASUT-INV-003','1','2026-12-15','Trugo','ARAC_SARJ','Araç Şarj',
  'Plaka: 06 ABC 987','34 ABC 123',125.00,'TRY',9.5);
 IF y.result_status<>'ambiguous' THEN
  RAISE EXCEPTION 'Conflicting plate needs manual review'; END IF;
 SELECT * INTO y FROM public.register_vehicle_invoice_line(
  company,'PARASUT-INV-004','1','2026-12-15','Trugo','','Ofis kırtasiye',
  'Plaka: 34 ABC 123','34 ABC 123',225.00,'TRY',NULL);
 IF y.result_status<>'unclassified' THEN RAISE EXCEPTION 'Non vehicle item booked'; END IF;
 SELECT count(*) INTO n FROM public.company_vehicle_expenses WHERE vehicle_id=v;
 IF n<>1 THEN RAISE EXCEPTION 'Nonvehicle lines affected vehicle costs'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.register_vehicle_invoice_line(
   company,'PARASUT-INV-001','1','2026-12-15','Trugo','ARAC_SARJ','Araç Şarj',
   'Plaka: 34 ABC 123','',999.00,'TRY',32.5);
 EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Changed invoice amount silently overwritten'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1800000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.company_vehicle_invoice_lines WHERE company_id=company)
 OR EXISTS(SELECT 1 FROM public.company_vehicle_expenses WHERE company_id=company)
 THEN RAISE EXCEPTION 'Outsider read company invoice/expense'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.register_vehicle_invoice_line(
   company,'PARASUT-INV-005','1','2026-12-15','Trugo','ARAC_SARJ','Araç Şarj',
   'Plaka: 34 ABC 123','34 ABC 123',100.00,'TRY',10);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Outsider booked company expense'; END IF;
 IF has_function_privilege('anon',
  'public.register_vehicle_invoice_line(uuid,text,text,date,text,text,text,text,text,numeric,text,numeric)',
  'EXECUTE') THEN RAISE EXCEPTION 'Anonymous invoice import access'; END IF;
END $test$;
