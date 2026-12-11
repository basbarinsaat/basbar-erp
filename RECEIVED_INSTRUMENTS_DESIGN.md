# Alınan çek ve senetler — Kalıcı model öncesi şartname

Güncelleme: 10 Aralık 2026. Bu belge **tasarım şartnamesidir**; üretim Supabase şemasında yeni tablo veya RPC oluşturmaz.

## Mevcut sürümün kapsamı

- `Çek ve Senet` ekranında **verilen proje çekleri** RLS-protected `project_cost_payments` kaynaklarından salt okunur görüntülenir.
- **Alınan çek** ve **alınan senet** için yeni taslak bileşeni `ReceivedInstrumentDraft` yalnız tarayıcı durumunda çalışır. Kayıtlar sayfa/şirket değişince kaybolur; senkronize edilmez.
- Bu taslak mevcut şirket ID'siyle ayrılır; TRY, USD, EUR nominal değerleri çevrilmeden saklanır ve raporlanır.
- Rapor tarihinde henüz düzenlenmemiş belge yükümlülük olarak görünmez. Gecikme ve 30/60/90 gün dönemleri iş günü değil takvim günüdür.
- Taslak **tahsil edilmedi** sonucunu dahi banka kanıtı olmadan kesin söyleyemez; işlev, tahsilatı izleyen kalıcı iş akışını henüz sunmaz.
- Çek/senet nominal tutarları bilanço alacağı, banka bakiyesi veya nakit girişi olarak yorumlanmaz. Verilen çeklerle mahsup edilmez.
- CSV dışa aktarımı kullanıcı cihazında üretilir; Türkçe, UTF-8, iki ondalık ve formül enjeksiyonu koruması içerir.

## Önerilen kalıcı veri modeli (henüz uygulanmadı)

1. `finance_received_instruments`: `id, company_id, type(received_cheque|received_note), reference, issuer_counterparty_id, issue_date, due_date, currency, nominal_amount numeric(20,2), custody_status, created_by, created_at, updated_at`. Birleşik kısıt `(company_id, type, reference)`; banka hesabı/hesap planıyla ilişki otomatik tanımlanmaz. Belge görseli ve fiziki kasa konumu ayrı belge envanterine referansla bağlanabilir.
2. `finance_instrument_events`: devralma, ciro/temlik, vade uzatma, itiraz, protesto, bankaya ibraz, tahsil şüphesi, teyit ve iptal gibi olaylar **ekleme odaklı** ayrı olay günlüğünde; eski satırın üzerine tahsilat yazma yok.
3. `finance_instrument_evidence`: banka işlem ID'si, banka hesap kodu, kaynak bankadan alınmış gerçek teyit, tutar, para birimi, kanıt dokümanının SHA-256 kimliği; belgeler firma kapsamlı güvenli saklamada.
4. `finance_instrument_collection_reviews`: birinci ve ikinci yetkili inceleme, farklı kullanıcı koşulu, mutabakatın bağlı belge/işlem kimlikleri, imza ve audit timestamp.
5. `finance_instrument_settlement_links`: yalnız bankaca doğrulanmış giriş + onaylar geçtikten sonra gerçek tahsilat bağının açılması. Bir banka hareketi birden fazla belgede mahsup edilecekse toplam tahsilat tutarı kaynak hareketi aşmamalı, kilit/transaction kullanılmalı. Tahsilat muhasebe fişi bağı varsa ikinci fiş açılmamalı.

## RLS ve şirket ayrımı

- Her tablo zorunlu `company_id` içerir; firma/rol izinleri sunucu tarafında aynı şirket için kontrol edilir. Çocuk tablolarda `(company_id, parent_id)` dış anahtar mantığı ve RLS beraber korunur.
- BAŞBAR ve BAŞBAR Yılmaz belgeleri, referans numaraları veya müşteri kimlikleri aynı olsa bile birbirini gösteremez ve güncelleyemez.
- Yetkisiz `anon`, viewer ve diğer firma üyeleri API/SQL doğrudan çağrılarında reddedilir. Kullanıcı arayüzündeki görünürlük yetkilendirme yerine geçmez.
- Denetim kaydı, kimlik ve sebep olmadan geri alım/iptal veya tahsil düzeltmesi yapılmaz.
- Arşivdeki banka CSV'si `unverified` statüsündeyken tahsilat, mahsup, bilanço ve banka doğrulaması oluşturulamaz.

## Doğrulama ve yayın planı

1. Kalıcı şema taslağını ayrı geliştirme dalında hazırlayıp migration ve RPC'lere tam RLS/transaction testleri ekle.
2. İzole Supabase ortamında iki şirket, iki yetkili, viewer ve anonim senaryolarıyla `BEGIN / ROLLBACK` test et.
3. Çifte tahsilat, kısmi ödeme, aynı banka hareketinin tekrar kullanılması, iptal/ciro, vade uzaması, FX ve KDV etkilerini bağımsız regresyonla doğrula.
4. Yedek/geri dönüş planı ve mevcut üretim şemasıyla diff incelemesi onaylanmadan canlı veritabanına migration uygulama.
5. İki kişinin incelemesi **tek başına banka teyidi değildir**; bankadan doğrulanmış kaynak ve yetkili onay şartları bağlayıcıdır.

## 11 Aralık 2026 — İlk kalıcı muhafaza defteri geliştirme ve test durumu

**İlk şartnamenin yukarıdaki "henüz uygulanmadı" ifadeleri üretim ortamı için hâlâ geçerlidir.** Kaynak kontrolünde yeni taslak migration `supabase/migrations/20261211081838_add_received_instrument_custody_unverified.sql` oluşturulmuş ve **yalnız basbar-erp-test** adlı izole Supabase projesine uygulanmıştır. Üretim Supabase şeması ve gerçek şirket mali kayıtları değiştirilmedi.

- `finance_received_instruments`: şirket, tür, belge referansı, düzenleyen, düzenleme/vade tarihi, TRY/USD/EUR nominal belge tutarı ve yalnız `unverified` muhafaza durumu; `(company_id,kind,lower(reference))` mükerrerlik engeli.
- `finance_received_instrument_events`: `registered`, `custody_note` ve `dispute_noted` olayları. Belgeyle bileşik `company_id,instrument_id` ilişkisi, zaman/düzenleyen ve atomik audit kaydı vardır.
- `register_received_instrument` ve `note_received_instrument` RPC'leri yalnız mevcut şirket için FIN/BNK yetkili kişilere açık; viewer salt okur, PRJ-only çalışan başka şirketin banka defterine otomatik erişmez.
- SQL tablolara `authenticated` rolünün doğrudan INSERT, UPDATE, DELETE yetkisi **yoktur**. `anon` kullanıcı RPC çalıştıramaz.
- `ReceivedInstrumentCustody.tsx`, mevcut Çek ve Senet ekranına eklendi. Yetki ve şema yoksa güvenli kurulum/erişim uyarısı gösterilir. Yetkili kullanıcı kalıcı fiziksel belge kaydı ve açıklamalı itiraz/muhafaza notu girebilir; tahsil edildi/kapatıldı/fiş oluştur eylemi **yoktur**. Yerel JSON taslak ayrı kalır.
- Kalıcı portföy 500'den fazla kayıtta kesilmez; 20.000 satır güvenlik sınırına kadar 500'er ve `count: exact` ile yüklenebilir. Yerel JSON taslak sınırı 500 olarak kalır.

**İzole test sonucu (11.12.2026):** Migration `BEGIN; ...; ROLLBACK;` içinde ön doğrulandı; ardından yalnız test projesine `apply_migration` başarılı oldu. Sentetik şirket sahibiyle kayıt oluşturma, kendi şirketine okuma, olay ekleme, doğrudan UPDATE reddi, diğer şirkete RPC kayıt reddi, banka onayı / settlement olay türü reddi, aynı türde yalnız büyük-küçük harf farkıyla mükerrer referans reddi doğrulandı. BNK viewer için okuma izinli, yazma reddi doğrulandı. Testlerdeki sentetik veri girişleri geri alındı; gerçek tahsilat veya ödeme yapılmadı.

**Güvenlik denetimi:** Supabase Security Advisor `authenticated_security_definer_function_executable` uyarısında yeni iki RPC'yi de işaretler. Bu erişim, kullanıcıya yönelik kontrollü `register` ve `note` RPC'lerinin işlevsel gereğidir; her ikisinde `auth.uid()` ve `can_access_bank_statement(company_id,true)` kontrolü bulunur, doğrudan tablo yazımı kapalıdır. Bu uyarı güvenlik incelemesinden koşulsuz muafiyet anlamına gelmez. Canlıya açılmadan önce bağımsız SQL/rol incelemesi şarttır.

**Henüz tamamlanmadı:** Gerçek banka kanıtının doğrulanması ve saklanması, iki bağımsız onay, kısmi tahsilat mahsupları, vade uzatma/protesto/ciro olaylarının tam modeli, finansal fiş bağlantısı, üretim migration/rollback ve gerçek kullanıcı tarayıcı kabulü. Yalnız fiziksel muhafaza/günlük temel kalıcılığı bu turda doğrulandı.
