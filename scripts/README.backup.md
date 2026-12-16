# BAŞBAR ERP üretim yedeği

Bu araç yalnızca BAŞBAR üretim projesinin Supabase **session pooler** bağlantısına izin verir. Bu bağlantı `aws-1-eu-west-1.pooler.supabase.com:5432`, kullanıcı `postgres.hpsyrxealsizqrxyjuoc`, veritabanı `postgres` olarak sabittir. `PGHOST`, `PGPORT`, `PGUSER` veya `PGDATABASE` verilirse tam olarak bu değerlere uymalıdır. Test projesi ve 6543 transaction pooler reddedilir.

Üretim şifresini yalnızca PostgreSQL bağlantısı olan, güvenilir bir operatör ortamında sağlayın. Araç sırasıyla araç sürümlerini ve salt okunur kimlik sorgusunu denetler. Tam bağlantı doğrulamasından sonra yedek üretir.

| Çalışma kipi | Davranış |
| --- | --- |
| `scripts/backup_supabase_prod.sh --check-tools` | Yerel veya Docker PostgreSQL 17 istemcilerini kontrol eder, veritabanına bağlanmaz. |
| `scripts/backup_supabase_prod.sh --preflight` | Şifreli bağlantıyla tek bir salt okunur sorgu çalıştırır, arşiv yazmaz. |
| `scripts/backup_supabase_prod.sh` | Kimlik doğrulamasından sonra özel dizine arşiv ve doğrulama dosyaları yazar. |

## TLS sertifikası: şifreyi sıfırlamadan çözüm

Shared Supabase session pooler için sistemdeki genel CA paketi her zaman yeterli değildir. `verify-full` sunucu kimliğini doğrularken Supabase'in **kendi proje kök CA sertifikasına** ihtiyaç duyar. `TLS doğrulaması başarısız` hatasını veritabanı parolasını değiştirerek gidermeye çalışmayın.

1. **Canlı proje:** `https://supabase.com/dashboard/project/hpsyrxealsizqrxyjuoc/database/settings` → **SSL Configuration** → **Download Certificate** ile `prod-ca-2021.crt` dosyasını alın.
2. Codespaces VS Code **Explorer** bölümünden geçici olarak depo köküne bu dosyayı yükleyin. Terminalde `cd /workspaces/basbar-erp` konumundayken:

   ```bash
   mkdir -p "$HOME/basbar-private-certs"
   chmod 700 "$HOME/basbar-private-certs"
   mv -- "prod-ca-2021.crt" "$HOME/basbar-private-certs/prod-ca-2021.crt"
   chmod 600 "$HOME/basbar-private-certs/prod-ca-2021.crt"
   bash scripts/backup_supabase_prod.sh --preflight
   ```

3. Girişte yeni belirlediğiniz DB şifresini ekrana yazdırmadan/gizli olarak girin. Ön kontrol başarılıysa, ayrı bir işlem olarak yedeği alın.
4. Sertifika başka güvenilir bir konumdaysa `--ca-cert /tam/yol/prod-ca-2021.crt` veya `BASBAR_BACKUP_CA_CERT` yol ayarını kullanabilirsiniz.

Araç bu dosyayı bulamıyorsa **şifre istemeden** durur, TLS doğrulama seviyesini düşürmez. `sslmode=require` ile kimlik doğrulamayı devre dışı bırakmak, SSL enforcement ayarını kapatmak veya sunucu sertifikası uyarısını görmezden gelmek güvenli çözüm değildir. CA sertifikası bir parola değildir; buna rağmen özel yerde saklamak ve Git'e eklememek düzen açısından uygundur.

`--backend auto` ilk olarak yerel PostgreSQL 17 istemcilerini dener. Gerekirse güvenilir yerel Unix Docker soketi üzerinden resmî `postgres:17` imajını kullanır. Rootless yerel Docker için `BASBAR_BACKUP_DOCKER_SOCKET` ile Unix soket yolu verilebilir. Uzak Docker bağlamı bu iş için kullanılmaz. Her iki bağlantı yolunda TLS sertifikası ve sunucu adı doğrulanır.

Parola sessiz terminal girişinden, `--password-fd N` ile güvenli bir tanıtıcıdan veya secret manager tarafından enjekte edilen `BASBAR_BACKUP_PASSWORD` değişkeninden okunur. Tanıtıcı, satır sonuyla biten tek bir parola satırı taşımalıdır. Parola komut argümanına, bağlantı URL'sine, Git'e, CI çıktısına veya sohbete konmaz. İnteraktif olmayan çalışmada güvenli giriş yoksa araç bağlantı kurmadan durur. Docker kipinde geçici parola dosyası yalnızca konteynerin bellekteki özel dizinindedir. Yerel kipte kimlik bilgisi yalnızca ilgili PostgreSQL istemci ortamına aktarılır. Süreçleri başka güvenilmeyen yerel kullanıcılarla paylaşmayın.

Varsayılan hedef `$HOME/basbar-private-backups` dizinidir. `--backup-dir` ile Git çalışma ağaçları dışında başka bir özel dizin seçilebilir. Dizin sahipliği ve 0700 izni doğrulanır. Çıktılar 0600 izinli `database.dump`, `SHA256SUMS` ve `BACKUP_SCOPE.txt` dosyalarıdır. Boş, hatalı veya tam okunamayan arşivler yayımlanmaz. Tamamlanan çift, benzersiz bir çalışma diziniyle atomik olarak görünür olur. Araç `pg_restore --list` ile içindekiler listesini okur, arşivin tamamını veritabanına bağlanmadan çözer ve SHA-256 manifestini denetler. Arşiv dosyalarını ve manifestleri özel saklayın.

## Kurtarma kapsamı

Arşiv, `pg_dump -Fc --no-owner --no-acl` ile alınan tek veritabanı mantıksal kopyasıdır. Arşivde erişilebilir şemalardaki hassas satırlar bulunabilir. Custom arşiv sahip adlarını içerebilir. Geri yükleme sırasında sahipliği atlamak için `pg_restore --no-owner` gerekir. PostgreSQL küme rolleri, erişim izinleri, proje ve Auth hizmet ayarları, bağlayıcı sırları ve Supabase Storage nesne içerikleri ayrı ele alınmalıdır. Auth tablolarının arşivde bulunması tek başına Auth hizmetinin yeni ortamda çalışacağını göstermez. Gerekirse Supabase'in önerdiği rol, şema ve veri dışa aktarımını ayrıca planlayın. [Supabase Backup and Restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) · [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)

## Codespaces dışına şifreli ikinci yedek

Gerçek arşiv okuma ve ağsız geri yükleme provası başarıyla tamamlandıktan sonra, özel yedek klasöründeki üç dosyayı (veritabanı arşivi, SHA256SUMS ve kapsam metni) **tek şifreli GPG dosyası** hâline getirmek için:

```bash
cd /workspaces/basbar-erp
bash scripts/encrypt_verified_backup.sh \
  --archive-dir "$HOME/basbar-private-backups/basbar-prod-20261215T100635Z.cGXQ9W"
```

Aracın istediği **yeni yedek şifresi**, Supabase/veritabanı şifresi değildir. En az 16 karakter olmalı, iki defa gizli girilmeli, uzun ve benzersiz tutulmalı; kurumsal parola yöneticisinde saklanmalıdır. Şifre kaybolursa şifreli yedek açılamaz.

Araç orijinal SHA256SUMS'i kontrol eder; açık metin `.tar` dosyası oluşturmaz. `tar` akışını AES-256 ile GPG'nin iterasyonlu SHA-512 S2K anahtar türetmesi kullanarak şifreler, ardından **diskte açmadan** şifre çözme ve SHA-256 eşleştirmesi yapar. Başarı mesajı `ENCRYPTED_BACKUP_VERIFIED`. Üretilen dosya aynı özel ana klasörde `basbar-prod-*.tar.gpg` biçimindedir ve `0600` izinlidir. Orijinal yedek değiştirilmez, kayıtlar GitHub/CI ile paylaşılmaz.

Şifreli dosyayı, VS Code Codespaces **Explorer** üzerinden kullanıcıya özel dizinde açıp **Download** ile kurumsal şifreli disk veya güvenli kasaya indirin. Bilgisayara indikten sonra indirilmiş dosyanın boyutunu/SHA256'sını karşılaştırın. Yedek arşivi **sohbete yüklemeyin**, GitHub'a commit etmeyin veya açık paylaşım bağlantısı üretmeyin. İkinci kopyanın bağımsız erişilebilirliği doğrulanmadan Codespaces'teki aslı silinmez.

Bu yöntem yalnız kaydedilmiş veritabanı arşivini korur; Supabase Storage içeriği, proje erişim anahtarları, platform yapılandırması ve cluster rolleri ayrı kurtarma kapsamındadır. Gerçek üretim parolaları uygulamaya veya rapora kopyalanmaz.

## Ağsız geri yükleme provası

Yedek aracının ürettiği özel dizini, yalnızca yetkili personelin erişebildiği bir Linux ortamında doğrulayın. Kaynağı doğrulanmış arşivleri kullanın. SHA-256 içeriğin manifest ile eşleştiğini gösterir. Manifestin ve arşivin kaynağı ayrıca doğrulanmalıdır.

```bash
scripts/rehearse_supabase_restore.sh --archive-dir /ozel/yedek/BASBAR-ARSIV-DIZINI
```

Araç güvenilir yerel Docker soketini kullanır. Arşivi ağsız, port açmayan ve host dizini bağlamayan PostgreSQL 17 konteynerine aktarır. Konteynerin kök dosya sistemi salt okunurdur. Veritabanı, Unix soketi ve geçici dosyalar `tmpfs` üzerinde tutulur. Arşiv ve manifest kullanıcıya ait, Git ağacı dışında ve özel izinli olmalıdır. SHA-256 prova öncesi ve sonrasında doğrulanır. Hostun swap, disk şifrelemesi ve Docker erişimi kurumun hassas veri kurallarına uygun olmalıdır. İşlem zorla kesilirse operatör `com.basbar.purpose=rental-restore-drill` etiketli ilgili konteynerin kaldırıldığını doğrulamalıdır.

`--scratch-mb` 256 ile 8192 MiB arasında ayarlanabilir ve varsayılan 1024 MiB'dir. İmaj prova öncesinde aynı yerel Docker ortamında hazırlanır. Varsayılan `postgres:17` sentetik doğrulama için kullanılır. Arşiv Supabase'e özgü uzantılar içeriyorsa `--image` ile yerelde hazır, uzantılarla uyumlu ve SHA-256 özeti sabitlenmiş resmî `supabase/postgres` veya `public.ecr.aws/supabase/postgres` imajını seçin. Üretim kataloğundaki `supabase_vault` 0.3.2 uzantısı düz PostgreSQL imajında yoktur. İmaj uyumsuzsa araç tam geri yüklemeyi durdurur.

Sentetik Supabase entegrasyonunda sabitlenen PostgreSQL 17.12 imajı `supabase/postgres@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92` ile çalıştırılır. GitHub Actions yalnızca sentetik kayıtlar ve boş Vault şeması içeren arşiv üretir. Gerçek yedekleri bu iş akışında kullanmayın. Prova, imajın PostgreSQL araçlarını kendi `PATH` ayarıyla bulur. Düz PostgreSQL provası UTF-8 ve `C` ile başlar. Supabase provası üretim kataloğunda doğrulanan UTF-8, ICU `en-US` ve `en_US.UTF-8` ayarlarıyla başlar. Araç bu ayarları hedefte arşiv aktarımından önce doğrular.

Başarılı prova, arşivin tek işlemde açıldığını, on tablonun mevcut ve RLS'nin açık olduğunu, kira kayıtları, artışlar ve mahsupların şirket, sözleşme ve para birimi bağlantılarını doğrular. Üretim rol üyelikleri, erişim izinleri, gerçek kullanıcı oturumuyla politika davranışı, Vault anahtarı ve yönetilen servislerin kurtarılabilirliği ayrıca doğrulanmalıdır. Üretim arşivini mevcut `basbar-erp-test` projesine yüklemeyin. Doğrulanmış üretim arşivi, bağımsız geri yükleme ve açık yayın onayı tamamlanana kadar kira fonksiyonlarının durumu `BLOCKED_ON_VERIFIED_RESTORE` kalır. İkinci kopya gerekiyorsa yetkili kurumsal depoda ayrı anahtarla şifreleyerek doğrulanmış manifestle saklayın.
