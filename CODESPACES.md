# BAŞBAR ERP — GitHub Codespaces Kullanımı

**Geliştirme dalı:** `abidin/historical-fx-foundation`.

Bu dal, mevcut kiralama / finans geliştirmelerini, proje maliyetlerini ve işlem tarihli TCMB USD/EUR analizlerini içerir. `main` henüz aynı seviyede değildir.

## Çalıştırma

Codespaces'de Terminal'de uygulama çalışıyorsa önce `Ctrl+C` ile durdurun:

```bash
cd /workspaces/basbar-erp
git fetch origin
git switch abidin/historical-fx-foundation
git pull --ff-only origin abidin/historical-fx-foundation
cd basbar-app
npm ci
npm run dev -- --hostname 0.0.0.0
```

Görünüm için **PORTS → 3000 → Open in Browser**. Port erişimini *Private* bırakın. Giriş sayfasında Supabase hesabınızla oturum açın.

## Ortam ayarları

`basbar-app/.env.local` dosyası git'e eklenmez ve en az şunları içermelidir:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://hpsyrxealsizqrxyjuoc.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<Supabase projesinin publishable key değeri>
```

Publishable key, Supabase Dashboard → Project Settings / API Keys bölümünden alınır. `service_role`, `secret` veya banka erişim anahtarlarını **`NEXT_PUBLIC_` önekiyle asla yazmayın**. Bağlı Codespaces Secret kullanıyorsanız bu değerleri dosyaya kopyalamak yerine geliştirme ortamında uygun biçimde sunabilirsiniz. `.env.local` içeriğini hiçbir zaman sohbet veya GitHub'a göndermeyin.

## Kontrol komutları

```bash
cd /workspaces/basbar-erp/basbar-app
npm test
npm run typecheck
npm run lint
npm run build
```

**Proje maliyet taslağı:** Proje ve İnşaat bölümündeki örnek senaryoda kesinleşmiş maliyet/fiilî nakit/ödenmemiş çek gösterilir; taslak kayıtlar sekme kapanınca kaybolur.

**Kalıcı proje kayıtları:** İlgili Supabase migration canlı üretim veritabanına **henüz uygulanmadı**, bu bölüm eksik modül olarak görünebilir. Migration'ı SQL editörüne kopyalayıp üretimde çalıştırmayın. Kalıcı kayıt bütünlüğü, iade/iptal, hakediş-fatura mükerrerliği ve banka mutabakatı tamamlanmadan gerçek işlemler için kullanılmamalıdır.

**Tarihsel USD/EUR:** Kayıtlar TL ise önce proje maliyet/ödeme hareketleri girilir, sonra `İşlem tarihlerine göre hesapla` seçilir. Sadece tarihler TCMB kur servisinde sorgulanır; ticari tutarlar ve açıklamalar iletilmez. TCMB kur servisi Codespaces içinde oturum açmış kullanıcıyla ayrıca doğrulanmalıdır.

## Yeni: Banka ve Kasa → Güvenli ekstre arşivi

\`Banka ve Kasa\` menüsündeki **Kontrollü içe aktarma** paneli, seçili şirketin aktif banka hesaplarına ait CSV dosyasını tarayıcı içinde kontrol eder. Dosyayı yalnızca açıkça kabul eden yetkili kullanıcı Supabase'e satır bazında kaydedebilir. İçe aktarma işlemi **çek kapatmaz, banka bakiyesi/fişi veya proje gideri üretmez**. Tam dosya ve e-imzalı asıl belgeler bu modülde henüz saklanmaz.

Şu an üretim Supabase veritabanına yeni migration uygulanmadı; bu nedenle panel normal olarak **“Güvenli ekstre arşivi henüz bu ortamda etkinleştirilmedi”** mesajını gösterir. Bu bir arıza değil, canlı mali verileri korumak için özellikle seçilmiş güvenli durumdur. Geliştirme dalında dosya: \`supabase/migrations/20261210151821_add_bank_statement_import_ledger.sql\`; manuel olarak canlı SQL editöründe çalıştırmayın. Sentetik testler \`supabase/tests/finance_bank_statement_imports.sql\` içindedir. Gerçek ekstre dosyalarını GitHub'a veya açık kaynak koduna eklemeyin.


## Çek inceleme kuyruğu

Geliştirme dalında \`Proje ve İnşaat → Kalıcı Proje Kayıtları\` altında banka arşivi ile çek arasındaki ön eşleştirmeleri izlemek için bağımsız inceleme ekranı eklendi. Bunun canlıda kullanılabilmesi, daha önce kapalı tutulan proje/banka migration'ları ve yeni \`20261210151825_add_cheque_match_review_queue.sql\` geçişinin yetkili, geri dönüş planı olan bir bakım penceresinde kurulmasını gerektirir. **Canlı Supabase'de henüz kurulu değildir; bu nedenle arayüzün “inceleme modülü etkin değil” mesajı normaldir.** Terminalden gelişigüzel SQL çalıştırmayın. İki kullanıcının “incelendi” kararı bile otomatik çek kapatma yapmaz; banka doğrulaması ayrıca şarttır.


## Güncel: Banka ve Çek Risk Raporu

`Banka ve Kasa` menüsüne girip **Banka ve Çek · Mutabakat risk raporu → Temsili risk senaryosunu göster** seçeneğine basın. 600.000 TL vadesi geçmiş ve 400.000 TL yakında vadeli örnek çek gibi tamamen sentetik veriler ve 30/60/90 gün kademeleri görüntülenecektir. **TEMSiLi SENARYO** etiketi gerçek şirket/banka verisi kullanmadığınızı gösterir. Raporda gösterilen bankadaki eşleşmemiş çıkışları kesinleşmiş proje maliyetine veya açık çek borcuna toplamayın. Canlı Supabase migrasyonları henüz uygulanmadığından gerçek kayıtların görünmemesi normaldir; raporun sentetik hali kullanılabilir. Banka kaynağı doğrulama ve gerçek çek kapatma hâlâ kapalıdır.


## Çek ve Senet → Verilen Proje Çekleri

Sol menüde **Çek ve Senet** bölümünü açın. Gerçek proje çekleri canlı Supabase'de henüz etkin olmadığı için **Temsili çek portföyü göster** seçeneğiyle vade raporu, para birimi ayrımı ve CSV indirme güvenle denenebilir. TEMSİLİ SENARYO etiketi olan veriler gerçeği temsil etmez ve kaydedilmez.

Yeni bölüm yalnız **verilen proje çeklerini** kapsar; alınan çekler, şirket dışı çekler ve senetler için veri modeli henüz yoktur. RLS ve `can_access_project_cost` okuma yetkisi olmadan gerçek veri sunulmaz. Tek seferde 1.000 satır sınırına ulaşıldığında toplamların eksik çıkmaması için gerçek rapor kapatılır. Kayıtta kapanmış çeklerin bağımsız banka teyidi bulunmadığı sürece bu bilgi yalnız defter durumu olarak değerlendirilir. Hiçbir muhasebe fişi, banka çıkışı veya yeni proje maliyeti bu ekrandan oluşmaz.
