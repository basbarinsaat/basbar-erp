# Güvenlik ve yetkilendirme

Tarayıcı Supabase Auth üzerinden e-posta ve parola ile oturum açar. Next.js proxy'si oturum çerezlerinden kullanıcıyı doğrular. Veri erişimi Supabase politikaları, tablo yetkileri ve fonksiyon kontrollerine bağlıdır.

Kira raporlarındaki dört fonksiyon şirket kimliğiyle çalışır, sabit search_path kullanır ve `can_read_rent_reports` kontrolüne bağlıdır. Açık alacak ve kiracı risk birleştirmeleri şirket kimliğini de eşleştirir. Üyelik temelli uçtan uca izolasyon testi bekliyor.

Supabase denetçileri anonim çalıştırma yetkili bir olay tetikleyici fonksiyonu ve authenticated çalıştırma yetkili 49 SECURITY DEFINER fonksiyonu bildirdi. Uyarılar tek başına yetkisiz erişim kanıtı değildir. Fonksiyon gövdeleri, sahipleri ve çağrı bağımlılıkları incelenerek gerekli yetki değişiklikleri izole ortamda denenmelidir. Performans denetiminde 9 indekssiz yabancı anahtar ve 17 kullanılmayan indeks bildirildi. Sağlık denetçisi bulgu bildirmedi.

GitHub deposu herkese açıktır. Kaynak kodu ve Git geçmişi görülebilir. Canlı veri, kimlik bilgisi ve şema dışa aktarımları ancak hassas içerik kontrolünden sonra sürüm yönetimine alınabilir. Depo görünürlüğü korunmuştur.

- [Anonim SECURITY DEFINER uyarısı](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [Authenticated SECURITY DEFINER uyarısı](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)

İzole ortamda `rls_auto_enable()` fonksiyonu için uygulama rolleri ve PUBLIC çalıştırma izni kaldırıldı. Anonim denetçi bulgusu test ortamında kayboldu. Yerel PostgreSQL'de `ensure_rls` tetikleyicisi aynı izin değişikliğinden sonra yeni tabloda RLS'yi etkinleştirdi. Canlıya geçmeden önce mevcut canlı migration geçmişi ve yönetilen tetikleyici durumu ayrıca doğrulanmalıdır.

## Cari dönem ekstresi yetkisi

`public` şemasındaki `get_finance_counterparty_statement` çağıran rolün yetkileriyle çalışır. Şirket kapsamlı salt okunur veri erişimi `finance_reporting_internal` şemasında tutulur. Bu şema Data API'ye açılmaz. İç okuyucu oturum kimliğini ve etkin şirket ile finans veya Cari Hesaplar üyeliğini doğrular. Anonim çalıştırma kapalıdır. Mevcut mali fiş tablosunun RLS politikası korunur.

## Departman işleri

Etkin şirket üyeliği zorunludur. Şirket sahibi ve yöneticisi şirketin dört iş defterine erişebilir. Departman üyeleri yalnız kendi departmanlarını okur. Departman müdürleri kendi departmanlarına kayıt ekleyebilir ve durum değiştirebilir. Tarayıcı rolleri tabloda doğrudan yazamaz. Yazma RPC'leri `operations_internal` şemasındaki şirket ve departman kapsamlı fonksiyonlara gider. Bu şema Data API'ye açılmaz. Kayıt ve durum değişikliği `audit_logs` içinde izlenir. ABİDİN aynı RLS okuma sınırlarını kullanır.
