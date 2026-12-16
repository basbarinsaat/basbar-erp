# Proje durumu

9 Aralık 2026. İnceleme tabanı `abidin/rent-reporting`, commit `450f48a`. Ana dalın inceleme anındaki commit'i `4510fdb`.

Kira raporları mevcut Supabase fonksiyonlarıyla çalışır. Bu değişiklikte aktif kiracı sayısı, 30/60/90 günlük sözleşme bitiş adetleri ve kiracı risk düzeyi gösterilir. Tarihler ve tahsilat oranı Türkçe biçimlenir.

Canlı Supabase üzerinde salt okunur katalog ve örnek veri kontrolleri yürütüldü. Ayrı ücretsiz Supabase test projesi oluşturuldu ve uygulama şeması bu ortamda yeniden kuruldu. İki sentetik hesapla gerçek Supabase Auth tarayıcı testi geçti. Yönetilen yedekten geri yükleme bekliyor. Yaklaşan onaylı kira artışları şirket ve para birimi bazında listeleniyor. Nakit akışı tahmini, yatırım getirisi ve sonraki departmanlar geliştirme kapsamında açık.

Canlı projenin migration geçmişi inceleme sırasında boş döndü. Tarayıcıda sentetik oturumla şirket ve para birimi geçişleri doğrulandı.

Yerel PostgreSQL üzerinde canlı katalogdaki kira okuma kurallarıyla yedi sentetik rol senaryosu geçti. İzole Supabase üzerinde iki şirketin dört kira raporu fonksiyonuna erişimi ve şirket tablosu RLS kapsamı doğrulandı. On iki tablo için dört senaryolu okuma görünürlüğü testi geçti. Yazma politikaları ve diğer rol birleşimleri için kapsam genişletilebilir.

Rapor ekranı mahsup sonrası kesinleşmiş brüt alacakları 30/60/90/365 günlük birikimli vade aralıklarında ve gecikmiş bakiye olarak gösterir. Tahakkuk edilmemiş sözleşme gelirleri ve KDV kırılımı için ayrı projeksiyon geliştirildi ve izole ortamda doğrulandı.

Gayrimenkul bölümünde taşınmaz yatırım verimliliği sekmesi geliştirildi. Yıllıklandırılmış kira ve brüt göstergeler doğrulandı. İşletme gideri verisi gelecekte net getiri göstergesine bağlanacak. Sıradaki iş yönetici raporlarının şirket bazlı gelir, alacak ve risk görünümü.

Analiz ve Raporlar menüsünde ilk yönetici görünümü şirket bazında mevcut kira göstergelerini ve gecikmiş kiracıları gösterir. Muhasebe giderleri, borçlar, dönem karşılaştırması ve mükerrer işlemlerin giderildiği konsolidasyon açık.

Yönetici kira raporu son 12 tamamlanmış ayı, geçen yılın aynı aylarını ve iki dönemin toplamlarını gösterir. Şirketler arası işlem eşleştirme ve konsolidasyon ayrı iş olarak açık.

Yönetici kira göstergeleri iki şirket için ortak para biriminde ayrı sütunlarda karşılaştırılabilir. İkinci şirketin rapor yetkisi mevcut şirket kapsamlı RPC tarafından ayrıca değerlendirilir. Konsolide tutarlar için şirketler arası kaynak işlemlerin eşleştirilmesi bekliyor.

Finans ve Muhasebe bölümünde iki hesaplı mali fiş akışı çalışıyor. Gerekçeli ters kayıt çalışıyor. Şirket hesap planı ve pasif hesap koruması çalışıyor. Banka ve kasa, cari hareketler ve şirketler arası fiş eşleştirme sonraki geliştirmelerde tamamlanacak.

Sistemde kesinleşen mali fişlerden şirket, para birimi ve tarih aralığı bazında mizan oluşturulabilir ve CSV olarak indirilebilir. Muhasebe kaynağı aktarımı, hesap planına göre sınıflandırma ve resmi mali tablolar açık.

Finans ekranında kesinleşmiş ve hesap planında sınıflandırılmış fişlerden gelir ve gider raporu oluşturuluyor. Sınıflandırılmamış hareketi olan dönemlerde sonuç boş kalır.

Banka ve Kasa ekranı hesap planındaki banka ve kasa tanımlarına göre bakiye ve son hareketleri gösterir. Kaynak, sistem içinde kesinleşmiş mali fişlerdir. Banka ekstresi aktarımı ve mutabakat ayrı geliştirme kapsamındadır.

Cari Hesaplar ekranı alıcı ve satıcı kartlarını muhasebe hesaplarına bağlar ve kesinleşmiş fişlerden mevcut bakiyeyi hesaplar. Fatura bazlı açık kalem, vade, mahsup ve mutabakat ayrı geliştirme kapsamındadır.

Fatura ve Tahsilat ekranı harici faturayı kesinleşmiş cari fişe bağlar, açık bakiye ve vade durumunu gösterir ve aynı carinin banka veya kasa ödeme fişini kısmen mahsup eder. E-fatura düzenleme, dış sistem entegrasyonu ve banka ekstresi mutabakatı açık.

## 10 Aralık 2026 — Tarihsel TCMB USD/EUR altyapısına başlangıç

`abidin/historical-fx-foundation` dalında TCMB tarihsel arşiv XML sorgusu, yayın olmayan günlerde son geçerli iş gününe (en çok 10 gün) dönüş, kaynak/bülten tarihi doğrulaması ve kuruş hassasiyetini kayan nokta hatası olmadan koruyan hesaplama altyapısı eklendi. Analiz ve Raporlar içinde işlem tarihi, TL tutarı, TCMB alış/satış ve işlem bazlı USD/EUR karşılıklarını gösteren **geçici, salt okunur** analiz ekranı var. Bu araç yalnız oturum içinde örnek hareketleri hesaplar; henüz bir şirkete, cariye, projeye veya canlı veritabanına kayıt yazmaz. İlgili raporlama şartnameleri #17 ve #18. Ön izleme/otomatik test sonucu doğrulanmadan tamamlandı ilan edilmeyecek.

## 10 Aralık 2026 — Proje maliyeti ve fiilî nakit ayrımı, 1. aşama

`abidin/project-cost-reporting` dalında **Proje ve İnşaat** menüsüne salt-yerel hesaplama taslağı eklendi. Kesinleşmiş maliyet (fatura / onaylı hakediş / belgelendirilmiş gider), gerçek kasa/banka/ödenmiş çek çıkışları, verilmiş ama ödenmemiş çekler ve çekle karşılanmayan cari bakiye birbirinden ayrılır. Avanslar nakit çıkışıdır ama kabul edilene kadar maliyete eklenmez. Çekin banka ödeme tarihi yazıldığında gerçek nakit çıkışına geçer fakat toplam maliyete ikinci kez yazılmaz. Proje rapor tarihi değiştirilebilir ve örnek senaryo yüklenebilir.

Bu ekran kullanıcı tarafından oluşturulan taslak hareketleri **yalnız tarayıcı bileşeninin geçici belleğinde** tutar; Supabase şeması, şirket muhasebesi, gerçek cari hesap veya kalıcı proje kaydına henüz bağlanmamıştır. Fatura ve ödemelerin birden fazla maliyet kalemine mahsup edilmesi, iptal/iade/ters kayıt, proje ve şirket yetki kontrolleri, tarihsel TCMB döviz raporu, KDV ve belge arşivi için veritabanı iş modeli ayrı geliştirme aşamasındadır. Gerçek veri girilmemeli, tarayıcı kapanınca kayıt kaybolur.

## 10 Aralık 2026 — Şirket/proje bazlı kalıcı veri arayüzü (geliştirme dalı)

Geliştirme dalı `abidin/project-ledger-ui`: mevcut **Proje ve İnşaat** menüsünde `ProjectLedgerPanel` eklendi. Şirketin kendi yetkili projelerini listeler; proje açma, maliyet belgesi ve ödeme/çek kayıtları yetki kontrolü olan Supabase RPC ile tasarlandı. Raporlar seçili proje ve para biriminde ayrı; geçici hesaplama ekranı karşılaştırma amaçlı aynı sayfada kalır. Gerçek üretim veritabanında bu migration **henüz yok**; uygulama böyle durumda modülün kurulmadığını açıkça gösterir. Kod, izole test veritabanı üzerinde yapılan SQL kontrollerini temel alır. **Banka ekstresi mutabakatı ve belge kanıtı olmadan çekin ödendi işaretlemesi arayüzden yapılmaz.** Gerçek veri girişi için migration/saklama/finans mutabakat planı gözden geçirilmelidir.

## 10 Aralık 2026 — Banka ekstresi / çek mutabakatı ön izlemesi

`abidin/bank-cheque-reconciliation`: Proje ve İnşaat hem geçici taslak hem şirket-proje kayıtlarına **salt-okunur banka ekstresi CSV eşleştirme paneli** eklendi. CSV yalnız tarayıcıda işlenir; kayıtlar banka ve Supabase'e gönderilmez. Şirket, para birimi, tam tutar, eksi yönlü banka çıkışı, tarih ve banka hesap uyumu denetlenir. Tekil referans önerileri, banka hesabı bilinmeyen olası adaylar ve çoklu belirsizlik ayrı görünür. Kasa ödemeleri ve önceden kapatılmış çekler bankadan tekrar kapatılmaz. **Hiçbir otomatik çek kapatma/fiş kaydı/gerçek banka doğrulaması mevcut değildir.** Ayrıntılı iş kuralları: `BANK_RECONCILIATION.md`.

## 10 Aralık 2026 — Banka Ekstrelerinin Kalıcı Ön Kayıt Altyapısı

\`abidin/bank-statement-import-ledger\` geliştirme dalında banka hesabı ve şirket kapsamlı kalıcı **doğrulanmamış ekstre arşivi** ve Banka ve Kasa menüsünde CSV kontrol/aktarım ekranı eklendi. Kullanıcı CSV'yi yerel tarayıcıda açar, doğrular, açık bir onay kutusuyla iletim isterse özetlenmiş banka hareketleri RLS-korumalı Supabase'e gider. Aynı banka işlem numarası mükerrerliği ve dosya SHA tekrarları engellenir; özel şirket yetkileri korunur. Canlı projeye migration uygulanmamıştır; uygulama eksik kurulum için yüklemeyi devre dışı bırakır. İlgili ayrıntılar DATABASE.md ve BANK_RECONCILIATION.md.


## 10 Aralık 2026 — Çek Mutabakat İnceleme Kuyruğu

\`abidin/cheque-review-queue\`: Proje ve İnşaat kalıcı proje kartına **Çek/Banka Mutabakat İnceleme Kuyruğu** eklendi. Şirketin önceki arşivde saklanan negatif banka hareketleriyle ödenmemiş çeklerini kontrollü eşleştiren yazma ve iki bağımsız kişinin inceleme RPC'leri vardır. Benzersiz açık bağ, audit ve şirket RLS kontrolleri uygulanır. Aynı banka satırı iki çeke bağlanmaz. İki kişinin \`reviewed_unverified\` kararı ödeme değildir. Üretimde migration henüz etkin değil; ekran bunun yerine güvenli modül hazır değil durumunu gösterir.


## 10 Aralık 2026 — Banka/çek risk raporu

`abidin/bank-reconciliation-audit` geliştirme dalında Banka ve Kasa menüsüne `BankReconciliationRiskDashboard` eklendi. Şirket bazlı çek vade raporu, banka arşivi çıkışlarını ve bekleyen/iki kişi tarafından incelenmiş ama henüz doğrulanmamış mutabakatları para birimi bazında **ayrı** gösteriyor. Geliştirme ortamında kullanıcı gerçek veri gerekmeksizin açıkça etiketlenen temsili kayıtlarla yeni ekranı deneyebilecek. Üretim Supabase şeması ve şirket mali kayıtları değişmedi.


## 10 Aralık 2026 akşamı — Codex limit sonrası kurtarma

GitHub'ın en son kaydedilmiş geliştirme dalı PR #31 (`7af0ec6d`); Codex'in akşam oturumunda GitHub'a yeni commit/PR gönderilmemiş. İzole Supabase migration geçmişinde buna rağmen dört yeni migration görülmüş. Bunlardan `initialize_finance_cash_control_accounts(uuid,boolean)` fonksiyonunun kaynak kodu test veritabanı kataloğundan kurtarılarak `supabase/migrations/20261210151735_initialize_finance_cash_control_accounts_atomically.sql` dosyasına alındı. Proje, ekstre ve iki kişi inceleme şemaları zaten GitHub kaynak kodundaydı. Canlı Supabase şemasına bu kurtarma esnasında değişiklik yapılmadı. Ayrıntılı envanter: `CODEX_RECOVERY_2026-12-10.md`.

İlk kurulum arayüzü, 100/102 hesabını artık yalnız tek transaction'lı ve yetki korumalı RPC hazırsa oluşturur. Üretimde bu yeni RPC kurulana kadar uygulama güvenli şekilde işlem yapmayı reddeder. Bu kaynak kodu ve test regresyonları CI sonrası geliştirme dalına eklenmelidir.


## 10 Aralık 2026 — Çek ve Senet menüsüne şirket bazlı verilen çek defteri

`abidin/cheque-portfolio-v1` dalında `Çek ve Senet` artık boş bir departman yer tutucusu değildir: **yalnızca verilen proje çeklerini** gösteren, şirket kimliğine ve sunucu proje okuma yetkisine bağlı **salt-okunur çek vade portföyü** oluşturuldu. Vadesi geçmiş, 0–30, 31–60, 61–90 ve 90+ gün; TL, USD ve EUR ayrı; kayıtlı kapanışlar ayrıca görüntülenir. Kullanıcı açık, gecikmiş, kapanmış veya tüm çekleri filtreleyebilir, yetkili görünen satırları CSV olarak indirebilir. CSV'deki olası elektronik tablo formülleri zararsız metin olarak tutulur. Modül sentetik veriyle denenebilir, bu senaryoda gerçek şirket verisi kullanılmaz veya kaydedilmez.

**Sınır:** Alınan çekler ve senetler henüz veri modelinde bulunmaz. Çek kapatma veya bankadan gerçek ödeme teyidi burada yapılmaz. Kayıtta kapanmış etiketi bankadan alınmış kesin kanıt değildir. Çek/Proje migration'ı üretimde henüz kurulu değilse gerçek kayıtlar gösterilmez. Veritabanı satırları sınıra ulaştığında eksik veriden mali toplam yapılmaz. Canlı şirket verileri değiştirilmedi.


## 10 Aralık 2026 – Proje defterinde teyitsiz çek kapatma engeli

Gelecekte yalnız proje migration'ı kurulursa bile
`public.clear_project_cost_cheque` fonksiyonu `authenticated` ve
`anon` rollerine EXECUTE olarak açılmaz. Daha önce fonksiyon için açık
olan `GRANT` kaldırıldı. Mevcut iki kişilik inceleme, gerçek banka
doğrulaması olmayan kapatma sürecinin yerini almaz. Testte kontrol edilen
role-based deny sonuçları ve denetim kuralları TEST_REPORT.md'de.

## 12 Aralık 2026 — Kira yedek ve yayın kapısı

`abidin/historical-fx-foundation` dalının `58446cd` tabanından PostgreSQL 17 yedek aracı ve regresyonları hazırlandı. Cloud ortamında üretim session pooler TCP bağlantısı reddedildi ve güvenli parola girişi mevcut değildi. Gerçek üretim arşivi yok. Üretimde eksik üç kira RPC'sinin kurulum adayı değişmedi.

**Kira devam noktası** `scripts/README.backup.md` ve `RENTAL_BACKUP_TECHNICAL_REPORT_2026-12-12.md` üzerinden erişilebilir ortamda gizli girişli salt okunur ön kontrol, üretim arşivi ve bağımsız geri yükleme provası. Açık yayın onayı gelene kadar `BLOCKED_ON_VERIFIED_RESTORE`.

## Kira yedeği için bağımsız geri yükleme provası

`scripts/rehearse_supabase_restore.sh`, özel arşiv dizinini denetler ve PostgreSQL 17 geri yüklemesini yeni, ağsız, geçici bir Docker veritabanında çalıştırır. Kira tablolarının RLS durumu ile şirket, sözleşme ve para birimi bağlantıları denetlenir. GitHub doğrulaması sentetik arşivle çalışır.

Üretim kataloğu üç kira rapor fonksiyonunun hâlâ eksik olduğunu gösterdi. Üretim session pooler bağlantısı Cloud ortamından TCP 5432'de reddedildi ve güvenli parola girişi mevcut değildi. Üretim arşivi ve bu arşivin provası bekliyor. Durum `BLOCKED_ON_VERIFIED_RESTORE`. Sonraki adım, ağ erişimi olan yetkili ortamda gizli girişle salt okunur ön kontrol, üretim arşivi ve bağımsız prova. [Operatör kılavuzu](scripts/README.backup.md) · [Teknik rapor](RENTAL_BACKUP_TECHNICAL_REPORT_2026-12-12.md)

Vault 0.3.2 şemalı sentetik arşiv, GitHub Actions'ta sabitlenmiş resmî Supabase PostgreSQL 17.12 imajıyla ağsız ve geçici bir hedefe geri yüklendi. Dört olumsuz arşiv senaryosu reddedildi. Üretim arşiviyle prova ve gerçek Vault anahtarıyla kurtarma doğrulaması bekliyor. [Test raporu](TEST_REPORT.md#supabase-postgresql-17-imaj-uyumluluğu)

## Cari açık kalemler ve proje mali tutarları

Cari Hesaplar, seçili cari ve para biriminde açık fatura kalemlerini, mahsup sonrası kalan tutarları ve gecikmiş toplamı gösterir. Fatura yetkisi mevcut şirket kapsamlı RPC tarafından kontrol edilir. Cari raporu geçersiz veya eksik yanıtı durdurur. Cari kayıt başarılı sayılmadan önce sunucunun döndürdüğü hesap kodu doğrulanır.

Proje ve İnşaat defteri, çek portföyü, alınan çek/senet defteri, çek inceleme kuyruğu ve banka risk görünümü hassas tutarları PostgreSQL'den ondalık metin olarak okur. Bu değişikliklerde yeni veritabanı migration'ı yoktur. Çek ödeme teyidi, şirketler arası eliminasyon ve üretim kurulumları açık işlerdir.

## Cari dönem ekstresi

Cari Hesaplar ekranında hesap, para birimi ve tarih seçimiyle açılış, dönem hareketi, yürüyen bakiye ve kapanış gösterilir. Ekstre ve CSV, kesinleşmiş fişlerin kaynak belgesini taşır. Şirket, rol, tarih ve tutar kontrolleri izole PostgreSQL 17'de doğrulandı. Yeni salt okunur RPC `20261213201050_add_finance_counterparty_statement.sql` migration'ında kayıtlıdır. Üretim kurulumu ayrı yayın kapısında bekliyor. Açık işlerden biri, yetkili konsolide rapor için şirketler arası işlemlerin kaynak eşleştirmesidir.

## Departman iş takibi ve yönetim görünümü

Site, Personel, Hukuk ve Bilgi Teknolojileri için kaynak numarası ve son tarih içeren kalıcı iş kayıtları, durum geçişleri ve denetim kaydı geliştirildi. ABİDİN gecikmiş, 7 gün ve 30 gün içindeki yetkili iş kayıtlarını gösterir. Yönetim Paneli kesinleşmiş fişlerden cari alacak ve borcu, banka ve kasa muhasebe bakiyesini gösterir. Analiz ve Raporlar tamamlanan finans dönemlerini aylık ve yıllık karşılaştırır.

Departman şeması `20261213201759_add_department_operations.sql` dosyasında yer alır. Canlı kurulum için doğrulanmış üretim yedeği ve bağımsız geri yükleme bekleniyor. Ayrıntılı bordro, site aidatı, belge depolama ve imza, banka teyidi, şirketler arası mali eliminasyon ve ABİDİN yapay zekâ raporları ayrıca geliştirilip kabul edilmelidir. [Yol haritası](ROADMAP.md#modül-programı)

## Finans, Cari ve Fatura kapatma çalışması

Şirket ve para birimi kapsamlı aylık bütçe ve gerçekleşen karşılaştırması, tam dönem mali fiş CSV'si, aynı tarihli belgeli cari mutabakat karşılaştırması ve gerekçeli fatura kaynak fişi ters kaydı geliştirildi. Fatura alıcı/satıcı korumaları korundu. Yeni bütçe ve fatura RPC'leri izole sentetik doğrulamadır. Yönetilen test kullanıcı kabulü ve üretime geçiş ayrı aşamalardır. [Kabul paketi](CURRENT_MODULES_CLOSEOUT.md#finans-cari-ve-fatura-kabul-paketi)
