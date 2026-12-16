# CODEX GÖREV DEVİR — BAŞBAR ERP / Kira-Gayrimenkul güvenli yedek ve canlı kabul

**Tarih:** 2026-12-12  
**Repo:** `basbarinsaat/basbar-erp`  
**Dal:** `abidin/historical-fx-foundation` (main'e merge/deploy yapma)  
**Son doğrulanmış başlangıç:** `98c288a7c2f38089e2f714710719e4a5fcdd0e9a`

## Amaç
Mevcut kira/gayrimenkul modülünün canlıya hazırlık sürecini güvenli biçimde devral. Kullanıcıya tekrar tekrar terminal komutu çalıştırma yükü bırakma. Mevcut işlere devam et; yeni modül açma.

## Doğrulanmış durum
- Üretim Supabase: `hpsyrxealsizqrxyjuoc` — `basbarinsaat Project`, PostgreSQL 17.
- İzole test Supabase: `vfdrmkxttwtolotxjcso` — `basbar-erp-test`. Test projesi **üretim yedeğinin geri yükleme hedefi değildir**; mevcut test verilerini silme.
- Üretimde şu üç fonksiyon eksik; izole testte mevcut:
  - `public.get_rent_cash_flow_projection(uuid,text)`
  - `public.get_property_investment_report(uuid,text)`
  - `public.get_rent_reporting_history(uuid,text)`
- Hazır ama **çalıştırılmaması gereken** korumalı aday: `supabase/releases/rental_readonly_upgrade_candidate.sql`.
- Kod ve sentetik test kabulü: 236 otomatik test, 6 kira SQL testi geçmişti; gerçek iki şirket kullanıcı kabulü ve üretim yedeği henüz yok.
- Kullanıcı Codespaces üzerinde Docker `postgres:17` çalıştırdı ve yeni veritabanı şifresi belirtti; ancak `password authentication failed` nedeniyle yedek alınamadı. Önceki `$HOME/basbar-private-backups/` altındaki **üç `0` bayt .dump geçersizdir**.
- Supabase Free plan: Dashboard otomatik yedek sunmuyor. Resmî kaynaklar: https://supabase.com/docs/guides/platform/backups ve https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore .

## Zorunlu güvenlik sınırları
1. **Asla** üretim verisini, kullanıcı kaydını, canlı finans kaydını, şemasını, rolünü, şifresini veya migration geçmişini kendi başına değiştirme. `db push`, `apply_migration`, `merge`, `pg_restore` üretim/test projesine, `DROP`, `TRUNCATE`, `DELETE`, `UPDATE`, `INSERT` veya otomatik kapanış/mahsup çalıştırma. Üç fonksiyon için üretime uygulama **ancak doğrulanmış yedek + bağımsız geri yükleme provası + açık yayın onayı** sonrası ve yetkili kullanıcı kontrolünde.
2. **Asla** DB şifresini, `service_role`/secret anahtarı, tam parola içerikli URL'yi, `PGPASSWORD` değerini, `.env`, yedek dosyasını GitHub'a, Actions artifact'ine, Vercel loguna veya sohbet çıktısına yazma. Dış bağlantılara, üçüncü taraf araçlara yükleme. Yedek varsayılan olarak `$HOME/basbar-private-backups` (repo dışı, chmod 700), arşiv chmod 600.
3. Kullanıcı yeni şifreyi belirtti; şifreyi **görmeye çalışma, şifre sıfırlama yapma**. Şifre Codex'e otomatik erişilebilir olmayabilir: yalnız kullanıcının güvenli terminal/secret manager girişinin gerektiği noktada açıkça **tek bir engel** olarak bildir. Şifresiz işlem mümkün değilse başarısızlığı dürüstçe raporla, başarı iddia etme.
4. Üretim ve `basbar-erp-test` kayıtları ile BAŞBAR ve BAŞBAR Yılmaz şirketlerini kesinlikle karıştırma.
5. `main` dalına dokunma. Mevcut dalda küçük, geri alınabilir kod/test/doküman commitleri oluştur.

## Yapılacak işler — öncelik sırası

### A. Durum tespiti (salt-okunur)
- GitHub dalını ve mevcut kodu çek, tüm `npm test`, `typecheck`, `lint`, `build` kontrolünü çalıştır; CI'yi izle.
- Çalışma ortamında Docker, giriş/TTY, disk kapasitesi, `docker run --rm postgres:17 pg_dump --version` ve dosya izinlerini kontrol et.
- **Hassas bilgileri çıktıya basmadan** PGHOST, PGUSER ve PGPORT'un doğru projeye işaret ettiğini doğrula: session pooler örneği `aws-1-eu-west-1.pooler.supabase.com:5432`; kullanıcı **`postgres.hpsyrxealsizqrxyjuoc`** olmalı. `postgres` (tek başına) veya test projesi ise durdur.
- Üretimde üç fonksiyonun hâlen eksik olduğunu salt-okunur katalog sorgusuyla teyit et; gerekirse test projesinde varlıklarını denetle.

### B. Otomasyona uygun, güvenli manuel yedek script'i
- `scripts/backup_supabase_prod.sh` oluştur. Başta `set -Eeuo pipefail`, güvenli `umask 077`, doğru üretim proje/host/kullanıcı allowlist'i ve Docker PostgreSQL 17 kontrolü kullan.
- Secret'ı **host terminalinde gizli ve sessiz** al; alınamadığında temiz şekilde dur. Terminal problemi varsa secret-manager üzerinden *injected* ortam/FD yolunu destekle, fakat hiçbir durumda değeri ekrana veya komut argümanına yazdırma. Geçici şifre dosyasını kalıcılaştırma. Docker geçişinde girişin gerçekten iletildiğini test et; `PGUSER` değerinin `postgres`e düşmediğini doğrula. Sorunun gerçekten yanlış/yanlış projeye ait parola mı, yoksa Docker stdin aktarımı mı olduğunu sahte bir parola deneyerek ayırt etmeye çalışma.
- Önce yalnız SELECT 1 gibi salt-okunur kimlik/doğrulama kontrolü yap; auth başarısızsa `pg_dump` başlatma.
- Yalnız üretim PG17'den `pg_dump -Fc --no-owner --no-acl` ile arşiv üret; geçici `.partial` dosya kullan, başarısızlıkta temizle; tamamlanınca atomik isme taşı.
- `pg_restore -l` ile arşiv okuma kontrolü, dosya boyutu, SHA-256 manifesti ve yedeğin tür/kapsam notunu üret; secret/gerçek satırları asla loglama. `pg_restore -l` **gerçek restore testi değildir**. Supabase Storage nesneleri, platform ayarları, Auth/roller ve şifreler için kapsam sınırını belgele. Gerekirse Supabase CLI resmî önerisindeki roles/schema/data ayrı yedeklerini değerlendir; kullanıcıya sahte 'tam kurtarılabilir yedek' güvencesi verme.
- Arşivi **Git deposuna koyma** ve kullanıcıdan onay almadan hiçbir buluta veya projeye yükleme. İkinci, şifrelenmiş/offsite kopya için güvenli öneri hazırla.
- Script'i `bash -n`, bağımlılık/stub/sahte bağlantı testleri ve negatif senaryolarla doğrula. Gerçek üretim parolasına erişim yoksa sadece bu otomasyonun hazır olduğunu belirt.

### C. Geri yükleme ve yayın kapısı
- Gerçek **izole, boş ve uygun** ortama geri yükleme provası yapılmadan canlı üç fonksiyonun kurulumuna geçme. Mevcut `basbar-erp-test`i **üzerine yazma**. Yeni ücretli Supabase projesi oluşturma/harcama yapma.
- Restore tatbikatı mümkün değilse `BLOCKED_ON_VERIFIED_RESTORE` raporla, fonksiyon kurulum dosyasını değiştirmeden bırak.
- Her kritik aşama için rapor: bağlantı başarısı, yedek adı/byte/sha256/PG17, gerçek restore var mı, güvenlik kapısı durumu, üretimde eksik fonksiyonların sayısı, yapılan kod commitleri ve CI sonuçları.

## Senden beklenen teslim
- Güvenli çalıştırılabilir backup/preflight script + testleri + kısa operatör README, hepsi yukarıdaki geliştirme dalında ve CI'den geçmiş.
- Ortam izin veriyorsa **gerçek yedek + onaylı yerel arşiv doğrulama**; mümkün değilse tek ve açık blocker: kullanıcıdan yalnız gizli şifre aktarımı / yetki.
- Kullanıcıya Türkçe, kısa ve kanıtlı tamamlananlar/açık işler raporu. **Üretime SQL uygulama; kullanıcı istemeden canlı veri üzerinde değişiklik yapma.**
