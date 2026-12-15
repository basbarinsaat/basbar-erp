-- Run after family migrations and settlements migration, inside BEGIN/ROLLBACK.
INSERT INTO auth.users(id,email) VALUES
('f1400000-0000-4000-8000-000000000001','bill-owner@synthetic.example'),
('f1400000-0000-4000-8000-000000000002','bill-outsider@synthetic.example');
SET LOCAL ROLE authenticated;
DO $test$
DECLARE
 h uuid;bill uuid;account uuid;tx uuid;other_tx uuid;settlement uuid; denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Sentetik fatura ailesi');
 INSERT INTO public.family_accounts(household_id,kind,label,currency)
 VALUES(h,'bank','Aile test hesabı','TRY') RETURNING id INTO account;
 INSERT INTO public.family_obligations(household_id,account_id,category,label,currency,
 expected_amount,frequency,next_due_date)
 VALUES(h,account,'electricity','Elektrik','TRY',700,'monthly','2026-12-10')
 RETURNING id INTO bill;
 INSERT INTO public.family_transactions(household_id,account_id,obligation_id,occurred_on,
 kind,category,amount,currency,recorded_by)
 VALUES(h,account,bill,'2026-12-12','expense','Elektrik',700,'TRY',auth.uid())
 RETURNING id INTO tx;
 INSERT INTO public.family_transactions(household_id,account_id,occurred_on,
 kind,category,amount,currency,recorded_by)
 VALUES(h,account,'2026-12-12','expense','Market',700,'TRY',auth.uid())
 RETURNING id INTO other_tx;
 denied:=false;
 BEGIN
   PERFORM public.register_family_bill_settlement(h,bill,'2026-12-10',other_tx);
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unrelated expense paid bill'; END IF;
 denied:=false;
 BEGIN PERFORM public.register_family_bill_settlement(h,bill,'2026-12-11',tx);
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Invalid recurring bill date accepted'; END IF;
 settlement:=public.register_family_bill_settlement(h,bill,'2026-12-10',tx);
 IF NOT EXISTS(SELECT 1 FROM public.family_bill_settlements WHERE id=settlement
  AND registered_by=auth.uid()) THEN RAISE EXCEPTION 'Settlement missing'; END IF;
 denied:=false;
 BEGIN PERFORM public.register_family_bill_settlement(h,bill,'2026-12-10',tx);
 EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Duplicate settlement accepted'; END IF;
 IF (SELECT count(*) FROM public.family_change_audit WHERE record_table='family_bill_settlements'
 AND household_id=h)<>1 THEN RAISE EXCEPTION 'Settlement audit missing'; END IF;
 PERFORM public.reverse_family_transaction(h,tx,'Hatalı elektrik gideri düzeltildi.');
 IF NOT EXISTS(SELECT 1 FROM public.family_bill_settlements
 WHERE id=settlement AND voided_at IS NOT NULL)
 THEN RAISE EXCEPTION 'Reversed payment still marks bill as paid'; END IF;
 IF (SELECT count(*) FROM public.family_change_audit
 WHERE household_id=h AND record_table='family_bill_settlements')<>2
 THEN RAISE EXCEPTION 'Bill invalidation audit missing'; END IF;
 INSERT INTO public.family_reminder_preferences(household_id,user_id,days_before,enabled)
 VALUES(h,auth.uid(),14,true);
 IF (SELECT days_before FROM public.family_reminder_preferences WHERE household_id=h)<>14
 THEN RAISE EXCEPTION 'Reminder preference missing'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.family_bill_settlements WHERE household_id=h)
 OR EXISTS(SELECT 1 FROM public.family_reminder_preferences WHERE household_id=h)
 THEN RAISE EXCEPTION 'Outsider read private family bills'; END IF;
 denied:=false;
 BEGIN PERFORM public.register_family_bill_settlement(h,bill,'2026-12-10',tx);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Outsider settled bill'; END IF;
 IF has_function_privilege('anon','public.register_family_bill_settlement(uuid,uuid,date,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Anon can settle family bill'; END IF;
END $test$;
