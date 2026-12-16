# Codex limit sonrası kurtarma – 10 Aralık 2026

## Kaynağın doğrulandığı yer

GitHub'daki son birleşik geliştirme `abidin/historical-fx-foundation`
(`7af0ec6d881d88270592afbabd820dff328e907a`, PR #31). GitHub Actions
ve PR listelerinde **bu commit'ten sonra** yeni push veya PR yok. Codex'in
Codespaces'teki **push edilmemiş** dosyalarına bu GitHub incelemesinden
erişilemez; burada ne kadar kod yazıldığını varsaymayın.

Bununla birlikte **izole test Supabase projesindeki migration geçmişinde**
daha sonra uygulanmış aşağıdaki dört migration bulundu:

- `20261210151735_initialize_finance_cash_control_accounts_atomically`
- `20261210151817_add_construction_project_cost_ledger`
- `20261210151821_add_bank_statement_import_ledger`
- `20261210151825_add_cheque_match_review_queue`

İkinci, üçüncü ve dördüncü tabloların kaynak dosyaları zaten GitHub'da
bulunuyordu; test ortamına uygulanmışlar. Test ortamı ayrıca bazı
**sentetik** finance, proje, banka/çek inceleme kayıtları içeriyordu.
Bu kayıtlar üretim verisi değildir; test ortamındaki kayıtlar silinmedi.

**GitHub'da eksik olan ilk migration fonksiyonu**
`public.initialize_finance_cash_control_accounts(uuid,boolean)`
test ortamının PostgreSQL `pg_get_functiondef()` kataloğundan geri
çıkarıldı ve bu branch'te SQL migration olarak kaydedildi:

`supabase/migrations/20261210151735_initialize_finance_cash_control_accounts_atomically.sql`

Orijinal işlev `p_apply=false` için ön denetim, `p_apply=true` için
100 Kasa ve 102 Bankalar **tek transaction içinde** güvenli kurulum yapar.
İki işlem aynı hesap kodu üzerinde çakıştığında kilit ve doğrulama uygular;
yanlış hesap sınıfını veya pasif hesabı sessizce değiştirmez. Kullanıcının
aktif company/FIN yazma yetkisi ve audit kaydı gerekir. Fonksiyonda
`anon` yürütme izni yoktur. Kayıtlar gerçek banka bakiyesi veya IBAN değildir.

## Bu oturumda doğrulananlar

- Eklenen `supabase/tests/finance_cash_control_atomic.sql` sentetik
  fixture'ları, izole projede `BEGIN / ROLLBACK` ile başarılı çalıştı.
  Kapsam: dry-run veri yazmama, ilk kurulum, tekrarda sıfır değişiklik,
  audit idempotency, yalnız owner, viewer ve şirketler arası reddetme,
  B şirketinde çelişen 102 hesabı yüzünden A şirketine dokunulmadan
  bütün B kurulumunun geri alınması ve anonim rol yetki reddi.
- Arayüz `FinanceCashFirstRun` artık şirket kontrol hesaplarını ayrı
  iki RPC ile *kısmi* yazmak yerine, yalnız bu güvenli **atomik** RPC
  kurulu ve ön denetim geçerliyse çağırır. Fonksiyon yoksa işlem düğmesi
  kapalıdır ve kullanıcıya nedenini açıklar.
- **Canlı Supabase'e hiçbir yeni migration uygulanmadı**;
  canlıda project/bank-import/cheque-review ve bu yeni atomik kurulum
  fonksiyonu hâlâ kurulu değil. Ayrı bir kontrollü üretim geçişi ve
  migration-history/back-up incelemesi gerekir.

## Dikkat

`main` dalı, inceleme anında geliştirme dalından **156 commit gerideydi**.
`main` üstüne yeni değişiklik başlatmayın, rastgele production deploy
veya `supabase db push` yapmayın. Üretim finance core ilk kurulumunun
tek toplu migration olarak kaydedilmiş sürüm geçmişi GitHub'daki ayrı
SQL dosyalarının tarihleriyle bire bir eşleşmez.

## Sonraki oturum

1. Bu kurtarma branch'indeki CI, test, tip, lint ve derleme sonuçlarını
   doğrula, PR ile `abidin/historical-fx-foundation`'a birleştir.
2. Test ortamındaki dört migration'ın mevcut production schema ile
   kontrollü diff ve backup/recovery planını hazırla.
3. Önce iki aşamalı banka kaynak teyit kontrolünü teknik olarak güvenceye
   al; hiçbir CSV yükleme veya iki kişilik inceleme otomatik çek
   kapatmaya dönüşmesin.
