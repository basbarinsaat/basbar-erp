# Değişiklik günlüğü

## 2026-12-14

- Site, Personel, Hukuk ve Bilgi Teknolojileri ekranlarına şirket ve departman yetkisiyle kalıcı iş takibi eklendi.
- ABİDİN, yetki kapsamındaki gecikmiş ve yaklaşan iş kayıtlarını kaynak numaralarıyla gösteriyor.
- Yönetim Paneli cari alacak, cari borç, banka ve kasa muhasebe bakiyelerini gösteriyor. Analiz ve Raporlara tamamlanan finans dönemleri için aylık ve yıllık karşılaştırma eklendi.

## 2026-12-13

- Cari Hesaplara seçili cari için açık fatura ve gecikmiş tutar görünümü eklendi. Cari kaydında sunucu hesap kodu teyidi ve rapor doğrulaması eklendi.
- Proje, çek portföyü, alınan çek/senet, çek inceleme ve banka risk ekranları kuruş hassasiyeti için PostgreSQL tutarlarını metin olarak okuyor.
- Cari Hesaplar ekranına tarih aralıklı dönem ekstresi, kaynak fiş, yürüyen bakiye ve CSV dışa aktarımı eklendi.

## 2026-12-09

- Kira raporlarına aktif kiracı sayısı, yaklaşan sözleşme bitiş adetleri ve kiracı risk düzeyi eklendi.
- Tarih ve tahsilat yüzdesi gösterimi Türkçeleştirildi. RPC hataları kullanıcıya Türkçe açıklanır.
- Temiz çalışma alanında Next.js rota tiplerini de üreten TypeScript kontrol komutu eklendi.
- Proje, veritabanı, güvenlik ve test takip belgeleri oluşturuldu.
- Kira raporuna şirket ve para birimi bazında yaklaşan onaylı artış takvimi eklendi. Takvim ilk 50 artışı yürürlük sırasıyla gösterir.
- Kira raporuna 30/60/90/365 günlük kesinleşmiş açık alacak vadeleri ve ayrı gecikmiş bakiye eklendi.
- Uygulama veritabanı şeması migration olarak sürüm yönetimine alındı. Ayrı Supabase projesinde kurulum ve kira raporu şirket izolasyonu doğrulandı.
- On iki tabloda rol bazlı görünürlük testi eklendi. RLS olay fonksiyonunun uygulama rollerine açık çalıştırma izni izole projede kaldırıldı.
- Kira nakit akışı için 30/60/90/365 günlük net, KDV ve brüt tahminler eklendi. Kesinleşmiş alacaklar ve hesaplanamayan dönemler ayrı izlenir.
- Gayrimenkul ve Kira bölümüne Yatırım Verimliliği sekmesi ve para birimi bazlı taşınmaz göstergeleri eklendi.
- Analiz ve Raporlar menüsüne şirket bazlı kira göstergeleri, yaklaşan sözleşme bitişi ve gecikmiş kiracı listesi eklendi.
- Yönetici raporuna tamamlanmış kira dönemleri için aylık ve yıllık tahakkuk ve tahsilat karşılaştırması eklendi.
- Yönetici kira raporuna seçili para biriminde şirketleri yan yana karşılaştırma eklendi.
- Finans ve Muhasebe bölümüne şirket kapsamlı, dengeli mali fiş kaydetme ve listeleme eklendi.
- Finans ve Muhasebe bölümüne tarih aralığına göre dönem mizanı ve CSV dışa aktarma eklendi.
- Kesinleşmiş mali fişlere gerekçeli ters kayıt ve terslenme durumu eklendi.
- Finans ve Muhasebe bölümüne şirket bazlı hesap planı ve pasif hesaba yeni fiş kaydını engelleyen denetim eklendi.
- Mizan görünümüne sınıflandırılmış gelir, gider ve dönem sonucu eklendi. Eksik hesap sınıfları listelenir.
- Banka ve Kasa menüsüne kesinleşmiş fişlerden hesap bakiyeleri ve son hareketler eklendi. Banka ve kasa türleri şirketin hesap planında tanımlanır.
- Cari Hesaplar menüsüne alıcı ve satıcı kartları, kesinleşmiş fişlerden bakiye ve hareket görünümü eklendi.
- Fatura ve Tahsilat menüsüne fatura fişi ilişkilendirme, vade takibi ve kısmi tahsilat/ödeme mahsubu eklendi.
