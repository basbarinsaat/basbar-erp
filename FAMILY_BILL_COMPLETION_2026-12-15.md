# Aile ve Kişisel Finans — Ödeme Takvimi ve Kullanım Tamamlama (15.12.2026)

## Eklenen işlevler
- Geciken ve yaklaşan faturaların dönem bazlı görünümü. Aylık, üç aylık, yıllık ve tek seferlik kurum ödemeleri; ay sonuna denk gelen ödeme günleri doğru hesaplanır. Geçmişteki ödenmemiş faturalar sonraki döneme geçerken kaybolmaz.
- Her aile üyesinin **kendi** ERP içi hatırlatma tercihi (0–60 gün); tablolar yalnız yetkili kullanıcı oturumuyla erişilebilir.
- 12 aylık *.ics* ödeme takvimi: kullanıcı isterse telefon/Apple/Google/Outlook takvimine manuel içe aktarır; takvim alarmları harici takvim uygulamasında çalışır. Gönderim otomatik yapılmaz.
- Dönem bazında **ödendi** işareti: yalnız aynı aile ve aynı kuruma bağlanmış gerçek kullanıcı gider kaydının seçilmesiyle, açık onay ve RPC izin denetiminden sonra kaydedilir. Salt-okunur aile üyeleri işaretleyemez.
- Bir gider gerekçeli ters kayıtla düzeltilirse daha önce kurulmuş ödeme eşleştirmesi denetim izi korunarak geçersizleştirilir. Aynı dönem ve işlem için mükerrer onay önlenir.
- Aile ana sayfası ve Abonelik/Fatura alanında hatırlatma görünümü. 20 en son gecikmiş + 20 yaklaşan dönem görüntülenir; toplam gecikme sayısı tamamı üzerinden hesaplanır.

## Kontrol ve güvenlik
- Yeni aile ödeme tablolarında PostgreSQL RLS, yalnız aile üyelerine okuma, yalnız yetkili editörlere izin kontrollü ödeme bağlantısı ve kullanıcı bazlı tercih.
- Supabase **basbar-erp-test** projesine yeni migration kuruldu. SQL regresyonu mevcut faturayı ödeme, ilgisiz gider reddi, mükerrer bağlantı, yanlış vade, başka aileye erişim, ters kayıt sonrası ödeme işaretinin geçersizleşmesi ve audit senaryolarında geçti. Test vakaları `BEGIN/ROLLBACK` ile geri alındı.
- GitHub Actions koşusu [49551404617](https://github.com/basbarinsaat/basbar-erp/actions/runs/49551404617): 14 JS regresyon testi, tip kontrolü, lint, Next.js üretim derlemesi **başarılı**.
- Şirket muhasebesi, banka bakiyesi veya gerçek para transferi değiştirilmez.
- Aile Finans CSV, kart hareketi, gayrimenkul değeri ve kullanıcı tarafından işaretlenen ödeme **banka/kurum doğrulaması değildir**.

## Kalan harici koşullar
Banka API'lerinden hesap/kredi kartı hareketlerini otomatik çekme; İSKİ, İGDAŞ, elektrik dağıtım firmaları, GSM/ISS, GİB ve araç sigortası sağlayıcılarından otomatik borç/yenileme sorgusu; SMS/e-posta/web push gönderimi için gerçek sağlayıcı hesabı, yetkilendirilmiş API erişimi ve kullanıcı onayı gerekir. Bu erişimler olmadan canlı kurum bağlantısı veya ödeme talimatı varmış gibi gösterilmeyecektir.

Üretim migration'ı yalnız yeni `family_bill_settlements`, `family_reminder_preferences` ve bunlara ilişkin izin/RPC/trigger altyapısını ekler. Mevcut `family_transactions`, şirket ve gayrimenkul verisini güncellemez, silmez veya yeniden yazmaz.
