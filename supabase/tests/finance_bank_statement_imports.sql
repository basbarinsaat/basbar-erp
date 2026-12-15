-- Isolated project only. Use inside one BEGIN + base project ledger migration
-- + bank-import migration + this fixture, followed by ROLLBACK.
INSERT INTO auth.users(id,email) VALUES
 ('e1000000-0000-4000-8000-000000000001','bankimport-owner-a@example.test'),
 ('e1000000-0000-4000-8000-000000000002','bankimport-viewer-a@example.test'),
 ('e1000000-0000-4000-8000-000000000003','bankimport-owner-b@example.test'),
 ('e1000000-0000-4000-8000-000000000004','bankimport-bnk-manager@example.test'),
 ('e1000000-0000-4000-8000-000000000005','bankimport-bnk-viewer@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('e2000000-0000-4000-8000-000000000001','BANKIMP-A','Banka import test A'),
 ('e2000000-0000-4000-8000-000000000002','BANKIMP-B','Banka import test B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('e2000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000001','owner'),
 ('e2000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000002','viewer'),
 ('e2000000-0000-4000-8000-000000000002','e1000000-0000-4000-8000-000000000003','owner'),
 ('e2000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000004','viewer'),
 ('e2000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000005','viewer');
INSERT INTO public.departments(id,company_id,code,name) VALUES
 ('e3000000-0000-4000-8000-000000000001','e2000000-0000-4000-8000-000000000001','BNK','Banka departmanı');
INSERT INTO public.department_memberships(company_id,department_id,user_id,role) VALUES
 ('e2000000-0000-4000-8000-000000000001','e3000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000004','manager'),
 ('e2000000-0000-4000-8000-000000000001','e3000000-0000-4000-8000-000000000001','e1000000-0000-4000-8000-000000000005','viewer');

SET LOCAL ROLE authenticated;
DO $test$
DECLARE
 ca uuid := 'e2000000-0000-4000-8000-000000000001';
 cb uuid := 'e2000000-0000-4000-8000-000000000002';
 today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
 base_rows jsonb;
 changed_rows jsonb;
 response jsonb;
 original_id uuid;
 denied boolean;
BEGIN
 PERFORM set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
 PERFORM public.save_finance_account(ca,'102','Banka A','asset',true);
 PERFORM public.save_finance_account(ca,'103','Diğer banka A','asset',true);
 PERFORM public.set_finance_cash_account(ca,'102','bank');
 PERFORM public.set_finance_cash_account(ca,'103','bank');
 base_rows := jsonb_build_array(
   jsonb_build_object('transaction_id','BANK-000001','date',today::text,
     'signed_amount','-600000.00','description','Çek banka ödemesi'),
   jsonb_build_object('transaction_id','BANK-000002','date',today::text,
     'signed_amount','100000.00','description','Gelen transfer')
 );

 response := public.import_finance_bank_statement(
   ca,'102','TRY','sentetik.csv',repeat('a',64),base_rows);
 original_id := (response->>'import_id')::uuid;
 IF (response->>'inserted')::int<>2 OR (response->>'reused')::int<>0
   OR (response->>'already_imported')::boolean
 THEN RAISE EXCEPTION 'İlk yüklemenin satır sayısı yanlış'; END IF;
 IF (SELECT count(*) FROM public.finance_bank_statement_rows WHERE company_id=ca)<>2
 THEN RAISE EXCEPTION 'Banka satırları kaydedilmedi'; END IF;
 IF (SELECT count(*) FROM public.finance_journal_entries WHERE company_id=ca)<>0
 THEN RAISE EXCEPTION 'Ekstre yükleme yanlışlıkla muhasebe fişi oluşturdu'; END IF;
 IF (SELECT count(*) FROM public.project_cost_payments WHERE company_id=ca)<>0
 THEN RAISE EXCEPTION 'Ekstre yükleme yanlışlıkla proje ödemesi oluşturdu'; END IF;

 response := public.import_finance_bank_statement(
   ca,'102','TRY','sentetik.csv',repeat('a',64),base_rows);
 IF (response->>'import_id')::uuid IS DISTINCT FROM original_id
   OR (response->>'inserted')::int<>0
   OR (response->>'already_imported')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Aynı dosya tekrarında idempotent değil'; END IF;

 response := public.import_finance_bank_statement(
   ca,'102','TRY','ikinci_kopya.csv',repeat('b',64),base_rows);
 IF (response->>'inserted')::int<>0 OR (response->>'reused')::int<>2
 THEN RAISE EXCEPTION 'Yeni dosyada aynı işlem iki kez kaydedildi'; END IF;
 IF (SELECT count(*) FROM public.finance_bank_statement_rows WHERE company_id=ca)<>2
 THEN RAISE EXCEPTION 'Mükerrer banka hareketi oluştu'; END IF;
 IF (SELECT count(*) FROM public.finance_bank_statement_rows
     WHERE company_id=ca AND signed_amount<0)<>1
 THEN RAISE EXCEPTION 'Giriş yönlü para çek ödemesiyle karıştı'; END IF;

 changed_rows := jsonb_build_array(
   jsonb_build_object('transaction_id','BANK-000001','date',today::text,
     'signed_amount','-500000.00','description','Çek banka ödemesi')
 );
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','tahrif.csv',repeat('c',64),changed_rows);
 EXCEPTION WHEN unique_violation THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Aynı bank ID ile farklı tutar kabul edildi'; END IF;

 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','farkli.csv',repeat('a',64),changed_rows);
 EXCEPTION WHEN unique_violation THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Aynı SHA farklı içerik kabul edildi'; END IF;

 response := public.import_finance_bank_statement(
   ca,'103','TRY','baska_hesap.csv',repeat('a',64),base_rows);
 IF (response->>'inserted')::int<>2
 THEN RAISE EXCEPTION 'Farklı banka hesabı için yanlış dedup'; END IF;

 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'104','TRY','tanimsiz.csv',repeat('d',64),base_rows);
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Tanımsız banka hesabı kabul edildi'; END IF;

 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','bos.csv',repeat('e',64),'[]'::jsonb);
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Boş ekstre kabul edildi'; END IF;

 -- The very same transaction repeated twice inside a single file is rejected.
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','tekrar_satir.csv',repeat('0',64),
     jsonb_build_array(
       jsonb_build_object('transaction_id','BANK-000099','date',today::text,
         'signed_amount','-10.00','description','Deneme'),
       jsonb_build_object('transaction_id','BANK-000099','date',today::text,
         'signed_amount','-10.00','description','Deneme')
     ));
 EXCEPTION WHEN unique_violation THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Tek dosyada mükerrer banka hareketi kabul edildi'; END IF;

 -- Additional regression: invalid payloads must be rejected atomically.
 -- A rejected file must not create an import header, bank row or audit event.
 PERFORM set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','invalid_amount.csv',repeat('1',64),
     jsonb_build_array(jsonb_build_object(
       'transaction_id','BANK-INVALID-1','date',today::text,
       'signed_amount','0.00','description','Sıfır tutar')));
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Sıfır tutar kabul edildi'; END IF;

 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','GBP','invalid_currency.csv',repeat('2',64),base_rows);
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Desteklenmeyen döviz kabul edildi'; END IF;

 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','invalid_future.csv',repeat('3',64),
     jsonb_build_array(jsonb_build_object(
       'transaction_id','BANK-INVALID-2','date',(today+1)::text,
       'signed_amount','-10.00','description','Gelecek tarih')));
 EXCEPTION WHEN invalid_parameter_value THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Gelecek tarih kabul edildi'; END IF;

 IF EXISTS(
   SELECT 1 FROM public.finance_bank_statement_imports
   WHERE company_id=ca AND source_sha256 IN (repeat('1',64),repeat('2',64),repeat('3',64))
 ) OR EXISTS(
   SELECT 1 FROM public.finance_bank_statement_rows
   WHERE company_id=ca AND bank_transaction_id LIKE 'BANK-INVALID-%'
 ) THEN
   RAISE EXCEPTION 'Reddedilen ekstre kalıcı veri bıraktı';
 END IF;
 IF (SELECT count(*) FROM public.finance_journal_entries WHERE company_id=ca)<>0
 THEN RAISE EXCEPTION 'Ekstre reddi mali fiş oluşturdu'; END IF;
 IF (SELECT count(*) FROM public.project_cost_payments WHERE company_id=ca)<>0
 THEN RAISE EXCEPTION 'Ekstre reddi proje ödemesi oluşturdu'; END IF;

 -- Viewer without FIN/BNK privileges must not see or import A's bank files.
 PERFORM set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
 IF EXISTS(SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'Yetkisiz şirket üyesi ekstreyi gördü'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','viewer.csv',repeat('f',64),base_rows);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Viewer banka ekstresi yükledi'; END IF;

 -- BNK department manager may import, but BNK viewer may only read.
 PERFORM set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000004',true);
 IF NOT EXISTS (SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'BNK müdürü banka hareketlerini göremedi'; END IF;
 response:=public.import_finance_bank_statement(
   ca,'102','TRY','bnk_manager.csv',repeat('9',64),
   jsonb_build_array(jsonb_build_object(
     'transaction_id','BANK-000900','date',today::text,
     'signed_amount','-125.00','description','BNK ekstre kaydı')));
 IF (response->>'inserted')::int<>1
 THEN RAISE EXCEPTION 'BNK müdürü geçerli ekstre kaydedemedi'; END IF;

 PERFORM set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000005',true);
 IF NOT EXISTS (SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'BNK gözlemcisi kendi şirketinin ekstresini göremedi'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','bnk_viewer.csv',repeat('8',64),base_rows);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'BNK gözlemcisi banka ekstresi yazdı'; END IF;

 -- Another company's owner must not read or import A's bank file.
 PERFORM set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000003',true);
 IF EXISTS(SELECT 1 FROM public.finance_bank_statement_imports WHERE company_id=ca)
   OR EXISTS(SELECT 1 FROM public.finance_bank_statement_rows WHERE company_id=ca)
 THEN RAISE EXCEPTION 'Şirketler arası banka verisi sızdı'; END IF;
 denied:=false;
 BEGIN
   PERFORM public.import_finance_bank_statement(
     ca,'102','TRY','other.csv',repeat('f',64),base_rows);
 EXCEPTION WHEN insufficient_privilege THEN denied:=true;
 END;
 IF NOT denied THEN RAISE EXCEPTION 'Başka şirkete ekstre yazıldı'; END IF;

 -- Must never be possible to close a cheque merely by providing free text.
 IF has_function_privilege('authenticated',
   'public.clear_project_cost_cheque(uuid,uuid,date,text)', 'EXECUTE')
 THEN RAISE EXCEPTION 'Manuel referanslı çek kapatma hâlâ açık'; END IF;
END
$test$;
