-- SAFE REPEATABLE TEST: everything is rolled back even on success.
BEGIN;
-- Run ONLY inside BEGIN + existing project ledger + bank import + review
-- migration, followed by ROLLBACK on isolated basbar-erp-test project.
-- No bank, cheque or real company records are created permanently.

INSERT INTO auth.users(id,email) VALUES
 ('f9100000-0000-4000-8000-000000000001','review-proposer-v2@example.test'),
 ('f9100000-0000-4000-8000-000000000002','review-second-person-v2@example.test'),
 ('f9100000-0000-4000-8000-000000000003','review-other-company-v2@example.test'),
 ('f9100000-0000-4000-8000-000000000004','review-viewer-v2@example.test');
INSERT INTO public.companies(id,code,name) VALUES
 ('f9200000-0000-4000-8000-000000000001','CHREVX2-A','Çek mutabakat A'),
 ('f9200000-0000-4000-8000-000000000002','CHREVX2-B','Çek mutabakat B');
INSERT INTO public.company_memberships(company_id,user_id,role) VALUES
 ('f9200000-0000-4000-8000-000000000001','f9100000-0000-4000-8000-000000000001','owner'),
 ('f9200000-0000-4000-8000-000000000001','f9100000-0000-4000-8000-000000000002','admin'),
 ('f9200000-0000-4000-8000-000000000002','f9100000-0000-4000-8000-000000000003','owner'),
 ('f9200000-0000-4000-8000-000000000001','f9100000-0000-4000-8000-000000000004','viewer');

SET LOCAL ROLE authenticated;
DO $scenario$
DECLARE
  ca uuid := 'f9200000-0000-4000-8000-000000000001';
  today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
  p uuid;
  d1 uuid;
  d2 uuid;
  q1 uuid;
  q2 uuid;
  r1 uuid;
  r2 uuid;
  review_id uuid;
  rejected_id uuid;
  new_id uuid;
  z jsonb;
  failed boolean;
  total_cost numeric;
BEGIN
  PERFORM set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000001',true);
  PERFORM public.save_finance_account(ca,'102','Banka hesabı','asset',true);
  PERFORM public.set_finance_cash_account(ca,'102','bank');
  p := public.create_construction_project(ca,'REVIEW','Çek mutabakat testi');
  d1 := public.post_project_cost_document(ca,p,'invoice',today,'TRY','600000.00',
    'F-REV-1','Taşeron maliyeti 1');
  d2 := public.post_project_cost_document(ca,p,'invoice',today,'TRY','600000.00',
    'F-REV-2','Taşeron maliyeti 2');
  q1 := public.post_project_cost_payment(ca,p,d1,'cheque',today,today+30,
    'TRY','600000.00','CHEQUE-REV-1');
  q2 := public.post_project_cost_payment(ca,p,d2,'cheque',today,today+30,
    'TRY','600000.00','CHEQUE-REV-2');

  z := public.import_finance_bank_statement(
    ca,'102','TRY','bank-statement-example.csv',repeat('a',64),
    jsonb_build_array(
      jsonb_build_object('transaction_id','BANK-REV-000001',
        'date',today::text,'signed_amount','-600000.00',
        'description','Bankadan çek çıkışı 1'),
      jsonb_build_object('transaction_id','BANK-REV-000002',
        'date',today::text,'signed_amount','-600000.00',
        'description','Bankadan çek çıkışı 2'),
      jsonb_build_object('transaction_id','BANK-REV-000003',
        'date',today::text,'signed_amount','600000.00',
        'description','Para girişi')
    )
  );
  SELECT id INTO r1 FROM public.finance_bank_statement_rows
    WHERE company_id=ca AND bank_transaction_id='BANK-REV-000001';
  SELECT id INTO r2 FROM public.finance_bank_statement_rows
    WHERE company_id=ca AND bank_transaction_id='BANK-REV-000002';

  failed:=false;
  BEGIN
    PERFORM public.propose_project_cheque_bank_match(
      ca,p,q1,(SELECT id FROM public.finance_bank_statement_rows
        WHERE company_id=ca AND bank_transaction_id='BANK-REV-000003'),
      'Gelen parayı çek ödemesi sanmamak gerekiyor.');
  EXCEPTION WHEN invalid_parameter_value THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'Para girişi çek çıkışı kabul edildi'; END IF;

  review_id:=public.propose_project_cheque_bank_match(
    ca,p,q1,r1,'Bu çek ile banka çıkışı birlikte incelensin.');
  IF public.propose_project_cheque_bank_match(
    ca,p,q1,r1,'Bu çek ile banka çıkışı birlikte incelensin.') IS DISTINCT FROM review_id
  THEN RAISE EXCEPTION 'Aynı eşleştirme önerisi iki kez oluştu'; END IF;

  IF (SELECT count(*) FROM public.project_cheque_match_reviews
      WHERE company_id=ca)<>1 THEN
    RAISE EXCEPTION 'İlk eşleştirme tek kayıt olmadı';
  END IF;

  failed:=false;
  BEGIN
    PERFORM public.propose_project_cheque_bank_match(
      ca,p,q1,r2,'Aynı çek başka banka satırına bağlanmasın.');
  EXCEPTION WHEN unique_violation THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'Aynı çek iki banka satırına bağlandı'; END IF;

  failed:=false;
  BEGIN
    PERFORM public.propose_project_cheque_bank_match(
      ca,p,q2,r1,'Aynı banka satırı iki farklı çeke bağlanmasın.');
  EXCEPTION WHEN unique_violation THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'Aynı banka çıkışı iki çek için kullanıldı'; END IF;

  failed:=false;
  BEGIN
    PERFORM public.review_project_cheque_bank_match(ca,review_id,
      'reviewed_unverified','Kendi eşleştirmeme ikinci onay veremem.');
  EXCEPTION WHEN insufficient_privilege THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'Kendi incelemesini kendisi tamamladı'; END IF;

  IF (SELECT cleared_date FROM public.project_cost_payments WHERE id=q1) IS NOT NULL THEN
    RAISE EXCEPTION 'Onaysız çek bankadan ödenmiş yapıldı';
  END IF;

  PERFORM set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000004',true);
  IF EXISTS(SELECT 1 FROM public.project_cheque_match_reviews WHERE company_id=ca)
  THEN RAISE EXCEPTION 'Viewer finansal eşleştirmeleri görebildi'; END IF;
  failed:=false;
  BEGIN
    PERFORM public.review_project_cheque_bank_match(ca,review_id,
      'reviewed_unverified','Gözlemci mutabakatı değiştirememeli.');
  EXCEPTION WHEN insufficient_privilege THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'Viewer inceleme yetkisi kazandı'; END IF;

  PERFORM set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000003',true);
  IF EXISTS(SELECT 1 FROM public.project_cheque_match_reviews WHERE company_id=ca)
  THEN RAISE EXCEPTION 'Başka şirket mutabakatı okuyabildi'; END IF;
  failed:=false;
  BEGIN
    PERFORM public.review_project_cheque_bank_match(ca,review_id,
      'reviewed_unverified','Başka şirketin incelemesi engellenmeli.');
  EXCEPTION WHEN insufficient_privilege THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'Başka şirket onay yazdı'; END IF;

  PERFORM set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000002',true);
  IF (SELECT count(*) FROM public.project_cheque_match_reviews WHERE company_id=ca)<>1
  THEN RAISE EXCEPTION 'Yetkili ikinci incelemeci eşleşmeyi göremiyor'; END IF;

  PERFORM public.review_project_cheque_bank_match(ca,review_id,
    'reviewed_unverified','Miktar ve tarih kontrol edildi; banka teyidi hâlâ yok.');

  IF (SELECT status FROM public.project_cheque_match_reviews
      WHERE id=review_id)<>'reviewed_unverified'
  THEN RAISE EXCEPTION 'İkinci inceleme statüsü yanlış'; END IF;

  IF (SELECT cleared_date FROM public.project_cost_payments WHERE id=q1) IS NOT NULL
  THEN RAISE EXCEPTION 'İnceleme çeki ödenmiş durumuna getirdi'; END IF;
  IF (SELECT count(*) FROM public.finance_journal_entries WHERE company_id=ca)<>0
  THEN RAISE EXCEPTION 'Mutabakat fiş üretti'; END IF;
  SELECT sum(amount) INTO total_cost FROM public.project_cost_documents
    WHERE company_id=ca;
  IF total_cost<>1200000.00 THEN
    RAISE EXCEPTION 'Proje maliyeti iki kez arttı';
  END IF;

  failed:=false;
  BEGIN
    PERFORM public.review_project_cheque_bank_match(ca,review_id,
      'rejected','İkinci defa karar verilememeli.');
  EXCEPTION WHEN invalid_parameter_value THEN failed:=true;
  END;
  IF NOT failed THEN RAISE EXCEPTION 'İncelenen kayıt tekrar değiştirildi'; END IF;

  -- Different cheque + bank row rejected; resource can be proposed again.
  rejected_id:=public.propose_project_cheque_bank_match(
    ca,p,q2,r2,'İkinci çek ile banka hareketi ön incelemeye alındı.');
  PERFORM set_config('request.jwt.claim.sub','f9100000-0000-4000-8000-000000000001',true);
  PERFORM public.review_project_cheque_bank_match(ca,rejected_id,
    'rejected','Bu iki hareket birbiriyle ilişkilendirilmemeli.');
  new_id:=public.propose_project_cheque_bank_match(
    ca,p,q2,r2,'Reddedilen önerinin yerine yeni kanıtla yeniden inceleme.');
  IF new_id = rejected_id
  THEN RAISE EXCEPTION 'Reddedilen önerinin geçmişi üzerine yazıldı'; END IF;

  IF has_function_privilege('authenticated',
      'public.clear_project_cost_cheque(uuid,uuid,date,text)', 'EXECUTE')
  THEN RAISE EXCEPTION 'Serbest metinle çek kapatma izni hâlâ açık'; END IF;
END
$scenario$;

RESET ROLE;
ROLLBACK;
SELECT 'Two-person cheque match reviews isolated rollback acceptance PASS' AS result;
