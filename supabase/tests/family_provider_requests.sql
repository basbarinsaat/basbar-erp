INSERT INTO auth.users(id,email) VALUES
 ('f1500000-0000-4000-8000-000000000001','provider-a@synthetic.example'),
 ('f1500000-0000-4000-8000-000000000002','provider-b@synthetic.example');
SET LOCAL ROLE authenticated;
DO $t$
DECLARE house uuid; rejected boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1500000-0000-4000-8000-000000000001',true);
 house:=public.create_family_household('Test sağlayıcı ailesi');
 INSERT INTO public.family_provider_requests(household_id,requested_by,provider_code)
 VALUES(house,auth.uid(),'garanti');
 IF NOT EXISTS(SELECT 1 FROM public.family_provider_requests WHERE household_id=house
 AND provider_code='garanti' AND status='awaiting_licensed_integration')
 THEN RAISE EXCEPTION 'Request missing'; END IF;
 rejected:=false;
 BEGIN INSERT INTO public.family_provider_requests(household_id,requested_by,provider_code)
 VALUES(house,auth.uid(),'garanti'); EXCEPTION WHEN unique_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Duplicate request'; END IF;
 rejected:=false;
 BEGIN UPDATE public.family_provider_requests SET status='awaiting_licensed_integration'
 WHERE household_id=house; EXCEPTION WHEN insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Client can modify provider status'; END IF;
 rejected:=false;
 BEGIN INSERT INTO public.family_provider_requests(household_id,requested_by,provider_code,permission_scope)
 VALUES(house,auth.uid(),'enpara','payments');
 EXCEPTION WHEN check_violation OR insufficient_privilege THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Payment authorization accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1500000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.family_provider_requests WHERE household_id=house)
 THEN RAISE EXCEPTION 'Other user saw private integration request'; END IF;
 rejected:=false;
 BEGIN INSERT INTO public.family_provider_requests(household_id,requested_by,provider_code)
 VALUES(house,auth.uid(),'enpara'); EXCEPTION WHEN insufficient_privilege OR check_violation THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Other household wrote provider request'; END IF;
END $t$;
