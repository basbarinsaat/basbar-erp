-- Execute the family migration and this test together inside BEGIN/ROLLBACK.
-- Uses fabricated users and household data only; never interacts with companies.
INSERT INTO auth.users(id,email) VALUES
('f1100000-0000-4000-8000-000000000001','family-owner-a@synthetic.example'),
('f1100000-0000-4000-8000-000000000002','family-owner-b@synthetic.example'),
('f1100000-0000-4000-8000-000000000003','family-viewer@synthetic.example');

SET LOCAL ROLE authenticated;

DO $test$
DECLARE
 ha uuid;
 hb uuid;
 person_id uuid;
 account_id uuid;
 property_id uuid;
 bill_id uuid;
 viewer uuid:='f1100000-0000-4000-8000-000000000003';
 denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000001',true);
 ha:=public.create_family_household('Test aile A');
 IF NOT public.family_can_access(ha,true) THEN RAISE EXCEPTION 'Owner access missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.family_households WHERE id=ha)
 THEN RAISE EXCEPTION 'Household invisible to owner'; END IF;

 INSERT INTO public.family_people(household_id,display_name,relationship)
 VALUES (ha,'Aile bireyi','self') RETURNING id INTO person_id;
 INSERT INTO public.family_accounts(
 household_id,owner_person_id,kind,label,currency,opening_balance,statement_day,due_day
 ) VALUES (ha,person_id,'credit_card','Test kartı','TRY',1000.00,5,15)
 RETURNING id INTO account_id;
 INSERT INTO public.family_assets(
 household_id,owner_person_id,category,label,currency,estimated_value
 ) VALUES(ha,person_id,'property','Test evi','TRY',5000000.00)
 RETURNING id INTO property_id;
 INSERT INTO public.family_obligations(
 household_id,payer_person_id,asset_id,account_id,category,label,currency,
 expected_amount,frequency,next_due_date
 ) VALUES(ha,person_id,property_id,account_id,'electricity','Elektrik','TRY',
 450.00,'monthly',CURRENT_DATE+3)
 RETURNING id INTO bill_id;
 INSERT INTO public.family_transactions(
 household_id,person_id,account_id,obligation_id,asset_id,occurred_on,
 kind,category,description,currency,amount,recorded_by
 ) VALUES(
 ha,person_id,account_id,bill_id,property_id,CURRENT_DATE,'expense',
 'Elektrik','Test gideri','TRY',450.00,auth.uid());
 IF (SELECT count(*) FROM public.family_transactions WHERE household_id=ha)<>1
 THEN RAISE EXCEPTION 'Family ledger write missing'; END IF;

 denied:=false;
 BEGIN
   INSERT INTO public.family_transactions(
     household_id,person_id,account_id,occurred_on,kind,category,currency,amount,recorded_by
   ) VALUES(ha,person_id,account_id,CURRENT_DATE,'expense','Market','USD',25.00,auth.uid());
 EXCEPTION WHEN check_violation OR foreign_key_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Transaction currency mismatches card currency'; END IF;
 denied:=false;
 BEGIN
   INSERT INTO public.family_obligations(
     household_id,account_id,category,label,currency,frequency,next_due_date
   ) VALUES (ha,account_id,'insurance','Yabancı para yükümlülüğü','USD','yearly',CURRENT_DATE);
 EXCEPTION WHEN foreign_key_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Obligation currency mismatches card currency'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000002',true);
 hb:=public.create_family_household('Test aile B');
 IF EXISTS(SELECT 1 FROM public.family_people WHERE household_id=ha)
 OR EXISTS(SELECT 1 FROM public.family_accounts WHERE household_id=ha)
 OR EXISTS(SELECT 1 FROM public.family_transactions WHERE household_id=ha)
 THEN RAISE EXCEPTION 'Family B sees family A financial records'; END IF;
 denied:=false;
 BEGIN
  INSERT INTO public.family_accounts(household_id,kind,label,currency)
  VALUES(ha,'bank','Yabancı hesap','TRY');
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross-family write succeeded'; END IF;
 denied:=false;
 BEGIN
  INSERT INTO public.family_obligations(household_id,asset_id,category,label,currency,frequency,next_due_date)
  VALUES(hb,property_id,'dues','Başka aile mülkü','TRY','monthly',CURRENT_DATE);
 EXCEPTION WHEN foreign_key_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Cross-family asset association succeeded'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000003',true);
 IF EXISTS(SELECT 1 FROM public.family_households WHERE id IN(ha,hb))
 THEN RAISE EXCEPTION 'Guest sees households'; END IF;
 IF public.family_can_access(ha,false) OR public.family_can_access(hb,true)
 THEN RAISE EXCEPTION 'Guest gained household access'; END IF;
 denied:=false;
 BEGIN PERFORM public.create_family_household(''); EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Empty household name accepted'; END IF;
 IF has_function_privilege('anon','public.create_family_household(text)','EXECUTE')
 OR has_function_privilege('anon','public.family_can_access(uuid,boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous household RPC privilege'; END IF;
END
$test$;
