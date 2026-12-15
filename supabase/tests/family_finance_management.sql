-- Isolated, rollback-only family invitations, member permissions and audit test.
INSERT INTO auth.users(id,email) VALUES
('f1200000-0000-4000-8000-000000000001','manage-owner@synthetic.example'),
('f1200000-0000-4000-8000-000000000002','manage-editor@synthetic.example'),
('f1200000-0000-4000-8000-000000000003','manage-viewer@synthetic.example'),
('f1200000-0000-4000-8000-000000000004','manage-outsider@synthetic.example');
SET LOCAL ROLE authenticated;
DO $scenario$
DECLARE
 h uuid;
 p uuid;
 budget uuid;
 invitation uuid;
 denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000001',true);
 h:=public.create_family_household('Aile yönetimi testi');
 INSERT INTO public.family_people(household_id,display_name,relationship)
 VALUES(h,'Ortak aile üyesi','other') RETURNING id INTO p;
 INSERT INTO public.family_budgets(household_id,budget_month,category,currency,monthly_limit)
 VALUES(h,'2026-12-01','Market','TRY',15000.00) RETURNING id INTO budget;
 denied:=false;
 BEGIN
  INSERT INTO public.family_budgets(household_id,budget_month,category,currency,monthly_limit)
  VALUES(h,'2026-12-01','market','TRY',15000.00);
 EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Case-insensitive duplicate budget accepted'; END IF;
 UPDATE public.family_budgets SET monthly_limit=16000.00 WHERE id=budget;
 IF (SELECT count(*) FROM public.family_change_audit WHERE household_id=h)<3
 THEN RAISE EXCEPTION 'Insert/update audit events missing'; END IF;

 invitation:=public.invite_family_member(h,'f1200000-0000-4000-8000-000000000002','editor');
 IF invitation IS NULL THEN RAISE EXCEPTION 'Editor invite missing'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.invite_family_member(h,'f1200000-0000-4000-8000-000000000002','editor');
 EXCEPTION WHEN unique_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Duplicate invitation accepted'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000002',true);
 IF public.family_can_access(h,false) THEN RAISE EXCEPTION 'Unaccepted invite granted access'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.family_invitations WHERE id=invitation)
 THEN RAISE EXCEPTION 'Invitee cannot read own invitation'; END IF;
 PERFORM public.respond_family_invitation(invitation,true);
 IF NOT public.family_can_access(h,true) THEN RAISE EXCEPTION 'Editor access missing'; END IF;
 UPDATE public.family_people SET display_name='Düzenlenmiş aile üyesi' WHERE id=p;
 IF NOT EXISTS(SELECT 1 FROM public.family_people WHERE id=p AND display_name='Düzenlenmiş aile üyesi')
 THEN RAISE EXCEPTION 'Editor failed to update allowed field'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.revoke_family_member(h,'f1200000-0000-4000-8000-000000000001');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Editor revoked owner access'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000003',true);
 denied:=false;
 BEGIN PERFORM public.invite_family_member(h,'f1200000-0000-4000-8000-000000000004','viewer');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Non-owner sent invitation'; END IF;
 IF EXISTS(SELECT 1 FROM public.family_change_audit WHERE household_id=h)
 THEN RAISE EXCEPTION 'Outsider saw private audit'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000001',true);
 invitation:=public.invite_family_member(h,'f1200000-0000-4000-8000-000000000003','viewer');
 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000003',true);
 PERFORM public.respond_family_invitation(invitation,true);
 IF NOT public.family_can_access(h,false) OR public.family_can_access(h,true)
 THEN RAISE EXCEPTION 'Viewer permissions incorrect'; END IF;
 denied:=false;
 BEGIN INSERT INTO public.family_people(household_id,display_name,relationship)
 VALUES(h,'Yetkisiz kişi','other');
 EXCEPTION WHEN insufficient_privilege OR check_violation THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Viewer inserted person'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000001',true);
 IF NOT public.revoke_family_member(h,'f1200000-0000-4000-8000-000000000002')
 THEN RAISE EXCEPTION 'Editor revocation failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000002',true);
 IF public.family_can_access(h,false) THEN RAISE EXCEPTION 'Revoked editor retains access'; END IF;

 PERFORM set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000004',true);
 IF EXISTS(SELECT 1 FROM public.family_budgets WHERE household_id=h)
 THEN RAISE EXCEPTION 'Uninvited user read budget'; END IF;
 denied:=false;
 BEGIN PERFORM public.respond_family_invitation(invitation,true);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
 IF NOT denied THEN RAISE EXCEPTION 'Other user accepted invite'; END IF;
 IF has_function_privilege('anon','public.invite_family_member(uuid,uuid,text)','EXECUTE')
 OR has_function_privilege('anon','public.respond_family_invitation(uuid,boolean)','EXECUTE')
 OR has_function_privilege('anon','public.revoke_family_member(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Anonymous family access function exposed'; END IF;
END $scenario$;
