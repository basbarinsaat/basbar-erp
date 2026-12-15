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

## 15 Aralık 2026 — Banka ekstreleri ek regresyon senaryoları

- `supabase/tests/finance_bank_statement_imports.sql` dosyasına üç negatif vaka eklendi: sıfır tutarlı hareket, desteklenmeyen GBP para birimi ve gelecek tarihli banka hareketi.
- Reddedilen aktarımın ekstre başlığı/satırı bırakmaması; muhasebe fişi ya da proje maliyet ödemesi üretmemesi ayrıca kontrol ediliyor.
- **Çalıştırma durumu: Bekliyor.** Bu değişiklik GitHub geliştirme dalına kaydedildi; izole Supabase/PostgreSQL üzerinde test yürütülmedi. Dolayısıyla geçti olarak raporlanmıyor. Canlı Supabase şeması veya finansal kayıtlar değiştirilmedi.

## 15 Aralık 2026 — CSV aktarım bağlamı güvenlik kontrolü

- `BankStatementImportPanel.tsx` üzerinde dosya seçimi; şirket, hesap kodu ve para birimi bilgisiyle birlikte tutuluyor.
- Şirket veya para birimi değiştiğinde bekleyen dosya ve onay temizleniyor. Kaydetmeden hemen önce seçilen şirket/hesap/döviz ile dosyadaki her satır yeniden karşılaştırılıyor; uyuşmazlıkta işlem reddediliyor.
- GitHub commit: `f420adba86d10e9776cd07039651646886006bb3`.
- **Doğrulama bekliyor:** React tarayıcı testi, lint, tip kontrolü, derleme ve izole PostgreSQL testleri bu oturumda çalıştırılamadı. Bu not test başarısı beyanı değildir. Canlı ortam değiştirilmedi.

## 15 Aralık 2026 — Banka ve Ekstre modülü doğrulama sonucu

- GitHub Actions koşusu [#867](https://github.com/basbarinsaat/basbar-erp/actions/runs/49533694371), `86736b9d2209f5acf3b3f696657b896586e05c51` commit'inde **başarılı**: `npm ci`, `npm test` (38/38), `npm run typecheck`, `npm run lint`, `npm run build`.
- `supabase/tests/finance_bank_statement_imports.sql` dosyası yalnız `basbar-erp-test` projesinde, çakışmaları önlemek için farklı geçici UUID/e-posta/şirket kodları ile `BEGIN; ... ROLLBACK;` içinde çalıştırıldı; istisna oluşmadan tamamlandı.
- SQL senaryoları ilk dosya aktarımı, idempotent tekrar, tutar çelişkisi, dosya özeti uyuşmazlığı, farklı banka hesapları, geçersiz/boş kayıtlar, mükerrer hareketler, FIN/BNK yetkileri, şirket izolasyonu ve manuel çek kapatma yetkisinin reddini kapsar. Yeni negatif senaryolar sıfır tutar, GBP ve gelecek tarihtir.
- ROLLBACK sonrası geçici test şirketi ve geçici test kullanıcısı sayısı sıfır olarak doğrulandı. Mevcut test ortamındaki ekstre arşivleri korunmuştur.
- **Kapsam sınırı:** Test ortamındaki korumalar doğrulandı; canlı veritabanına migration uygulanmadı, gerçek banka teyidi sağlanmadı, otomatik çek ödeme onayı açılmadı. Canlıya geçiş için ayrıca kontrollü onay ve doğrulama gerekir.

## 15 Aralık 2026 — Proje banka mutabakatı ön izleme izolasyonu

- `ProjectLedgerPanel.tsx` içindeki `BankStatementPreview` bileşeni `companyId + projectId + currency` anahtarıyla tekrar oluşturuluyor; şirket/proje/döviz değişiminde önceki ekstre ön izlemesi tutulmuyor.
- `BankStatementPreview.tsx` yeni CSV seçildiğinde önceki satırları hemen temizliyor; hatalı yeni CSV seçimi sonrası eski verilerle yanıltıcı eşleştirme gösterilmiyor.
- Bu değişiklikler yalnız istemci tarafı ön izleme durumunu etkiler; banka aktarımı, çek kapatma, muhasebe fişi veya canlı finansal kayıt değişikliği yoktur.
- **CI/test doğrulaması:** yeni commit için GitHub Actions sonucu ayrıca kontrol edilmeli; burada yalnız kaynak değişikliği kaydedilmiştir.
