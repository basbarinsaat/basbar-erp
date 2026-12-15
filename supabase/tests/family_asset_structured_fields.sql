INSERT INTO auth.users(id,email) VALUES
('f1700000-0000-4000-8000-000000000001','vehicle-property-owner@synthetic.example'),
('f1700000-0000-4000-8000-000000000002','vehicle-property-outsider@synthetic.example');
SET LOCAL ROLE authenticated;
DO $x$
DECLARE h uuid; v uuid; p uuid; denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1700000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Yapısal envanter testi');
 denied:=false;
 BEGIN INSERT INTO public.family_assets(household_id,label,category,currency)
 VALUES(h,'Eksik araç','vehicle','TRY');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Vehicle without make/model/year accepted'; END IF;
 INSERT INTO public.family_assets(household_id,label,category,currency,
 vehicle_brand,vehicle_model,vehicle_model_year)
 VALUES(h,'Test otomobili','vehicle','TRY','Toyota','Corolla',2021) RETURNING id INTO v;
 denied:=false;
 BEGIN INSERT INTO public.family_assets(household_id,label,category,currency,
 vehicle_brand,vehicle_model,vehicle_model_year)
 VALUES(h,'Yılsız otomobil','vehicle','TRY','Toyota','Corolla',NULL);
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Vehicle with empty year accepted'; END IF;
 denied:=false;
 BEGIN INSERT INTO public.family_assets(household_id,label,category,currency,
 province_name,district_name,neighborhood_name)
 VALUES(h,'Eksik taşınmaz','property','TRY','İstanbul','Pendik','Sülüntepe');
 EXCEPTION WHEN check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Property without block parcel unit accepted'; END IF;
 INSERT INTO public.family_assets(household_id,label,category,currency,
 province_name,district_name,neighborhood_name,cadastral_block,cadastral_parcel,independent_unit)
 VALUES(h,'Test dairesi','property','TRY','İstanbul','Pendik','Sülüntepe','10246','3','12')
 RETURNING id INTO p;
 IF NOT EXISTS(SELECT 1 FROM public.family_assets WHERE id=v AND vehicle_model_year=2021)
 OR NOT EXISTS(SELECT 1 FROM public.family_assets WHERE id=p AND cadastral_block='10246')
 THEN RAISE EXCEPTION 'Structured asset storage failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1700000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.family_assets WHERE id IN(v,p))
 THEN RAISE EXCEPTION 'Other family sees private asset'; END IF;
 denied:=false;
 BEGIN UPDATE public.family_assets SET vehicle_model='Camry' WHERE id=v;
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied AND EXISTS(SELECT 1 FROM public.family_assets WHERE id=v)
 THEN RAISE EXCEPTION 'Unauthorized edit visible'; END IF;
END $x$;
