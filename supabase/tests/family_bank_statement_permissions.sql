-- Run only on the TEST project under BEGIN ... ROLLBACK after all five migrations.
INSERT INTO auth.users(id,email) VALUES
 ('f1900000-0000-4000-8000-000000000001','test-card-owner@synthetic.example'),
 ('f1900000-0000-4000-8000-000000000002','test-card-outsider@synthetic.example');
SET LOCAL ROLE authenticated;
DO $scenario$
DECLARE h uuid;p uuid;a uuid;c uuid;r uuid;deny boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1900000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Test family bank accounts');
 INSERT INTO public.family_people(household_id,display_name,relationship)
 VALUES(h,'Test person','self') RETURNING id INTO p;
 a:=public.create_family_bank_card(
  h,p,'bank','Garanti hesabı','garanti','Garanti BBVA','Pendik',
  'TR330006100519786457841326',NULL,NULL,NULL,'TRY',0,NULL,NULL,NULL,1);
 c:=public.create_family_bank_card(
  h,p,'credit_card','Test kredi kartı','garanti','Garanti BBVA','',NULL,
  '1111','4111',a,'TRY',0,10000,10,20,1);
 IF NOT EXISTS(SELECT 1 FROM public.family_account_bank_details
  WHERE account_id=c AND card_first4='4111' AND card_last4='1111'
   AND parent_bank_account_id=a AND iban IS NULL)
 THEN RAISE EXCEPTION 'Card digits/parent bank not stored correctly'; END IF;
 deny:=false;
 BEGIN PERFORM public.create_family_bank_card(
  h,p,'credit_card','Incorrect bank card','enpara','Enpara','',NULL,
  '1111','4111',a,'TRY',0,10000,10,20,1);
 EXCEPTION WHEN invalid_parameter_value THEN deny:=true; END;
 IF NOT deny THEN RAISE EXCEPTION 'Cross-bank card link accepted'; END IF;
 INSERT INTO public.family_transactions(household_id,person_id,account_id,occurred_on,
  kind,category,description,amount,currency,external_ref,recorded_by)
 VALUES(h,p,c,'2026-11-12','expense','Market','Synthetic statement',500,'TRY',
  'FAM-CARD-TEST-001',auth.uid());
 r:=public.confirm_family_statement_import(
  h,c,'2026-11-01','2026-11-30',ARRAY['FAM-CARD-TEST-001'],1);
 IF r IS NULL OR NOT EXISTS(SELECT 1 FROM public.family_statement_submissions
  WHERE id=r AND imported_lines=1)
 THEN RAISE EXCEPTION 'Monthly statement coverage not recorded'; END IF;
 deny:=false;
 BEGIN PERFORM public.confirm_family_statement_import(
  h,c,'2026-11-01','2026-11-30',ARRAY['NONEXISTENT'],1);
 EXCEPTION WHEN invalid_parameter_value THEN deny:=true; END;
 IF NOT deny THEN RAISE EXCEPTION 'Unbacked bank statement marked uploaded'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1900000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.family_account_bank_details WHERE household_id=h)
 OR EXISTS(SELECT 1 FROM public.family_statement_submissions WHERE household_id=h)
 THEN RAISE EXCEPTION 'Outsider can view bank details'; END IF;
 deny:=false;
 BEGIN PERFORM public.create_family_bank_card(
  h,NULL,'bank','Foreign bank','garanti','Garanti BBVA','',
  'TR330006100519786457841326',NULL,NULL,NULL,'TRY',0,NULL,NULL,NULL,1);
 EXCEPTION WHEN insufficient_privilege THEN deny:=true; END;
 IF NOT deny THEN RAISE EXCEPTION 'Outsider created family bank account'; END IF;
 IF has_function_privilege('anon',
  'public.create_family_bank_card(uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer)',
  'EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous card registration allowed'; END IF;
END $scenario$;
