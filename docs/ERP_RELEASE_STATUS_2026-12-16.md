# BAŞBAR ERP — 16.12.2026 Release / Doğrulama Defteri

Bu dosya, üretim ortamında **gerçekten yayınlanan kod** ile üretim veritabanına **uygulanan şema** ve **henüz test edilmemiş kullanıcı iş akışlarını** ayrı tutmak içindir.

## Üretim ortamı

- Vercel proje: `basbar-erp`, production git dalı: `main`, adres: https://basbar-erp.vercel.app
- Production Supabase: `hpsyrxealsizqrxyjuoc`, Preview/Test Supabase: `vfdrmkxttwtolotxjcso`. Vercel production/preview ortam değişkenleriyle 16.12.2026 tarihinde eşleştirildi.
- Yeni finansal gerçek kayıtlar oluşturulmadı, silinmedi veya değiştirilmedi. Yeni veri tabanları başlangıçta boştu.
- Yalnızca ilgili yetkili kullanıcının manuel kaydetmesiyle kalıcı veri yazan modüller aşağıda belirtilir.

## Canlı arayüz

| Bölüm | Durum | Gerçek sınırlar |
|---|---|---|
| Yönetim Paneli | Finansal bakiyeler, şirket ve para birimi bazında salt-okunur | Banka teyidi değildir |
| Finans ve Muhasebe | Son mali fişler ve mizan salt-okunur | Kaynak RPC/rol yetkisi gerekli |
| Cari Hesaplar | Cari kartlar, bakiyeler ve son hareketler salt-okunur | Kaynak RPC/rol yetkisi gerekli |
| Fatura ve Tahsilat | Fatura ve mahsup izleme salt-okunur | Gerçek tahsilat kaydı işlemi yok |
| Banka ve Kasa | Muhasebe hesabı bakiyeleri salt-okunur | Ekstre eşleştirme/gerçek banka teyidi henüz yok |
| Çek ve Senet | Verilen proje çekleri, vade portföyü salt-okunur | Alınan çek ve senetler henüz yok; banka teyitsiz çek kapanışı yok |
| Proje ve İnşaat | Proje maliyet/ödeme izleme + yetkili manuel kalıcı giriş | Bağımsız belge ve banka teyidi otomatik değil |
| Personel Yönetimi | Şirket personel sicili, manuel denetimli oluşturma/güncelleme | Bordro, SGK, izin hakedişi henüz yok |
| Stok Yönetimi | Şirket malzeme kartları, atomik giriş-çıkış ve minimum stok | Tek stok havuzu; depo yerleri/maliyetleme yok |
| Hukuk ve Sözleşmeler | Genel sözleşme metadata sicili ve manuel durum takibi | İmzalı dosya içeriği ve hukuki geçerlilik doğrulaması yok |
| Site Yönetimi | Site kartları, bakım/temizlik/güvenlik iş emirleri, durum | Aidat/kira/bağımsız bölüm entegrasyonu yok |
| Analiz ve Raporlar | Finansal yönetim görünümü, mizan ve fatura raporları | Konsolide resmî mali tablo değildir |
| Sistem Ayarları | Finans, proje, personel, stok, genel sözleşme kaynak hazırlık denetimi | Sadece erişilebilirlik, veri doğruluğu/iş akışı testi değil |
| ABİDİN | İşlevsel yapay zekâ ajanı henüz yayımlanmadı | Üretimde API/ajan yürütme doğrulaması yok |

## Yeni üretim şemaları

- Proje maliyet defteri: `construction_projects`, `project_cost_documents`, `project_cost_payments`; test projesi migration kaynağından üretime uygulandı, RLS/anon erişimi ve çek kapanış RPC kapalı olması denetlendi. PR #62 ile `main` dalında sürümlendi.
- Personel sicili: `company_employees`, yetkili manuel create/update RPC. Test ve üretim migration başarılı; RLS/anon/doğrudan yazma kontrolleri. PR #63.
- Stok defteri: `company_stock_items`, `company_stock_movements`, satır kilidiyle atomik miktar güncelleme, denetim, RLS. PR #64.
- Genel sözleşme metadata sicili: `company_contracts`, durum takibi, RLS. PR #66.
- Site işleri: `company_sites`, `site_service_tickets`, RLS ve denetimli durum değişimi. PR #68.
- Altyapı kontrolleri: PR #61, #65, #67.
- Yetkili proje kalıcı kayıt ekranı: PR #69.

## Kalan kabul ve geliştirme işleri

1. **Üretim yetkili hesapla uçtan uca kabul:** Gerçek şirket seçimi, farklı şirket/rol izolasyonu, kayıt oluştur/güncelle/rapora yansıma, hata ve yeniden deneme testleri. CI ve Vercel READY bunların yerine geçmez.
2. **Bankacılık/Çek:** Banka ekstresi kanıt zinciri, iki kişilik inceleme, alınan çek/senet emaneti, gerçek tahsilat/banka teyit akışları henüz canlıya alınmadı. Test Supabase'de bazı göçler bulunmaktadır; üretime körlemesine kopyalanmamalı.
3. **Finans:** Belge/fatura/mizan tutar mutabakatlarının gerçek kayıtlarla onaylanması, muhasebe entegrasyonu.
4. **İK:** Bordro, izin ve SGK süreçlerinin ayrı hassas veri politikaları.
5. **Stok:** Depo/şantiye lokasyonları, transferler, satın alma ve proje maliyeti bağlantıları.
6. **Hukuk/Site:** İmzalı dosya arşivi, iş emri atamaları; site giderleri mali kontrolle ayrıca tasarlanacak.
7. **ABİDİN:** Ajan orkestrasyonu, eylem izinleri, onay ve tam izlenebilirlik.
8. **Kapsam dışı:** Kira, taşınmaz, araç ve aile modüllerine yeni geliştirme yapılmaması talimatı devam ediyor.

## Yayın güvenliği

- Bağımsız banka kanıtı olmadan çek otomatik kapanmaz.
- RLS ve şirket bazlı doğrulamalar kapatılmaz.
- Var olan finansal kayıtlar sessizce değiştirilmez; üretim yönetim arayüzü manuel işlem onayı olmadan yazma yapmaz.
- Yeni SQL önce test Supabase üzerinde çalıştırılıp izinler doğrulanır.
- **GitHub Actions/TypeScript/Lint/Build başarılı ve Vercel READY** kodun derlendiğini gösterir; iş kurallarının gerçek kullanıcıyla uçtan uca doğru çalıştığını kanıtlamaz.
