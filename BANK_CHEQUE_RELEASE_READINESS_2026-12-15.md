# BAŞBAR ERP — Banka, Çek ve Senet Tamamlama Kontrolü (15.12.2026)

## Kaynak ve üretim sınırı

Bu geliştirme, `abidin/historical-fx-foundation` dalındaki güncel kapsam üzerine
`abidin/bank-cheque-completion-20261215` dalında hazırlanmıştır.
Eski `abidin/bank-statement-import-ledger` dalı bağımsızdır; eski dalı
doğrudan production ya da güncel tarihsel döviz dalına toplu birleştirmeyin.

**Mevcut çalışan uygulama mantığı (geliştirme kodu):**

- Banka ve Kasa: şirket kapsamlı mali fiş bakiyeleri, kontrollü banka hesap
  tanımı, CSV ekstreyi yerel doğrulama ve doğrulanmamış hareket arşivine
  onaylı/idempotent aktarım. Şüpheli ağ hatalarından sonra tekrarı otomatik
  yapmayan inceleme kilidi bulunur.
- Banka/Çek raporu: TRY, USD, EUR ayrımı; aynı banka/çek hareketini iki kere
  nakit olarak saymama; kaynak ve şirket ayrımı; belirsiz eşleşmeleri raporlama.
- Proje çekleri: şirket/proje bazlı verilen çekler, ödeme tarihi kesinleşmedikçe
  nakit çıkışı saymama ve vade portföyü.
- Alınan çek ve senetler: `finance_received_instruments` üzerinde
  doğrulanmamış belge emanet defteri, erişim denetimi ve audit olayları.
- **Yeni:** proje dışı *verilen* çek ve senetler için ayrı
  `finance_issued_instruments` defteri. `register_finance_instrument`
  ve `cancel_finance_instrument` RPC'leri şirket/RLS kontrolü, kapalı
  kayıt güncellemesi reddi, 2 hane para hassasiyeti ve audit kaydı içerir.
  Yanlışlıkla alınan çek defterine kopyalama yapılmaz. Kayıt/iptal işlemi
  muhasebe fişi, tahsilat veya nakit hareketi değildir.
- İki kişilik çek/ekstre inceleme kuyruğu asla otomatik çek kapatmaz.
  Doğrulanmamış CSV, bankaca onaylanmış ödeme belgesi sayılamaz.

## İzole doğrulama

`supabase/migrations/20261215130000_add_finance_issued_instruments_registry.sql`
ve `supabase/tests/finance_issued_instruments.sql` yalnız
`basbar-erp-test` Supabase üzerinde `BEGIN; ... ROLLBACK;` ile
çalıştırıldı ve başarılı oldu. Sentetik şirket, kullanıcı ve evraklar
kalıcı olmadı. Kapsam: yeni kayıt, tekrar referansın reddi, gelecek/ters
vade, tam kuruş, yalnız verilmiş belge, alınan defterine dokunmama,
iptal, çift iptal, viewer ve şirketler arası ret, audit, muhasebe fişi
ve proje ödeme kaydı oluşturmama.

GitHub Actions, en son geliştirme commit'i için tamamlandıktan sonra
`npm ci`, `npm test`, `npm run typecheck`, `npm run lint`,
`npm run build`, sentetik yedek/restore prova adımları ve başarılı
koşu bağlantısı burada ayrıca raporlanmalıdır. CI başlamadan ya da
tamamlanmadan `pass` yazılmamalıdır.

## Kesinlikle tamamlanmamış gerçek banka/üretim kabulü

1. Üretim Supabase'de 15.12.2026 salt-okunur kontrolde
   `finance_bank_statement_imports`, `finance_bank_statement_rows`,
   `project_cost_payments`, `project_cheque_match_reviews`
   ve son `finance_issued_instruments` tabloları **yok**.
   Buna karşılık temel `finance_accounts` tablosu bulunuyor.
2. Üretim migration geçmişi, depo migration dosyalarıyla birebir
   eşleşmiyor. Doğrulanmış üretim yedeği/geri yükleme provası ve
   kontrollü migration planı olmadan `supabase db push` yapılmamalı.
3. Gerçek banka sağlayıcısı, sahiplik/IBAN doğrulaması ve imzalı banka
   işlem kaynağı henüz entegre değil. Kullanıcı kaynaklı CSV bankanın
   bağımsız teyidi değildir.
4. Bankadan bağımsız teyidi olmayan çeki otomatik `paid/cleared`
   durumuna geçirme, borç/gelir kaydı ya da otomatik muhasebe fişi
   üretme **bilerek kapalıdır**.
5. Yetkili gerçek kullanıcı oturumu, gerçek bankadan alınan belge
   kabulü ve üretim kullanıcı deneyimi ile onay süreçleri ayrıca
   tamamlanmalıdır.

## Dağıtım güvenlik eşiği

Üretime geçişten önce: (a) güncel tam yedek ve gerçek geri yükleme
kanıtı, (b) tek tek migration karşılaştırması ve dry-run, (c) boş ve
mevcut kayıtlarla güvenli veri/kapsam testleri, (d) yetkili banka veri
sağlayıcısı ile kaynak teyidi, (e) iki ayrı yetkilinin denetlenebilir
bankadan teyit ve çek kapatma politikası, (f) audit ve rapor mutabakatı.
Bu onaylar olmadan üretim üzerinde yeni şema kurulmaz ve gerçek çek
kapatma API'si açılmaz.
