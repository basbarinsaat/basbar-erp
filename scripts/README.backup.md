# BAŞBAR ERP üretim yedeği

Bu araç yalnızca BAŞBAR üretim projesinin Supabase **session pooler** bağlantısına izin verir. Bu bağlantı `aws-1-eu-west-1.pooler.supabase.com:5432`, kullanıcı `postgres.hpsyrxealsizqrxyjuoc`, veritabanı `postgres` olarak sabittir. `PGHOST`, `PGPORT`, `PGUSER` veya `PGDATABASE` verilirse tam olarak bu değerlere uymalıdır. Test projesi ve 6543 transaction pooler reddedilir.

Üretim şifresini yalnızca PostgreSQL bağlantısı olan, güvenilir bir operatör ortamında sağlayın. Araç sırasıyla araç sürümlerini ve salt okunur kimlik sorgusunu denetler. Tam bağlantı doğrulamasından sonra yedek üretir.

| Çalışma kipi | Davranış |
| --- | --- |
| `scripts/backup_supabase_prod.sh --check-tools` | Yerel veya Docker PostgreSQL 17 istemcilerini kontrol eder, veritabanına bağlanmaz. |
| `scripts/backup_supabase_prod.sh --preflight` | Şifreli bağlantıyla tek bir salt okunur sorgu çalıştırır, arşiv yazmaz. |
| `scripts/backup_supabase_prod.sh` | Kimlik doğrulamasından sonra özel dizine arşiv ve doğrulama dosyaları yazar. |

`--backend auto` ilk olarak yerel PostgreSQL 17 istemcilerini dener. Gerekirse güvenilir yerel Unix Docker soketi üzerinden resmî `postgres:17` imajını kullanır. Rootless yerel Docker için `BASBAR_BACKUP_DOCKER_SOCKET` ile Unix soket yolu verilebilir. Uzak Docker bağlamı bu iş için kullanılmaz. Her iki bağlantı yolunda TLS sertifikası ve sunucu adı doğrulanır.

Parola sessiz terminal girişinden, `--password-fd N` ile güvenli bir tanıtıcıdan veya secret manager tarafından enjekte edilen `BASBAR_BACKUP_PASSWORD` değişkeninden okunur. Tanıtıcı, satır sonuyla biten tek bir parola satırı taşımalıdır. Parola komut argümanına, bağlantı URL'sine, Git'e, CI çıktısına veya sohbete konmaz. İnteraktif olmayan çalışmada güvenli giriş yoksa araç bağlantı kurmadan durur. Docker kipinde geçici parola dosyası yalnızca konteynerin bellekteki özel dizinindedir. Yerel kipte kimlik bilgisi yalnızca ilgili PostgreSQL istemci ortamına aktarılır. Süreçleri başka güvenilmeyen yerel kullanıcılarla paylaşmayın.

Varsayılan hedef `$HOME/basbar-private-backups` dizinidir. `--backup-dir` ile Git çalışma ağaçları dışında başka bir özel dizin seçilebilir. Dizin sahipliği ve 0700 izni doğrulanır. Çıktılar 0600 izinli `database.dump`, `SHA256SUMS` ve `BACKUP_SCOPE.txt` dosyalarıdır. Boş, hatalı veya tam okunamayan arşivler yayımlanmaz. Tamamlanan çift, benzersiz bir çalışma diziniyle atomik olarak görünür olur. Araç `pg_restore --list` ile içindekiler listesini okur, arşivin tamamını veritabanına bağlanmadan çözer ve SHA-256 manifestini denetler. Arşiv dosyalarını ve manifestleri özel saklayın.

## Kurtarma kapsamı

Arşiv, `pg_dump -Fc --no-owner --no-acl` ile alınan tek veritabanı mantıksal kopyasıdır. Arşivde erişilebilir şemalardaki hassas satırlar bulunabilir. Custom arşiv sahip adlarını içerebilir. Geri yükleme sırasında sahipliği atlamak için `pg_restore --no-owner` gerekir. PostgreSQL küme rolleri, erişim izinleri, proje ve Auth hizmet ayarları, bağlayıcı sırları ve Supabase Storage nesne içerikleri ayrı ele alınmalıdır. Auth tablolarının arşivde bulunması tek başına Auth hizmetinin yeni ortamda çalışacağını göstermez. Gerekirse Supabase'in önerdiği rol, şema ve veri dışa aktarımını ayrıca planlayın. [Supabase Backup and Restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) · [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)

Arşivin okunması geri yükleme testi sayılmaz. Üretim arşivini mevcut `basbar-erp-test` projesine yüklemeyin. Geri yükleme provası için ayrı erişim kontrollü, boş ve uygun bir ortam gerekir. Provada roller, uzantılar, şema, veri ve şirket sınırları doğrulanmalı. Kira fonksiyonları için doğrulanmış arşiv, bağımsız geri yükleme ve açık yayın onayı tamamlanana kadar durum `BLOCKED_ON_VERIFIED_RESTORE` kalır. İkinci kopya gerekiyorsa yalnız yetkili kurumsal depoda, ayrı anahtarla şifrelenmiş olarak ve doğrulanan SHA-256 manifestiyle saklayın.
