# BAŞBAR ERP — Yönetim Raporları ve Döviz / Geliştirme Kabul Notu

Tarih: 11 Aralık 2026
Repo: `basbarinsaat/basbar-erp`
Dal: `abidin/historical-fx-foundation`

## Kapsam
Mevcut **Analiz ve Raporlar**, **tarihsel TCMB USD/EUR** ve **proje tarihsel kur** arayüzlerinin kaynak ve hesaplama güvenliğini kapatmak. Yeni departman/modül açılmamıştır.

## Kod kapanışı (geliştirme ortamı)
- TCMB bülteninin kaynağı, URL'si, istenen/yayımlanan tarihi, USD/EUR alış/satış yönü, birimi ve 10 günlük geçmiş sınırı doğrulanır. Hatalı kur mali rapora giremez.
- Kuruş hesabı `BigInt` ile yapılır. Her olay kendi tarihsel bülteniyle çevrilir; proje maliyeti ile nakit çıkışı ayrı tutulur.
- Bozuk proje belgeleri rapor ekranını çökertmez. Referans değişikliği tarihsel raporun önceki hesaplamasını geçersiz kılar.
- 12 tamamlanmış kira ayı ve geçen yıl karşılaştırması kaynak satırlarıyla dört mali sütunda `BigInt` kuruş bazında mutabık olmalıdır. Mükerrer/eksik ay, bozuk tutar ve yanlış toplam reddedilir.
- Yönetici özetinde şirket ID, İstanbul rapor tarihi ve ay sınırları doğrulanır; farklı tarihlerdeki iki şirket özeti karşılaştırılmaz.
- Genel gecikmiş alacak ile kiracı riskleri arasında tutarlılık kontrolü vardır.
- `get_rent_tenant_risk_report` ve `get_rent_open_receivables` sonuçları PostgreSQL `jsonb` dizisidir; `SETOF` sanılıp PostgREST `.range()` ile hatalı sorgulanmaz. Tüm JSONB dönüşü, 20.000 satır limiti ve mükerrer ID korumasıyla okunur.
- Aynı JSONB düzeltmesi mevcut Kira Raporları ekranında da uygulanmıştır (yeni modül açılmamıştır).

## Doğrulanmış testler
- GitHub Actions `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`: `fffb8d615cb184e8cfff0d166c006f18f6d26b8c` için başarılı. Koşular: `48766189046`, `48766182190`.
- Vercel *geliştirme önizlemesi* aynı commit için `READY`. Bu durum gerçek kullanıcıyla uçtan uca tarayıcı kabulü yerine geçmez.
- İzole `basbar-erp-test` Supabase üzerinde `rent_reporting_history.sql`, `rental_company_isolation.sql` ve yeni `management_report_jsonb_acceptance.sql` SQL kontrolleri çalıştırıldı. İki şirketin yetki izolasyonu, TRY/USD/EUR ayrımı, gecikmiş alacak/kiracı riski ve 12 aylık veri kaynakları başarılı. Son SQL işlemi `ROLLBACK` ile bitti, oluşturulan test şirketleri sıfır kaldı.
- İşlevsel otomatik testler: `tcmb-fx.test.mjs`, `project-historical-fx.test.mjs`, `rental-history-validation.test.mjs`, `management-rent-validation.test.mjs`, `jsonb-report-rows.test.mjs`.

## Canlı kabulü için somut kalanlar
1. **Üretim şema farkı**: Salt okunur metadata kontrolünde üretim Supabase'de `public.get_rent_reporting_history(uuid,text)` **mevcut değil**; izole testte mevcut. Onaylı migration/rollback planı ve üretim RPC izin kabulü gerekir. Üretime burada migration uygulanmadı.
2. **Gerçek tarayıcı kabulü**: Korumalı Vercel önizlemesine BAŞBAR ve BAŞBAR YILMAZ yetkili hesaplarıyla girilerek ekran, hata/yetki, şirket geçişi, kur servisi ve 12 aylık rapor kontrolü bu oturumda gerçekleşmedi. `READY` tek başına E2E değildir.
3. **Gerçek kaynak mutabakatı**: TCMB erişimi, resmi bülten günü ve şirketin gerçek raporları yetkili kullanıcıyla kontrol edilmedi. İzole ve sentetik kabul, gerçek veriye ilişkin beyan değildir.
4. Geliştirme önizlemesinin hangi Supabase projesine bağlandığı, ortam değişkeni Vercel tarafından şifrelenmiş sunulduğu için kesin doğrulanamadı. Üretim verisi üzerinde test/yazma yapılmadı.

**Karar:** Bu kapsamdaki kaynak kod ve sentetik/izole doğrulamalar başarılı; **üretim kabulü ve canlıya hazır durum henüz tamamlanmış değildir**. Kalanları üretim mali kayıtlarına yazmadan, ayrı kontrollü yayın ve oturumlu kabul adımında tamamlayın. Bu açık işler dışında yeni kod geliştirme gereksinimi doğrulanmadıkça yeni modül eklemeyin.
