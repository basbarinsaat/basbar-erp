-- Execute family migrations plus this file in BEGIN/ROLLBACK, test project only.
INSERT INTO auth.users(id,email) VALUES
('f1300000-0000-4000-8000-000000000001','family-reverse-owner@synthetic.example'),
('f1300000-0000-4000-8000-000000000002','family-reverse-other@synthetic.example');
SET LOCAL ROLE authenticated;
DO $scenario$
DECLARE
 h uuid;
 account uuid;
 original uuid;
 reversed uuid;
 before_amount numeric;
 denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1300000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Ters kayıt aile testi');
 INSERT INTO public.family_accounts(household_id,kind,label,currency,opening_balance)
 VALUES(h,'credit_card','Kredi kartı','TRY',100.00) RETURNING id INTO account;
 INSERT INTO public.family_transactions(household_id,account_id,occurred_on,
 kind,category,amount,currency,recorded_by)
 VALUES(h,account,CURRENT_DATE,'expense','Market',250.50,'TRY',auth.uid())
 RETURNING id INTO original;
 SELECT amount INTO before_amount FROM public.family_transactions WHERE id=original;
 denied:=false;
 BEGIN
  INSERT INTO public.family_transactions(household_id,account_id,occurred_on,
   kind,category,amount,currency,recorded_by,reverses_transaction_id)
  VALUES(h,account,CURRENT_DATE,'expense','Market',250.50,'TRY',auth.uid(),original);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Direct reversal reference accepted'; END IF;
 reversed:=public.reverse_family_transaction(h,original,'Fazla girilen kart harcaması düzeltildi.');
 IF NOT EXISTS(SELECT 1 FROM public.family_transactions
   WHERE id=reversed AND reverses_transaction_id=original AND amount=250.50
    AND kind='expense' AND account_id=account AND currency='TRY')
 THEN RAISE EXCEPTION 'Exact reverse movement missing'; END IF;
 IF (SELECT amount FROM public.family_transactions WHERE id=original)<>before_amount
 THEN RAISE EXCEPTION 'Original transaction changed'; END IF;
 denied:=false;
 BEGIN PERFORM public.reverse_family_transaction(h,original,'Aynı kayıt tekrar düzeltilmesin.');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Second reversal accepted'; END IF;
 denied:=false;
 BEGIN PERFORM public.reverse_family_transaction(h,reversed,'Ters kayıt tekrar terslenmesin.');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Reversal of reversal accepted'; END IF;
 IF (SELECT count(*) FROM public.family_change_audit
  WHERE household_id=h AND record_table='family_transactions')<>2
 THEN RAISE EXCEPTION 'Reversal audit history missing'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1300000-0000-4000-8000-000000000002',true);
 denied:=false;
 BEGIN PERFORM public.reverse_family_transaction(h,original,'Başka aile işlemini değiştirme');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Foreign household reversed financial record'; END IF;
 IF EXISTS(SELECT 1 FROM public.family_transactions WHERE household_id=h)
 THEN RAISE EXCEPTION 'Other household can read financial entries'; END IF;
 IF has_function_privilege('anon','public.reverse_family_transaction(uuid,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous reversal privilege exists'; END IF;
END $scenario$;
