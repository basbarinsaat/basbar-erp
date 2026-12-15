# BAŞBAR ERP — Banka ve Ekstre Arşivi: Canlıya Geçiş Hazırlığı

**Tarih:** 15 Aralık 2026
**Geliştirme dalı:** `abidin/historical-fx-foundation`
**Canlı Supabase projesi:** `hpsyrxealsizqrxyjuoc` (PostgreSQL 17.12)
**İzole test projesi:** `vfdrmkxttwtolotxjcso`

## Karar: Canlı kurulum henüz yapılmadı

Bu çalışma yalnız **mevcut Banka ve Ekstre modülünün** doğrulanmamış CSV banka hareketlerini güvenli bir arşive almak üzere hazırlanmış, bağımsız ve kontrollü kurulum adayını kapsar. Gerçek banka API'sine bağlantı, doğrulanmış ödeme, çek kapatma, muhasebe fişi, cari mahsup ve proje gideri oluşturmaz. Yeni departman başlatılmadı.

Canlı veritabanının salt-okunur katalog incelemesinde:

| Unsur | Canlı durum |
| --- | --- |
| `public.companies`, üyelik/departman tabloları | Var |
| `public.finance_accounts` ve şirket bazlı `(company_id,code)` birincil anahtarı | Var |
| `public.audit_logs` | Var |
| `public.finance_bank_statement_imports` | **Yok** |
| `public.finance_bank_statement_rows` | **Yok** |
| `public.project_cost_payments` | Yok |
| `public.clear_project_cost_cheque(uuid,uuid,date,text)` | Yok |
| Aktif `cash_kind='bank'` muhasebe hesapları | **0** |
| Hesap planındaki toplam hesap sayısı | **0** |
| `initialize_finance_cash_control_accounts(uuid,boolean)` | **Yok** |
| `save_finance_account` / `set_finance_cash_account` | Var |

**Önemli:** Şema yayımlansa bile şirketler için aktif banka hesabı tanımlanmadığı sürece mevcut içe aktarma ekranı kayıt yapamaz. Mevcut olmayan banka hesaplarını varsayılan/sentetik kayıtlarla canlıda üretmek yasaktır; banka adı, hesap planı ve şirket sahipliği gerçek kaynaklarla doğrulanmalıdır.

## Kod çıktıları

- `supabase/releases/bank_statement_unverified_upgrade_candidate.sql`: Ön kontrol, iki arşiv tablosu, RLS, hesap/şirket üyeliği kontrollü iki RPC, `anon` erişim reddi, kontrollü `authenticated` çağrısı, son güvenlik kontrolü ve tek transaction. Asıl şema kaynağı `20261210151821_add_bank_statement_import_ledger.sql` ile aynı banka gövdesidir.
- Diğer modüle ait `clear_project_cost_cheque` fonksiyonu canlıda yoksa kurulum onu oluşturmaya veya izinlerini değiştirmeye çalışmaz; eğer ileride bulunur ve yetkisiz çağrılabiliyorsa kurulum **durdurulur**.
- `scripts/test_bank_release_candidate_sql.sh`: ağsız ve geçici PostgreSQL 17 üzerinde eksik ön koşul, ikinci kurulumun reddi, RLS, `anon` erişimi, farklı şirket, farklı para birimi, izinsiz görüntüleyici, mükerrer dosya, değiştirilmiş işlem kimliği ve sentetik verinin geri alınması.
- `BankStatementImportPanel` belirsiz cevaplarda tekrar-gönderim kilidi, firma/hesap/para birimi/SHA-256 kapsamında arşiv sorgusu ve manuel kontrol.
- GitHub Actions `historical-fx-validation.yml` içinde banka SQL kabul testi zorunlu adım olarak çalışır.

## Canlı kurulumdan önce zorunlu kapılar

1. Güncel canlı veritabanı yedeği alınacak, bütünlük ve ayrı ağsız geri yükleme provası doğrulanacak; önceki 15 Aralık yedeği iyi bir dönüm noktasıdır ancak her yeni yayın öncesinde **yeni** yedek tercih edilir.
2. Üretim ve izole test migration geçmişleri **otomatik eşitlenmeyecek**. `supabase db push` çalıştırılmayacak. Salt banka sürüm adayı kontrollü uygulanacak.
3. GitHub otomatik SQL, TypeScript, test, lint, build ve web smoke kontrolleri başarılı olmalı.
4. Sadece banka arşivi yayın kapsamı için kullanıcıdan ayrıca **açık canlı kurulum onayı** alınmalı.
5. Kurulum sonrasında anonim erişim reddi, `authenticated` izinleri, RLS ve canlı şirketler arasında satır izolasyonu doğrulanmalı.
6. Gerçek kullanıcı testinde CSV yükleme, aynı dosyanın tekrar denenmesi ve bozuk yanıtın kilitlenmesi sınanmalı. Gerçek banka kaynağı gelmeden `source_status='unverified'` kalmalı.
7. Finansal tablo verilerine veya mevcut kira/proje/çek kayıtlarına DML ile dokunulmamalı; tüm işlemler denetlenebilir olmalı.

## Geri dönüş ve kapsama sınırları

Yayın adayı tek transaction kullandığı için uygulama aşamasında hata olursa şema oluşturma işlemlerinin tamamı geri alınır. Yayın sonrası boş arşiv için olası geri dönüş, yalnız kurulan banka objelerinin bağımlılığa duyarlı biçimde ve ayrı açık onayla kaldırılmasıdır; **bankadan yüklenmiş gerçek arşiv kayıtları varsa otomatik silme/drop yapılmaz**. Gerçek muhasebe hareketi veya banka teyidi hiçbir durumda salt CSV eşleştirmesinden üretilmez.

Bu belge, banka modülünün tamamlandığı veya canlıda aktive edildiği anlamına gelmez; kontrol edilen hazır olma durumunu kaydeder.

## İlk kurulum kontrol fonksiyonu (ayrı aday)

Gerçek canlı ortamda başlangıç hesaplarını kuran `initialize_finance_cash_control_accounts(uuid,boolean)` fonksiyonu eksiktir. Bunun için `supabase/releases/finance_cash_control_first_run_candidate.sql` ayrı bir sürüm adayı olarak hazırlandı. Kaynağı `20261210151735_initialize_finance_cash_control_accounts_atomically.sql` dosyasındaki mevcut, daha önce izole ortamda kullanılan fonksiyondur. Aday şunları sağlar:

- Canlıda eksik finansal ön koşul varsa veya aynı fonksiyon zaten kuruluysa başlamadan durur; üretimin migration geçmişini değiştirmez.
- Yalnız fonksiyon tanımını ve yetkisini kurar. **100 Kasa/102 Bankalar dahil hiçbir hesap, IBAN, bakiye, ödeme veya tahsilat kaydı otomatik oluşturulmaz.**
- Uygulamadaki `FinanceCashFirstRun` bileşeninin `p_apply=false` ön denetimi ve yetkili kullanıcının ayrıca onayladığı `p_apply=true` atomik işlemi desteklenir.
- Hesap planında önceden kayıt varsa yanlış tür, pasif hesap veya karşı taraf ilişkisi durumunda değişiklik yapmadan hata verir.
- Banka arşivi kurulumundan bağımsız, ayrı canlı yayın onayı gerektirir.

Her iki ayrı adayın ağsız sentetik PostgreSQL 17 SQL kabul testi, kaynak migration ile uyumlu kod kontrolü, yetkisiz çağrı ve ROLLBACK sınamaları `scripts/test_bank_release_candidate_sql.sh` dosyasında CI'ye bağlanmıştır.
