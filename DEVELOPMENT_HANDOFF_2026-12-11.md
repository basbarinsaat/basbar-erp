# BAŞBAR ERP — 11 Aralık 2026 Geliştirme Devir Notu

## Repo ve güvenlik sınırı

- Repo: `basbarinsaat/basbar-erp`
- Dal: `abidin/historical-fx-foundation`
- Başlangıç HEAD: `bcd0c115991a7ffb14c08d33b99c3f2edc9cdd83`.
- Bu oturumdaki son işlevsel commit: `d7df25ed8d88e8fef30dcd44119304932e7744d0`.
- Önceki detaylı devir belgesi: `DEVELOPMENT_HANDOFF_2026-12-10.md`.
- **Üretim Supabase veritabanına migration uygulanmadı; gerçek finans kayıtları değiştirilmedi.** `main`'e merge yapılmadı; Codespaces 3000 portu ve oturumlu gerçek tarayıcı testi doğrulanmadı.

## 11 Aralık oturumunun kapsamı

Bu turda önceki banka/çek ve alınan çek-senet taslakları korunarak öncelik **Kira ve Gayrimenkul Yönetimi** bölümündeki kesinleşmiş alacaklar, kira tahsilat mutabakatı ve rapor güvenliğine verildi.

1. `rent-collection-followup.ts`: Yetkili `get_rent_open_receivables` JSON RPC verisinden yalnız **görüntüleme amaçlı** açılmış kira alacağı listesi. Kuruş hassasiyeti ve TL/USD/EUR ayrımı vardır. Gecikmiş, bugün–7, 8–30, 31–60, 61–90, 91–365, 365 gün sonrası vade dilimleri **ayrıktır**. Çift tahakkuk kimliği, geçersiz tarih, negatif/eksik tutar, bilinmeyen para birimi, hassasiyet kaybı ve 5.000 satır sınırı fail-closed uygulanır.
2. `RentFollowupExport`: `Kira Raporları` ekranında yalnız şirket yetkili RPC çıktısını alır. İki **yerel CSV** sunar: gecikmiş+7 günlük manuel takip ve bütün açık kira vade envanteri. İstanbul tarihi, belge ve kiracı, nominal kalan brüt tutar; CSV formül enjeksiyonuna karşı kaçış ve banka teyidi yok ibaresi vardır. Otomatik borç bildirimi, tahsilat, icra, banka doğrulaması yapılmaz.
3. `rent-cash-flow-validation.ts`: Mevcut `get_rent_cash_flow_projection` RPC'sinin `report_date`, para birimi, 30/60/90/365 dönemleri, pozitif/net/KDV/brüt kuruş toplamları, birikimlilik ve belirsiz dönem sayısı çizimden önce doğrulanır. Bozuk veri gösterilmez. `RentCashFlowProjection` şirket/para birimi değiştiğinde eski state'i taşımamak için yeniden bağlanır.
4. `rent-receivable-horizons.ts`: Geçersiz rapor tarihi veya para birimi artık sahte sıfır vade sonucu gibi kabul edilmez. `RentReportManagement` bu geçersiz kaynaktan doğan hatayı ekranı çökertmeden görünür uyarıya çevirir.
5. `rent-collection-summary.ts`: Onaylı tahsilat, mahsup edilmiş/kullanılabilir bakiye, kalan alacak, gecikmiş alacak ve sayımlar `BigInt` kuruşla hesaplanır. Taslak ve iptal edilmiş tahsilat gelir sayılmaz. Post edilmiş her tahsilatta `allocated + available = posted amount` zorunludur. Aynı kimlik, eksik bakiye, geçersiz para birimi, tutarsız kuruş veya hatalı gecikme satırı varsa mali özet bloke edilir. Yetkisiz bakiyeler **sıfır yerine null/Yetki yok** olarak gösterilir.
6. `RentCollectionManagement`: Kayan noktalı JS reduce toplamları yerine kesin kuruş özetini kullanır. Veri uyuşmazlığı varsa yeni tahsilat/mahsup işlemi kullanıcı arayüzünde engellenir, açıklayıcı hata verilir. Sunucu RPC/RLS yetkileri esas olmaya devam eder.
7. `rent-collection-export.ts`: Yetki kontrollü ekranın yüklediği taslak/onaylı/iptal tahsilatlarının, izinliyse mahsup/kullanılabilir toplamların, banka teyidi **olmadığı** uyarısının nominal CSV çıktısı. Gelecek tarihli tahsilat, geçersiz yöntem ve nesne prototipinden gelen sahte ödeme yöntemi kabul edilmez. İlgili buton `RentCollectionManagement` içine eklendi.
8. Yeni testler: `rent-collection-followup.test.mjs`, `rent-cash-flow-validation.test.mjs`, `rent-receivable-horizons.test.mjs`, `rent-collection-summary.test.mjs`, `rent-collection-export.test.mjs`.
9. Kullanım, güvenlik, veri anlamı, rapor kapsamı ve üretim ön koşulları `RENT_FOLLOWUP_OPERATIONS.md` belgesinde açıklandı.

## Test ve doğrulama

- GitHub Actions `Historical FX verification`: `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- Bu devir dosyası yazılırken en son doğrulanmış işlevsel commit `e7c521ae7c07da62a4dd842a9260e1ce357b3544`; `48734575724` ve `48734582480` numaralı koşular **success**. Sonraki CSV tarih ve ödeme yöntemi sıkılaştırmaları için `d7df25ed` CI sonucunu yeniden sorgula; sonucu varsayma.
- Bunlar sentetik Node testleri ve üretim derlemesidir. Gerçek yetkili Supabase oturumu, canlı banka dekontu, müşteri tahsilat teyidi ve gerçek tarayıcı E2E bu turda yapılmadı.

## Önemli açık işler / sonraki çalışma

1. `d7df25ed` son CI kontrollerinin tamamını doğrula, başarısızsa hatayı ve testini düzelt.
2. Yetkili test kullanıcısıyla iki şirket, üç para birimi, çok tahakkuk, 1.000+ koleksiyon ve CSV içeriği uçtan uca UI testleri yap.
3. `RentCollectionManagement` sunucu RPC sonuçlarında 1.000 satır sınırını aşan dönemler için sayfalama veya sunucu toplam raporu geliştir. İstemci, eksik onaylı tahsilat bakiyelerini sıfır diye göstermez.
4. Alınan çek/senetler hâlâ yerel taslaktır. Kalıcı tablo ve RLS için `RECEIVED_INSTRUMENTS_DESIGN.md` şartnamesini izole Supabase üzerinde kanıtla; canlı migration yayınlama.
5. Banka ekstrelerinin gerçek kaynak doğrulaması/denetimli çek kapatma, belge arşivi, çok firma konsolidasyonu ve muhasebe fiş mutabakatı ayrı, yüksek riskli iş kalemleridir. İnsan onayı ve bankadan gerçek kanıt olmadan otomatik para kaydı oluşturma.
6. Hukuk, site yönetimi, personel ve ABİDİN ajan bölümleri bu çalışmalarla bitirilmiş sayılamaz.

## 11 Aralık — Dönem muhasebe raporları ve sonraki çalışmalar

Kira tarafındaki işlevsel güvenlik kontrollerinden sonra şirket ve para birimi bazlı mali fiş raporları güçlendirildi:

- `finance-trial-balance.ts` ve `finance-trial-balance.test.mjs`: Hesap bazında açılış + borç - alacak = kapanış, toplam borç/alacak eşitliği, negatif alacak bakiyeleri, mükerrer hesap reddi, iki ondalıklı TL/USD/EUR ayrımı ve formül enjeksiyonuna dayanıklı CSV. `FinanceTrialBalance.tsx` bu kontrolleri RPC yanıtı gösterilmeden uygular; veriler yalnız rapordur, muhasebe fişi yaratmaz.
- `finance-income-validation.ts` ve `finance-income-validation.test.mjs`: `get_finance_income_report` fonksiyonunun gelir/gider satırları ve toplamları yeniden doğrulanır. Sınıflandırılmamış hesap varken kesin dönem sonucu üretilmez. Negatif ters hareketler desteklenir. `FinanceIncomeReport.tsx` sınıflandırılmış hesap ve uyarıları CSV olarak dışa aktarabilir; resmi bilanço veya vergi beyanı niteliği yoktur.
- Raporlara eklendiği sanılmaması gerekenler: üretim RLS değişikliği, kalıcı alınan çek/senet, banka teyidiyle çek kapatma, çok-şirket konsolidasyonu, e-fatura, gider ayrıştırması, yasal bildirim, tam entegre belge arşivi.
- Uygulama yeni mutabakatlardan önce fail-closed davranır. Sunucu RPC ve şirket yetkileri değişmedi; canlı finansal veriler ile üretim Supabase migrasyonları aynı kaldı.

**Son işlevsel commit:** `becfd4e290b29df2e4789dce652554784e3ce628`. CI sonucu için GitHub Actions `48735085528` ve `48735093849` koşularını doğrula. Önceki `f93f8c09a` commit'inin `48735063880` ve `48735070560` testleri başarılıydı. Bu devir dosyasının kendi commit'i de ayrıca CI tetikler.

Bir sonraki iş: gerçek Supabase izinli oturumla kira ve muhasebe CSV ekranlarının tarayıcı E2E doğrulaması, bankada teyitli ödeme kanıtı şeması ve RLS izolasyon testleri; **üretime otomatik migration veya çek kapatma yok**.

## 11 Aralık 2026 — Kira tahsilatlarında 1.000 kayıt kısıtı ve şirket geçişi

- Geliştirme dalı `abidin/historical-fx-foundation`; temel sürüm `e3d45b5a19f4c5451219e48abb861cc65fe2de45`. Bu turda ilgili dosyalar `finance-pagination.ts`, `finance-pagination.test.mjs` ve `RentCollectionManagement.tsx` oldu.
- **Çözülen risk:** Supabase/PostgREST istemcisi varsayılan 1.000 satır üstünde kayıtları sessiz eksik döndürebilir. Kira tahsilatları, kira sözleşmeleri, taşınmazlar, kiracılar ve yetki varsa `get_rent_accrual_balances`, `get_rent_collection_balances` RPC sonuçları artık sabit ve şirket kapsamlı sıralamada **500 kayıtlık sayfalara ayrılarak** toplanır.
- **Güvenlik:** Sorgular her sayfada `company_id` filtresini korur veya şirket kapsamlı RPC yetkisine bağlıdır. `count: exact` istenir; eksik/bozuk/mükerrer ID, sayfa sayısı değişikliği, eksik exact-count, 20.000 satır limiti veya yetki hatasında **kısmi finansal toplam yerine hata** döner. Kaynağın eksik olduğu sırada finansal işlem yapılmaz.
- **Şirket geçişi:** `RentCollectionManagementInner` artık dış bileşende şirket kimliği anahtarıyla yeniden oluşturulur; önceki şirketin kiracı listesi, onay yetkileri, geçici form verisi veya tahsilat bakiyeleri diğer şirkete taşınmaz.
- **Testler:** 1.201 tahsilat, tam 500 ve 1.001 sayfa, mükerrer kimlik, RPC `accrual_id` anahtarı, eksik exact count, eşzamanlı değişen tablo sayısı, 20.000 üst limit, yetki hatası ve beklenmedik sayfa boyutu. Tüm kontroller sentetik Node testidir, gerçek yetkili tarayıcı testi değildir.
- **Son işlevsel commit:** `2f378d70cad83572b66f690fbe25c8d1b10d679d`. Yeni CI `npm ci`, test, TypeScript, lint ve build sonuçlarını GitHub Actions üzerinden yeniden kontrol et. Önceki `7043aed6376631efbe418cea2db251fba37380d7` için her iki CI kontrolü başarılıydı.
- **Üretim güvenliği:** Yeni migration, kredi tahsilatı, banka fişi, gerçek mali hareket veya canlı Supabase verisi değiştirilmedi. Yetkisiz tablo okumasına kapı açılmadı. Gerçek uygulama testini ve üretim rollback doğrulamasını ayrıca yap.

**Kalan kritik eksikler:** Kalıcı alınan çek/senet RLS defteri; gerçek banka kaynağı doğrulaması; şirketler arası mutabakat ve konsolidasyon; her kritik RPC için oturumlu yetki ve E2E testleri; büyük datasetlerde performans/indeks tasarımı. Bu çalışma yalnız kira tahsilatındaki sessiz veri eksilmesi riskini ele aldı.

## 11 Aralık — Kalıcı proje maliyet defterindeki 1.000 kayıt sınırı da giderildi

- `ProjectLedgerPanel.tsx` üzerinde eskiden `project_cost_documents` ve `project_cost_payments` için doğrudan `.limit(1000)` kullanılıyordu. Bu sınır aşılırsa eksik hareketlerle finansal toplam gösterilebiliyordu. Artık her iki şirket/proje/para birimi sorgusu `loadCompleteFinanceRows` ile **500'lük exact-count kontrollü sayfalarda** ve deterministik `tarih,id` sıralamasıyla okunuyor.
- Şirketin proje listesi `construction_projects` de tam sayfa yükleniyor; yeni proje açıldıktan sonraki liste güncellemesi de aynı yöntemi kullanıyor.
- Veri yükleme hatası, sayfa/ID tutarsızlığı veya 20.000 kayıt üst limiti durumunda `ledgerReady` false kalıyor ve proje raporu **sahte sıfır veya eski projeye ait toplam** göstermiyor.
- `summarizeProjectCosts` artık hesaplama hatasını React ekranını çökertmeden açık uyarıyla raporluyor; geçersiz kayıt olduğunda özet tabloları gizleniyor.
- `ProjectLedgerPanel` şirket anahtarıyla yeniden oluşturularak eski şirkete ait seçili proje, çek/ödeme satırı ve geçici form bilgilerinin yeni şirkete taşınması engelleniyor.
- **Güvenlik sınırı:** Proje/çek yazma RPC veya veritabanı RLS değiştirilmedi; banka ekstresiyle gerçek ödeme teyidi, çek kapatma veya muhasebe fişi oluşturulmadı.

**Son kod commit'i:** `328a4bd83e8106ce5ad7ac7484bb304b2d7776fa`. GitHub Actions sonuçlarını doğrula; Node testleri sayfalama yardımcı fonksiyonunu kapsar ancak gerçek Supabase/test hesabı üzerinde proje ekranı E2E henüz yapılmadı.

## 11 Aralık — Şirket değişiminde ek rapor mahremiyeti

- `FinanceTrialBalance` ve alt `FinanceIncomeReport` bileşenleri artık `companyId` anahtarıyla yeniden başlatılır; şirket değiştiği anda eski şirket mizanı/gelir-gider verisinin yeni şirket ekranında bir önceki isteğin sonucu olarak görünmesi önlenir.
- `RentReportManagement` şirket anahtarıyla yeniden oluşturulur; cari şirket yetkisi, kira özeti, alacaklar, kiracı riski ve öngörülen kira nakit akışı eski şirkete ait kalmaz.
- Proje kalıcı maliyet defteri de `ProjectLedgerPanel` şirket kimliği anahtarıyla remount edilir; kişiye/şirkete özgü mali sonuçlar korunur.
- Tüm korumalar ön yüz izolesi niteliğindedir. Kaynak erişimi yalnız sunucu RLS / şirket bazlı RPC tarafından yetkilendirilir.

Son güvenlik commit'leri: `33f9e18e3140d1bb8f827c1bd296b152eea224d4`, `a870626db72a792e693c8d4cf9c85915cc8167d5`. Her iki commit için GitHub Actions test sonuçları kontrol edilmeli. Üretim DB değişmedi.

## 11 Aralık — Verilen çek portföyü 1.000 satır sınırı

- `ChequePortfolio.tsx` şirketin `project_cost_payments` içindeki `kind=cheque` satırlarını ve `construction_projects` proje adlarını artık 500'er kayıtlık `exact count` kontrollü, şirket filtreli ve `tarih/id` istikrarlı sıralama üzerinden eksiksiz okur.
- Önceden açık `.limit(1000)` sınırına varınca modül kapatılıyordu; yeni yöntemle 1.001+ kayıt desteklenirken eksik/tekrarlı ID, değişen sayım veya yetki hatasında kullanıcıya güvenilir olmayan çek toplamı gösterilmez.
- Veri yine yalnız şirketin yetkili proje finans kayıtlarını gösterir. Çeklerin `cleared_date` alanı bankadan bağımsız teyit yerine geçmez. Alınan senet/çeklerin kalıcı banka tahsilatı bu geliştirmeyle açılmadı.
- Son kod commit'i `93e2248f9f52f53c73f9b436431363c6b7993bf7`; GitHub Actions test/tip/lint/build sonucunu doğrulamadan sürüm geçildi iddiasında bulunma. Canlı Supabase, gerçek banka kaydı ve `main` değiştirilmedi.
