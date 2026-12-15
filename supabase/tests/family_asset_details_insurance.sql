-- Rollback-only synthetic test of structured assets, insurance category, RLS and owner isolation.
INSERT INTO auth.users(id,email) VALUES
 ('f1700000-0000-4000-8000-000000000001','family-asset-owner@synthetic.example'),
 ('f1700000-0000-4000-8000-000000000002','family-asset-other@synthetic.example');
SET LOCAL ROLE authenticated;
DO $t$
DECLARE h uuid;car uuid;home uuid;policy uuid;denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1700000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Detailed asset test');
 denied:=false;
 BEGIN
  INSERT INTO public.family_assets(household_id,category,label,currency)
  VALUES(h,'vehicle','Unstructured car','TRY');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unstructured new vehicle accepted'; END IF;
 denied:=false;
 BEGIN
  INSERT INTO public.family_assets(household_id,category,label,currency,
   structured_at,vehicle_brand,vehicle_year)
  VALUES(h,'vehicle','No model','TRY',now(),'BMW',2022);
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Vehicle without model accepted'; END IF;
 INSERT INTO public.family_assets(household_id,category,label,currency,
  structured_at,vehicle_brand,vehicle_model,vehicle_year,location_or_plate)
 VALUES(h,'vehicle','Registered car','TRY',now(),'BMW','X5',2022,'34 XXX 999')
 RETURNING id INTO car;
 denied:=false;
 BEGIN
  INSERT INTO public.family_assets(household_id,category,label,currency,structured_at,
   property_province,property_district,property_neighborhood,property_block,property_parcel,
   property_kind,property_unit)
  VALUES(h,'property','Flat missing type','TRY',now(),
   'İstanbul','Pendik','Sülüntepe','123','2','apartment','9');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Apartment without 1+1 / 2+1 type accepted'; END IF;
 INSERT INTO public.family_assets(household_id,category,label,currency,structured_at,
  property_province,property_district,property_neighborhood,property_block,property_parcel,
  property_kind,property_unit,apartment_type)
 VALUES(h,'property','Test apartment','TRY',now(),
  'İstanbul','Pendik','Sülüntepe','123','2','apartment','9','3+1')
 RETURNING id INTO home;
 denied:=false;
 BEGIN
  INSERT INTO public.family_asset_policies(household_id,asset_id,policy_kind,
   insurer_name,policy_number,start_date,end_date)
  VALUES(h,car,'dask','Sample insurer','D-001','2026-01-01','2027-01-01');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'DASK accepted on vehicle'; END IF;
 INSERT INTO public.family_asset_policies(household_id,asset_id,policy_kind,
  insurer_name,policy_number,start_date,end_date)
 VALUES(h,car,'traffic','Sample insurer','T-001','2026-01-01','2027-01-01')
 RETURNING id INTO policy;
 INSERT INTO public.family_asset_policies(household_id,asset_id,policy_kind,
  insurer_name,policy_number,start_date,end_date)
 VALUES(h,home,'dask','Sample insurer','D-002','2026-01-01','2027-01-01');
 IF (SELECT count(*) FROM public.family_change_audit
 WHERE household_id=h AND record_table='family_asset_policies')<>2
 THEN RAISE EXCEPTION 'Insurance audit not recorded'; END IF;
 denied:=false;
 BEGIN
  INSERT INTO public.family_assets(household_id,category,label,currency,structured_at,
   property_province,property_district,property_neighborhood,property_block,
   property_parcel,property_kind,erp_property_id)
  VALUES(h,'property','Unapproved company link','TRY',now(),
    'İstanbul','Pendik','Sülüntepe','123','2','land',
    'f1700000-0000-4000-8000-000000000099');
 EXCEPTION WHEN insufficient_privilege OR foreign_key_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unapproved company property link accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1700000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.family_asset_policies WHERE household_id=h)
 OR EXISTS(SELECT 1 FROM public.family_assets WHERE household_id=h)
 THEN RAISE EXCEPTION 'Other household can view assets or policy'; END IF;
 denied:=false;
 BEGIN
  INSERT INTO public.family_asset_policies(household_id,asset_id,policy_kind,
   insurer_name,policy_number,start_date,end_date)
  VALUES(h,car,'casco','Unauthorized insurer','C-001','2026-01-01','2027-01-01');
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Other household changed vehicle policy'; END IF;
 denied:=false;
 BEGIN
  PERFORM public.create_family_lease_draft(h,home,
   'f1700000-0000-4000-8000-000000000099',35000,'TRY','2026-12-01',5);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Unauthorized lease draft accepted'; END IF;
 IF has_function_privilege('anon',
   'public.create_family_lease_draft(uuid,uuid,uuid,numeric,text,date,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous lease draft permission'; END IF;
END $t$;
