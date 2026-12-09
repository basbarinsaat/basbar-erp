# Test raporu

9 Aralık 2026, Node.js 24.22.3.

| Kontrol | Sonuç |
| --- | --- |
| npm ci | Başarılı. ESLint eklentilerinden eş bağımlılık uyarıları geldi. |
| npm run typecheck | Başarılı. İlk çıplak tsc çalıştırmasında LayoutProps eksikti. Yeni komut önce Next.js rota tiplerini üretir. |
| npm run lint | Başarılı. Giriş ekranındaki tam sayfa yönlendirmesi bir uyarı veriyor. |
| npm run build | Yerel örnek Supabase yapılandırmasıyla başarılı. İlk ortam değişkensiz deneme ön oluşturmada durdu. |
| Üretim sunucusu HTTP kontrolü | Giriş sayfası 200. Oturumsuz ana sayfa 307 ile giriş sayfasına yönlendi. |
| Salt okunur Supabase örnek veri kontrolü | BAŞBAR'da 1 taşınmaz, 1 kiracı, 1 aktif sözleşme, 100.000 TL aylık kira, 100.000 TL net tahakkuk, 20.000 TL KDV, 120.000 TL brüt, 80.000 TL tahsilat ve mahsup, 40.000 TL açık bakiye ve %66,67 mahsup oranı doğrulandı. 1 Ocak 2027 tarihli onaylı 135.000 TL yeni kira ve 35.000 TL fark doğrulandı. BAŞBAR YILMAZ'da karşılık gelen kayıtlar bulunmadı. |

Yetkili tarayıcı oturumu, rol bazlı şirket izolasyonu ve yedekten geri yükleme doğrulanmayı bekliyor. Veritabanı kontrolleri canlı veride değişiklik yapmadan gerçekleştirildi.

## Onaylı artış takvimi

- Üretim derlemesi, tip kontrolü ve lint tekrar başarılı. Mevcut giriş yönlendirmesi uyarısı görüldü.
- Yerel Chromium testi sentetik Supabase uç noktalarıyla geçti. Giriş, rapor sekmesi, onay durumu ve tarih filtresi, TRY/USD geçişi ve farklı şirkete geçişte yetki mesajı doğrulandı. Önceki şirketin satırı görünmedi. Takvim yetkisi reddedildiğinde tablo sorgusu gönderilmedi.
- Bu tarayıcı testi canlı Supabase RLS ilkelerinin yürütülmesini kapsamaz. Bağlantı yalnızca mevcut projeyi listeledi ve canlı migration geçmişi boş döndü.
