# Proje durumu

9 Aralık 2026. İnceleme tabanı `abidin/rent-reporting`, commit `450f48a`. Ana dalın inceleme anındaki commit'i `4510fdb`.

Kira raporları mevcut Supabase fonksiyonlarıyla çalışır. Bu değişiklikte aktif kiracı sayısı, 30/60/90 günlük sözleşme bitiş adetleri ve kiracı risk düzeyi gösterilir. Tarihler ve tahsilat oranı Türkçe biçimlenir.

Canlı Supabase üzerinde salt okunur katalog ve örnek veri kontrolleri yürütüldü. İzole geliştirme dalı listesi boş döndü. Yedek geri yükleme, şema tabanının yeniden kurulması ve yetkili tarayıcı testi bekliyor. Yaklaşan onaylı kira artışları şirket ve para birimi bazında listeleniyor. Nakit akışı tahmini, yatırım getirisi ve sonraki departmanlar geliştirme kapsamında açık.

Supabase bağlantısı bir proje ve boş migration geçmişi döndürdü. Tarayıcıda sentetik oturumla şirket ve para birimi geçişleri doğrulandı.

Yerel PostgreSQL üzerinde canlı katalogdaki kira okuma kurallarıyla yedi sentetik rol senaryosu geçti. Canlı Supabase Auth, tam şema geri yüklemesi ve bütün tabloların RLS kapsamı için doğrulama bekliyor.

Rapor ekranı mahsup sonrası kesinleşmiş brüt alacakları 30/60/90/365 günlük birikimli vade aralıklarında ve gecikmiş bakiye olarak gösterir. Tahakkuk edilmemiş sözleşme gelirleri ve KDV kırılımı projeksiyon çalışmasında bekliyor.
