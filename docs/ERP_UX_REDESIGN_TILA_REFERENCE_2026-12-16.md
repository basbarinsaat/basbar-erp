# BAŞBAR ERP — Kullanım Deneyimi Yeniden Tasarımı
**Tarih:** 16 Aralık 2026
**Durum:** Tasarım taslağı; üretime taşınmış arayüz değişikliği değildir.

## Neden değişiyoruz?
Mevcut uygulama kullanım sırasına göre değil, birbirinden kopuk modüllere göre büyüdü. Ana menüde gereğinden fazla ilk seviye seçenek var. Finans, banka, cari, çek ve fatura ilişkisi kullanıcının zihninde parçalanıyor. Kullanıcının açık geri bildirimi: “Çok karışmaya başladı, buradan neredeyse hiçbir şey anlamıyorum.”

## İncelenen referans
- TİLA resmî eğitim merkezi: https://www.tila.com.tr/Egitim_merkezi.aspx
- TİLA modül karşılaştırma tablosu: https://www.tila.com.tr/Program_Ozellik_Tablosu.aspx
- Yayımlanmış eğitim videoları listesi: https://www.dailymotion.com/user/TilaYazilim/videos
- Önemli sınırlama: Eğitim merkezi videosunun tüm oynatımları bu incelemede izlenemedi. İşlevsel gruplama kaynakların görülebilen listesine dayanır; tek tek video ekranının aynen kopyalandığı iddia edilmez.

## Birinci seviye menü (6 başlık)
1. **Ana Sayfa** — yalnız seçili şirketin gerçek özetleri, son hareketler, açık işler, uygulamanın sağlık durumu.
2. **Finans Yönetimi** — Cari Hesaplar, Faturalar, Tahsilat/Ödeme, Banka, Kasa, Çek/Senet, Muhasebe, Raporlar.
3. **Proje Yönetimi** — Projeler, Proje Giderleri, Hakedişler, Tedarik, Stok/Depo, Proje Raporları.
4. **İdari Yönetim** — Personel, Site Operasyonları, Genel Sözleşmeler, İnsan Kaynakları raporları.
5. **Raporlar** — şirketler arası birleşik bakiye değil, şirket seçimine tabi merkezi rapor ekranı.
6. **Sistem ve Yetkiler** — şirket kartları, kullanıcılar, yetkilendirme, işlem günlüğü, altyapı kontrolleri.

**ABİDİN:** Ana sayfada görev/asistan bölümü; uygulamayı boğan başlı başına ayrı muhasebe modülü olarak değil, yetkili eylemlere bağlanan yardımcı katman. Mevcut bağımsız ajan işlevleri henüz üretime hazır değildir.

**Beklemeye alınanlar:** Kira, Taşınmaz, Araç ve Aile fonksiyonlarına yeni geliştirme/taşıma yapılmaz. Mevcut kayıtları veya kullanıcı erişimini hiçbir sessiz işlem değiştirmez.

## Tek biçim: Kart → İşlem → Hareket → Rapor
Her alt modül aynı dört sekmeyle açılır:
- **Kartlar:** müşteri, tedarikçi, banka hesabı, çek, proje, stok ya da personel ana kaydı. Arama ve yeni kart oluşturma.
- **İşlemler:** yetkili manuel yeni hareket. Tek tutar, tarih, şirket, kaynak ve ilgili kart seçimi.
- **Hareketler:** bu karta bağlı kronolojik ve filtrelenebilir işlem geçmişi.
- **Raporlar:** seçili şirket/dönem/para birimi için anlaşılır özet ve dışa aktarma.
Yalnızca menüyü değiştirmek yetmez: sayfalarla birlikte işlem/rapor bağlantıları da uçtan uca kurulmalıdır.

## Finans örnek kullanıcı yolculukları
- *Cari hesabı aç:* Finans → Cari Hesaplar → Kartlar → “Yeni Cari”; açılan cari kartında “Hareketler” ve “Ekstre” bölümleri.
- *Fatura gir:* Finans → Faturalar → İşlemler → “Alış Faturası”; cari ve proje bağlantısı; kayıtta beklenen muhasebe etkisi açıkça gösterilir, çifte kayıt önlenir.
- *Banka ödemesi:* Finans → Banka → İşlemler → “Ödeme”; banka hesabı, cari, belge, döviz, işlem tarihi; kayıttan önce özet ve yetki onayı.
- *Verilen çek:* Finans → Çek/Senet → İşlemler → “Çek Düzenle”; proje/cari/banka bağı; durum “Düzenlendi → İncelemede → Bankaca doğrulandı”. Şu an bağımsız banka teyidi olmadığı için otomatik kapanma YOK.
- *Alınan çek/senet:* Finans → Çek/Senet → Kartlar; alınan belgeler ayrı emanette; bankaca doğrulanmamış belge tahsilat olarak raporlanmaz.

## İnşaat özel ihtiyaçları
- Proje kimliği, şantiye, hakediş, imalat kalemi, malzeme tüketimi ve tedarikçi hareketleri arasındaki ilişki kart temelli tasarlanacak.
- “Belgelenmiş gider”, “ödenen tutar” ve “henüz kapatılmamış çek” ayrı KPI'lar. Birbirine toplanmaz.
- Stok havuzundan şantiye deposuna/imalat kalemine malzeme çıkışı ve proje maliyetine bağlanma sonraki sprinttir; mevcut tek havuzlu stok kayıtları silinmez.

## Tasarım ilkeleri
- Her zaman üstte **aktif şirket** gösterilir. Şirket değişince seçim, form, taslak ve önbellek sıfırlanır.
- Her formda yalnız gerekli alanlar; ayrıntılar açılır bölümlerde. “Kaydet”, “İptal”, “Hareketi Gör” tutarlı konum.
- Liste sütunları: Kod, ad/taraf, tarih, tutar, durum, işlemler. Filtreler üstte; gereksiz renk/kart/kopya rapor yok.
- Yeni bir belge oluşturmak ile finansal sonuç doğurmak birbirinden ayrılacak ve açık etiketlenecek.
- Yetkisiz kullanıcı için sahte 0 TL yerine “Erişim yok”; eksik kaynak için “Kaynak doğrulanamadı”.
- İşlem geçmişi silinmez; muhasebesel düzeltme karşı kayıtlarla yapılır.
- RLS, şirket ayrımı, denetim günlüğü ve tutar hassasiyetleri korunur.
- Üretimde zaten yayımlanmış bölümler, yedek ve test olmadan silinmez/yeniden adlandırılmaz.

## Uygulama sırası
1. **Envanter:** mevcut menüler ve veri kaynaklarının nereye ait olduğunun matrisi; tekrarların ve sahte/boş ekranların işaretlenmesi.
2. **Tıklanabilir prototip:** öncelikle Finans Yönetimi menüsü ve Cari Hesap ekranı. Gerçek veri yazımı yok.
3. **Finans modülü:** cari kart → belge → tahsilat → banka hareketi → çek akışlarının sade ve tutarlı yönetimi.
4. **Proje modülü:** gider, ödeme, hakediş, tedarik ve stok bağlantısı.
5. **İdari modül ve raporlar.**
6. **Kabul testi:** BAŞBAR/BAŞBAR Yılmaz ayrımı, yetki senaryoları, tutar/para birimi, işlem onayı, düzeltme, kullanıcı erişilebilirliği; sonra aşamalı geçiş.

## Yayın koşulu
Yeni UX **ayrı feature branch/preview** ortamında hazırlanır. GitHub CI + Vercel build tek başına kabul testi değildir. Şirket verileri, kullanıcı izinleri ve rapor sonuçları gerçek kullanıcı ile doğrulanmadan mevcut canlı ekranlar kaldırılmaz. Ana `main` dalı ve üretim verileri bu plan belgesiyle değişmez.

## Hedef
Kullanıcı her iş için üç sorunun yanıtını aynı yerde bulmalı: **Kime/neye ait? Hangi işlem yapılacak? Sonuç nerede görülecek?**
