# BAŞBAR ERP — Geliştirme devir notu (10 Aralık 2026, akşam)

## Güvenilir GitHub konumu

- Depo: `basbarinsaat/basbar-erp`
- Geliştirme dalı: `abidin/historical-fx-foundation`
- İnceleme tabanı (bu tur öncesi): `75631e9d80949b8e45dd9f5909a544eaff4ed7b1`
- Bu turun işlevsel son commit'i: `d1617c450c014bbb2542dadc39fe3161af6f6e4e`
- Bu turda 19 commit ile 8 uygulama/test dosyası değiştirildi.
- PR #22 geliştirme dalını içerir; varsayılan `main` dalına doğrudan kod yazılmadı.

## Bu turda eklenenler

1. **Maliyet ve ödeme girdi doğrulamaları:** `project-costs.ts` ve `project-historical-fx.ts` içinde kayıt/kimlik türü, pozitif tutar, çek vadesi ve ödeme/kapanış tarihleri rapor kesiminin ilerisinde olsalar bile doğrulanır. Yanlış kayıtlar raporu sessizce eksiltmek yerine hata üretir.
2. **Tarihsel TCMB raporları:** `historicalXmlUrl(rateDate)` ile kaynağın bülten tarihine ait tam URL eşitliği aranır. 10 günü aşan eski kur, mükerrer/bozuk kayıt ve geçersiz kur tipi reddedilir; `BigInt(0)` ile TypeScript hedefi korunur.
3. **Şirket bazlı mutabakat:** `bank-reconciliation.ts`, başka şirketin aynı ödeme ID'si veya bozuk banka satırları nedeniyle seçili şirketin eşleştirme adaylarını kaybetmesini engeller.
4. **Banka CSV aktarımında bağlam koruması:** `BankStatementImportPanel.tsx` dosyayı şirket, hesap ve para birimine bağlar; seçim veya yetki bağlamı değişince eski dosyanın görüntülenmesi ve onayla aktarılması engellenir. Boş CSV satır kümesi kabul edilmez. Bu kontrollerin sunucu RLS'sinin yerine geçmediği unutulmamalıdır.
5. **Gelecek nakit çıkışı:** `ProjectCostWorkbench` salt okunur/sadece tarayıcı taslağında ödenmemiş verilen çekleri vadesi geçmiş, 0–7, 8–30, 31–60, 61–90, 90+ gün gruplarında gösterir. Aynı çek bir gruptadır. Banka hareketi veya proje maliyeti oluşturmaz.
6. **Regresyonlar:** Şirketler arası aynı ID, geçersiz gelecek kayıt, çek vade sınırları, geçersiz TCMB kaynak tarihi ve gerçek ödeme tarihine göre geçmiş raporlama testleri genişletildi.

## CI / doğrulama

- Kod değişiklikleri push edilerek GitHub Actions `Historical FX verification` iş akışı tetiklendi. `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` aşamalarını içerir.
- Ara commitlerdeki TypeScript hatası (ES2017 hedefinde `0n` literal) `82af843` ile düzeltildi.
- Ara commitlerdeki `react-hooks/set-state-in-effect` lint hatası `6f95b5d` ile düzeltildi.
- `d1617c4` için CI sonuçlarını bu dosyanın yazıldığı anda ayrıca kontrol edin; commit atarken derleme başarısı varsayılmadı. Son başarılı önceki commit: `4b47200165031c81182604356fe6994d783f532a`.
- Node testleri sentetik veri kullanır. Gerçek Supabase yetkili kullanıcı oturumu, bankadan doğrudan teyit ve tarayıcı uçtan uca işlem testi bu turda yapılmadı.

## Üretim güvenliği

- Canlı Supabase, finans kayıtları, gerçek banka hesapları, kullanıcı izinleri ve çek kapanışları bu turda değiştirilmedi.
- Banka CSV kayıtları hâlâ `unverified` statüsündedir; banka importu otomatik çek kapatma, gelir/gider veya muhasebe fişi oluşturmaz.
- TCMB yönetim raporu, resmî muhasebe kur farkı kaydı değildir.
- Proje maliyeti ve vade ekranındaki yerel taslak veriler tarayıcı kapanınca kaybolur; üretim kalıcı proje defterine bağlı değildir.
- Üretim veritabanına migration uygulamadan önce bağımsız şema diff, migration-history, yedek ve geri alma doğrulaması gerekir.

## Sonraki geliştirme akışı

1. En son CI koşusunun test, tip, lint, build aşamalarını doğrula; kırık olanı düzeltmeden ilerleme ilan etme.
2. Banka ekstresi için yetkili test hesabıyla şirket/kod/para birimi geçişleri ve dosya-seçim yarışlarını tarayıcıda sınama.
3. Verilen çekler dışındaki alınan çek/senet veri modelini ve RLS kapsamını ayrı geliştirme olarak tasarla; teyitsiz kayıttan otomatik tahsilat yapma.
4. Üretim dışında proje defteri ile maliyet/çek raporu şirket bazlı ilişkilendirmeyi ve kontrollü konsolidasyonu geliştir.
5. Codespaces 3000 portu ve gerçek oturumlu tarayıcı testi burada yapılmadığından çalışan URL iddia etme.

## Yürütme kuralı

Canlı finansal verileri değiştirme, kayıtları silme, güvenlik kontrollerini devre dışı bırakma. Geliştirmeyi bu daldan sürdür; kod ve testleri GitHub'a kaydet; mevcut PR incelemesi tamamlanmadan `main`'e zorla taşıma.

## İkinci geliştirme oturumu — 10 Aralık 2026

- Başlangıç noktası: `8b5a2d33b7f7e5757a93dea6a19d5f91db9b9f6e`.
- Son doğrulanmış işlevsel commit: `6e0608c80dcc8705633eac49cc3908a23abde6e0` (GitHub Actions koşuları `48642416671` ve `48642429315`, her ikisi de başarıyla tamamlandı).
- Yeni dokümanlar: `RECEIVED_INSTRUMENTS_DESIGN.md` ve `TEST_REPORT.md` ek notları.
- Şirket/para birimi değişiminde banka ön izlemesi ile kalıcı ekstre aktarımında client state yeniden oluşturulur. Aynı anda seçilen farklı CSV dosyalarının önceki asenkron okumaları yeni seçimleri ezemez. Başlıktan ibaret CSV reddedilir.
- Verilen açık çeklerin proje maliyeti vade takvimi ve banka/çek mutabakat risk raporu için iki **salt okunur CSV** çıktısı vardır. Hesaplar para birimi bazlı, Excel formül enjeksiyonuna dayanıklı, banka teyitsizliğini açıkça belirtir.
- `ChequePortfolio` ile `BankReconciliationRiskDashboard` şirket değişiminde eski component state'i taşımayacak şekilde güncellendi.
- Alınan çek/senet portföyü `received-instruments.ts`, `ReceivedInstrumentDraft.tsx` ve `received-instruments.test.mjs` üzerinden geliştirildi. `Çek ve Senet` menüsünde verilen çek listesinden ayrı yerel taslak olarak görünür. TRY/USD/EUR + 30/60/90 günlük vade, temsili veri, ekleme/kaldırma ve CSV dışa aktarımı vardır; **kalıcı değildir ve tahsilat kanıtı değildir**.
- Yeni gerçek banka API bağlantısı veya alınan çek/senet veritabanı migration'ı **eklenmedi**. Kalıcı modelin RLS, inceleme, banka kanıtı ve audit şartları ayrı dokümanda tasarlandı.

**Sıradaki işler:** Yetkili kullanıcıyla gerçek tarayıcı akışını test et; banka aktarımında farklı şirket/hesap, iki CSV'nin hızlı seçimi ve vade takvimi CSV'sini doğrula. Kalıcı alınan çek/senet modelini önce izole Supabase proje şeması ve RLS testleriyle geliştirmeden üretime geçirme. Üretim migration geçmişinin ve yedeğin durumu doğrulanmadan `supabase db push` çalıştırma.
