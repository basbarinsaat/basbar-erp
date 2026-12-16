# BAŞBAR DİJİTAL YAZILIM · V5 işletim notları

## İlk kullanım

Yetkili şirketi seçin. Hesap kodlarını mali müşavirin onayladığı plana göre Genel Muhasebe ekranında açın. Para birimleri ayrı raporlanır. Genel gider / merkez seçimi proje dışı kayıtları ayırır. Aynı faturayı tekrar proje maliyet ekranına eklemeyin.

Bağlı fatura ekranı tek gelir veya gider hesabına giden kayıtlar içindir. KDV ayrıştırma, stok fişi, iade ve çoklu proje dağıtımı desteklenene kadar bu tür belgeleri işlemeyin. Kaynak belge ile tahsilat veya ödemeye aynı cari, şirket, para birimi ve proje uygulanır. Çek ve senet taahhüt olarak görünür. Fiilî ödemeyi yalnız gerçekleştiğinde ve doğru dekontla kaydedin. Kapama tam tutardadır. Ters fişli kapanışları yeniden girmeden önce muhasebe incelemesi gerekir.

Kişisel daveti yalnız doğrulanmış, kişiye ait ayrı e-posta hesabına açın. Davet yedi gün geçerlidir. Kişisel kayıt için kişiye özel hesap veya kart gerekir. Eski hane editörü ve izleyicisi tüm haneyi görebilir. Kişisel kullanıcıya bu rolleri vermeyin. Dönem incelemesinde kart borcunun banka çıkışını kart borcu ödemesi olarak işaretleyin. Harcama toplamı tekrar artmaz.

## Bağlantılar

Vercel sunucu değişkenlerinde her şirketin kendi BASBAR_ veya BASBAR_YILMAZ_ ön eki vardır. Paraşüt okuma için PARASUT_COMPANY_ID ve PARASUT_ACCESS_TOKEN gerekir. Bir şirket kodunu diğeri için kullanmayın. Yönetici önce yalnızca ilgili şirketin test ortamında resmî belge numarasını ve tutarı doğrular. Sayfalı önizleme kayıt oluşturmaz. OAuth yenileme ve otomatik eşitleme kapalıdır.

BANK_API_URL ve BANK_TOKEN, TKGM_API_URL ve TKGM_TOKEN, N8N_WEBHOOK_URL ve N8N_TOKEN, EMAIL_PROVIDER ve EMAIL_TOKEN, ABIDIN_MODEL ve ABIDIN_API_KEY yalnızca ayar denetimi için ayrılmıştır. Bunları doldurmak servisi etkinleştirmez. Anahtarları git, tarayıcı, destek mesajları ve günlüklerden uzak tutun.

## Yedekleme ve geri dönüş

Üretime eklenen SQL dosyalarını ikinci kez çalıştırmayın. Sürüm geri dönüşünde önceki Vercel dağıtımını seçin. Yeni tablolara veya kullanıcı kayıtlarına dokunmayın. Uygulama geri dönüşü yeni kişisel davetleri kendiliğinden iptal etmez. Gerekliyse hane sahibi üye kartından erişimi kaldırır.

Önerilen plan günlük şifreli veritabanı yedeği, ayrı dosya yedeği ve aylık izole geri yükleme denemesidir. Canlı yedekleme takvimi ve saklama süresi sağlayıcı panelinden teyit edilmelidir. Vault anahtarına erişim ve geri yükleme prosedürünü ayrı doğrulayın. Gizli değeri istemciye veya test ortamına kopyalamayın. Geri yükleme denemesinde hane ve şirket ayrımını, fiş sayılarını, dönem toplamlarını ve belge özetlerini karşılaştırın. Deneme verilerini üretime taşımayın.

## Test

supabase/tests altındaki senaryolar sadece izole test veritabanında yürütülür. Yetkili ve yetkisiz roller, aynı faturanın ikinci kez reddi, açık çekin geçmiş tarihte görünmesi, eşleştirilmiş kart harcaması ve dönem bordrosu kapsam içindedir. Testte canlı kimlik veya finans bilgisi kullanılmaz.
