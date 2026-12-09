# BAŞBAR ERP geliştirme kuralları

- Uygulama `basbar-app/` altındadır. Bu klasörün Next.js talimatlarını da uygula.
- Şirket kapsamını veri sorgularında, ilişkilerde ve yetki kontrollerinde koru. Tarayıcıdaki rol kontrollerine tek başına güvenme.
- Mevcut RLS, rol kontrolleri ve kritik işlem denetim kayıtlarını koru. Migration değişikliklerini izole ortamda doğrula.
- Finansal işlemlerde PostgreSQL numeric değerlerini kullan. TRY, USD ve EUR tutarlarını dönüşüm olmadan toplama. Eksik tutarı sıfır kabul etme.
- Türkçe arayüz ve Europe/Istanbul tarih esasını kullan. Kesinleşmiş mali kayıtların değişikliklerini iş akışı ve denetim kaydı üzerinden yönet.
- Gizli anahtarları ve gerçek şirket verilerini depoya ekleme. Test verilerini silme. Üretim dışındaki çalışmalarda izole Supabase projesi kullan.
- Geliştirme dalında derleme, tip ve lint kontrollerini çalıştır. Doğrulanan sonuçları TEST_REPORT.md dosyasına yaz.
