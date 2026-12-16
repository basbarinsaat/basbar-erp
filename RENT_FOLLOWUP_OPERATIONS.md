# BAŞBAR ERP — Kira Alacağı ve Tahsilat Takip İş Akışı

Tarih: 11 Aralık 2026. Bu belge geliştirme dalında geçerlidir; canlı finansal veritabanına yazma veya muhasebe fişi üretme yetkisi vermez.

## Tek şirket ve para birimi ilkesi

- BAŞBAR ve BAŞBAR Yılmaz ayrı `company_id` üzerinden sorgulanır. Satırlar yalnız yetkili şirketin sunucu tarafı `get_rent_open_receivables` RPC'sinden gelir.
- TRY/USD/EUR toplamları dönüşüm kuru uygulanmadan kesinlikle toplanmaz.
- Ön yüz onayı/filtreleri bir erişim kontrolü değildir. RLS ve şirket kapsamlı RPC yetkisi zorunludur.
- Export edilen CSV dosyaları isim, sözleşme, taşınmaz, tahakkuk, gecikme ve nominal bakiye gibi ticari ve kişisel bilgiler içerebilir. Dosyaları yalnız yetkili personele iletin.

## Alacak ve tahsilat arasındaki ayrım

1. **Kesinleşmiş açık kira alacağı:** `get_rent_open_receivables` RPC'sindeki mahsup sonrası `remaining_amount`. Vergi öncesi kira veya gelecekteki sözleşme geliriyle karıştırılmaz.
2. **30/60/90/365 gün vade projeksiyonu:** Bu açık alacakların belirli tarihlerde vadesi gelecek tutarı (birikimli). Ayrı panelde 0–7, 8–30, 31–60, 61–90, 91–365 ve 365+ gün **ayrık** dilimler gösterilir.
3. **Tahakkuk edilmemiş sözleşme projeksiyonu:** `get_rent_cash_flow_projection` üzerindeki olasılıksal gelecek dönem kira tahmini. Açık tahakkuklarla aynı kalemde toplanmamalı. Kaynak `report_date`, para birimi, net/KDV/brüt ve birikimli toplamlar artık rapor çizilmeden kontrol edilir.
4. **Taslak tahsilat:** Henüz muhasebe onaylı para değildir.
5. **Muhasebe onaylı tahsilat:** Şirket içi kaydın onayıdır; banka hareketinin doğrudan doğrulandığı anlamına gelmez.
6. **Mahsup:** Onaylı tahsilattan hangi kira alacağına ne kadar dağıtıldığını gösterir. Mahsup edilen ve kullanılabilir tutar toplamı onaylı tahsilat tutarıyla birebir uyuşmalıdır.

## Yeni indirilebilir raporlar

| Rapor | Kaynak | Kapsam | Sınır |
|---|---|---|---|
| Geciken ve 7 günlük kira takip CSV | Kira Raporları / `RentFollowupExport` | Gecikmiş ve 0–7 gün vade | Arama, SMS, icra, otomatik tahsilat başlatmaz |
| Tüm açık kira vade envanteri CSV | Aynı panel | Gecikmiş, 0–7, 8–30, 31–60, 61–90, 91–365, 365+ gün | Faiz, masraf, gelecek tahakkuk içermez |
| Kira tahsilat kayıtları CSV | `RentCollectionManagement` | Taslak, onaylı, iptal; yetkiliyse mahsup/kullanılabilir | BANKA KAYNAĞINDAN DOĞRULANMADI olarak etiketlidir |

Raporların hiçbiri otomatik mail/SMS, banka para çekimi, tahsilat kaydı, senet kapatma veya muhasebe fişi oluşturmaz. CSV kullanıcı tarayıcısında UTF-8 BOM ile oluşturulur ve elektronik tablo formülleri güvenli metne dönüştürülür.

## Veri tutarlılığı ve hata davranışı

- Sıfır, eksi, mükerrer tahakkuk, geçersiz tarih/para birimi, üçten fazla ondalık, güvenli kuruş hassasiyetini aşan değerler ve kesim tarihi bozuk raporlar **kısmen güvenilir sıfır toplam** gösterilmeden durdurulur.
- Geçersiz tek bir yetkili kaynak satırının bulunduğu durumda takip CSV'si dışa aktarılmaz; kaynağı düzeltmek gerekir.
- Mahsup özetinde eksik onaylı tahsilat bakiyesi ve `allocated + available != posted amount` şartı özetlemeyi durdurur. Bu, veri tutarsızlığında yeni ödeme işlemini de engeller.
- Mahsup bakiyelerine izin yoksa kullanıcının yetkisiz göreceği rakamlar `Yetki yok` olarak kalır; `0 TL` diye tahmin edilmez.
- Şirket/para birimi değişiminde önceki hesaplanan projeksiyon bileşeni yeniden oluşturulur. Eski şirket raporu yeni firma altında gösterilmez.

## Üretime geçmeden gerekenler

- Gerçek kullanıcı oturumuyla kira raporunun erişim kuralları, CSV çıktıları, iki firma geçişleri ve farklı para birimleriyle uçtan uca tarayıcı testi.
- Yetkili `get_rent_open_receivables`, `get_rent_receivable_aging`, `get_rent_cash_flow_projection` ve `get_rent_collection_balances` sonuçlarının aynı rapor tarihinde mutabakatı.
- Yasal faiz, gecikme bildirimi ve tahliye/icra işlemleri için ayrıca yetki ve insan onayı; sırf gecikme vadesinden hukuk işlemi otomatik türetilmez.
- Üretim migration geçmişi, yedek, RLS ve rollback kontrolü tamamlanmadan yeni veritabanı migration'ı uygulanmaz.

## Testler

`basbar-app/test/rent-receivable-horizons.test.mjs`, `rent-cash-flow-validation.test.mjs`, `rent-collection-followup.test.mjs`, `rent-collection-summary.test.mjs`, `rent-collection-export.test.mjs`. Otomatik GitHub Actions'ta `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` kontrol edilir. Gerçek banka kaynağı ve production migration doğrulaması bu testlerin kapsamında değildir.
