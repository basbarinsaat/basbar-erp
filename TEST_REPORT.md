# Test raporu

9 Aralık 2026, Node.js 24.22.3.

| Kontrol | Sonuç |
| --- | --- |
| npm ci | Başarılı. ESLint eklentilerinden eş bağımlılık uyarıları geldi. |
| npm run typecheck | Başarılı. İlk çıplak tsc çalıştırmasında LayoutProps eksikti. Yeni komut önce Next.js rota tiplerini üretir. |
| npm run lint | Başarılı. Giriş ekranındaki tam sayfa yönlendirmesi bir uyarı veriyor. |
| npm run build | Yerel örnek Supabase yapılandırmasıyla başarılı. İlk ortam değişkensiz deneme ön oluşturmada durdu. |
| Üretim sunucusu HTTP kontrolü | Giriş sayfası 200. Oturumsuz ana sayfa 307 ile giriş sayfasına yönlendi. |
| Salt okunur Supabase örnek veri kontrolü | BAŞBAR'da 1 taşınmaz, 1 kiracı, 1 aktif sözleşme, 100.000 TL aylık kira, 100.000 TL net tahakkuk, 20.000 TL KDV, 120.000 TL brüt, 80.000 TL tahsilat ve mahsup, 40.000 TL açık bakiye ve %66,67 mahsup oranı doğrulandı. 1 Ocak 2027 tarihli onaylı 135.000 TL yeni kira ve 35.000 TL fark doğrulandı. BAŞBAR YILMAZ'da karşılık gelen kayıtlar bulunmadı. |

Yetkili tarayıcı oturumu, rol bazlı şirket izolasyonu ve yedekten geri yükleme doğrulanmayı bekliyor. Veritabanı kontrolleri canlı veride değişiklik yapmadan gerçekleştirildi.

## Onaylı artış takvimi

- Üretim derlemesi, tip kontrolü ve lint tekrar başarılı. Mevcut giriş yönlendirmesi uyarısı görüldü.
- Yerel Chromium testi sentetik Supabase uç noktalarıyla geçti. Giriş, rapor sekmesi, onay durumu ve tarih filtresi, TRY/USD geçişi ve farklı şirkete geçişte yetki mesajı doğrulandı. Önceki şirketin satırı görünmedi. Takvim yetkisi reddedildiğinde tablo sorgusu gönderilmedi.
- Bu tarayıcı testi canlı Supabase RLS ilkelerinin yürütülmesini kapsamaz. Bağlantı yalnızca mevcut projeyi listeledi ve canlı migration geçmişi boş döndü.

## Yerel PostgreSQL yetki testi

Canlı katalogdan salt okunur biçimde alınan sekiz kira okuma fonksiyonu ve `rent_increases` SELECT politikası, PGlite üzerinde asgari şema ve sentetik üyeliklerle çalıştırıldı. Test ortamı kullanıcı kimliğini yerel `auth.uid()` uyarlamasıyla sağladı.

| Senaryo | Kira raporu izni | Görünen artış kayıtları |
| --- | --- | --- |
| A şirketi sahibi | Yalnız A | Yalnız A |
| B şirketi yöneticisi | Yalnız B | Yalnız B |
| A finans departmanı üyesi | Yalnız A | Yalnız A |
| A raporlama departmanı üyesi | Yok | Yalnız A |
| Pasif üyelik | Yok | Yok |
| Üyeliği olmayan kullanıcı | Yok | Yok |
| Oturumsuz rol | Bu senaryoda fonksiyon çağrısı yapılmadı | Yok |

Yedi senaryo geçti. Artış okuma izni ile bütün kira raporuna erişim izni ayrı koşullara bağlı. Test bir tam şema geri yüklemesini, canlı Supabase Auth oturumunu veya tüm RLS politikalarını kapsamadı.

## Kesinleşmiş kira alacaklarının vadeleri

- Hesap kontrolleri rapor günü, dört vade sınırı, gecikmiş bakiye, farklı para birimi, kuruş toplamı ve eksik/geçersiz girdilerin bildirimi için geçti.
- Sentetik Chromium oturumunda TRY gecikmiş bakiye ve 30 günlük vade tutarı görüntülendi. USD seçildiğinde TRY tutarları gösterilmedi.
- Next.js derleme ve tip kontrolü geçti. Lint, mevcut giriş yönlendirmesi uyarısıyla geçti.

## İzole Supabase şema kurulumu ve şirket erişimi

- Şema migration'ı boş `basbar-erp-test` projesine uygulandı. 12 tablo, 12 etkin RLS, 2 görünüm, 65 fonksiyon, 20 tablo tetikleyicisi, 63 indeks ve 19 politika doğrulandı.
- `supabase/tests/rental_company_isolation.sql` iki sentetik şirket sahibiyle çalıştı. Her kullanıcı şirket listesinde yalnız kendi şirketini gördü. Dört kira raporu fonksiyonunun tamamı kendi şirketi için sonuç döndürdü ve diğer şirket için yetki hatası verdi.
- İşlem geri alındı. Kontrol sonrasında test şirketi sayısı sıfırdı. SQL, oturum rolünü veritabanında uyguladı. Supabase Auth giriş akışı ve yönetilen yedekten geri yükleme ayrıca doğrulanmayı bekliyor.

## İzole Supabase Auth tarayıcı testi

- Üretim derlemesi `basbar-erp-test` ortamına bağlandı. İki geçici sentetik hesap Chromium'da e-posta ve parola ile oturum açtı. Supabase giriş ve kullanıcı uç noktaları 200 döndü.
- Her hesap yalnızca bağlı olduğu şirketi gördü. Kira raporu birinci şirket için 1, ikinci şirket için 0 taşınmaz gösterdi. Çıkış 204 döndü ve sonraki ana sayfa isteği 307 ile girişe yönlendi.
- İlk deneme Cloud tarayıcısının sertifika güveni nedeniyle durdu. Test tarayıcısı ve Node süreci Cloud ağ ortamına uygun ayarlarla yeniden çalıştırıldı. Uygulamanın TLS ayarları değişmedi.
- Test sonrasında bu çalışma için oluşturulan şirket ve kullanıcı kayıtlarının sayısı sıfır olarak doğrulandı.

## Tablo erişimi ve RLS tetikleyici izni

- `supabase/tests/rental_table_access.sql` izole Supabase'te 48 tablo görünürlüğü kontrolünü ve 9 mali tutar kontrolünü geçti. İki şirket sahibi, şirket A finans personeli ve üyeliği olmayan hesapla 12 tablo kontrol edildi. Finans personeli denetim kayıtlarını göremedi. Test işlemi geri alındı ve geçici şirket kalmadı.
- İzole Supabase'te uygulama rollerinden `rls_auto_enable()` çalıştırma izni kaldırıldı. `anon` ve `authenticated` için EXECUTE kapalı ve anonim denetçi bulgusu yok. Kalan 48 authenticated bulgusu ayrı inceleme gerektiriyor.
- İzole Supabase'teki ilk otomatik RLS kontrolü başarısız oldu. Bu projede canlıda bulunan yönetilen `ensure_rls` olay tetikleyicisi mevcut değil. Aynı fonksiyon ve tetikleyiciyle kurulan yerel PostgreSQL denemesinde izin değişikliği sonrası yeni tabloya otomatik RLS uygulanması geçti. İzole projede uygulama tabloları migration ile açıkça RLS etkin oluşturulur.

## Kira nakit akışı projeksiyonu

- İzole Supabase üzerinde dört ödeme sıklığı, üç KDV uygulaması, onaylı artış, taslak artış, kesinleşmiş tahakkukun tekrar sayılmaması ve bilinmeyen KDV test edildi. 365 günlük sentetik tahmin 2.610 net, 378 KDV ve 2.988 brüt döndü.
- USD raporuna TRY satırlarının taşınmadığı ve yetkisiz şirkette erişimin reddedildiği doğrulandı. Test kayıtları işlem sonunda geri alındı.
- Derleme ve mevcut giriş yönlendirmesi uyarısıyla lint geçti. Chromium testinde tahmini brüt tutar, ayrı kesinleşmiş alacak bölümü ve TRY/USD geçişinde önceki tutarın ekrandan kalkması doğrulandı.

## Taşınmaz yatırım verimliliği

- İzole Supabase'te KDV dahil aylık 120 tutarının 1.200 yıllık KDV hariç karşılığı doğrulandı. Brüt getiri, geri dönüş, değer artışı, portföy payı ve boş kalma maliyeti beklenen değerleri verdi.
- Eksik tutarlar boş kaldı, USD ve TRY ayrı hesaplandı ve yetkisiz şirket erişimi reddedildi. Sentetik kayıtlar işlem sonunda geri alındı.
- Derleme ve mevcut giriş yönlendirmesi uyarısıyla lint geçti. Chromium testinde yatırım sekmesi, yıllık kira, brüt getiri, brüt geri dönüş ve para birimi değişiminde önceki satırın kaldırılması doğrulandı.

## Yönetici kira göstergeleri

- Derleme ve sentetik Chromium testi geçti. Analiz ve Raporlar menüsünden tahakkuk ve kiracı riski görünümü açıldı. USD'ye geçişte TRY tutarı kaldırıldı. Başka şirket için servis erişimi reddettiğinde önceki şirketin kiracısı görüntülenmedi.

## Aylık ve yıllık kira karşılaştırması

- İzole Supabase testinde tamamlanmış 12 ay, geçen yılın aynı ayı, dönem toplamları, taslak kayıtların dışarıda kalması, para birimi ayrımı ve şirket yetkisi doğrulandı. Sentetik kayıtlar geri alındı.
- Derleme ve lint geçti. Lint mevcut giriş yönlendirmesi uyarısını bildirdi. Chromium, ay satırını, karşılaştırılan dört tutarı, 12 ay toplamını ve TRY/USD geçişini doğruladı.

## Şirket karşılaştırması

- Derleme, mevcut giriş yönlendirmesi uyarısıyla lint ve Chromium testleri geçti. Karşılaştırılan iki şirketin farklı tutarları ayrı sütunlarda gösterildi. USD'ye geçişte TRY tutarları kalktı. Rapor yetkisi bulunmayan şirketin seçilmesi önceki karşılaştırmayı kaldırdı ve erişim uyarısı gösterdi.

## Mali fiş

- İzole Supabase'te kesin kuruş hassasiyeti, tekrar gönderimde tek fiş ve tek denetim kaydı, çakışan belge numarası, aynı hesap reddi, kesinleşmiş fişe doğrudan güncelleme yasağı, şirket kapsamı, finans izleyicisinin yazma yasağı ve para birimi ayrımı doğrulandı. İlk test tekrar gönderiminde SQL değişken adı çakışması buldu. Düzeltme migration'ından sonra tüm test geçti ve sentetik kayıtlar geri alındı.
- Derleme ve Chromium testi geçti. Türkçe virgüllü tutar girişi, fişin listelenmesi ve USD görünümünde TRY kaydının kaldırılması doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Dönem mizanı

- İzole Supabase testinde açılış ve dönem hareketi, 100,01 − 40,02 = 59,99 kapanış bakiyesi, borç ve alacak eşitliği, salt okunur finans rolü, para birimi ve şirket izolasyonu doğrulandı. Geçersiz tarih aralığı reddedildi. Test kayıtları geri alındı.
- Derleme ve Chromium testi geçti. Mizan tablosu, negatif alacak bakiyesi, Türkçe ondalıklı CSV içeriği ve para birimi değişimi doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Mali fiş ters kaydı

- İzole Supabase testinde orijinalin korunması, borç ve alacak hesaplarının terslenmesi, tekrar isteğinde tek fiş ve tek denetim kaydı, mizanda sıfır kapanış, boş gerekçe ve yetkisiz şirket veya rol reddi doğrulandı. Test işlemi geri alındı.
- Derleme ve Chromium testi geçti. Gerekçe formu, orijinalin terslendi durumu ve yeni ters fiş doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Şirket hesap planı

- İzole Supabase testinde şirket hesabı tanımı, ad ve aktiflik değişikliği, denetim kaydı, sınıf değişikliğinin ve pasif hesaba yeni fişin reddi doğrulandı. Orijinal tekrar gönderimi ve ters fiş çalıştı. Salt okunur rol ve şirket sınırı korundu. Test işlemi geri alındı.
- Derleme ve Chromium testi geçti. Hesap açma, sabit sınıf, yeniden adlandırma ve pasife alma doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Dönem gelir ve gider raporu

- İzole Supabase testinde 120,75 gelir ve 40,25 giderden 80,50 dönem sonucu doğrulandı. Ters fiş, tarih sınırı, para birimi, şirket erişimi ve eksik sınıf nedeniyle sonuç gösterilmemesi kontrolleri geçti. Sentetik kayıtlar geri alındı.
- Derleme ve Chromium testi geçti. Sınıflandırılmış tutar, eksik hesap kodu uyarısı, boş dönem sonucu ve para birimi geçişi doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Banka ve Kasa

- İzole Supabase testinde banka ve kasa sınıflandırması, denetim kaydı, varlık hesabı koşulu, TRY/USD/EUR ayrımı, iç transferin iki hesap hareketi ve ters fiş etkileri doğrulandı. Banka ve Kasa departmanı kendi verisini okuyabildi, genel fiş raporuna ve sınıflandırma işlemine erişemedi. Diğer şirket erişimi reddedildi ve test kayıtları geri alındı.
- Üretim derlemesi ve Chromium doğrulaması geçti. TRY/USD bakiyeleri, hızlı EUR geçişinde geç gelen yanıtın eski veriyi geri getirmemesi, hesap planından banka türü kaydetme ve şirket değişiminde önceki verinin kaldırılması doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Cari Hesaplar

- İzole Supabase testinde alıcı ve satıcı bakiyeleri, hareketlerin borç ve alacak yönü, ters fiş, şirket ve para birimi ayrımı doğrulandı. Cari Hesaplar rolünün salt okunur erişimi, değişikliklerin denetim kaydı, tekrar gönderimin tekilliği ve banka/kasa ile cari tanım çakışmasının önlenmesi doğrulandı. Sentetik kayıtlar geri alındı.
- Derleme ve Chromium testi geçti. Türkçe tutar gösterimi, cari kayıt açma, yeniden adlandırma, pasife alma, hızlı para birimi geçişi ve yetkisiz şirkete geçişte önceki raporun kaldırılması doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## Fatura ve Tahsilat

- İzole Supabase testinde fatura tanımlama, kısmi mahsup, tutar sınırları, cari/şirket/para birimi ayrımı, tekrar gönderim ve denetim kaydı doğrulandı. Faturanın ters kaydı ödeme kapasitesini serbest bıraktı. Ödemenin ters kaydı kapanan faturayı yeniden açtı. FAT rolü raporu salt okunur görüntüledi. Sentetik kayıtlar geri alındı.
- Derleme ve Chromium testi geçti. Fişten fatura kaydetme, 200,25 tutarında kısmi mahsup, 1.034,31 kalan bakiye, başka cari hesabın ödeme seçeneğinin gizlenmesi ve hızlı para birimi/şirket değişimi doğrulandı. Lint mevcut giriş yönlendirmesi uyarısıyla geçti.

## 10 Aralık 2026 — Tarihsel TCMB kur hesabı

- İşlem bazında 100.000/40 + 200.000/50 + 300.000/60 = 11.500 USD örnek testi, kur metni/para kuruş hassasiyeti, olumsuz veri ve bülten tarihi doğrulaması için `basbar-app/test/tcmb-fx.test.mjs` eklendi.
- `npm test` komutu ve PR üzerinde CI (`.github/workflows/historical-fx-validation.yml`) tanımlandı. Bu testler çalıştığı ve sonucu kontrol edildiği zaman **doğrulandı** denilecek.
- Next.js `/api/tcmb-rates?date=YYYY-MM-DD` uç noktası TCMB veri kaynağını çevrimiçi sorgular; gerçek Vercel erişimi ve 404/fallback senaryoları ayrı doğrulanmalı.
- Canlı Supabase verileri, şeması ve üretim sitesi bu çalışma sırasında değiştirilmedi.

### 10 Aralık 2026 — Doğrulama sonuçları

- GitHub Actions çalışması [48515757859](https://github.com/basbarinsaat/basbar-erp/actions/runs/48515757859): **başarılı**. `npm ci`, tarihsel kur birim testleri (`npm test`), Next.js tip kontrolü, lint ve üretim derlemesi geçti.
- Vercel ön izleme deploy `dpl_2FMgnwnCwL8umZSYekWD6KtoRrJ3`: **READY**; HTML giriş sayfası HTTP 200 ile doğrulandı. Ön izleme: https://basbar-ne4el4exh-ba-s-bar.vercel.app/ .
- Yetkisiz `/api/tcmb-rates` isteği uygulamanın giriş ekranına yönleniyor. Bu, oturum denetimini atlamamak açısından beklenen davranış; **oturum açmış kullanıcıyla canlı TCMB uçtan uca sorgusu henüz doğrulanmadı**. Kaynağın barındırma ortamından erişilebilirliği ve daha sonra günlük kur kayıtlarının veritabanına yazılması ayrıca yapılmalı.
- Gerçek şirket verileri, canlı şema, `main` ve üretim domaini değiştirilmedi.

## 10 Aralık 2026 — Proje maliyet motoru birim testleri

`basbar-app/test/project-costs.test.mjs`: 1.000.000 TL fatura + 400.000 TL havale + 600.000 TL ödenmemiş çek; çek bankadan ödendiğinde yalnız nakit çıkışının artması; ödenmemiş fatura; belgelendirilmiş kasa gideri; maliyet sayılmayan avans; rapor tarihi; tahakkuku aşan ödeme; vadesi geçmiş çek; mükerrer kimlik ve belge bazlı mahsup doğrulamaları eklendi. Çalıştırma: `npm test`. Genişletilmiş CI workflow'u bu geliştirme dalında ayrıca çalışır. Bu çalışma canlı/veri tabanı üzerinde migration gerektirmez.

## 10 Aralık 2026 — İzole proje maliyet kayıtları / RLS

Proje maliyet defteri şeması ile `supabase/tests/construction_project_cost_ledger.sql` benzeri rollback'li senaryo, izole Supabase projesi `vfdrmkxttwtolotxjcso` üzerinde `BEGIN` + şema + sentetik kullanıcı/şirket/proje/çek işlemleri + `ROLLBACK` olarak çalıştırıldı, SQL hata döndürmedi. Kontroller: idempotent proje, 1 milyon fatura ve 400 bin nakit/600 bin çek, maliyeti aşan yeni ödemenin reddi, çekin bir kere ödenmesi, belgeli kasa gideriyle otomatik tek ödeme, avansın maliyete girmemesi, başka şirketin okuyamaması/yazamaması. Canlı Supabase'te migration **UYGULANMADI**. Bu tek SQL testi gerçek banka doğrulamasını veya tam muhasebe mutabakatını kapsamaz.

## 10 Aralık 2026 — Kalıcı proje kartı arayüzü test durumu

`ProjectLedgerPanel` şirket kimliğiyle RLS-korumalı proje, belge ve ödeme sorguları; yeni proje/maliyet/ödeme kaydı için ayrı yetkili RPC çağrıları kullanır. Banka ödeme doğrulama akışı bulunmadığından çek kapatma eylemi arayüzde mevcut değildir. Güncellenen migration, çek kapatılırken bankadan sağlanan hareket referansını, ödeme tarihini ve işlem denetim kaydını birlikte saklar. İZOLASYON TESTİ: GitHub'daki güncel migration ve rollback'li test birlikte yalnızca izole `vfdrmkxttwtolotxjcso` üzerinde başarıyla çalıştırıldı; tüm kayıt ve şema değişiklikleri `ROLLBACK` ile geri alındı. Canlı veritabanına migration uygulanmadı. Tarayıcı ile canlı oturum/günlük TCMB sorgusu/gerçek bankacılık ekstre doğrulaması henüz test edilmedi.

## 10 Aralık 2026 — Banka dekont eşleştirme ön izlemesi

`basbar-app/test/bank-reconciliation.test.mjs` şu konuları korur: çek ve banka hareketi tekil referans eşleştirmesi, eksik banka hesabında düşük güven, birden çok çek veya banka hareketinde belirsizlik, şirket ve para birimi ayrımı, aynı işlem no/different hesap izolasyonu, tutar/yön/tarih denetimleri, önceden kapanmış çeklerin ikinci kez kapatılmaması, EFT ile kasa ayrımı, CSV tırnak ve Türkçe tutar biçimi, bozuk veya çift ekstre satırının reddi ve tarih kesimi. **Yalnız öneriler hesaplanır; finansal kayıt mutasyonu yoktur.** CI test sonucu doğrulanınca rapor güncellenmelidir.

## 10 Aralık 2026 — Banka Ekstresi Kalıcı Arşiv SQL Regresyonu

\`supabase/tests/finance_bank_statement_imports.sql\` sentetik testleri izole Supabase projesi \`vfdrmkxttwtolotxjcso\` üzerinde önceki proje defteri migration'ı + yeni banka import migration'ı + sentetik A/B şirketleri ile tek transaction \`BEGIN;... ROLLBACK;\` olarak çalıştırıldı; SQL hata döndürmedi. Doğrulananlar: yeni dosyada iki satır, aynı dosyanın tekrar yüklenmesi, farklı dosyada aynı banka hareketinin yeniden kullanılabilmesi fakat yeniden yazılmaması, aynı işlem numarası farklı içerikle geldiğinde reddetme, aynı dosya SHA ile farklı içerik engeli, farklı banka hesaplarının ayrı tutulması, dosya içi mükerrer satır, bilinmeyen hesap/boş dosya reddi, FIN/BNK yetkilendirme, şirketler arası veri izolasyonu, viewer doğrudan yazma yasağı ve banka importunun muhasebe fişi veya proje ödemesi oluşturmadığı. Önceki serbest metin referanslı çek kapatma RPC'sinin authenticated izni kaldırıldığı da test edildi.

Bu testler banka kaynağının doğruluğunu, gerçek giriş/kullanıcı oturumunu, tarayıcıda CSV'nin UTF-8 çözümünü, banka API entegrasyonunu veya muhasebe mutabakatını doğrulamaz. Canlı projeye migration uygulanmadı. CI Node.js / Next.js sonuçları GitHub Actions üzerinden ayrıca kontrol edilmelidir.

## 10 Aralık 2026 — Banka, çek ve proje maliyeti

Başlangıç sürümü `874a550`, Node.js 24.22.3. İzole yerel çalışma alanında lucide-react 1.89.0, Tailwind CSS ve Turbopack eklentisi 4.3.5 ile doğrulandı.

- `npm ci` tamamlandı. ESLint eklentilerinin eş bağımlılık uyarıları var.
- `npm test` 36/36 geçti. CSV doğrulama, şirket/hesap/para birimi ayrımı, belirsiz eşleşmeler, çek vadesi, mükerrer ödeme, proje nakit ve maliyet hesapları kapsandı.
- Tip kontrolü ve derleme başarılı. Lint 0 hata, 2 uyarı verdi (giriş yönlendirmesi ve kullanılmayan MoneyCurrency tipi).
- 17 migration, geçici bellekte PGlite üzerinde örnek auth.users, auth.uid() ve rollerle çalıştırıldı. finance_bank_statement_imports ve construction_project_cost_ledger SQL testleri sentetik kayıtlarla geçti. Son migration öncesi başarılı olan eski çek kapatma beklentisi, son migration ile çelişiyordu. Güncel test yetkisiz kapatmanın reddini, 600.000 TL çekin açık kaldığını ve 400.000 TL nakit çıkışının değişmediğini doğruluyor. Yetkiler değiştirilmedi.
- Yerel örnek Supabase ayarlarıyla 3000 portunda /login 200, oturumsuz / ve /api/tcmb-rates 307 ile /login yönlendirmesi verdi. Gerçek Supabase Auth, oturumlu ekranlar ve Codespaces bağlantısı bu kontrolde doğrulanmadı. Canlı veritabanına işlem yapılmadı.


## 10 Aralık 2026 — Çek Mutabakatı Çok Kullanıcılı SQL Senaryosu

\`supabase/tests/project_cheque_match_reviews.sql\`: izole \`vfdrmkxttwtolotxjcso\` test projesinde önceki proje defteri, banka arşivi ve yeni inceleme migrasyonu ile birlikte \`BEGIN; ... ROLLBACK;\` çalıştırıldı, SQL hatası olmadan tamamlandı. Sentetik A/B şirketleri, iki yetkili kişi, bir viewer, iki çek ve ayrı banka hareketleri kullanıldı. Para girişini çek kapatma adayı saymama; aynı öneri tekrarında tek kimlik; aynı çek için ikinci banka satırının veya aynı banka satırı için ikinci çekin reddi; öneri sahibinin kendi ikinci incelemesini yapamaması; viewer/diğer şirketin okuyamaması ve yazamaması; farklı yetkilinin \`reviewed_unverified\` kararı; tekrar karar reddi; reddedilen incelemenin geçmişini koruyarak yeniden teklif açma; **maliyet, ödeme, muhasebe ve çek kapanışının hiç değişmemesi** doğrulandı. SQL değişikliklerinin tamamı ROLLBACK ile geri alındı. Canlı şema değişmedi.


## 10 Aralık 2026 — Banka ve çek risk raporu testleri

`basbar-app/test/bank-reconciliation-risk.test.mjs` senaryoları: vadesi geçmiş/30/60/90 gün ve 90+ vade ayrımı; önerilen ve iki kişinin incelediği çeklerin **ödenmemiş** kalması; eşleşmemiş banka çıkışının çek/maliyetle toplanmaması; bankada ödenmiş kabul edilen çeklerin yükümlülükten yalnız ödeme tarihi itibarıyla çıkarılması; TL-USD-EUR ile A/B şirketlerinin toplamlarının karıştırılmaması; gelecekteki inceleme ve geçmiş red tarihleri; yanlış eşleştirme uyarıları; mükerrer kimlik, geçersiz vade/tutar ve kaynakta sahte `verified` durumunun reddedilmesi. Testler örnek sentetik veri kullanır, gerçek banka hareketi içermez. Bu sürüm yeni SQL migration gerektirmez.


## 10 Aralık 2026 akşamı — Codex'in atomik finans kurulumunun yeniden test edilmesi

`supabase/tests/finance_cash_control_atomic.sql`: izole `vfdrmkxttwtolotxjcso` projesinde `BEGIN / ROLLBACK` ile çalıştırıldı. Fonksiyonun dry-run modunda değişiklik yapmaması, 100 ve 102 hesaplarını bir defada açması, sonraki idempotent tekrarında yeni audit oluşmaması, viewer ve başka şirketin denied olması, çelişen ikinci şirket hesabı halinde `100` kaydının atomik rollback ile oluşmaması, owner bazlı izolasyon ve anonim EXECUTE reddi geçti. Kaynak migration dosyası aynı transaction içinde `CREATE OR REPLACE FUNCTION` olarak yeniden çalıştırılarak testler tekrar doğrulandı. Test projedeki mevcut sentetik kayıtlar korunmuş, kalıcı test kayıtları bu işlemden dolayı eklenmemiştir. Üretim Supabase değiştirilmemiştir.

`FinanceCashFirstRun` istemci yazma işlemleri ayrı iki RPC'den tek sunucu RPC'ye geçirildi. RPC olmayan ortamda birinci kurulum durdurulur ve erişim/kurulum durumu açıkça bildirilir.


## 10 Aralık 2026 — Verilen proje çekleri portföy testi

`basbar-app/test/cheque-portfolio.test.mjs` aşağıdakileri denetler: vade günü ve 30/31/60/61/90/91 gün sınırları; gecikmiş çek; geçmiş rapor tarihinde açık olan ama daha sonra kayıtta kapanan çek; gelecek tarihli çeklerin rapora dahil edilmemesi; farklı şirketlerin ve TRY/USD/EUR tutarlarının karıştırılmaması; geçersiz tutar, kayıt kimliği ve tarihlerde hesabın durdurulması; boş kayıt sonucunun gerçek banka bakiyesi iddiasına dönüşmemesi; CSV'de kuruş biçimi, Türkçe karakter, kaçırılmış çift tırnak ve Excel formül enjeksiyonuna karşı güvenli metin işleme. Node testleri yalnızca sentetik veri kullanır. CI test/typecheck/lint/build sonuçları GitHub Actions'ta ayrıca doğrulanacaktır.


## 10 Aralık 2026 – Çek kapatma erken yetki açığı kapatıldı

`supabase/tests/construction_project_cost_ledger.sql` dosyası izole
Supabase test veritabanında `BEGIN;...ROLLBACK;` olarak tekrar çalıştı.
`authenticated` ve `anon` rollerinin
`clear_project_cost_cheque(uuid,uuid,date,text)` fonksiyonunu
çağıramadığı; yazma yetkisi olan sentetik şirket sahibinin bile serbest
metin banka referansıyla çek kapatamadığı ve kapatma başarısız olduğunda
açık çek/nakit toplamının değişmediği doğrulandı. Başlangıç proje
migration'ındaki grant artık kaldırılmıştır; bank-import migration'ı
koruyucu revokeyi ayrıca korur.

## 10 Aralık 2026 — Alınan çek/senet ve rapor CSV geliştirmeleri

**GitHub Actions doğrulaması:** `6e0608c80dcc8705633eac49cc3908a23abde6e0` için `Historical FX verification` koşuları `48642416671` ve `48642429315` başarıyla tamamlandı. `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` aşamalarının tümü `success` döndü. Sonraki yalnız dokümantasyon commit'leri ayrıca doğrulanmalıdır.

**İşlevler ve testler:**
- `BankStatementPreview` ve `BankStatementImportPanel` şirket veya para birimi değişince kendi durumlarını sıfırlar; eski firma dosyası, hesap ve inceleme onayı yeni firmaya taşınmaz. Art arda seçilen dosyalarda eski asenkron okuma/hash sonucu yenisinin yerine geçmez.
- `parseStatementCsv` yalnız başlık içeren/boş banka hareketi dosyalarını reddeder. `bank-reconciliation.test.mjs` geçerli en küçük çıkışı ve boş başlık senaryosunu doğrular.
- `ProjectCostWorkbench` açık proje çeklerini yalnız yerel taslaktan, vade dilimlerine göre CSV olarak indirebilir. `project-cheque-schedule.test.mjs` 7/30/60/90 gün sınırları, gelecekte kapanış, orijinal TRY tutarı, formül enjeksiyonu ve toplam mutabakatını sınar.
- `BankReconciliationRiskDashboard` yalnız açık verilen çekleri, para birimi ve inceleme durumu ayrımını koruyarak CSV üretir. `bank-reconciliation-risk.test.mjs` bankaca doğrulanmadı ibaresini, nominal tutarı, CSV enjeksiyonunu ve sahte teyit reddini korur.
- `ChequePortfolio` ve `BankReconciliationRiskDashboard` client state şirket kimliği değişince yeniden oluşturulur.
- `received-instruments.ts`, `ReceivedInstrumentDraft.tsx` ve `received-instruments.test.mjs` alınan çek/senetlerin şirket + tür + para birimi + vade ayrımını sağlar. Kayıtlar kalıcı değildir. Nominal belge tutarları verilen proje çekleri, fiili tahsilat, maliyet ya da muhasebe fişiyle netleştirilmez.
- Kalıcı RLS-korumalı alınan çek/senet defteri yalnız `RECEIVED_INSTRUMENTS_DESIGN.md` belgesinde şartname olarak tasarlanmıştır; yeni veritabanı migration'ı uygulanmamıştır.

**Açık doğrulamalar:** Codespaces üzerinde gerçek kullanıcı oturumuyla 3000 portu, gerçek banka kaynağı, yüklenen CSV ile gecikmeli dosya okuma UI testi, kalıcı DB alınan çek/senet RLS testleri bu çalışmanın kapsamında değildir. Canlı Supabase finansal kayıtları değiştirilmedi.

## 10 Aralık 2026 — Gün sonu güvenli takip listesi ve taslak kaybı önleme

Son işlevsel commit `e00590df802ef23acffa69684dd713776a0f056e` için GitHub Actions **48644442394** ve **48644454270** `success` sonucuyla tamamlandı. Workflow'da `npm ci`, `npm test`, `npm run typecheck`, `npm run lint` ve `npm run build` kontrolleri bulunur.

- `ReceivedInstrumentDraft` üzerinde temsili veri yükleme, tüm taslağı temizleme ve tek belgeyi kaldırma eylemleri öncesine açık kullanıcı onayı kondu. Bu, yerel kayıtların yanlışlıkla kaybolmasını azaltır; gerçek şirket muhasebesini değiştirmez.
- `exportReceivedInstrumentFollowupCsv` fonksiyonu vadesi geçmiş ve rapor tarihinden itibaren 0–7 gün içinde vadesi gelen alınan çek/senetler için **manuel arama/takip planlama listesi** üretir. Tam raporu yeniden doğruladıktan sonra seçili belgeleri, nominal para birimlerini ve vade farkını güvenli UTF-8 CSV'de yazar; dosya kaynakları bankaca doğrulanmamıştır.
- Test senaryoları gecikmiş/vade günü/7 gün/8 gün sınırlarını, Excel formülü içeren belge referanslarını, değiştirilen toplamların reddini ve takip edilecek belge olmamasını kapsar.
- Liste mail, SMS, bildirim veya tahsilat işlemi **göndermez**. Kaynak veriler yalnız tarayıcı taslağından gelir; üretim Supabase şemasına/finans kayıtlarına yazma yapılmadı.

## 11 Aralık 2026 — Kira takibi, tahsilat ve muhasebe kontrol/CSV testleri

Çalışma dalı: `abidin/historical-fx-foundation`. Kaynak baz sürümü `bcd0c115991a7ffb14c08d33b99c3f2edc9cdd83`. Yeni işlevsel son kod `becfd4e290b29df2e4789dce652554784e3ce628`.

**Kesinleştirilmiş CI:** `f93f8c09af0ba99e0c43e63d6e9a888137750f67` için `48735063880` ve `48735070560` GitHub Actions koşuları `success`. Aynı iş akışının Node `npm test`, TypeScript `npm run typecheck`, `npm run lint`, Next.js `npm run build` ve `npm ci` adımları çalışır. Son `becfd4e` için `48735085528` ve `48735093849` koşularının son durumu ayrıca kontrol edilmelidir; sonuç önceden başarılı varsayılmaz.

**Eklenen kontroller / testler:**
- `rent-collection-followup.test.mjs`: Kesinleşmiş açık kira alacaklarının gecikmiş/7/30/60/90/365 gün sınırları, nominal kuruş toplamları, şirketin yetki kontrolünden geçmiş RPC kaynak ayrımı, para birimleri, mükerrer kayıt, bozuk tutar, formula-safe manuel takip ve bütün alacak vade envanteri CSV'si.
- `rent-cash-flow-validation.test.mjs`: Tahakkuk edilmemiş kira projeksiyonunda RPC `report_date`, 30/60/90/365 birikimli dönem ve `net + KDV = brüt` doğrulaması. Kesinleşmiş alacaklar projeksiyon toplamına eklenmez.
- `rent-receivable-horizons.test.mjs`: geçersiz rapor tarihi/para birimi reddi, birikimli vade ve hatalı satırların eksik sonuç uyarısı.
- `rent-collection-summary.test.mjs`: Kesinleşmiş tahsilatlarla taslak/iptali ayırma, TL/USD ayrımı, `allocated + available = collected` eşitliği, onaysız mahsup ve mükerrer kimlik reddi, yetkisiz alacak/bakiye toplamını `null` tutma.
- `rent-collection-export.test.mjs`: CSV'de geriye tarih, durum, banka teyitsizliği, kuruş, mahsup, spreadsheet-formula enjeksiyonu ve gelecekteki tahsilat/nesne-prototip ödeme yöntemi reddi.
- `finance-trial-balance.test.mjs`: Finans mizan hesap bakiyeleri, devir borç/alacak, toplam eşitliği, ters alacak bakiyeleri, CSV formül enjeksiyonu, tarih/para birimi doğrulaması.
- `finance-income-validation.test.mjs`: Dönem gelir eksi gider, ters hareketler, mükerrer hesap kodları, `unclassified` varsa kesin sonucun boş kalması ve uyarılı CSV.

**Üretim güvenlik sınırları:** Gerçek finans satırları, banka hesapları, şirket kullanıcı izinleri, Supabase üretim şeması, çeklerin kapanışları ve `main` değişmedi. Kaynak CSV'leri yalnız mevcut şirket yetkili RPC/RLS sonucu ile üretilir. E-posta/SMS, hukuki takip ve otomatik tahsilat başlatılmaz. Gerçek kullanıcı oturumlu tarayıcı E2E bu testlerin kapsamına girmez.

Teknik sonraki iş listesi `DEVELOPMENT_HANDOFF_2026-12-11.md` ve `RENT_FOLLOWUP_OPERATIONS.md` belgelerinde tutulur.

## 11 Aralık 2026 — Kira tahsilatları için tam sayfalama regresyonu

- Geliştirme dalında `RentCollectionManagement` şirket filtreli `rent_collections`, `lease_contracts`, `properties`, `tenants` tabloları ile `get_rent_accrual_balances`, `get_rent_collection_balances` şirket yetkili RPC sonuçlarını varsayılan PostgREST 1.000 satır sınırının üzerinde de **500'er sayfalık exact-count** listeyle okur.
- Yeni `finance-pagination.test.mjs` sentetik senaryoları 1.201/1.001 satır, 500'ün tam katı, boş son sayfa, mükerrer/boş kimlik, izin hatası, farklı `accrual_id` anahtarı, eksik exact count, iki sayfa arasında değişen toplam ve 20.000 satır üstü bloke etme durumlarını kapsar.
- Şirket değişince önceki şirketin yerel bileşen durumu anahtarlı bileşen yeniden oluşturularak kaldırılır; sunucu RLS devam eder.
- İlk CI `07de897` sırasında Node TypeScript derleyicisinin varsayılan arrow fonksiyondaki `in` ayrıştırması düzeltildi. Exact-count zorunluluğu getirildiği ara commit `8f00d7` testleri yeni metadata'yı göndermediği için başarısız oldu; `ae7d6b9` regresyonları güncellendi, `7043aed` sürümü her iki GitHub Actions koşusunda `success` verdi.
- Son sayfalama limit iyileştirmesi `2f378d70cad83572b66f690fbe25c8d1b10d679d`; yeni koşuların nihai sonucunu ayrıca kontrol etmeden başarılı kabul etme.

**Sınır:** Node testleri ve GitHub CI gerçek Supabase üzerinde 20.000 kayıt ve iki şirket kullanıcı oturumlu UI testinin yerine geçmez. Gerçek tahsilat veya canlı mali veritabanı kaydı değiştirilmedi.

## 11 Aralık — Kalıcı proje defteri, şirket izolasyonu ve CI

- `ProjectLedgerPanel` artık proje, maliyet belgeleri ve ödemeler için şirket/proje/para birimi filtreli 500 satırlık tam sayfalama ve exact count kullanır. Eski `.limit(1000)` kaldırıldı. Belgeler ve banka/çek hareketleri `tarih,id` sıralaması ile okunur.
- Eksik, yetkisiz, bozuk sayfa veya 20.000 sınırının üzerindeki hareketler raporu kapatır; güvenilir görünüşlü eksik/sıfır maliyet sunmaz. `summarizeProjectCosts` hatası React bileşenini çökertmeden uyarı vererek işlenir.
- `RentCollectionManagement`, `RentReportManagement`, `ProjectLedgerPanel`, `FinanceTrialBalance` ve bağlı `FinanceIncomeReport` ekranları şirket seçimi değiştiğinde kendi önceki verilerini taşımaz.
- `finance-pagination.test.mjs` kayıtların tam ve sıralı sayfalamasını, kesin satır sayısını, mükerrer ID'leri ve yarım sonuçta raporun reddini sentetik olarak test eder.
- Kod `328a4bd83e8106ce5ad7ac7484bb304b2d7776fa` için GitHub Actions `48738397643` ve `48738404096` koşuları **success**. Proje defteri ve kira raporu şirket izolasyonu sonrası commit'ler için ayrıca GitHub Actions sonuçları doğrulanacaktır.

Bu testler gerçek Supabase test şirketleriyle tarayıcı uçtan uca doğrulamanın yerine geçmez. Canlı kayıtlar, production migration ve ödeme kapatma RPC'leri değiştirilmedi.

## 11 Aralık — 1.000 sınırını aşan verilen çek portföyü ve son CI

- `ChequePortfolio.tsx` alanındaki eski 1.000 satır limitli `project_cost_payments` ve `construction_projects` sorguları kaldırıldı. Yeni sorgular 500'er şirket filtreli kayıt, kesin sayım, iki anahtarlı sıralama ve mükerrer kimlik kontrolü ile bütün kayıtları okur. Eksik sayfa yetkisiz veya hatalı sonuçta portföy özeti üretilmez.
- Genel `loadCompleteFinanceRows` Node testleri çek portföyü ve proje maliyet defteri gibi istemciler için 1.001/1.201 kayıt, tam 500 sayfa, eksik sayfa, beklenmedik count, 20.000 üstü kayıt, mükerrer ID ve yetki hatalarını kapsar.
- `93e2248f9f52f53c73f9b436431363c6b7993bf7` işlevsel commit'i için GitHub Actions `48738655494` ve `48738661233` **success**. Bunlar `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` aşamalarını kapsar. Son devir dosyası commit'i için yeni CI koşuları ayrıca denetlenmeli.
- Üretim Supabase üzerinde veri/RLS/migration değişikliği yapılmadı. Node testleri gerçek kullanıcı tarayıcısında banka teyidi veya şirketler arası RLS izolasyonu yerine geçmez.

## 11 Aralık 2026 — Banka/çek riskinde eksiksiz kaynak sayfalaması

- `BankReconciliationRiskDashboard` artık üç ayrı yetkili şirket kaynağını (verilen proje çekleri, banka ekstresi ön kayıtları ve iki kişi inceleme kayıtları) 500 kayıtlık **exact-count sayfalarda** yükler. Önce banka ve proje okuma RPC yetkileri denetlenir; başarısız/eksik/yinelenmiş kaynakta mali risk toplamı gösterilmez.
- Önceden üç sorgunun da `.limit(1000)` sınırı vardı; bir şirket 1.000 satıra ulaştığında rapor kapanıyordu. Yeni yükleyici 1.001+ satırda tam veri kapsamını korur. Banka kaynağı hâlâ `unverified` etiketli, banka teyidi veya otomatik çek kapatma yoktur.
- `545c08e4` commit'inde tüm Node testleri başarılı ancak TypeScript `due_date: string | null` uyarısı verdi. Tüm satırları reddeden vade kontrolü korunarak, tip daraltma `7d5d30289bc8f264288cc4289b465faab85821b5` commit'inde düzeltildi.
- `7d5d3028` sürümü için GitHub Actions `48739865174` **success**; `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` geçti. Diğer koşu `48739870503` nihai durumu ayrıca kontrol edilebilir.
- Üretim veritabanı, banka/muhasebe/çek kayıtları, kullanıcı RLS politikaları ve `main` değiştirilmedi. Bu testler gerçek Supabase oturumu üzerinde uçtan uca banka/çek raporu erişim doğrulaması değildir.

## 11 Aralık 2026 — Mevcut modülleri bitirme odağında ilk kapatılan eksikler

Kullanıcının kararıyla yeni departman/modül başlatılması durduruldu. Kapsam ve kabul ölçütleri `CURRENT_MODULES_CLOSEOUT.md` içindedir.

- `785d3fec52b5d23aa30e2a2aa2fa72fe3e134d01`: Kira raporlarında yaklaşan onaylı kira artışlarının 50 satırın ötesi artık exact-count kontrollü 500'lük sayfa okumasıyla erişilir; 50'şerli "sonrakini göster" butonu eklendi. CI `48742349350` ve `48742355008` **success**.
- `1536df1f00ca969dadf94153f7a05afb41f95534`: Şirket bazlı kira açık alacak ve kiracı risk RPC satırları 1.000 kayıtta kesilmeden tamamı exact-count ile yüklenir. CI `48742448739` ve `48742456190` **success**.
- `c949d1c8972fd1be31beb6147be756cfe27cb500`: Analiz ve Raporlar ekranındaki kiracı risk verileri de güvenli tam sayfalamaya geçirildi. CI `48742467884` ve `48742476224` **success**.
- `e34016570881545cb74a9dd9fcbaa2b348672f25`: Aynı kiracının farklı para birimlerinde bulunmasını kabul eden, aynı kiracı/para birimi tekrarını reddeden sentetik regresyon testi.
- **Sınır:** Bu CI sonuçları üretim veritabanı yetkilendirmesi ve gerçek kullanıcı E2E kabulü değildir. Kalıcı alınan çek/senet ve banka kaynağı teyit akışları bitmeden mevcut modüller tümüyle tamamlandı sayılmaz.

## 11 Aralık — Kapsam sabitleme sonrası yönetim raporu doğrulaması

- Mevcut modüller dışına çıkılmaması ve yeni departmanların yalnız kullanıcıyla beraber geliştirilmesi kararı `CURRENT_MODULES_CLOSEOUT.md` dosyasına kaydedildi.
- `management-rent-validation.ts` içinde mevcut `ManagementReporting` RPC verileri için taşınmaz/sözleşme adetleri, para birimi tekilliği, geçerli iki ondalık tutarlar, gecikmiş/açık alacak ilişkisi, kiracı–para birimi risk kaydı tekilliği, risk kimliği ve güvenli metin denetimleri eklendi. Hatalı özet, şirket karşılaştırma sonucu veya kiracı riski **rapora çizilmiyor**.
- `management-rent-validation.test.mjs` sentetik regresyon testleri TRY/USD birimleri, aynı kiracı için ayrı para birimleri, mükerrer kaydı, negatif alacağı, NaN/Infinity ve geçersiz kura/kuruş biçimini kapsıyor.
- Son işlevsel commit `2bd2edc69fe35b1d5566e681b922236af1bceb3a`; iki GitHub Actions koşusu `48742706350` ve `48742713063` **success**. `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` geçti.
- Canlı Supabase kayıtları, RLS politikaları, çek kapatma, banka teyidi ve `main` dalı değiştirilmedi. Gerçek oturumlu karşılaştırma ve izin kabul testi hâlâ açık.

## 11 Aralık 2026 — İzole Supabase'de alınan çek/senet ve fatura genişleme testleri

**Üretim değil, yalnız `basbar-erp-test` test Supabase projesi kullanıldı.**

**Alınan çek/senet:** `20261211081838_add_received_instrument_custody_unverified.sql` test şemasına uygulandı. Önce migration `BEGIN/ROLLBACK` ile doğrulandı. Test sahibi oturumunda `register_received_instrument` RPC kaydı, kayıtla birlikte denetim olayı, `note_received_instrument` olay notu, şirket bazlı SELECT, diğer şirket için kayıt reddi, doğrudan UPDATE reddi, mükerrer referans (büyük/küçük harf) reddi ve `settled` olay türü reddi gerçek PostgreSQL ile sınandı. BNK viewer kullanıcısında okuma erişimi açık, yazma kapalı. Test sırasında eklenen sentetik belgeler ve olaylar **ROLLBACK** ile geri alındı. `anon` role `register_received_instrument` EXECUTE yetkisi bulunmadığı ayrıca denetlendi. Supabase Security Advisor mevcut public SECURITY DEFINER RPC'leri için genel uyarı gösterir; bağımsız güvenlik incelemesi üretim onay şartıdır.

**Fatura:** `20261211082347_expand_existing_finance_invoice_overview.sql` test projesine uygulandı. Eski `LIMIT 100` üç ayrı kaynaktan kaldırılıp `LIMIT 20000` getirildi. Gerçek PostgreSQL test işleminde sentetik 101 adet uygun şirket/cari/journal/fatura satırı `BEGIN` içinde yazılıp yetkili şirket oturumundan RPC çağrıldı; **101/101 satır döndü**. Sonrasında tüm sentetik satırlar `ROLLBACK` ile geri alındı. Üretimde migration uygulanmadı.

**Node/React kontrolü:** `received-instrument-custody-sql.test.mjs`, `received-instruments.test.mjs`, `finance-invoice-validation.test.mjs`, `finance-cash-report-validation.test.mjs` regresyonları eklendi/güncellendi. Fatura veri kaynağı 20.000 sınırına gelirse eksik mali kaynakla kullanıcı kaydı veya ödeme mahsup işlemi yaptırılmaz. Banka/kasa `get_finance_cash_accounts` raporunda geçersiz tutar, yanlış hesap, mükerrer kaynak/tarih veya bozuk kesinleşmiş mizan bilgisi varsa güvenilir bakiye gösterilmez.

**CI:** `3c6e336cf726e27ff4b4ef2956b1b7385b75f528` işlevsel fatura genişleme sürümü için GitHub Actions `48744417291` ve `48744424131` **success** (`npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`). Daha önce `c8d9d7d` sürümünde TypeScript union-field hatası görülmüş, `f082f939` sürümünde giderilmiştir; `3c6e336c` sonrasında kontroller yeşildir.

**Tam kabul edilmeyenler:** Üretim migration geçişi/rollback onayı, iki şirket arasında gerçek kullanıcılı tarayıcı E2E, gerçek banka teyit kaynağı, iki kişi onaylı tahsilat kapama ve 20.000 üzeri sayfalı mali kayıt testi. Bu adımlar olmadan mevcut modüller tümüyle bitti sayılamaz.

## 11 Aralık — Fatura RPC 20.000 kaynak sürümünün güvenli yükseltimi

- `20261211082537_version_invoice_overview_source_limit.sql` ile mevcut `get_finance_invoice_overview` RPC'si yeni yanıtta `source_row_limit=20000` ilan eder. **İzole `basbar-erp-test`** Supabase ortamına uygulama ve yetkili kullanıcıyla RPC yanıtında `verified_limit=20000` testi geçti.
- Eski production sunucusundan sürüm alanı gelmezse istemci onu **100 sınırlı eski RPC** kabul eder; tam 100 satırı eksik veri olasılığıyla engeller. Yeni sunucu 100 ve 101 satırı kabul eder, tam 20.000 sınırına gelirse durur. Bilinmeyen sürüm alanı da reddedilir.
- `finance-invoice-validation.test.mjs` içine eski/yenilenmiş RPC kapasite regresyonu eklendi. İlk `02395e066` commit'indeki yeni sınır testi eski fixture'da sürüm alanı olmadığından başarısız oldu. `0bcb8be955442789b98e57b493a48023ab011efa` düzeltmesiyle iki kapasite senaryosu ayrıldı.
- Son işlevsel commit `0bcb8be955442789b98e57b493a48023ab011efa` için `48744701508` GitHub Actions koşusu **success**; ikinci koşu `48744694435` henüz ayrıca son durumuyla doğrulanmalıdır. Vercel ilgili commit'in önizlemesini **READY** olarak derledi.
- Gerçek şirket üretim Supabase şemasında migration **uygulanmadı**. Fatura mutabakatı, yasal belge doğrulaması ve gerçek tarayıcı kabulü tamamlandı iddiası yoktur.

## 11 Aralık 2026 — Mevcut modüller için kapsamlı SQL kabul koşusu

**Çalışma alanı:** yalnız `basbar-erp-test` izole Supabase projesi. Aşağıdaki her senaryo `BEGIN/ROLLBACK` ile yürütüldü, gerçek kullanıcı/şirket verisi veya üretim finans kayıtları değiştirilmedi.

Başarılı SQL kabul dosyaları ve kapsamı:

1. `supabase/tests/received_instrument_custody.sql` — şirket bazlı RLS, owner/viewer, nakit olmayan nominal belge, olay günlüğü, mükerrer referans ve yetkisiz tahsilat engeli.
2. `supabase/tests/finance_invoices.sql` — fatura kaydı, kısmi mahsup, tekrarlama güvenliği, ters kayıt, tarih/kur ve FAT rol sınırı.
3. `supabase/tests/finance_journal.sql` — çift taraflı fişler, keskin kuruş, idempotence, denetim ve rol sınırı.
4. `supabase/tests/finance_cash_accounts.sql` — banka/kasa kontrol hesabı, bakiye, ters kayıt, farklı para birimleri.
5. `supabase/tests/finance_counterparties.sql` — cari hesap sınıfı, bakiye yönü, rol ve audit.
6. `supabase/tests/construction_project_cost_ledger.sql` — proje maliyetinin şirket sınırı ve yazma yetkisi.
7. `supabase/tests/finance_bank_statement_imports.sql` — ekstre kaynak ve mükerrer koruması, şirket rol ayrımı ve teyitsiz çek kapatma engeli.
8. `supabase/tests/project_cheque_match_reviews.sql` — iki kişi incelemesi, şirket izolasyonu, çakışan çek/banka satırı ve yorum/audit.
9. `supabase/tests/rental_company_isolation.sql` — iki şirket ve yetkili/yetkisiz kira RPC.
10. `supabase/tests/rental_table_access.sql` — 48 tablo görünürlüğü ve 9 mali kontrol.
11. `supabase/tests/rent_cash_flow_projection.sql` — kira nakit akış projeksiyonu, KDV, artış, tarih/para birimi.
12. `supabase/tests/rent_reporting_history.sql` — geçmiş dönem, yıllık toplam, taslak ayrımı.
13. `supabase/tests/finance_account_plan.sql` — hesap sınıfları, pasif hesaba kayıt engeli ve audit.
14. `supabase/tests/finance_income_report.sql` — gelir gider, ters kayıt, mali tarih ve izinler.
15. `supabase/tests/finance_trial_balance.sql` — açılış/hareket/kapanış, para birimi ve şirket.
16. `supabase/tests/finance_journal_reversals.sql` — ters kayıt, mükerrer ters işlem, kaynak koruma.
17. `supabase/tests/property_investment_report.sql` — yatırım tutarları, bilinmeyen tutarlar, para birimleri.
18. `supabase/tests/finance_cash_control_atomic.sql` — atomik kasa/banka kontrol hesabı açılışı, tekrar ve rollback.

**Ek gerçek PostgreSQL testi:** 101 adet sentetik şirket/cari/fiş/fatura kaydı `BEGIN/ROLLBACK` içinde oluşturuldu ve `get_finance_invoice_overview` fonksiyonu 101/101 döndürdü. 200,05 TRY kısmi mahsup, aynı talep ID'sinin yinelenmesi, fazla mahsup reddi, 800,20 TRY kalan bakiye, ödeme fişi ters kaydından sonra 1.000,25 TRY bakiye ve tek audit kontrol edildi.

**Kalıcı fixture engeli düzeltmesi:** Eski `finance_bank_statement_imports.sql` ve `project_cheque_match_reviews.sql` dosyaları çevresinde işlem başlangıcı/geri alma gerektiriyordu. Artık test dosyalarının kendi içinde `BEGIN/RESET ROLE/ROLLBACK` var; yeni çakışmasız sentetik şirket/kimliklerle **aynen kaynak koddan** iki test tekrar çalıştırıldı ve başarılı oldu.

**Son işlevsel kod commit'i:** `6324c0582b4ff193e5348d7b239b673424f69600` — faturalar 50'lik kullanıcı görünüm sayfalamasına alındı ve mahsup RPC'sinden önce hem kalan fatura bakiyesi hem kullanılabilir ödeme tutarı **BigInt kuruş** olarak kontrol edildi. Bu commit'in iki GitHub Actions koşusu `48745237832` ve `48745230493` **success** (Node test, typecheck, lint, build). Son SQL test commit'i `81fbaa09cdaaa637772061474ee4fef2794a51f0` için de `48745751413` ve `48745748409` **success**.

**Migration farkı:** Test projesinde `add_received_instrument_custody_unverified`, `expand_existing_finance_invoice_overview`, `version_invoice_overview_source_limit` migration'ları uygulanmış ve doğrulanmıştır. Üretim Supabase projesinde **bu üç migration yoktur**; üretim şeması ve gerçek mali kayıtlar değişmedi. Bu testler doğrulanmamış gerçek banka ekstresini finansal kanıt veya bağımsız banka entegrasyonu yerine geçirmez.


## 11 Aralık 2026 — İlave mevcut-modül güvenlik ve tekrarlama kapanışı

**Kapsam:** Yeni modül yok. Banka ekstresi, mali fiş ve alınan çek/senet modüllerinin mevcut kullanıcı iş akışları güçlendirildi.

- `bank-statement-import-validation.ts`: Banka CSV'si kaydedilmeden önce veritabanı RPC'sinin gerçek 1–1000 satır, banka hesabı kodu, 6–120 karakter işlem numarası, tarih, para birimi, şirket ve numeric(18,2) sınırlarına göre yeniden doğrulanır. Sunucu `import_id`, `inserted`, `reused` ve `already_imported` yanıtı dosya satır sayısıyla tutarlı değilse başarı mesajı üretilmez. Eklenen test: `bank-statement-import-validation.test.mjs`.
- `finance-journal-request.ts`: Bağlantı kesintisinden sonra **değişmemiş** mali fiş aynı request UUID ile yeniden denenir. Şirket, tarih, tutar, hesap, açıklama veya kaynak değişirse eski idempotency anahtarı yeniden kullanılmaz. Hatalı imza biçimi güvenle reddedilir. Test: `finance-journal-request.test.mjs`.
- `BankStatementPreview.tsx`: Yeni CSV seçilirken eski ekstre ve olası eşleşmeleri derhal temizlenir; input, asenkron okuma öncesinde sıfırlanır. Temsili örnek kurulamazsa gerçek CSV satırları görünür kalmaz.
- `received-instrument-receipt.ts`: Alınan çek/senet kalıcı kaydı ve append-only olay notu, sunucunun geçerli UUID kimliği dönmesiyle teyit edilir. Hatalı/boş RPC yanıtı başarı ilan edilmez; banka teyidi veya gerçek nakit girişi yine varsayılmaz. Test: `received-instrument-receipt.test.mjs`.

**Otomatik doğrulama:** Son işlevsel kod commit'i `9ffd88a5ca7ab5e1bbebc508cad488e3843de44f` için GitHub Actions koşuları `48784166681` ve `48784157258` **success**. `npm ci`, `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, oturumsuz /login, ana sayfa yönlendirmesi ve TCMB API HTTP smoke kontrolleri çalıştı. Vercel önizlemesi `READY`: `basbar-7zdhghd0u-ba-s-bar.vercel.app`.

**İzole PostgreSQL tekrar kabulü:** `finance_bank_statement_imports.sql`, `received_instrument_custody.sql`, `finance_journal.sql` gerçek SQL testleri ayrı ayrı başarılı; `BEGIN/ROLLBACK` ile çalıştı.

**Devam eden canlı kabul sınırı:** Üretim Supabase migration'ları, yetkili tarayıcı E2E, banka kaynak/hesap sahipliği ve iki kişi teyidi yapılmadı. Üretimdeki 37 maddelik ön kontrol bir önceki incelemede 22/37 idi. `main` ve canlı finans kayıtları değiştirilmedi. 

## 12 Aralık 2026 — Kira yedekleme aracı

Yalıtılmış Bash regresyon paketi ve gerçek çevrimdışı PostgreSQL 17.12 sentetik yedek/geri yükleme provası geçti. Uygulamada 236 test, tip kontrolü, derleme ve HTTP smoke geçti. Lint mevcut iki uyarıyla tamamlandı. Üretim kimlik doğrulaması ve üretim arşivi doğrulanmadı. Ayrıntılar için [yedekleme teknik raporu](RENTAL_BACKUP_TECHNICAL_REPORT_2026-12-12.md).

## Bağımsız kira geri yükleme provası

- Yedek ve geri yükleme araçlarının Bash sözdizimi ve simülasyon kontrolleri geçti.
- PostgreSQL 17.12 entegrasyonunda sağlam sentetik arşiv geri yüklendi. Dört olumsuz durum beklendiği gibi reddedildi. Bunlar SHA-256 uyuşmazlığı, kapalı RLS, şirketler arası sözleşme bağı ve yanlış mahsup para birimiydi.
- `npm test` 236/236, `npm run typecheck` ve `npm run build` başarılı. Lint sıfır hata ve mevcut iki uyarıyla tamamlandı.
- Supabase PostgreSQL imajı yerel disk alanı nedeniyle kurulamadı. Üretim arşivi ve gerçek üretim provası bekliyor. [Teknik rapor](RENTAL_BACKUP_TECHNICAL_REPORT_2026-12-12.md#bağımsız-geri-yükleme-provası)

## Supabase PostgreSQL 17 imaj uyumluluğu

- Prova artık imajın kendi PostgreSQL araç yolunu kullanıyor. Bash regresyonu, `PATH` değişkeninin üzerine yazılmadığını doğruladı.
- Standart PostgreSQL 17 sentetik arşivi için kabul ve dört ret senaryosu korundu. Uygulamada 236 test, tip kontrolü ve derleme geçti. Lint sıfır hata ve mevcut iki uyarıyla tamamlandı.
- Sabitlenmiş resmî Supabase PostgreSQL 17.12 imajında Vault 0.3.2 ve diğer veritabanı uzantılarını içeren sentetik arşiv geri yüklendi. Bozuk SHA-256, kapalı RLS, şirketler arası sözleşme bağı ve hatalı mahsup para birimi reddedildi. GitHub'a üretim arşivi, parola veya Vault anahtarı verilmedi. [Supabase prova sonucu](https://github.com/basbarinsaat/basbar-erp/actions/runs/49066802977/job/150930941498)
- İlk CI koşularında imajın eksik `Volumes` alanı ve Nix çalıştırıcısının farklı süreç adı yeniden üretildi. İmaj denetimi eksik alanı kabul edecek şekilde düzeltildi ve hazır olma kontrolü Unix soketine taşındı.

## Cari açık fatura ve mali tutar aktarımı

- Açık kalemler başka hesap, kapanmış ve terslenmiş faturaları dışarıda bıraktı. Gecikmiş tutar ayrı toplandı. Büyük tutarlarda bir kuruş farkı korundu.
- Cari okuma doğrulaması bozuk tarih, yanlış para temsili, mükerrer veya cari kaydı olmayan hareketi reddetti. Kayıt teyidi yanlış hesap kodunu reddetti.
- PostgREST sorgularında sayısal değer metne çevrildi. Supabase istemcisi isteğini ve 16 basamaklı tam tutarın korunmasını doğrulayan sentetik testler geçti. Yetkili gerçek tarayıcı oturumu ayrı kabul kapsamındadır.
- Uygulama testleri 246/246, tip kontrolü ve derleme başarılı. Lint sıfır hata ve iki mevcut uyarıyla tamamlandı. Bu turda veritabanı migration'ı uygulanmadı.

## Cari dönem ekstresi

- Ağsız PostgreSQL 17'de gerçek SQL fonksiyonu test edildi. Açılış ve kapanış, dönem sınırları, ters kaydın kendi tarihi, TRY/USD/EUR ayrımı, büyük tutarlarda tam kuruş ve 500/501 hareket davranışı geçti.
- FIN ve CARI okuma yetkileri, pasif cari kart erişimi, pasif departman üyeliği, anonim erişim ve şirket izolasyonu doğrulandı. Sentetik veriler geri alındı ve konteyner kaldırıldı.
- Kapsam, yürüyen bakiye, 500 satır sınırı ve CSV formül koruması dahil 252/252 uygulama testi geçti. Tip kontrolü ve derleme başarılı. Lint iki mevcut uyarı ve sıfır hata verdi.
- Üretim ve mevcut Supabase test projesine migration uygulanmadı. Gerçek oturumla arayüz kabulü ve canlı kurulum ayrı adımlardır.

## Departman iş defterleri ve yönetim görünümü

- Ağsız PostgreSQL 17'de cari ekstre ve departman iş kayıtları SQL testleri geçti. Test; şirket, departman ve rol izolasyonunu, aynı referansın güvenli tekrarını, denetim kayıtlarını, geçersiz ve eski sürümle durum geçişlerinin reddini kapsadı.
- 262 uygulama testi, tip kontrolü ve derleme geçti. Lint sıfır hata ve iki mevcut uyarıyla tamamlandı. Yeni regresyonlar departman ve tarih kurallarını, cari/banka/kasa toplamlarını ve aylık/yıllık finans karşılaştırmasını doğruladı.
- Canlı veritabanı, mevcut Supabase test projesi ve gerçek belgeler kullanılmadı. Canlıya geçiş ve gerçek kullanıcı kabulü ayrı adımlardır.

## Finans, Cari ve Fatura kabul paketi

- `npm test` 283/283, TypeScript ve geliştirme derlemesi başarılı. Lint sıfır hata ve iki mevcut uyarı verdi.
- Ağsız PostgreSQL 17'de 13 SQL kabul senaryosu geçti. Çift taraflı kayıt, ters kayıt, hesap planı, mizan, bakiye, TRY/USD/EUR, bütçe revizyonu ve denetimi, şirket/rol izolasyonu, kısmi mahsup ve 101 satırlık fatura senaryosu doğrulandı.
- Cari mutabakat sentetik Chromium oturumunda yanlış tarihi reddetti, aynı tarihli kuruş farkını ve CSV formül korumasını doğruladı. Şirket ve para birimi görünümü yetki kapsamındaki RPC'ye bağlı kaldı.
- Üretim ve mevcut yönetilen Supabase test projesinde migration çalıştırılmadı. Yeni migration'lar yerel PostgreSQL ve ayrı CI Supabase PostgreSQL imajı ile doğrulanır.
