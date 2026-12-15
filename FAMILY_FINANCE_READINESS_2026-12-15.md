# BAŞBAR ERP · Aile ve Kişisel Finans Yönetimi — Geliştirme Kabulü

Tarih: 15 Aralık 2026

## Mimari

- Aile alanı **/family** altında bağımsızdır. BAŞBAR ve BAŞBAR Yılmaz
  şirket kayıtlarıyla ortak şirket ID'si, finans fişi, bilanço,
  banka/çek arşivi ya da şirket üyelik yetkisi kullanılmaz.
- `family_households` ve `family_access` aile bazında sahibin, editörün ve
  salt-okunur kullanıcının erişimini belirler.
- Gerçek aile bireyleri `family_people` içinde mali profil olarak tutulur;
  aile profili oluşturmak yeni bir ChatGPT veya Supabase oturumu oluşturmaz.
- Aile davetleri kişisel kullanıcı UUID'siyle oluşturulur, davet edilen
  kişi **kabul etmeden** erişim kazanamaz. Aile sahibi erişimi geri alabilir.
- Girilen bilgiler yalnız aile üyelerinin erişebildiği RLS-korumalı tablolarda
  tutulur. Kullanıcıya ait veriler şirketin finansal tablolarına otomatik
  taşınmaz.

## Kapsanan bölümler

1. **Kişiler ve sorumluluklar:** aile bireyi; yakınlık; araç/gayrimenkul
   maliki ile kullanan/oturan kişiyi ayrı tutma; ödeme sorumlusu.
2. **Banka, nakit, kredi ve kredi kartı:** hesap sahibi, kurum, para birimi,
   açılış bakiyesi veya kayıtlı kart borcu, limit, ekstre kesim günü,
   son ödeme günü ve kayıtlı hareketlerden güncel bakiye.
3. **Gayrimenkuller ve araçlar:** varlık türü, mülkiyet, kullanım,
   açıklama, edinme tarihi ve tahmini değer.
4. **Kurum ödemeleri ve abonelikler:** elektrik, su, doğalgaz, internet,
   telefon, aidat, kira, sigorta/kasko, vergi/MTV, araç bakım,
   eğitim, abonelik, kredi taksiti; ödeme sorumlusu, ilgili araç/taşınmaz,
   ödeme hesabı, vade, tekrar periyodu ve beklenen tutar.
5. **Gelir-gider ve transferler:** kişi, hesap/kart, tarih, kategori,
   varlık/abonelik bağlantısı ve para birimi. TRY, USD, EUR
   **kura çevrilmeden ayrı** raporlanır.
6. **Aylık bütçe ve raporlar:** gelir, gider, fark, kategori bazlı gider,
   limit aşımı, yaklaşık varlık-borç dengesi ve yaklaşan vadeler.
7. **Düzeltme:** mali hareketler düzenlenmez/silinmez; denetim gerekçesi
   ile aynı para, hesap ve tutarda tek bir ters kayıt eklenebilir.
   Mükerrer ve yetkisiz düzeltmeler sunucu tarafından reddedilir.
8. **Belge dışa aktarma:** aylık CSV ve açık onayla kullanıcı cihazında
   oluşturulan kişisel JSON yedeği; JSON **şifreli değildir**.
9. **Banka/kart CSV ön izlemesi:** 1 MB ve 1.000 satır sınırı, gerçek
   tarihler, para birimi, tam kuruş, mükerrer işlem numarası ve tekil
   hesap+işlem SHA-256 kontrolleri. Banka negatif gider/pozitif gelir,
   kart pozitif harcama/negatif borç azaltma olarak yorumlanır.
   Sunucuya ham CSV değil, açık onay sonrası normalleştirilmiş hareket
   satırları iletilir. Belirsiz ağ sonucu otomatik tekrar gönderilmez.

## Denetim ve izolasyon

- Tüm aile tablolarında PostgreSQL RLS bulunur.
- Aileler arası kişi, hesap ve ödeme dış anahtarları engellenir.
- Kart/hesap ve ona bağlanan işlem ve aboneliğin para birimi aynı olmalıdır.
- Kişi, hesap, varlık, abonelik ve bütçe güncellemeleri denetim olaylarına
  yazılır; finansal hareket ve aile denetim geçmişi doğrudan silinemez.
- Kullanıcı doğrudan ters kayıt referansı ekleyemez; yalnız yetki denetimli
  `reverse_family_transaction` RPC'si kullanılır.
- Şifre, CVV, tam kart numarası veya banka oturum bilgisi kaydetmeyin.
  Kurum/hesap kodu için yalnız güvenli kısaltmalar kullanın.

## Test doğrulaması

- `family_finance_isolation.sql`: aile sahipliği, üyelik, başka aileye
  yazma, yanlış dövizli FK, girişsiz yetki kontrolleri.
- `family_finance_management.sql`: aylık bütçe, tekilleştirme,
  davet/kabul, görüntüleyici, yetkili düzenleme, erişim iptali, audit.
- `family_finance_reversals.sql`: doğrudan/fazladan/çapraz aile
  düzeltme reddi, asıl kaydın korunması, karşılık tutar ve audit.
- Üç SQL paketi **yalnız basbar-erp-test ortamında**
  `BEGIN; ... ROLLBACK;` ile ayrı ayrı başarılı tamamlandı.
- `family-finance.test.mjs` ve `family-statement.test.mjs`:
  TL kuruş hassasiyeti, Türkçe sayı, kart borcu, transfer, aylık
  takvim, ters kayıt ve CSV davranışı otomatik test kapsamındadır.

## Canlıya alma / entegrasyon sınırları

- Bu dal geliştirme/ön izleme amaçlıdır. Family migration'ları
  canlı Supabase'e **uygulanmadı**; gerçek aile/şahıs verisi eklenmedi.
- Gerçek banka/kredi kartı API bağlantısı, otomatik kurum fatura borcu
  okuma ve otomatik ödeme talimatı **yok**. Bunların kurulumu ancak
  yetkili kurum entegrasyonu, güvenli veri erişimi ve kullanıcı onayı ile olur.
- Uygulamanın gösterdiği hesap/kart ve varlık değerleri
  kullanıcı beyanı veya aktarılan CSV'dir, banka/mülkiyet teyidi değildir.
- Ödeme takvimi uygulama içinde görünür; sistem dışı bildirim,
  SMS/e-posta veya banka otomasyonu ayrıca yapılandırılmalıdır.
- Üretime geçişten önce güncel yedek/geri yükleme, migration history
  karşılaştırması, gerçek kullanıcı oturum testi ve hassas veri saklama
  değerlendirmesi gereklidir. **Canlı finansal kayıtlara dokunmayın.**

## 15.12.2026 — İzole test önizlemesi

- İki aile finans migration'ı yalnız `basbar-erp-test` Supabase projesine kalıcı şema olarak kuruldu. Gerçek kişi/aile/hareket verisi oluşturulmadı.
- Ayrı üç SQL testi (aile RLS/para birimi, davet-bütçe-audit, ters kayıt) kurulumdan sonra `BEGIN/ROLLBACK` ile başarılı çalıştı.
- Vercel `abidin/family-finance-foundation` **branch-specific preview** çevre değişkenleri test Supabase URL'si ve yayınlanabilir anahtarı olarak ayrıldı. Diğer preview dalları ve production ortamı değiştirilmedi.
- Bu değişiklik test Supabase bağlamında yeni preview deploy tetiklemek içindir. Kullanıcı tarafından giriş/yetkili tarayıcı uçtan uca testi henüz doğrulanmadı.

## Ana ERP entegrasyonu — 15 Aralık 2026

- PR #43 ana `main` dalına yalnız aile/kişisel finans modülü, bağımsız aile tabloları ve menü bağlantısı olarak birleştirildi.
- Canlı Supabase üzerinde iki yeni *yalnız family_* şema migration'ı oluşturuldu; mevcut şirket/üyelik sayıları iki ve iki olarak değişmeden kaldı. Aile ve işlem sayıları sıfırdır.
- Vercel üretim ortamı için yalnız `NEXT_PUBLIC_SUPABASE_URL` ve modern `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` kuruldu. Gizli `service_role` tarayıcıya aktarılmaz.
- Üretim yayını, gerçek kullanıcının giriş ve aile oluşturma kabulüyle ayrıca doğrulanmalıdır. Otomatik kurumsal fatura ve banka API entegrasyonu bulunmaz.
