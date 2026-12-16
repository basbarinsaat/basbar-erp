# Banka Ekstresi – Çek ve Proje Ödemesi Mutabakat Ön İzlemesi

**Durum (10.12.2026):** Kodda ve Codespaces ön izlemesinde çalışan, ancak hiçbir finansal kayıt oluşturmayan **salt-okunur, tarayıcı içi** CSV eşleştirme önerisi. Doğrudan banka bağlantısı/otomatik dekont çekme/otomatik çek kapatma değildir.

## Kullanıcı akışı

ERP → Proje ve İnşaat → Maliyet Kontrolü → örnek hareketleri yükle → Banka ekstresi altında **Temsili ekstre oluştur**. Sistem 400.000 TL banka ödemesi ve 600.000 TL verilmiş çek için hayali banka çıkış satırları üretir. Eşleşme önerileri çıkar, **fakat 600.000 TL çek hâlâ ödenmemiştir**; banka satırını yüklemek ve eşleşme bulmak bu durumu değiştirmez.

Gerçek CSV ön izlemesi yapılacaksa dosyanın başlığı **tam olarak** şöyle olmalı:

```csv
tarih;hesap;islem_no;aciklama;tutar;para_birimi
2026-12-10;BANKA-01;EXT-000001;Cek cek-1001;-600.000,00;TRY
2026-12-10;BANKA-01;EXT-000002;Musteri tahsilati;50.000,00;TRY
```

*Çıkış NEGATİF, giriş POZİTİF*. Tarih ayrıca GG.AA.YYYY olabilir; para birimi TRY/USD/EUR; bir dosyada en fazla 1.000 hareket ve 1 MB. Bir banka hesap adında tekrarlanan `islem_no` reddedilir. Aynı işlem numarası farklı banka hesaplarında varsa ayrı tutulur. Bu, gerçek bankanın tüm CSV şablonlarını otomatik tanıyacağı anlamına gelmez; her banka için güvenilir adaptör gerekir.

**Mahremiyet:** Dosya File API ile yalnız tarayıcı belleğinde okunur, herhangi bir arka uç servisine yüklenmez veya kalıcı saklanmaz. Seçilen şirket ve kullanıcı tarafından verilen hesap bilgileri bankadan doğrulanmış sayılmaz. Yalnız erişim izni olan bankacılık verileriyle işlem yapın. Bankadan alınan orijinal dökümü GitHub'ın açık deposuna koymayın.

## Eşleştirme koşulları

- Sadece şirket, para birimi, tam kuruş tutarı, **eksi yönlü banka çıkışı** ve olası tarih aralığı uyuşan hareketler adaydır.
- Ödeme kaydında banka hesabı tanımlıysa ekstre hesabı da aynı olmak zorunda. Kayıt hesabı belirtilmemişse aday **yüksek güvenli** olamaz.
- Verilen çek için banka tarihi çekin düzenlenme tarihinden önce olamaz. EFT/havale için sınırlı gönderim/postalama tarihi aralığı kullanılır.
- İlgili ödeme/çek referansı banka açıklamasında görünüyorsa referans uyuşması gösterilir, ancak otomatik onay yoktur.
- Aynı çıkışa birden fazla çek, aynı çeke birden fazla çıkış aday olduğunda **belirsiz** durumuna geçilir. Birini kendiliğinden seçmez; parçalı veya toplu ödeme ayrı mutabakat işidir.
- Banka hesapları ve belge kaynakları bağımsız doğrulanmadığından hiçbir öneri hukuki banka ödeme kanıtı değildir.

**Mutlak kural:** Eşleştirme önerisi maliyet, nakit çıkışı, cari borç-alacak, çek durumu veya muhasebe fişi değiştirmez. Ödenmemiş çek maliyettir/borçtur ama fiilî nakit çıkışı değildir. Banka teyidini yalnız bir muhasebe yetkilisi, orijinal bankadan doğrulanmış işlem, banka hesap mülkiyeti ve yetki/audit kontrolüyle ayrı bir gelecekteki akışta onaylayabilir. Aynı banka olayı çekin ödeme satırını ikinci kez tahsilat veya proje maliyeti olarak oluşturamaz.

## Sonraki geliştirme

Özel veri depolama + RLS; banka hesabı hak sahipliği + doğrulanmış kaynak; CSV/OFX/Excel banka adaptörleri; banka dosyası hash, satır tekil kimlik ve idempotent import; gerçek banka-kasa hesapları ve cari fişleriyle kontrol; yetkili iki aşamalı eşleştirme; çek iptali/karşılıksız/düzeltme/ters kayıt; çoktan-çoğa mahsup, iade, kesinti ve komisyon ayrımı; gün sonu mutabakat; otomatik testleri ve hukuki belgeleme.

**Canlı Supabase şemasına hiçbir ekleme uygulanmadı.**

## Kalıcı fakat henüz doğrulanmamış ekstre arşivi (10.12.2026)

**Banka ve Kasa** menüsüne \`BankStatementImportPanel\` geldi. Kullanıcı, mevcut şirket hesap planında \`bank\` olarak tanımlanmış hesabı seçer. CSV'de \`hesap\` sütunundaki değer **seçilen muhasebe hesap kodu** olmalıdır (örneğin 102). Her dosya tek hesap ve tek para birimindedir, en fazla 1MB/1000 satırdır. CSV browser'da SHA-256 ile kimliklendirilir; açık onaydan önce hiçbiri sunucuya aktarılmaz. Kaydet onaylandığında CSV'nin kendisi değil, normalize edilmiş işlem satırları ve hash/etiket Supabase'e RLS ile aktarılır.

Şirket değiştiğinde bu panel yeniden oluşturulur. Erişim/migration yoksa ekranda **kurulu değil** uyarısı çıkar ve dosya seçilemez. Ekstreler **unverified** (banka teyidi olmayan arşiv girdileri) olarak saklanır. Bu aşama bankadan çek ödeme teyidi değildir; muhasebe fişi veya proje nakdi oluşturmaz. Resmî banka teyidi, hesap sahipliği ve iki aşamalı mutabakat geliştirilene kadar manuel referansla çek kapatma RPC'si de devre dışı bırakılmalıdır. Gerçek ekstreleri açık GitHub deposuna kesinlikle göndermeyin.


## İki kişilik inceleme kuyruğu — doğrulanmamış banka arşivi (10.12.2026)

\`Proje ve İnşaat → Kalıcı Proje Kayıtları → Çek ve Banka Mutabakat İnceleme Kuyruğu\` ekranından bir yetkili, aynı şirkette ve aynı para biriminde bankadan çıkmış göründüğü arşiv satırı için öneri açar. Başka bir yetkili **İncelendi · Banka teyidi yok** veya **Eşleşmeyi reddet** kaydı oluşturabilir. Her ikisi audit log'a yazılır; belirsizlik, tekrar ve şirket yetkisi arka uçta kontrol edilir.

Bu modül gerçek banka ekstresinin doğrulaması değildir. Kayıtlar yalnızca \`unverified\` kaynaktan geldiğinden hiçbiri bankada gerçekten ödenmiş kabul edilmez. **Teklif veya inceleme finansal mutasyon değildir**; çek kapatma ve muhasebe fişi yaratma yetkileri eklenmedi. Kapatma API'si gerçek banka kaynağına bağlanmadan ve hukuk/muhasebe onayı oluşturulmadan açılamaz.


## 10 Aralık 2026 — Okunabilir banka/çek risk panosu

`Banka ve Kasa → Banka ve Çek · Mutabakat risk raporu` ekranı, mevcut şirketin RLS izinli proje çekleri, özel banka ekstre arşivi ve bağımsız mutabakat incelemelerinden **salt-okunur**, tarih kesimli rapor oluşturur. Rapora yeni borç, çek kapatma, cari, finans fişi veya proje maliyeti kaydetme yetkisi verilmez. Aynı nakit hareketi hem ekstre hem çek satırında bulunsa bile **bu iki tutar toplanmaz**. TL/USD/EUR ayrı tutulur. Vadesi geçmiş ve 0–30, 31–60, 61–90, 90+ günlük çekler kendi başlıklarında izlenir. Açık eşleştirme incelemesi ve iki kişi tarafından incelenmiş fakat bankaca doğrulanmamış eşleştirme açık çek yükümlülüğünden düşülmez.

Erişim veya canlı migration olmadığında gerçek veri özeti sunulmaz; `Temsili risk senaryosunu göster` düğmesi yalnız tarayıcı belleğinde örnek kayıtlar üretir. Tam tablo gelmezse (her kaynak için 1000 satır güvenlik sınırı) eksik toplamlardan yanlış karar vermemek adına gerçek rapor durdurulur. Bu aşamada banka hesabının/ekstrenin dış bankadan geldiği **doğrulanmadı**. Kaynak kanıtı için resmî banka API'si, hesap sahipliği doğrulaması, işlemlerin güvenli sunucu taraflı imzası ve bağımsız denetim akışı ayrı tamamlanmalıdır. Bu kaynaklar bağlanana kadar sistem gerçek ödeme onayı yapmaz.


## 10 Aralık 2026 – İlk proje kurulumu sırasında bile çek kapatma izni yok

`supabase/migrations/20261210151817_add_construction_project_cost_ledger.sql`
dosyasında ilk sürümden kalan `GRANT EXECUTE ... clear_project_cost_cheque`
satırı kaldırıldı. Serbest metin banka referansı gerçek bankadan bağımsız bir
ödeme kanıtı değildir. Dolayısıyla **yalnız proje migration'ı kurulu olan
veritabanında bile** anonim veya giriş yapmış kullanıcılar bu RPC'yi
çağıramayacak. `20261210151821_add_bank_statement_import_ledger.sql` aynı
REVOKE kuralını ayrıca yineler. İki kişinin incelemesi de çek kapanışı
yapmaz. Finansal kapanış için banka kaynağı doğrulaması, hesap sahipliği ve
ayrı onay modeli hâlâ eksiktir.

Bu düzeltme **ilerideki taze kurulumlar** içindir. İzole test DB'sinde
önceki migration zaten uygulanmış olup banka arşivi migration'ının
koruyucu REVOKE'u da yürürlüktedir. Halihazırda canlı Supabase projesine
proje/banka/çek şeması kurulmamış, gerçek mali kayıt değiştirilmemiştir.

## 15 Aralık 2026 — Belirsiz ekstre aktarımı için tekrar-gönderim kilidi

Banka ve Kasa içindeki `BankStatementImportPanel` mevcut işlevinde bir önemli koruma daha kazandı:

- Eşzamanlı iki kaydetme isteği bileşen içindeki senkron `writeLock` ile engellenir; yalnız React `busy` durumuna güvenilmez.
- PostgreSQL kesin retleri (`42501`, `22023`, `23505`) diğer bağlantı ve sunucu yanıtı belirsizliklerinden ayrılır.
- Ağ kopması, zaman aşımı, eksik yanıt veya bozuk RPC onayı sonrasında **aynı dosyanın yeniden gönderimi kilitlenir**. Önce şirket, banka hesabı, para birimi ve dosya SHA-256 kapsamlı, RLS denetimli arşiv sorgusu yapılır.
- Arşiv kaydı varsa dosya yeniden gönderilmez. Sorgu başarısızsa kilit açılmaz. Kayıt bulunmazsa bu, önceki isteğin tamamlanmadığının kesin kanıtı sayılmaz; kullanıcı arşivi ayrıca incelediğini belirterek yeni dosya seçebilir, otomatik tekrar denemesi yapılmaz.
- Yeni `bank-statement-import-validation` regresyon testleri kesin ret ile belirsiz sonucu ayırır ve arayüz güvenlik şartlarını korur.
- **Canlı üretim kapsamı:** 15.12.2026 itibarıyla `finance_bank_statement_imports` ve `finance_bank_statement_rows` tabloları henüz kurulu değil. Canlıya banka arşivi migration'ı uygulanmadı; finansal kayıt eklenmedi, silinmedi veya değiştirilmedi. Bunun için ayrı şema/güvenlik incelemesi ve açık yayın onayı gerekir.

