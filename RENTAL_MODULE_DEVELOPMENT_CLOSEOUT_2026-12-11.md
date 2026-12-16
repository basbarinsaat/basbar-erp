# BAŞBAR ERP — Kira ve Gayrimenkul Yönetimi Geliştirme Kapanışı

**Tarih:** 11 Aralık 2026
**Repo:** `basbarinsaat/basbar-erp`
**Dal:** `abidin/historical-fx-foundation`
**Kapsam:** Yalnız mevcut Kira ve Gayrimenkul Yönetimi bileşenlerinin derlenmesi, veri kaynağı bütünlüğü ve izole geliştirme kabulü. Yeni modül açılmadı.

## Bu çalışmada düzeltilenler

1. **Taşınmaz envanteri:** `PropertyManagement` 1.000 satırda kesilen ham sorgu yerine 500'er satırda exact-count kontrollü ve stabil ID sıralamalı `loadCompleteFinanceRows` kullanır. RLS ve `company_id` denetlenir. Şirket sahipliği, şirketin herhangi bir üyesinden değil yalnız **oturum açan kullanıcının** üyeliğinden okunur. Eski “durumlar güncellenemez” metni gerçek yetkili iş akışını anlatacak şekilde düzeltildi.
2. **Kiracılar:** `TenantManagement` tüm kayıtları exact-count paginasyonla yükler; şirket kimliği doğrulanır. Kayıt sırasında eşzamanlı çift tıklama kilidi ve oluşturulan/güncellenen ID teyidi bulunur.
3. **Sözleşmeler:** `LeaseManagement` tüm sözleşme, taşınmaz ve kiracıları eksiksiz sayfalar. Her sözleşmenin taşınmaz ve kiracı kimliği aynı şirkette olmalı. Kaydet/aktifleştir/kapat işlemleri tek seferde yürütülür, başarılı RPC UUID'si teyit edilir.
4. **Kira tahakkukları:** Tam ve stabil `company_id`/sözleşme/para birimi kapsamlı sayfalama, her tahakkukta tam kuruş bazında **net+KDV=brüt** doğrulaması. Oluştur/Onayla/İptal için anlık istek kilidi ve RPC UUID'si zorunlu. Sonuç belirsizse mükerrer gönderim, kullanıcı kayıtları tekrar yükleyip kontrol edene kadar engellenir.
5. **Kira artışları:** Bütün kira artış geçmişi ve ilişkili sözleşmeler eksiksiz sayfalanır. Tarih, tutar, durum, şirket ve para birimi doğrulanır. Oluştur/Onayla/Uygula/İptal kayıtları RPC kimlik teyitli; belirsiz sonuçta manuel inceleme zorunlu.
6. **Kira tahsilatları:** Önceki çalışma ile 20.000 güvenli sınırı olan şirket bazlı tam sayfalama; tam kuruş mahsup ve bakiye kontrolü, çift istek kilidi, başarısız/yanıtı belirsiz kayıt incelemesi zaten uygulanmıştır.
7. **Yatırım verimliliği:** `PropertyInvestmentReport` artık salt `Array.isArray` yerine ID, kod, tarih, para tutarları, değer artışı, yıllık brüt getiri, geri dönüş ve portföy payını kaynak metinlerinden **BigInt kuruşla bağımsız hesaplayıp doğrular**. Eksik değerler sıfır diye gösterilmez. 20.000 güvenli satır sınırı.
8. **Taşınmaz mali özetleri:** Defter ve piyasa değerlerinin şirket içi TRY/USD/EUR toplamları kayan nokta ile değil, BigInt kuruş bazında alınır. Hatalı/mükerrer kaynakta sahte para toplamı saklanır.
9. **Raporlar:** Önceki çalışma ile dört JSONB kira kaynağının (özet, açık tahakkuk, gecikme bandı, kiracı riski) şirket, rapor günü ve para birimi bazlı kuruş mutabakatı, 12 aylık tarihsel rapor ve nakit akışı doğrulaması tamamlanmıştı.
10. **Korumalı iş akışları:** Taşınmaz finansal değerleri/durumu, sözleşme aktifleştirme/kapatma ve diğer kritik mutasyonlarda başarılı sunucu kimliği olmadan kayıt onay mesajı verilmez.

## Otomatik / izole kabul

- GitHub Actions üzerinde `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` ve Next.js HTTP oturum koruması başarılı son HEAD üzerinde ayrıca doğrulanır.
- Yeni `rental-module-acceptance-contract.test.mjs` bütün kiracı/taşınmaz/sözleşme/tahakkuk/artış/tahsilat listelerinin tam sayfalama şartını kod değişikliklerinde korur.
- `property-investment-validation.test.mjs`, `property-inventory-summary.test.mjs`, `rental-ledger-validation.test.mjs` yatırım oranları, BigInt mali değerler, KDV toplama ve artış koşullarını sınar.
- `basbar-erp-test` izole Supabase üzerinde tam **6 SQL kabul dosyası** yeniden çalıştırılıp geçti:
  - `rental_company_isolation.sql` — çift şirket RPC izinleri;
  - `rental_table_access.sql` — 48 RLS erişim kontrolü ve 9 mali doğrulama;
  - `rent_reporting_history.sql` — 12 ay ve yıl karşılaştırmaları;
  - `rent_cash_flow_projection.sql` — 30/60/90/365 gün, KDV, artış;
  - `property_investment_report.sql` — getiri, eksik veriler, izinler;
  - `management_report_jsonb_acceptance.sql` — iki şirket, TRY/USD/EUR, açık alacak/vade/risk.
- Her bir SQL kabul dosyası `BEGIN / ROLLBACK` ile sentetik verileri geri alır; canlı mali kayıtlar değiştirilmedi.
- **Test ve üretim** kamuya açık çekirdek kira/taşınmaz tabloları arasında kontrol edilen 138 sütunun **isim/tip/nullability açısından 138/138 aynı olduğu** salt okunur katalog sorgusuyla doğrulandı. Bu durum migration ve fonksiyonların üretimde kurulu olduğunu kanıtlamaz.

## Canlıya geçiş için kesin, açık işler

1. **Üretimde 3 salt-okunur kira RPC'si bulunmuyor**: `get_rent_cash_flow_projection(uuid,text)`, `get_property_investment_report(uuid,text)`, `get_rent_reporting_history(uuid,text)`. Yalnız üç mevcut test migration'ının içeriğinden, kapsam ön kontrolü, SECURITY INVOKER ve anonim fonksiyon yetkisi korumasıyla `supabase/releases/rental_readonly_upgrade_candidate.sql` adayını oluşturdum.
2. Üretimin mevcut migration tarihi **iki kayıt**, izole projenin **22 kayıt**; geçmişi doğrudan `supabase db push` ile eşitlemek güvenli değil. Release adayı otomatik migration klasörü dışında duruyor. **Üretime henüz uygulanmadı.**
3. Yedek/geri yükleme provası, yetkili BAŞBAR ve BAŞBAR Yılmaz hesaplarıyla gerçek tarayıcı E2E, rapor ekranları ve ödeme/mahsup akışının gerçek şirket verileriyle mali kabulü yapılmadı.
4. **Banka kanıtı eksik**: kira tahsilatında `posted` olmak, fiili banka tahsilatının bağımsız kanıtı değildir; fiziksel dekont veya banka mutabakatı sağlanmadan böyle tanıtılmamalı.
5. 20.000 satır güvenli sınırından büyük şirketlerde arşiv/sunucu kısmi liste için yeni iş tasarımı gerekir. Sınırda veya üstünde geçersiz kaynak sahte tam rapor olarak sunulmaz.

## Teknik teslim kararı

**Mevcut kira ve gayrimenkul uygulamasının geliştirme/izole test kapsamı:** Tespit edilen listeleme, şirket izolasyonu, mali hesap ve mutasyon korumaları tamamlanmıştır. **Canlı üretim kabulü:** Üç eksik RPC'nin onaylı yayını, gerçek kullanıcı E2E ve banka kanıtı gerçekleşmeden %100 tamamlandı sayılmaz.

`main`, gerçek finans kayıtları ve üretim veritabanı şeması bu çalışma sırasında değiştirilmedi.
