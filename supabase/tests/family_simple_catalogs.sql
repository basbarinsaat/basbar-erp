-- Execute after migration in transaction on test only.
INSERT INTO auth.users(id,email) VALUES
 ('f1600000-0000-4000-8000-000000000001','simple-house-owner@synthetic.example'),
 ('f1600000-0000-4000-8000-000000000002','simple-house-outsider@synthetic.example');
SET LOCAL ROLE authenticated;
DO $t$
DECLARE h uuid; a uuid; s uuid; blocked boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1600000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Bağımsız kayıt testi');
 INSERT INTO public.family_assets(household_id,category,label,currency,
 owner_name,used_by_name,location_or_plate)
 VALUES(h,'vehicle','Aile aracı','TRY','Yusuf','Hilal','34 XX 0000')
 RETURNING id INTO a;
 IF NOT EXISTS(SELECT 1 FROM public.family_assets
  WHERE id=a AND owner_person_id IS NULL AND owner_name='Yusuf')
 THEN RAISE EXCEPTION 'Asset still requires family person'; END IF;
 INSERT INTO public.family_service_accounts(household_id,provider,service_type,account_name,
 contact_number,monthly_amount,payment_day,commitment_end_date)
 VALUES(h,'turkcell','mobile','Hilal','0532 000 00 00',750.00,12,'2027-08-15')
 RETURNING id INTO s;
 UPDATE public.family_service_accounts SET monthly_amount=780.00 WHERE id=s;
 IF NOT EXISTS(SELECT 1 FROM public.family_service_accounts WHERE id=s AND monthly_amount=780.00)
 THEN RAISE EXCEPTION 'Provider edit missing'; END IF;
 IF (SELECT count(*) FROM public.family_change_audit
   WHERE household_id=h AND record_table='family_service_accounts')<>2
 THEN RAISE EXCEPTION 'Provider audit missing'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1600000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.family_service_accounts WHERE household_id=h)
 THEN RAISE EXCEPTION 'Another household sees phone records'; END IF;
 blocked:=false;
 BEGIN INSERT INTO public.family_service_accounts(household_id,provider,account_name)
  VALUES(h,'turkcell','Foreign account');
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Other household inserted provider record'; END IF;
END $t$;
