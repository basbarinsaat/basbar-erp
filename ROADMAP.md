# BAŞBAR ERP yol haritası

1. Sistem denetimi ve güvenlik. İzole Supabase ortamında şema geri yükleme ve kira raporu izolasyonu doğrulandı. Kalan fonksiyon yetkilerini ve tablo politikalarını işlev bazında incele.
2. Kira yönetimi. Rapor ekranı iki ayrı yetkili Supabase oturumuyla doğrulandı. 30/60/90/365 günlük projeksiyonu ve taşınmaz yatırım göstergelerini tamamla.
3. Yönetici raporları. Şirket bazlı görünümü ve yetkili konsolidasyonu geliştir. Şirketler arası işlemleri eşleştirip mükerrer hesaplamayı önle.
4. Finans ve muhasebe. Cari hesap, banka ve kasa, fatura, ödeme, çek ve senet, bütçe, mali tablo aktarımı ve vergi analizini ortak muhasebe modeliyle geliştir.
5. Diğer departmanlar. Proje ve inşaat, site, hukuk, personel, şirket yönetimi ve bilgi teknolojileri modüllerini sırayla entegre et.
6. ABİDİN. Kaynak gösteren yönetim raporları, uyarılar ve karar desteği ekle. Kritik veri değişikliklerinde yetkili insan onayını koru.

## 11 Aralık 2026 — Yol haritası gerçekleşme / açık iş ayrımı

- **Kira yönetimi ve yönetici raporları (kısmen geliştirildi):** Yetkili RPC'lerden 30/60/90/365 günlük kesinleşmiş açık alacak vade listesi, gecikmiş ve 7 gün içi manuel takip CSV, ayrı tahakkuk edilmemiş sözleşme nakit tahmini, validasyon ve kuruş hassasiyeti eklendi. Gerçek yetkili tarayıcı CSV testi ve birden fazla tarihin mutabakatı henüz eksik.
- **Finans/muhasebe (kısmen geliştirildi):** Kira tahsilatı/onay/mahsup durumları tutarlı kuruş özetleri ve CSV; mali fiş mizanın borç-alacak kontrolü ve güvenli CSV; hesap planı üzerinden gelir/gider sınıflaması ve sınıflandırılmamış hesaplar için kesin sonuç engeli tamamlandı. Bunlar **resmî bilanço veya mali müşavir onayı yerine geçmez**.
- **Çek ve senet (taslak/inceleme aşaması)** Verilen proje çekleri raporlanabilir. Alınan belgeler için tarayıcı taslağı ve izole ortamda doğrulanmış kalıcı muhafaza defteri vardır. Üretimde kalıcı defter kurulumu ve ayrı banka teyidi bekliyor.
- **Entegrasyonlar (açık)** Belge/ruhsat/fatura arşivi, otomatik banka kaynağı doğrulaması, elektronik faturalar, çift şirket konsolidasyonunda çapraz işlem eliminasyonu, bordro, site aidatı, sözleşme imzası ve ABİDİN ajan görev motoru henüz tamamlanmadı.
- **Üretim devreye alma (açık):** Geliştirme dalındaki CI başarısı gerçek veritabanı yetkisini veya canlı deployment'ı kanıtlamaz. `main` birleştirme, production migration ve otomatik finansal değişiklikler için bağımsız inceleme/geri dönüş ve yetkili onay gerekir.

Ayrıntılar `DEVELOPMENT_HANDOFF_2026-12-11.md`, `TEST_REPORT.md` ve `RENT_FOLLOWUP_OPERATIONS.md` dosyalarındadır.

## 11 Aralık 2026 — Yönetim için gerçekçi tamamlanma tahmini

Geliştirme dalı kaynak kodu, CI, güvenlik sınırları ve kalan işlerin kapsamı karşılaştırıldığında **yaklaşık %40 tamamlandı; %60 kaldı** tahmini kullanılır. Kapsamı eşit ağırlıklı modül sayısına veya commit adedine göre değil, iş büyüklüğü ve canlıda kullanılabilirliğe göre değerlendiren tablo, ağırlıklar ve kabul ölçütleri `ERP_PROGRESS_2026-12-11.md` belgesine eklendi. Bu yüzde resmi iş kabulü veya üretime geçiş hazır olma oranı değildir.

**Bu turda yeni:** `BankReconciliationRiskDashboard` daha önce çek, banka satırı ve inceleme için 1.000 limitinde hata veriyordu; artık şirket yetkisi doğrulandıktan sonra 500'er kayıtlık exact-count kontrollü sayfalar ve sabit sıralama ile tam yükleme yapılır. Böylece 1.001+ bankaya ait doğrulanmamış satırda eksik risk toplamı sunulmaz. Gerçek banka teyidi veya çek kapatma hâlâ yapılmaz.

## Cari, proje ve çek raporlarının devamı

- Cari hesaba mahsup sonrası açık fatura ve gecikmiş kalem görünümü eklendi. Cari dönem ekstresi hesap, tarih ve para birimiyle kesinleşmiş fişlere bağlandı. Üretim kurulumu ve şirketler arası eliminasyon bekliyor.
- Proje, banka ve çek ekranlarında PostgreSQL tutarlarının ondalık metin olarak okunması doğrulandı. Alınan çek/senet için geliştirme dalında ayrıca yetki kontrollü kalıcı muhafaza defteri bulunur. Üretim kurulumu ve bağımsız banka teyidi açık.

## Modül programı

| Modül | Geliştirme dalında | Kalan kabul ve iş akışı |
| --- | --- | --- |
| Yönetim, Şirket ve Analiz | Şirket ve üyelik yönetimi, cari/banka/kasa görünümü, kira ve finans dönemleri | Yetkili konsolide rapor, çapraz kayıt eşleştirme ve yükümlülük uyarıları |
| Finans, Cari, Fatura | Fiş, ters kayıt, mizan, gelir/gider, cari ekstre, açık fatura ve mahsup | Bütçe ve gerçekleşen, muhasebe aktarımı, vergi analizi ve e-fatura |
| Banka, Kasa, Çek ve Senet | Muhasebe bakiyesi, ekstre arşivi, çek portföyü, belge defteri ve inceleme | Bağımsız banka teyidi ve yetkili kapatma akışları |
| Gayrimenkul ve Kira | Envanter, tahakkuk, mahsup, yatırım göstergeleri ve projeksiyon | Üretim yedeği ve üç rapor fonksiyonunun kurulumu, gerçek veride kabul |
| Proje ve İnşaat | Proje defteri, maliyet ve fiilî nakit ayrımı, tarihsel kur ve çek incelemesi | Kaynak eşleştirmesiyle sözleşme, hakediş, fatura ve avans mutabakatı |
| Site | Bakım, denetim ve sakin talebi takibi | Site envanteri, aidat ve tahsilat iş akışları |
| Personel | İşe giriş, izin talebi ve eğitim takibi | İzin hakkı, özlük kaydı ve bordro |
| Hukuk ve Sözleşmeler | Sözleşme, dava ve uyum işi takibi | Yetki kontrollü belge arşivi, onay ve imza |
| Bilgi Teknolojileri | Olay, erişim incelemesi ve bakım takibi | Varlık envanteri ve hizmet seviyesi takibi |
| ABİDİN | Yetki kapsamındaki işlerin süre takibi ve kaynak numaraları | Yapay zekâ ile kaynaklı yönetim raporları ve insan onaylı karar desteği |
