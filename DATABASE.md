# Veritabanı mimarisi

Supabase PostgreSQL 17 kullanır. 9 Aralık 2026 katalog incelemesinde public şemasında RLS etkin 12 tablo, 19 politika ve 63 indeks bulundu.

- Şirket ve organizasyon: `companies`, `departments`, `company_memberships`, `department_memberships`.
- Gayrimenkul: `properties`, `tenants`, `lease_contracts`, `rent_increases`.
- Kira hareketleri: `rent_accruals`, `rent_collections`, `rent_collection_allocations`.
- Denetim: `audit_logs`.

Rapor ekranı `get_rent_report_summary`, `get_rent_receivable_aging`, `get_rent_open_receivables` ve `get_rent_tenant_risk_report` fonksiyonlarına şirket kimliği gönderir. Bakiye fonksiyonları ve görünümleri muhasebeleşmiş tahakkuk ve mahsup durumunu sağlar. Özet ölçüleri para birimine göre ayrılır. Özet rapor tarihi Europe/Istanbul üzerinden belirlenir.

`supabase/migrations/20261209145312_basbar_public_schema_baseline.sql`, canlı katalogdan çıkarılan uygulama şemasını sürüm yönetimine alır. Migration boş `basbar-erp-test` projesine uygulandı ve 12 tablo, 2 görünüm, 65 fonksiyon, 20 tablo tetikleyicisi, 63 indeks ve 19 RLS politikası doğrulandı. Tablo, sütun ve fonksiyon izinleri de migration içindedir.

Migration yeni Supabase projesinin sağladığı `auth` şemasına ve yönetilen altyapıya dayanır. Uygulama satırları, Auth kullanıcıları, platform ayarları ve yönetilen olay tetikleyicileri kapsama dahil değildir. Bu işlem canlı yedekten geri yükleme veya canlı migration geçmişini eşitleme işlemi olarak kullanılmamalıdır. Canlı şema ve migration geçmişi bu çalışmada değiştirilmedi.

`get_rent_cash_flow_projection(uuid, text)` çalıştıranın RLS yetkileriyle çalışır. İlgili şirket için kira raporu ve artış okuma izni gerekir. Sonuç, sözleşme ödeme periyoduna göre 30/60/90/365 günlük birikimli net, KDV ve brüt tahmin tutarlarını döndürür. Para tutarları PostgreSQL numeric ile hesaplanıp ondalık metin olarak döndürülür. Hali hazırda kesinleşmiş dönemler dışarıda bırakılır. Taslak veya kısmi çakışmalar, bilinmeyen KDV, netleşmemiş artış tarihleri ve kısmi son dönemler belirsiz sayılır. Periyotlar mevcut tahakkuk kuralına uygun ilk tam takvim ayından başlatılır.

`get_property_investment_report(uuid, text)` aktif taşınmazları şirket ve para birimiyle sınırlar. Kira, yürürlükteki sözleşmenin KDV hariç yıllıklandırılmış karşılığıdır. Brüt getiri piyasa değerine, geri dönüş alış maliyetine dayanır. Portföy payı aynı para birimindeki tüm aktif taşınmazların piyasa değerleri mevcutsa hesaplanır. Boş kalma maliyeti, aktif sözleşmesiz boş taşınmazın kayıtlı aylık kira beklentisidir. İşletme gideri bulunmadığı için net getiri hesaplanmaz.

`get_rent_reporting_history(uuid, text)` seçili şirket ve para biriminde son 12 tamamlanmış takvim ayını önceki yılın aynı aylarıyla karşılaştırır. Brüt tahakkuk tahakkuk tarihine, tahsilat tahsilat tarihine göre kesinleşmiş kayıtlardan hesaplanır. Kayıt bulunmayan aylarda kayıtlı tutar sıfırdır. Toplamlar önceki ve son 12 aylık dönemler için ayrı döndürülür.

`finance_journal_entries` şirket ve para birimi kapsamında kesinleşmiş iki hesaplı fişleri saklar. Tek bir pozitif numeric tutar borç ve alacak tarafını dengeler. Şirket içindeki kaynak belge numarası benzersizdir. Aynı belgenin aynı içeriği yeniden gönderildiğinde mevcut fiş döndürülür. Yeni fiş ve denetim kaydı aynı işlemde oluşur. Tarayıcı rolleri tabloya doğrudan yazamaz. Yetkili fiş kaydı RPC üzerinden yapılır.

`get_finance_trial_balance(uuid, text, date, date)` aynı şirketteki ve para birimindeki kesinleşmiş fişlerden hesap bazlı mizan üretir. Başlangıçtan önceki fişler açılışa, başlangıç ve bitiş tarihleri dahil aralıktaki fişler dönem hareketine girer. Negatif bakiye alacak yönünü gösterir. Tutarlar numeric ile hesaplanır ve ondalık metin olarak döndürülür.

`reverse_finance_journal_entry(uuid, uuid, text)` orijinal fişi kilitler ve aynı şirket ile para biriminde bugünün tarihiyle bir ters fiş oluşturur. Tutar korunur, borç ve alacak kodları yer değiştirir. Şirket kapsamlı yabancı anahtar ve benzersiz indeks, orijinal ile ters fişin bağını ve tekilliğini korur. Gerekçe ve orijinal belge denetim kaydına yazılır.

`finance_accounts` şirket ve hesap kodu bazında ad, sınıf ve aktiflik tutar. İlk tanımdan sonra sınıf sabittir. Ad ve aktiflik değişiklikleri denetim günlüğüne yazılır. Pasif tanımlı hesaplar yeni mali fişlerde kullanılamaz. Önceki fişlerin yeniden gönderimi ve ters kayıt desteklenir. Hesap planına henüz taşınmamış kodlar mevcut iş akışında kullanılabilir.

`get_finance_income_report(uuid, text, date, date)` seçilen şirket, para birimi ve fiş tarihi aralığında gelir hesaplarının net alacağını ve gider hesaplarının net borcunu hesaplar. Ters fişler işaretleriyle dahil edilir. Hareketi bulunan bir hesap kodu sınıflandırılmamışsa dönem sonucu boş döner. Mizan ve gelir/gider görünümü aynı tarih aralığını kullanır.

`finance_accounts.cash_kind` bir şirketin varlık hesabını banka veya kasa olarak işaretler. Tanım değişiklikleri denetim günlüğüne yazılır. `get_finance_cash_accounts(uuid, text)`, borç hareketini giriş, alacak hareketini çıkış olarak işler. Bakiye tüm kesinleşmiş fişlerden, hareket listesi en güncel 50 hesap hareketinden oluşur. Banka ve Kasa departmanı üyeleri bu raporu kendi şirketleri için okuyabilir. Hesap türünü değiştirme finans yazma yetkisine tabidir.

`finance_counterparties` bir şirketin muhasebe hesabını tek bir cari karta bağlar. Varlık hesapları alıcı, yükümlülük hesapları satıcı olarak izlenir. Aynı hesap banka veya kasa olarak da sınıflandırılamaz. Kartın kimliği şirket ve hesap kodudur. Ad ve durum değişiklikleri denetim günlüğüne yazılır. Fiş kullanımını muhasebe hesabının aktiflik durumu belirler.

`get_finance_counterparties(uuid, text)` kesinleşmiş fişlerden seçili para birimindeki tüm bakiyeyi ve son 50 hesap hareketini döndürür. Alıcıda pozitif değer alacağı, satıcıda pozitif değer borcu gösterir. Cari Hesaplar departmanı kendi şirketindeki cari raporu okuyabilir. Tanımlama ve güncelleme finans yazma yetkisi gerektirir.

`get_finance_counterparty_statement(uuid, text, text, date, date)` tek şirket, cari hesap ve para birimi için kesinleşmiş fişlerden dönem ekstresi üretir. Açılış seçilen başlangıçtan önceki kayıtlardan hesaplanır. Dönem iki tarih dahil borç ve alacak bacaklarını içerir. Orijinal ve ters fiş kendi işlem tarihinde görünür. Ekstre bakiyesi borç eksi alacak yönündedir. Tutarlar ondalık metin olarak döndürülür. 500 hareketi aşan dönem için tarih aralığı daraltılır. Uygulama, tutarları kuruş tamsayılarıyla mutabık kılar.

`operations_work_items` Site (`STE`), Personel (`IK`), Hukuk (`HUK`) ve Bilgi Teknolojileri (`BT`) kayıtlarını şirket ve departmanla ilişkilendirir. Kaynak referansı aynı şirket ve departmanda tekildir. Aynı içerikle yeniden gönderilen kaydı RPC yeniden kullanır. Durum değişikliği güncel sürümü ve gerekçeyi ister, denetim kaydıyla aynı işlemde tamamlanır. Kapanmış ve iptal edilmiş kayıtların durumu sabittir. ABİDİN, okuma yetkisi bulunan açık işlerin son tarihini kullanır.

`finance_invoices` harici fatura numarasını ve vadesini, mevcut kesinleşmiş cari fişe bağlar. Tutar, tarih ve para birimi kaynak fişten gelir. Yeni bir mali fiş veya e-fatura düzenlenmez. `finance_invoice_allocations`, faturaya aynı şirket, cari hesap ve para birimindeki banka/kasa ödeme fişini bağlar. Fatura borcu ve ödeme limiti aşılmaz. Tekrar gönderim aynı mahsup kaydını döndürür. Kaynak fişlerden biri terslenirse ilgili mahsup bakiye hesabından çıkar, ancak denetim geçmişinde kalır.

## Proje ve İnşaat maliyet defteri — 10 Aralık 2026, izole tasarım

`construction_projects`, `project_cost_documents` ve `project_cost_payments` şirket/proje kombinasyonlu FK ve RLS kapsamında ayrı bir yönetim defteridir. Kaynakların idempotent yetkili RPC'leri: `create_construction_project`, `post_project_cost_document`, `post_project_cost_payment`, `clear_project_cost_cheque`. Yetki şirket sahibi / admin veya FIN/PRJ bölüm müdürüne bağlıdır. Doğrudan tablo yazma yetkisi yoktur; kayıtlar denetim geçmişi üretir. Her işlem asıl para birimiyle tutulur, farklı para birimleri toplanamaz.

**Önemli sınırlamalar:** Henüz muhasebe fişi ve gerçek banka entegrasyonuna bağlı değildir; çek ödeme tarihinin girilmesi banka teyidi sayılmaz. Üretimde çekin bankaca gerçekten ödendiğini doğrulayan belge/mutabakat gereklidir. Faturaya bağlı ödeme toplamı (ödenmiş/ödenmemiş çek dahil) belge tutarını aşamaz. Yalnızca bir belgeye bağlanan basit ödemeler desteklenir; çoklu belge mahsup ve avans kapatma yoktur. Onaylı hakediş ve gelen fatura aynı maliyete ilişkinse çift sayılmasını önleyen kaynak eşleştirme henüz yoktur; aynı olayın iki kez kaydedilmemesi gerekir. Tarihsel TCMB USD/EUR ve KDV de ayrı aşamadır. Bu şema gerçek üretim veri modeli olarak uygulanmadan önce genişletilmiş onay ister.

## 10 Aralık 2026 — Şirket bazlı banka ekstresi ön kayıt defteri

\`finance_bank_statement_imports\` ve \`finance_bank_statement_rows\` yalnızca **doğrulanmamış banka ekstresi arşivi** olarak tasarlandı. \`finance_accounts.cash_kind = 'bank'\` ve aktif şirket hesabı koşulları zorunludur. Şirket, banka hesabı ve dosya SHA-256 kimliğiyle tekrar yüklemeye izin verilmez; aynı banka hareket numarası başka dosyada aynı bilgilerle gelirse ikinci kayıt oluşturmaz. Aynı numara farklı tutar/tarih/açıklamayla gelirse işlem bütünüyle reddedilir. Dosya içindeki mükerrer işlem numaraları da reddedilir. Aynı işlem numarası iki farklı banka hesabında bulunabilir ve bu hareketler birbirine karışmaz.

İçe aktarım \`public.import_finance_bank_statement\` RPC'si üzerinden, yalnız owner/admin veya FIN/BNK departman manager rolüyle yapılabilir. FIN/BNK görüntüleyicisi şirketine ait satırları RLS ile okuyabilir; farklı şirket erişemez. Doğrudan tablo INSERT/UPDATE/DELETE yetkisi verilmez. Yetki kararları kullanıcı tarafından değiştirilebilen profil meta verilerine dayanmaz. Her başarılı import denetim kaydı üretir. Başarılı import sırasında **hiçbir muhasebe fişi, çek kapatma, proje gideri veya nakit hareketi oluşmaz**.

Dosya SHA-256 bilgisi kopya tespit amaçlıdır, gerçek banka kaynağının doğrulandığı anlamına GELMEZ. Ekstre satırları banka hesabının gerçek sahibinin kanıtı değildir: önceden seçilmiş muhasebe banka hesabına bağlanır. Resmî banka API/mutabakat olmadan doğrulanmış bakiye ya da karşılıksız/ödenmiş çek statüsü güncellenmeyecek. Güvenlik için önceki \`clear_project_cost_cheque\` serbest metin banka referansıyla çağrılabilen RPC'sinin \`authenticated\` çalıştırma izni bu migration'da iptal edilir. Yenisi gerçek banka işlem kimliğiyle tekil doğrulama ve ayrı yetkili onay olmadan yazılamaz.

Veri saklama: orijinal CSV dosyası storage'a aktarılmaz; yalnız normalize edilmiş satırlar, dosya hash ve erişim kontrollü meta bilgiler saklanır. Tarayıcıda CSV max 1MB/1000 satır; veritabanı da en fazla 1000 satır/RPC. Mevcut canlı Supabase şeması **DEĞİŞTİRİLMEDİ**. Migration kontrollü üretim geçiş onayına kadar yalnız GitHub geliştirme dalında.


## 10 Aralık 2026 — Çek/Banka Mutabakatı İki Kişilik İnceleme Kuyruğu

Geliştirme migration'ı: \`supabase/migrations/20261210151825_add_cheque_match_review_queue.sql\`. \`project_cheque_match_reviews\` tablosu banka arşivi satırını \`finance_bank_statement_rows\` ile, ödenmemiş proje çekini \`project_cost_payments\` ile **şirket kimliği içeren bileşik FK** üzerinden eşleştirir. Yalnız banka çıkışı (negatif hareket), aynı döviz cinsi, tam kuruş tutarı ve çek verilişinden sonraki banka tarihi kabul edilir. Açık incelemelerde bir banka satırı tek çeke, bir çek tek banka satırına rezerve edilebilir. Reddedilmiş inceleme geçmişi değişmeden tutulur, yeni teklif açılabilir.

\`propose_project_cheque_bank_match\`: Şirket finans/banka **ve** proje yazma yetkisi gerekir. \`review_project_cheque_bank_match\`: farklı oturum kimliğinden aynı çift yetki gerekir; öneriyi oluşturan kullanıcı kendi incelemesini tamamlayamaz. Statüler \`pending\`, \`reviewed_unverified\` ve \`rejected\`. \`reviewed_unverified\` yalnız insanın kontrol ettiğini söyler, **banka tarafından doğrulandı anlamına gelmez**. İnceleme ekranı yazma yetkisi olmayanlara kapalıdır; bankacılık okuma ve proje okuma RLS koruması birlikte zorunludur.

Hiçbir RPC \`project_cost_payments.cleared_date\`, \`finance_journal_entries\`, cari veya proje maliyet tutarlarını güncellemez. İlk elden gerçek banka teyidi ve ayrı yetkili kapanış mekanizması olmadan **çek ödenmiş duruma alınamaz**. Eski serbest metin referanslı kapanış fonksiyonunun authenticated çalıştırma izni kapalı kalır. Gerçek banka hesap sahipliği, resmî banka kaynağı entegrasyonu, otomatik mutabakat ve tam finans/çek senaryoları henüz tamamlanmadı. Bu migration **canlı veritabanına uygulanmadı**.
