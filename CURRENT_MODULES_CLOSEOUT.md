# BAŞBAR ERP — Mevcut Modülleri Bitirme Planı (Kapsam Sabitlendi)

Tarih: 11 Aralık 2026. Geliştirme dalı: `abidin/historical-fx-foundation`.

**Karar:** Önce başlamış olduğumuz modülleri eksiksiz, güvenli ve kullanıcı kabulüyle tamamla; **yeni departman/modül başlatma**. Site yönetimi, hukuk, bordro, insan kaynakları, yeni ABİDİN ajan iş akışları ve bağımsız yeni alt sistemlere geçme. Bunlara daha sonra kullanıcıyla birlikte, kullanıcı kodları yazarak başlanacak.

Bu plan mevcut tamamlanma durumunu olduğundan ileri göstermemek içindir. CI başarısı ≠ üretime hazır ERP.

## Bitirilecek mevcut modüller ve kabul şartları

| Mevcut modül | Şu an yapılanlar | Tamamlandı sayılması için kalan şartlar |
|---|---|---|
| Kira ve gayrimenkul | Taşınmaz, kiracı, sözleşme, kira tahakkuk ve tahsilatı, artış, rapor, vade ve CSV ekranları | Onaylı artışların tam kayıt görünümü, açık dönem tahakkuk mutabakatı, RLS yazma/okuma senaryoları, aynı şirket–farklı para birimi testleri, gerçek tarayıcı kabulü |
| Finans ve muhasebe | Hesap planı, mali fiş, ters kayıt, mizan, gelir-gider, banka/kasa, cari ve fatura açık kalemlerinin ilk işlevleri | Çift taraflı kayıt, mahsup ve geri alma testleri; banka hareketiyle fiş kanıt sınırı; 2 şirket–3 döviz senaryoları; eksik fatura/cari iş akışları ve veri temizliği |
| Proje ve maliyet | Yetkili proje defteri, maliyet–nakit–çek ayrımı, tarihsel vade ve CSV | Gerçek kaynak belge/ödeme ilişkilendirmesi, kısmi mahsup ve düzeltme/ters kayıt akışı, gerçek şirket test ortamı, büyük proje verisi |
| Banka ve ekstre | Kasa/banka görüntüleme, şirket bazlı CSV ön kontrol, doğrulanmamış ekstre arşivi, eşleştirme önerileri, denetimli inceleme | Gerçek banka teyidi için denetlenebilir kanıt ve insan onayı; çift firma RLS, mükerrer dosya/işlem, iptal/düzeltme ve uçtan uca güvenlik testleri |
| Çek ve senet | Verilen çeklerin vade portföyü, alınan çek/senet yerel taslağı, vade/CSV/JSON yedek, inceleme | Kalıcı alınan çek/senet DB şeması+RLS (önce izole ortam), senet durum olayları, gerçek banka kanıtı olmadan tahsil edildi/kapatıldı yazılmaması, testli geçiş |
| Analiz, yönetim raporları ve TCMB döviz | Şirket karşılaştırması, risk, kira geçmişi ve tarihsel kur analizleri | Kaynak/rapor tarihi, tutar kontrolü, kullanıcı karşılaştırma yetkisi, gerçek tarayıcı rapor kabulü ve kaynaklar arası mali mutabakat |

## Ortak bitiş koşulları (her modül için)

- [ ] İki şirket için ayrı RLS okuma/yazma ve farklı kullanıcı rolleriyle test. Bir şirketin kayıtları diğerinde görünmez veya güncellenmez.
- [ ] Para birimleri karışmaz, mali değerler tam kuruş hassasiyetiyle mutabık olur, geçersiz/eksik veri sıfır diye gösterilmez.
- [ ] Tam sayfalama ve sunucu sayımı; 1.000+ işlemde eksik rapor üretilmez.
- [ ] Hata, yükleme, boş veri, engellenmiş yetki, iptal ve tekrar işlem ekranları sınanır.
- [ ] Değişiklikler sentetik regresyon ve CI (`npm test`, `typecheck`, `lint`, `build`) kontrollerinden geçer.
- [ ] İzole Supabase üzerinde migration, RLS ve rollback provası yapılır; canlı şema ve gerçek finans kayıtlarına onaysız dokunulmaz.
- [ ] Vercel önizlemesinde gerçek yetkili kullanıcı oturumuyla işlemler test edilip kabul edilir.
- [ ] Teknik rapor, kurtarma planı ve modülün kalan sınırlamaları kayıt altındadır.

## Öncelik sırası

1. **Mevcut kodu kapat:** Eksik listeleme, sessiz veri kesilmesi, şirket geçişi, hatalı hesap ve açık hata yönetimi. Kira artışlarında 50 kayıt üstünü de kullanıcıya göster.
2. **Banka/çek/senet kalıcılığını güvenle tamamla:** Önce izole şema ve RLS, sonra insan onaylı banka kanıt akışı. Canlı veri üzerinde otomatik çek kapatma veya tahsilat yok.
3. **Finans, cari, fatura ve proje mahsuplarını mutabık hale getir.** Fişin iki kez yazılmaması, para birimi ayrımı, geri alma kaydı.
4. **Gerçek oturumlu test, veri koruma ve pilot kabul.** Kritik ekranda bağlanamayan/henüz kurulmamış kaynak varsa tamamlandı işareti verme.
5. **Ancak mevcut modüller kabul edildikten sonra**, kullanıcıyla birlikte yeni modüllere başla.

## Bu çalışmanın ilk uygulaması

- `RentReportManagement` içindeki `ApprovedIncreaseSchedule` eskiden yalnız ilk 50 artışı listeliyor ve daha fazlasını görüntüleyemiyordu. `785d3fec52b5d23aa30e2a2aa2fa72fe3e134d01` ile şirket/para birimi/onay/vade kapsamlı **500 satırlık exact-count tam sayfalama**, 50'şer göster ve sonraki butonu eklendi. Bu yeni departman değil, var olan kira artışı ekranının tamamlanmasıdır.
- İlgili GitHub Actions koşularının sonucu ayrıca doğrulanacaktır.

## Bu oturumda bitirme kapsamındaki ilave düzeltmeler

- `1536df1f00ca969dadf94153f7a05afb41f95534`: `RentReportManagement` üzerinden kiraların açık alacak ve kiracı risk listeleri şirket kimlikli RPC'lerden **500'er satır, exact-count ve deterministik sıralamayla** yüklenir. 1.000 kayıttan sonra sessizce kırpılan listeyle vade raporu veya CSV üretilmez.
- `c949d1c8972fd1be31beb6147be756cfe27cb500`: Aynı koruma mevcut `ManagementReporting` içindeki kiracı riski raporuna uygulandı. Aynı kiracının farklı para birimi kayıtları ayrı `tenant_id|currency` anahtarı ile işlenir.
- `e34016570881545cb74a9dd9fcbaa2b348672f25`: Aynı kiracı/farklı para birimi ve mükerrer kiracı–para birimi için otomatik regresyon testi eklendi.
- Bu kod değişiklikleri mevcut kira/analiz modüllerinin tamamlanma eksiklerini giderir; **yeni departman açmaz**.
- Test koşularının sonuçları `TEST_REPORT.md` içine yalnızca GitHub Actions sonlandıktan sonra yazılacak. Gerçek Supabase iki şirketli oturum testleri açık kaldıkça bu modüller henüz tam kabul edilmiş sayılmaz.

## 11 Aralık 2026 — Kalıcı alınan çek/senet muhafazası: ilk uçtan uca veri katmanı

Mevcut `Çek ve Senet` modülünde, yeni departman açılmadan, **kalıcı fiziksel belge muhafazası** için aşağıdaki çalışma tamamlandı:

- Migration `20261211081838_add_received_instrument_custody_unverified.sql` ile `finance_received_instruments` ve değiştirilemez `finance_received_instrument_events` kaynak tabloları, şirket bazlı RLS, güvenli referans tekilliği, atomik kayıt/audit ve yetki kontrollü iki RPC eklendi.
- Migration **yalnız `basbar-erp-test` izole Supabase ortamına uygulandı**. Üretim projesine uygulanmadı; gerçek şirket tahsilatları veya finans kayıtları değiştirilmedi.
- `ReceivedInstrumentCustody` mevcut `Çek ve Senet` ekranına eklendi. Şirket/FIN-BNK yetkisi doğrulanır; yeni kalıcı belge kaydı ve olay notu ancak açık kullanıcı onayıyla açılır. RLS veya şema mevcut değilse güvenli biçimde kayıt işlemi kapalıdır.
- Kayıt edilen belgeler daima `unverified`; yalnız `registered`, `custody_note`, `dispute_noted` olayları yazılabilir. Bankaca teyit edildi, tahsil edildi, ciro, senet protestosu, çek kapandı veya muhasebe fişi üretildi gibi yetkiler **bilerek kapalıdır**.
- Kalıcı kayıt/olay listesi `count: exact` ve şirket filtresiyle 500'er sayfada okunur. 20.000 satır güvenlik sınırı; yerel JSON taslak 500 kayıt limitini korur.
- İzole test projesindeki gerçek PostgreSQL RLS/RPC testleri sentetik yetkili, salt-okunur BNK viewer, başka şirket, yanlış olay türü, mükerrer referans, UPDATE yetkisizliği ve atomik audit kayıtları için başarılı. Test sırasında oluşturulan sentetik kayıtlar `ROLLBACK` ile geri alındı.
- GitHub otomatik Node doğrulaması `received-instrument-custody-sql.test.mjs` ile migration sözleşmesini kontrol eder.

**Henüz kabul edilmeyen kritik kısmı:** Üretim migration/rollback onayı, gerçek oturumlu tarayıcı E2E, bankadan gerçek doğrulanmış kanıt, kısmi tahsilat, bağımsız ikinci onay, tam vade uzatma/ciro/protesto ve cari/fiş muhasebe mahsupları. Bu açık işler kapanmadan çek/senet modülünü tamamen bitti olarak işaretleme.

İlgili teknik doküman `RECEIVED_INSTRUMENTS_DESIGN.md` güncellendi.

## 11 Aralık — Fatura/Tahsilat ve Banka/Kasa rapor veri doğruluğu

- `finance-invoice-validation.ts`, `InvoiceCollections.tsx` ve `finance-invoice-validation.test.mjs`: Mevcut `get_finance_invoice_overview` RPC'sinin fatura nominali, mahsup tutarı ve kalan bakiyesi BigInt kuruşla tutarlı değilse veya kayıtta mükerrer kaynak/tarih/para tutarı varsa finans ekranı güvenli şekilde durur.
- **11 Aralık düzeltmesi:** `get_finance_invoice_overview` RPC'sinin üç ayrı `LIMIT 100` kısıtı `20261211082347_expand_existing_finance_invoice_overview.sql` ile `LIMIT 20000` olarak genişletildi. Migration **yalnız izole `basbar-erp-test` projesine uygulandı**; sentetik 101 gerçek PostgreSQL fatura+journal kaydı `BEGIN/ROLLBACK` kapsamında oluşturularak RPC'de 101 satırın tamamının döndüğü doğrulandı. `finance-invoice-validation.ts` 100 satırı kabul eder, 20.000 sınırında eksik veri riskine karşı işlemi durdurur. **Hâlâ açık:** 20.000 üstü sayfalı büyük müşteri senaryosu, üretim şeması onayı ve gerçek tarayıcı kabulü; üretim RPC'si henüz eski 100 sınırında olabilir. Bu nedenle fatura modülü tam kabul edilmiş değildir.
- `finance-cash-report-validation.ts`, `CashAccounts.tsx`, `finance-cash-report-validation.test.mjs`: Mizan kaynaklı banka/kasa kontrol hesaplarında mükerrer hesap, bozuk nominal tutar, hatalı/vadesiz hareket, tanınmayan hesap ve eksik kaynak alanları varsa banka bakiyesi gösterimi engellenir. Görünen son 50 mali fiş hareketi tüm bilanço bakiyesinin yerine geçmez; gerçek banka ekstresi teyidi yoktur.
- SQL/RPC ve TS kontrollerinde ara derleme hataları düzeltildi. Son işlevsel kod commit'i `e2b6c64b22bc5fd35fed36b0a7ce881a0beef4f5`; nihai CI durumu kontrol edilmeden başarılı sayılmayacaktır.

## 11 Aralık — Fatura RPC sürüm kontrolü ve 100 satırdan geçiş güvenliği

- İzole Supabase test veritabanında `20261211082537_version_invoice_overview_source_limit.sql` migration'ı **başarıyla uygulandı**. `get_finance_invoice_overview` yanıtına güvenilir `source_row_limit=20000` sürüm alanı eklendi. Eski üretim RPC sürümünde bu alan bulunmaz; kullanıcı arayüzü eski sürümün 100'lük sınırına erişirse eksik cari/ödeme bakiyesini tam olarak sunmaz.
- Yeni sürümde 100 satır eksiksiz kullanılır; 20.000 kayıt sınırına erişilirse güvenli durma vardır. `finance-invoice-validation.test.mjs` hem eski sunucu sınırı 100'ü hem yeni sürüm 20.000'i, bilinmeyen sürümü ve nominal/mahsup hesaplarını test eder.
- Veritabanı değişiklikleri **yalnız test projesinde** yapıldı. Üretim devreye alımından önce iki fatura migration'ı sıralı uygulanmalı, RPC ve izinler test edilmeli; doğrudan canlı finansal işlem oluşturulmamalı.
- **Kalan:** Gerçek oturumlu fatura kabulü, >20.000 kayıt için sayfalama, ters kayıt/mahsup geri alma uçtan uca testleri. Böylece bu modül tamamlandı diye işaretlenmedi.

## 11 Aralık — Mevcut modüllerin kaynak-kod ve izole kabul kapanışı

**Bu turda kodun üzerinde fiilen uygulandı:**
- Fatura/Tahsilat ekranında 50'şerli genişletilebilir fatura listesi ve RPC'ye gitmeden önce faturanın açık bakiyesiyle ödeme kaynağının kullanılabilir tutarını **BigInt kuruş** doğrulaması. Yanlış tamamlama veya fazla mahsup girişleri engellenir.
- `finance-invoice-validation` geriye uyumlu eski `LIMIT 100` / yeni `source_row_limit=20000` sürüm sınırını denetler. 100'den fazla kayıt yeni test sunucusunda güvenilir şekilde raporlanabilir.
- Alınan çek/senet kalıcı muhafaza defteri, append-only olay notu, firma RLS, aynı referans engeli ve yalnız doğrulanmamış statü. İlgili SQL kabul testi `supabase/tests/received_instrument_custody.sql` ve otomatik Node RLS sözleşme testleri eklendi.
- Eksik `BEGIN / ROLLBACK` korumasıyla ayrı çalıştırıldığında test kaydı bırakma riski taşıyan banka ekstresi ve çek eşleştirme SQL testleri **kendi içinde** transaction korumasına alındı; test fixture kimlikleri çakışmayan değerlerle düzeltildi.
- `supabase/tests/finance_invoice_limit_upgrade.sql` kaynak koduna 101 faturalı, veritabanına gerçek sentetik kayıt yazıp sonunda geri alan, şirketler arası RLS ve kaynak kapasite kontrolü eklendi.

**İzole Supabase kabul sonuçları:** Kira, proje, finans, banka/kasa, cari hesap, banka ekstresi, çek eşleştirme ve alınan çek/senet için 18 bağımsız SQL kontrol dosyası başarılı; 101 fatura ve gerçek kısmi mahsup/ters kayıt senaryoları ayrıca başarılı. Bütün senaryolar `ROLLBACK` ile sonlandı; alınan çek/senet, olay, fatura, mahsup ve yevmiye test-fixture tabloları kontrol sonunda sıfır satır içeriyordu. Mevcut çek inceleme defterindeki önceden bulunan üç satır değiştirilmedi.

**Migration tarihçesi düzeltmesi:** Test Supabase'de daha önce uygulanan 6 banka/proje/çek-senet/fatura migration'ının uygulama sürümleri ile GitHub'daki dosya zaman damgaları farklıydı. GitHub migration dosyaları **SQL içerikleri değişmeden** uygulanmış test sürümleriyle birebir hizalandı:
`20261210151817`, `20261210151821`, `20261210151825`, `20261211081838`, `20261211082347`, `20261211082537`. `finance-migration-version.test.mjs` yanlışlıkla ikinci eski dosya oluşturulmasını önleyen otomatik regresyon testi ekler.

**İşlem güvencesi:** Yalnız `abidin/historical-fx-foundation` geliştirme dalında kod ve izole test Supabase değişti. `main` veya üretim mali kayıtları değiştirilmedi. Vercel yalnız korumalı geliştirme önizlemesi dağıtır. Banka tarafından doğrulanmış tahsilat/çek kapatma ve gerçek banka entegrasyonu yetkisiz, temsili CSV'ye dayalı bir işlem olarak açılmaz. Üretim migration geçişi, gerçek yetkili kullanıcı kabulü ve banka kaynak onayına ihtiyaç duyan işlemler kurumsal yetki kontrollerine tabi bırakılmıştır.

## Finans, Cari ve Fatura kabul paketi

Başlangıç `9415b38` ve son fatura taraf eşleştirme commit'leri `adc371a`, `2005339`, `9415b38` korunmuştur. Bu çalışma Finans, Cari, Fatura, Banka/Kasa, Çek/Senet, Proje/Maliyet ve mevcut yönetim raporlarıyla sınırlıdır. Kira, taşınmaz, araç ve aile ekranları ve migration'ları bu paketin dışındadır.

- Finans için şirket, ay ve para birimi bazlı revizyonlu bütçe, mevcut yevmiye gelir/gider kaynağıyla gerçekleşen karşılaştırması ve tam dönem fiş CSV'si geliştirildi. Açık, boş veya sınıflandırması eksik dönemden kesin aylık fark üretilmez. 20.000 fişi aşan dışa aktarım daha kısa tarih aralığı ister.
- Cari mutabakat, yetkili dönem ekstresinin kapanış tarihiyle aynı tarihli dış bakiye, bakiye yönü ve belge referansını karşılaştırır. Karşılaştırma salt okunurdur ve CSV olarak alınabilir. Haricî kaynağın doğrulanması kullanıcı kabulü kapsamındadır.
- Fatura kaynağı ters kaydı, finans yazma yetkisi ve gerekçeli onay ister. Sunucu kaynak fişi kilitler ve beklenen etkili mahsup tutarını doğrular. Ters kayıt geçmişi ve ödeme fişleri korunur. Bu akış dış e-fatura sisteminden iptal teyidi almaz. Paraşüt veya e-fatura bağlantısı için uygulamada etkin sağlayıcı çağrısı bulunamadı.
- Yeni migration'lar `20261215145843_add_finance_monthly_budget.sql` ve `20261215145914_add_finance_invoice_source_reversal.sql`. Ağsız gerçek PostgreSQL 17 kabulü, 13 senaryoda hesap planı, yevmiye, mizan, gelir/gider, cari, fatura, bütçe ve mevcut iş akışlarını doğruladı. Resmî Supabase PostgreSQL imajı CI'da aynı paketi ayrıca çalıştırır.
- Üretim şeması ve verisi, mevcut Supabase test verileri ve sağlayıcı ayarları korunmuştur. Yönetilen test projesi kabulü, yetkili önizleme oturumu ve üretim yayın onayı ayrıca izlenir.
