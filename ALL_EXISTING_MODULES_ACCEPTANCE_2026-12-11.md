# BAŞBAR ERP — Mevcut Modüller Ortak Kabul Raporu

Tarih: 11 Aralık 2026
Repo: basbarinsaat/basbar-erp
Dal: abidin/historical-fx-foundation

## Güvenlik ve kapsam

Yeni departman/modül açılmadı, main ve gerçek BAŞBAR / BAŞBAR Yılmaz finans kayıtları değiştirilmedi. Üretim Supabase migrasyonları uygulanmadı. İzole testlerde sentetik mali işlemler BEGIN/ROLLBACK ile geri alındı.

## Mevcut modüllerde bu turda tamamlanan kod düzeltmeleri

- Proje ve maliyet: Projelerin, maliyet belgelerinin ve ödemelerin seçili company_id, project_id ve currency alanları mali toplamlar görünmeden doğrulanır.
- Verilen çekler: Her çekin seçili şirketin yetkili proje listesine ait olduğu doğrulanır. Başka şirket veya bozuk proje referansı toplamları engeller.
- Kira ve raporlar: Dört farklı kira RPC kaynağı (şirket özeti, açık tahakkuk, vade bandı, kiracı riski) şirket ve rapor tarihi, kuruş hassasiyeti, 3 para birimi ve mükerrer kimlik açısından karşılaştırılır. Tutarsızlıkta eksik mali rakam sunulmaz.
- Yönetim raporu SQL kabulü: İzole veritabanında iki şirket ve TRY/USD/EUR açık tahakkuk, gecikmiş kira, vade ve kiracı riski doğrulandı.
- HTTP güvenliği: GitHub CI derlemesinden sonra gerçek Next.js sunucusunu 3000 portunda açar, login 200, oturumsuz ana sayfa 302/307 ve oturumsuz TCMB API 302/307 kontrolü yapar.
- Operasyon ön kontrolü: module_readiness_readonly.sql tablo, fonksiyon, RLS ve fatura RPC sürüm işaretini mali veri okumadan kontrol eder.

## İzole SQL kabulü

20 farklı SQL kabul dosyası başarıyla çalıştırıldı: finans yevmiye, ters kayıt, mizan, hesap planı, gelir-gider; banka/kasa, atomik hesap başlatma, cari hesaplar, fatura ve 101-fatura; proje maliyet defteri, banka ekstresi, çift aşamalı çek inceleme, alınan çek/senet muhafaza; kira nakit akışı, taşınmaz yatırım raporu, 12 aylık kira geçmişi, iki şirket RLS, tablo erişimi, yönetim JSONB raporu. Testler sentetik ve geri alınabilir niteliktedir.

## Şema / RLS hazırlık kontrolü

| Kapsam | İzole test | Üretim (salt okunur) |
|---|---:|---:|
| Ortak güvenlik | 2/2 | 2/2 |
| Kira ve gayrimenkul | 10/10 | 10/10 |
| Finans ve muhasebe | 5/5 | 5/5 |
| Fatura ve cari | 5/5 | 4/5 |
| Banka ve ekstre | 4/4 | 1/4 |
| Çek ve senet | 4/4 | 0/4 |
| Proje ve maliyet | 4/4 | 0/4 |
| Analiz ve döviz | 3/3 | 0/3 |
| **TOPLAM** | **37/37** | **22/37** |

Bu kontrol yalnızca kaynak nesnenin varlığı, RLS etkinliği ve fatura sürüm işaretini denetler; tam canlı kabul değildir.

## Üretim veritabanında doğrulanmış eksik nesneler

- Analiz: get_rent_reporting_history, get_rent_cash_flow_projection, get_property_investment_report fonksiyonları bulunmuyor.
- Proje: construction_projects, project_cost_documents, project_cost_payments tabloları ve create_construction_project fonksiyonu bulunmuyor.
- Banka: finance_bank_statement_imports, finance_bank_statement_rows tabloları ve import_finance_bank_statement fonksiyonu bulunmuyor.
- Çek: project_cheque_match_reviews, finance_received_instruments, finance_received_instrument_events tabloları ve register_received_instrument fonksiyonu bulunmuyor.
- Fatura: get_finance_invoice_overview üretimde hâlâ LIMIT 100 kullanıyor; test veritabanında source_row_limit=20000 işaretli yeni sürüm var.
- Üretim migration geçmişi 2, test geçmişi 22 satır. Tarihçe tek başına değişiklik planı değildir, şema farkı ayrıca incelenmelidir.

## Canlı kabulünden önce kapanması gereken sınırlar

1. Onaylı şema migration sırası; yedek, geri dönüş, RLS ve yazma izni kontrolü. Üretime onaysız migration uygulanmadı.
2. İki şirket ve üç para birimiyle gerçek yetkili kullanıcı girişli uçtan uca Vercel tarayıcı testleri; firma geçişi, rapor, CSV, hata ve yetki doğrulaması. Bu oturumda yapılamadı.
3. Banka dekontu ve kaynak sahipliği kanıtı, bağımsız ikinci kişi onayı, gerçek banka/fiş/çek mutabakatı. CSV veya kayıttaki cleared_date gerçek banka doğrulaması yerine geçmez; otomatik fiş ve çek kapatma açılmadı.
4. 20.000 fatura üstünde sunucu sayfalaması ve gerçek büyük veri performansı. Sınır aşımı şu anda eksik toplam yerine işlemi güvenle durdurur.
5. Yedekten geri yükleme provası ve üretim izleme/rollback kabulü.

## Sonuç

Kaynak kod ve izole SQL testlerinin kapsadığı değişiklikler güvenli geliştirildi; modüllerin gerçek üretim ortamında tam kullanıma hazır olduğunu ilan etmek yanlış olur. Bu raporun amaçlanan teslim biçimi açıkları gizlemeden, kod-kaynak kapanışını ve yetki gerektiren canlı yayını ayrı göstermektir.
