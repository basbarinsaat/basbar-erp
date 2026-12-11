# BAŞBAR ERP — Mevcut Modülleri Bitirme Planı (Kapsam Sabitlendi)

Tarih: 11 Aralık 2026. Geliştirme dalı: `abidin/historical-fx-foundation`.

**Karar:** Önce başlamış olduğumuz modülleri eksiksiz, güvenli ve kullanıcı kabulüyle tamamla; **yeni departman/modül başlatma**. Site yönetimi, hukuk, bordro, insan kaynakları, yeni ABİDİN ajan iş akışları ve bağımsız yeni alt sistemlere geçme. Bunlara daha sonra kullanıcıyla birlikte, kullanıcı kodları yazarak başlanacak.

Bu plan mevcut tamamlanma durumunu olduğundan ileri göstermemek içindir. CI başarısı ≠ üretime hazır ERP.

## Bitirilecek mevcut modüller ve kabul şartları

| Mevcut modül | Şu an yapılanlar | Tamamlandı sayılması için kalan şartlar |
|---|---|---|
| Kira ve gayrimenkul | Taşınmaz, kiracı, sözleşme, kira tahakkuk ve tahsilatı, artış, rapor, vade ve CSV ekranları | Onaylı artışların tam kayıt görünümü, açık dönem tahakkuk mutabakatı, RLS yazma/okuma senaryoları, aynı şirket–farklı para birimi testleri, gerçek tarayıcı kabulü |
| Finans ve muhasebe | Hesap planı, mali fiş, ters kayıt, mizan, gelir-gider, banka/kasa, cari ve fatura açık kalemlerinin ilk işlevleri | Çift taraflı kayıt, mahsup ve geri alma testleri; banka hareketiyle fiş kanıt sınırı; 2 şirket–3 döviz senaryoları; eksik fatura/cari iş akışları ve veri temizliği |
| Proje ve maliyet | Yetkili proje defteri, maliyet–nakit–çek ayrımı, tarihsel vade ve CSV | Gerçek kaynak belge/ödeme ilişkilendirmesi, kısmi mahsup ve düzeltme/ters kayıt akışı, gerçek şirket test ortamı, büyük proje verisi |
| Banka ve ekstre | Kasa/banka görüntüleme, şirket bazlı CSV ön kontrol, doğrulanmamış ekstre arşivi, eşleştirme önerileri, denetimli inceleme | Gerçek banka teyidi için denetlenebilir kanıt ve insan onayı; çift firma RLS, mükerrer dosya/işlem, iptal/düzeltme ve uçtan uca güvenlik testleri |
| Çek ve senet | Verilen çeklerin vade portföyü, alınan çek/senet yerel taslağı, vade/CSV/JSON yedek, inceleme | Kalıcı alınan çek/senet DB şeması+RLS (önce izole ortam), senet durum olayları, gerçek banka kanıtı olmadan tahsil edildi/kapatıldı yazılmaması, testli geçiş |
| Analiz, yönetim raporları ve TCMB döviz | Şirket karşılaştırması, risk, kira geçmişi ve tarihsel kur analizleri | Kaynak/rapor tarihi, tutar kontrolü, kullanıcı karşılaştırma yetkisi, gerçek tarayıcı rapor kabulü ve kaynaklar arası mali mutabakat |

## Ortak bitiş koşulları (her modül için)

- [ ] İki şirket için ayrı RLS okuma/yazma ve farklı kullanıcı rolleriyle test. Bir şirketin kayıtları diğerinde görünmez veya güncellenmez.
- [ ] Para birimleri karışmaz, mali değerler tam kuruş hassasiyetiyle mutabık olur, geçersiz/eksik veri sıfır diye gösterilmez.
- [ ] Tam sayfalama ve sunucu sayımı; 1.000+ işlemde eksik rapor üretilmez.
- [ ] Hata, yükleme, boş veri, engellenmiş yetki, iptal ve tekrar işlem ekranları sınanır.
- [ ] Değişiklikler sentetik regresyon ve CI (`npm test`, `typecheck`, `lint`, `build`) kontrollerinden geçer.
- [ ] İzole Supabase üzerinde migration, RLS ve rollback provası yapılır; canlı şema ve gerçek finans kayıtlarına onaysız dokunulmaz.
- [ ] Vercel önizlemesinde gerçek yetkili kullanıcı oturumuyla işlemler test edilip kabul edilir.
- [ ] Teknik rapor, kurtarma planı ve modülün kalan sınırlamaları kayıt altındadır.

## Öncelik sırası

1. **Mevcut kodu kapat:** Eksik listeleme, sessiz veri kesilmesi, şirket geçişi, hatalı hesap ve açık hata yönetimi. Kira artışlarında 50 kayıt üstünü de kullanıcıya göster.
2. **Banka/çek/senet kalıcılığını güvenle tamamla:** Önce izole şema ve RLS, sonra insan onaylı banka kanıt akışı. Canlı veri üzerinde otomatik çek kapatma veya tahsilat yok.
3. **Finans, cari, fatura ve proje mahsuplarını mutabık hale getir.** Fişin iki kez yazılmaması, para birimi ayrımı, geri alma kaydı.
4. **Gerçek oturumlu test, veri koruma ve pilot kabul.** Kritik ekranda bağlanamayan/henüz kurulmamış kaynak varsa tamamlandı işareti verme.
5. **Ancak mevcut modüller kabul edildikten sonra**, kullanıcıyla birlikte yeni modüllere başla.

## Bu çalışmanın ilk uygulaması

- `RentReportManagement` içindeki `ApprovedIncreaseSchedule` eskiden yalnız ilk 50 artışı listeliyor ve daha fazlasını görüntüleyemiyordu. `785d3fec52b5d23aa30e2a2aa2fa72fe3e134d01` ile şirket/para birimi/onay/vade kapsamlı **500 satırlık exact-count tam sayfalama**, 50'şer göster ve sonraki butonu eklendi. Bu yeni departman değil, var olan kira artışı ekranının tamamlanmasıdır.
- İlgili GitHub Actions koşularının sonucu ayrıca doğrulanacaktır.

## Bu oturumda bitirme kapsamındaki ilave düzeltmeler

- `1536df1f00ca969dadf94153f7a05afb41f95534`: `RentReportManagement` üzerinden kiraların açık alacak ve kiracı risk listeleri şirket kimlikli RPC'lerden **500'er satır, exact-count ve deterministik sıralamayla** yüklenir. 1.000 kayıttan sonra sessizce kırpılan listeyle vade raporu veya CSV üretilmez.
- `c949d1c8972fd1be31beb6147be756cfe27cb500`: Aynı koruma mevcut `ManagementReporting` içindeki kiracı riski raporuna uygulandı. Aynı kiracının farklı para birimi kayıtları ayrı `tenant_id|currency` anahtarı ile işlenir.
- `e34016570881545cb74a9dd9fcbaa2b348672f25`: Aynı kiracı/farklı para birimi ve mükerrer kiracı–para birimi için otomatik regresyon testi eklendi.
- Bu kod değişiklikleri mevcut kira/analiz modüllerinin tamamlanma eksiklerini giderir; **yeni departman açmaz**.
- Test koşularının sonuçları `TEST_REPORT.md` içine yalnızca GitHub Actions sonlandıktan sonra yazılacak. Gerçek Supabase iki şirketli oturum testleri açık kaldıkça bu modüller henüz tam kabul edilmiş sayılmaz.
