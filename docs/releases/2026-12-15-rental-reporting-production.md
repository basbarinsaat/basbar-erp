# BAŞBAR ERP — Canlı Kira Raporları Sürüm Kaydı

**Tarih:** 2026-12-15
**Supabase:** `basbarinsaat Project` / `hpsyrxealsizqrxyjuoc`
**Kapsam:** Sadece 3 salt okunur kira raporlama RPC'si.
**Onay:** Kullanıcı tarafından sohbet içinde açıkça verildi.

## Kurtarma güvencesi

- Üretim `postgres` PostgreSQL 17.12 veritabanının mantıksal yedeği alındı: `basbar-prod-20261215T100635Z.cGXQ9W`.
- `database.dump`: 593079 bayt; SHA256: `6e10cfc59a49d5d79c2cfb4d00ab376a4b52579ce6499a5ec776be4c2f8ef1a4`.
- `RESTORE_DRILL_PASSED` üretim arşivinden ağsız, geçici resmî Supabase PG17.12 konteynerinde başarılı.
- GPG AES-256 ile şifreli ikinci arşiv doğrulandı (`ENCRYPTED_BACKUP_VERIFIED`); kullanıcı bilgisayarına indirdiğini bildirdi. Orijinal özel yedek Codespaces dışında GitHub'a yüklenmedi.
- **Sınır:** Mantıksal veritabanı yedeği bütün Supabase Storage, Auth dış ayarları ve cluster rollerini kapsamaz.

## Kurulan fonksiyonlar

Kaynak: `supabase/releases/rental_readonly_upgrade_candidate.sql`
Kaynak Git blob SHA: `0a469ca7a598e1706c8e2224c518ad18ec47737b`

| Fonksiyon | Erişim |
| --- | --- |
| `public.get_rent_cash_flow_projection(uuid,text)` | authenticated; SECURITY INVOKER, STABLE |
| `public.get_property_investment_report(uuid,text)` | authenticated; SECURITY INVOKER, STABLE |
| `public.get_rent_reporting_history(uuid,text)` | authenticated; SECURITY INVOKER, STABLE |

- Tek transaction içinde `CREATE FUNCTION`, `REVOKE`, `GRANT` ve yetki doğrulaması uygulandı.
- Üç fonksiyonda da `anon` EXECUTE = false; `authenticated` EXECUTE = true; SECURITY DEFINER = false.
- İki ayrı aktif şirket için geçici, read-only `authenticated` kullanıcı bağlamlarında üç fonksiyon da beklenen JSON tiplerini döndürdü.
- Anonim çalıştırma ve üyelik dışı şirket erişim denemeleri `42501` ile reddedildi.
- Kira tablolarında RLS açık kaldı.

## Verilerin ve migration geçmişinin korunması

Kurulum öncesi ve sonrası karşılaştırma:

| Kalem | Önce | Sonra |
| --- | ---: | ---: |
| Şirket | 2 | 2 |
| Gayrimenkul | 2 | 2 |
| Kira sözleşmesi | 1 | 1 |
| Tahakkuk | 1 | 1 |
| Tahsilat | 1 | 1 |
| Kira artışı | 1 | 1 |
| Tahsilat dağılımı | 1 | 1 |
| Üretim migration kaydı | 2 | 2 |

Bu kontrol işlem sırasında kayıt sayısının değişmediğini gösterir; tüm satırların birebir eşitliğini kanıtlamaz. SQL sürümü finansal tablolarda DML içermez. `supabase_migrations.schema_migrations` değiştirilmedi. Test ve üretim migration geçmişleri birbirine zorla eşitlenmedi.

## Mevcut ve bu kapsam dışındaki uyarılar

Kurulumdan sonra Supabase güvenlik danışmanı üç yeni RPC için uyarı üretmedi. Daha önce mevcut olan uyarılar: 2 adet RLS-policy olmayan finans tablosu (bilgilendirme), 58 adet `authenticated` tarafından çağrılabilen mevcut `SECURITY DEFINER` fonksiyonu ve 1 Auth sızdırılmış parola koruması uyarısı. Bunlar bu sınırlı kira sürümünde değiştirilmedi. Ayrı inceleme gerektirir.

## Sonuç

**Canlı kira raporları dağıtımı ve temel canlı çalışma/yetki kontrolleri: BAŞARILI.**
Kullanıcı arayüzünün giriş oturumuyla uçtan uca kontrolü ayrıca yapılmalıdır.

## Kullanıcı arayüzü kabulü — 15 Aralık 2026

Kullanıcı, BAŞBAR ERP geliştirme önizlemesindeki kira ve gayrimenkul ekranlarını inceledikten sonra sohbet içinde **“herşey yerinde ve doğru”** diyerek mevcut görünümün ve kontrol ettiği işlevlerin doğru olduğunu bildirdi. Bu, kullanıcı tarafından gerçekleştirilen arayüz kabulüdür; asistan tarafından bağımsız tarayıcı otomasyonu veya gerçek banka dekontu mutabakatı yapıldığı anlamına gelmez. Kira tahsilatlarının banka kanıtı olmadan fiilen tahsil edilmiş sayılmaması ve diğer mali modüllerin bağımsız kabul kapsamları değişmemiştir.
