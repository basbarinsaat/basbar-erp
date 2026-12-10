-- Run only in the isolated basbar-erp-test Supabase project.
-- All test data and side effects are rolled back.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('f1000000-0000-4000-8000-000000000001','project-fixture-one@example.test'),
 ('f1000000-0000-4000-8000-000000000002','project-fixture-two@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('f2000000-0000-4000-8000-000000000001','PROJECT-FIX-A','Proje test şirketi A'),
 ('f2000000-0000-4000-8000-000000000002','PROJECT-FIX-B','Proje test şirketi B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('f2000000-0000-4000-8000-000000000001','f1000000-0000-4000-8000-000000000001','owner'),
 ('f2000000-0000-4000-8000-000000000002','f1000000-0000-4000-8000-000000000002','owner');
SET LOCAL ROLE authenticated;
DO $checks$
DECLARE
 ca uuid := 'f2000000-0000-4000-8000-000000000001';
 today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
 p uuid; d uuid; b uuid; q uuid; c uuid;
 denied boolean := false;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
 p:=public.create_construction_project(ca,'TEST','Proje rapor test');
 IF public.create_construction_project(ca,'TEST','Proje rapor test') IS DISTINCT FROM p THEN
   RAISE EXCEPTION 'Proje tekrarı yeni kayıt yarattı';
 END IF;
 d:=public.post_project_cost_document(ca,p,'invoice',today,'TRY','1000000.00','F-001','Taşeron maliyeti');
 b:=public.post_project_cost_payment(ca,p,d,'bank',today,NULL,'TRY','400000.00','B-001');
 q:=public.post_project_cost_payment(ca,p,d,'cheque',today,today+60,'TRY','600000.00','Q-001');
 IF (SELECT sum(amount) FROM public.project_cost_documents WHERE project_id=p)!=1000000.00 THEN
   RAISE EXCEPTION 'Kesinleşmiş maliyet yanlış';
 END IF;
 IF (SELECT sum(amount) FROM public.project_cost_payments
    WHERE project_id=p AND (kind!='cheque' OR cleared_date IS NOT NULL))!=400000.00 THEN
   RAISE EXCEPTION 'Fiili nakit yanlış';
 END IF;
 BEGIN
   PERFORM public.post_project_cost_payment(ca,p,d,'bank',today,NULL,'TRY','0.01','B-EXTRA');
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Maliyet üstü ödeme kabul edildi'; END IF;
 -- Unverified cheque closure is denied from the very FIRST project migration.
 IF has_function_privilege('authenticated',
     'public.clear_project_cost_cheque(uuid,uuid,date,text)', 'EXECUTE')
    OR has_function_privilege('anon',
     'public.clear_project_cost_cheque(uuid,uuid,date,text)', 'EXECUTE')
 THEN
   RAISE EXCEPTION 'Manual bank text reference can clear a cheque';
 END IF;
 BEGIN
   PERFORM public.clear_project_cost_cheque(ca,q,today,'BANK-REF-2026');
   RAISE EXCEPTION 'Teyitsiz çek kapatma kabul edildi';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 IF NOT EXISTS (SELECT 1 FROM public.project_cost_payments
    WHERE id=q AND project_id=p AND kind='cheque' AND cleared_date IS NULL AND amount=600000.00)
    OR (SELECT sum(amount) FROM public.project_cost_payments
    WHERE project_id=p AND (kind!='cheque' OR cleared_date IS NOT NULL)) IS DISTINCT FROM 400000.00 THEN
   RAISE EXCEPTION 'Reddedilen çek kapatma, açık çeki veya fiili nakdi değiştirdi';
 END IF;
 c:=public.post_project_cost_document(ca,p,'cash_expense',today,'TRY','50000.00','KAS-001','Belgelendirilmiş kasa gideri');
 IF (SELECT count(*) FROM public.project_cost_payments
    WHERE document_id=c AND kind='cash' AND amount=50000)!=1 THEN
   RAISE EXCEPTION 'Kasa gideri iki kez sayıldı';
 END IF;
 PERFORM public.post_project_cost_payment(ca,p,NULL,'bank',today,NULL,'TRY','100000.00','ADV-001');
 IF (SELECT sum(amount) FROM public.project_cost_documents WHERE project_id=p)!=1050000.00 THEN
   RAISE EXCEPTION 'Avans maliyete yazıldı';
 END IF;
 PERFORM set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.construction_projects WHERE id=p)
    OR EXISTS(SELECT 1 FROM public.project_cost_documents WHERE project_id=p)
    OR EXISTS(SELECT 1 FROM public.project_cost_payments WHERE project_id=p) THEN
   RAISE EXCEPTION 'Başka şirkete ait kayıt sızdı';
 END IF;
 denied:=false;
 BEGIN
   PERFORM public.post_project_cost_payment(ca,p,d,'bank',today,NULL,'TRY','10.00','ATTACK');
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Şirket izolasyonu yazmada atlandı'; END IF;
END
$checks$;
ROLLBACK;
