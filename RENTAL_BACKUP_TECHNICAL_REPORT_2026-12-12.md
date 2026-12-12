# Kira ve gayrimenkul yedekleme doğrulaması

12 Aralık 2026. Başlangıç geliştirme dalı `abidin/historical-fx-foundation`, HEAD `58446cd7aad5c6ae99fb0283a038d93266252b89`. Devir dosyasındaki kod kabulü `98c288a7c2f38089e2f714710719e4a5fcdd0e9a` sonrasında devir belgesi eklenmişti.

## Bağlantı ve önceki hata

Devir kaydında eski Codespaces denemesi PostgreSQL parola doğrulaması aşamasında reddedilmiş. Yanlış parola, başka projeye ait parola ve eski çalıştırmada kullanıcı adı veya gizli girişin konteynere aktarılması ihtimalleri mevcut kanıtla ayırt edilemedi. Üç sıfır baytlık dosya geçerli arşiv değildir. Bash çıktı yönlendirmesi dışa aktarım başarısız olsa da boş dosya oluşturabilir.

Bu çalışma aynı Codespace'e bağlanamadı. GitHub Codespaces listeleme çağrısı 403 döndürdü. Codex Cloud'da yaklaşık 6,7 GiB boş alan ve çalışan yerel Docker 29.9.2 vardı. Resmî imajın `psql`, `pg_dump` ve `pg_restore` araçları 17.12 olarak doğrulandı. Normal kabukta terminal yoktu. PTY kullanılan kabukta stdin terminal olsa da `/dev/tty` açılamadı. Araç her iki terminal yolunu ve gizli tanıtıcı girişini destekler.

Üretim session pooler adı çözüldü. Cloud hostu ve Docker üzerinden TCP 5432 bağlantısı reddedildi. Bu sonuç kimlik doğrulamasından önce ortaya çıktı. Gerçek parola okunmadı veya denenmedi. Parolasız ön kontrol `BLOCKED_ON_SECURE_PASSWORD_INPUT` ile durdu. Üretim arşivi, bayt sayısı, SHA-256 veya bağlantı başarısı kaydedilmedi.

## Doğrulamalar

- Yedek araç testleri üretim dışı hedefi, yanlış istemci veya sunucu sürümünü, eksik ya da geçersiz gizli girişi, kimlik doğrulama hatasını, Git içi hedefi, boş veya bozuk arşivi ve eksik çıktının temizlenmesini denetledi.
- Docker taklidi, sabit kullanıcı adı ve hedef argümanlarını, uzak Docker ortam değişkenlerinin ayıklanmasını, parola kaydının stdin ile aktarılmasını ve parola değerinin çıktıda görünmemesini doğruladı.
- Ağsız, geçici `postgres:17` konteynerinde sentetik iki şirket ve TRY/USD kayıtlarıyla 2.917 baytlık gerçek arşiv üretildi. Arşiv listesi, tam çözümleme ve SHA-256 denetimi geçti. Ayrı boş veritabanına geri yüklemede iki tutar ve yabancı anahtar doğrulandı. Konteyner ve geçici arşiv kaldırıldı. Üretim yedeği ile prova yapılmadı.
- Uygulama kontrollerinde 236 otomatik test, tip kontrolü ve derleme geçti. Lint sıfır hata ve mevcut iki uyarı verdi. Yerel HTTP kontrolünde `/login` 200, oturumsuz `/` ve `/api/tcmb-rates` 307 döndü.

## Üç kira fonksiyonu ve yayın kapısı

Salt okunur katalog kontrolünde üretimde hedef fonksiyonların 0/3'ü, izole ortamda 3/3'ü bulundu. İzole fonksiyon gövdeleri aday ile eşleşiyor. Anonim çalıştırma kapalı ve oturum açmış rolün çalıştırma yetkileri mevcut. Bağımlı beş tablonun sütun yetkileri ve dokuz RLS politikası iki ortamda eşleşiyor.

`supabase/releases/rental_readonly_upgrade_candidate.sql` değiştirilmedi ve hiçbir ortamda çalıştırılmadı. SHA-256 değeri `b62d0e28c420af5251a90900d43a81304b9c001ccbe0a028f7c3e8750ea96031`. Canlı veya mevcut izole projeye migration, gerçek veri ya da yedek uygulanmadı.

Yayın kapısı `BLOCKED_ON_VERIFIED_RESTORE`. Bir sonraki adım, üretim pooler ağına erişebilen güvenilir operatör ortamında PostgreSQL 17 ön kontrolünü gizli girişle çalıştırmaktır. Üretim arşivi oluşturulup aynı araçla doğrulandıktan sonra ayrı boş hedefe geri yükleme provası gerekir. Üç fonksiyon ancak bu prova ve açık yayın onayından sonra ele alınabilir.
