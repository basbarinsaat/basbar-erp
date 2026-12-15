# Aile Finans: Araç / Gayrimenkul Envanteri ve Sigorta Takibi
Tarih: 15 Aralık 2026

## Kapsam
- Araç kayıtları zorunlu, birbirine bağımlı marka → model → model yılı seçimi ile yapılır. Plaka alanı ayrıca zorunludur. Marka/model listesi uygulama içinde derlenmiş bir katalogdur; tüm tescilli modellerin resmî ve eksiksiz listesi değildir. Liste gerektiğinde genişletilir.
- Gayrimenkul kayıtlarında il → ilçe → mahalle listeleri TurkiyeAPI v2 açık veri API'sinden uygulamanın sunucusu aracılığıyla alınır. Mahalle listesi yüklenemezse eksik seçimle kayıt yapılmaz. Ada, parsel, daire için bağımsız bölüm ve 1+1…5+1 daire tipi zorunludur.
- Yeni araç/gayrimenkul kayıtları DB tetikleyicisi ve CHECK constraints ile yapısal olarak doğrulanır. Daha önce girilen eksik aile taşınmaz ve araç kayıtları **silinmez**; bunlar yeni biçimde güncellenebilir.
- Araçlar için zorunlu trafik sigortası ve kasko; gayrimenkuller için DASK poliçesi. Sigorta şirketi, poliçe no, başlangıç, bitiş tarihi, prim tutarı (isteğe bağlı) ve ayrı aile RLS yetkileriyle izlenir.
- Süresi dolmuş veya 30 gün içerisinde dolacak en son poliçeler ana aile özetinde ve varlık detayında uyarılır. Yenilenmiş bir poliçenin önceki bitişi kullanıcıyı yanlışlıkla uyarmasın diye son poliçe esas alınır. Hatırlatmalar ayrıca telefon takvimine .ics olarak aktarılabilir. SMS/e-posta otomatik gönderimi henüz yoktur.

## ERP Kira Yönetimi
- Aile taşınmazı, kullanıcı **hem ailede kayıt düzenleme** hem de ilgili şirketin **taşınmaz ve kira okuma** yetkisine sahipse ERP taşınmazıyla isteğe bağlı eşleştirilebilir.
- ERP'de mevcut aktif/taslak kira sözleşmesi varsa kayıtlı kiracı, sözleşme ve aylık kira bedeli otomatik, salt okunur gösterilir. Aile kaydına ikinci kira bedeli girişi yapılmaz.
- Eşleştirilen şirket taşınmazında mevcut aktif/taslak kira yoksa, kullanıcı şirketin **kira yönetimi yetkisine** sahipse, kiracıyı seçip aylık kira tutarını tek kez girerek **yalnız taslak** kira sözleşmesi oluşturabilir.
- Şirket kira sözleşmesinin aktif edilmesi, tahakkuku ve tahsilatı mevcut ERP Kira Yönetimi yetki ve prosedürlerine bırakılır; otomatik para hareketi yoktur.
- Aile ve BAŞBAR / BAŞBAR Yılmaz finansal kayıtları birbirine otomatik kopyalanmaz; sadece yetkili ve açıkça seçilmiş ERP taşınmaz/sözleşme referansı kullanılır.

## Teknik dosyalar
- `supabase/migrations/20261215224500_family_asset_details_insurance.sql`
- `supabase/migrations/20261215225500_family_lease_draft_bridge.sql`
- `supabase/migrations/20261215225600_family_asset_requirements_guard.sql`
- `basbar-app/src/components/FamilyAssetCatalog.tsx`, `FamilyGeographyFields.tsx`, `FamilyAssetPolicies.tsx`, `FamilyLeaseBridge.tsx`
- `basbar-app/src/app/api/family/geography/route.ts`
- `supabase/tests/family_asset_details_insurance.sql`
- `basbar-app/test/family-asset-catalog.test.mjs`, `family-policy-alerts.test.mjs`

## Yayın kontrolü
Canlı kullanıma alınmadan önce SQL migration sırası, testte güvenlik senaryoları,
GitHub Actions typecheck/lint/build ve Vercel dağıtımı doğrulanmalıdır.
Kullanıcı verisi üzerinde otomatik geri dönük değişiklik ve şirket finansına
yetkisiz yazma yapılmamalıdır.
