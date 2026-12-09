# Veritabanı mimarisi

Supabase PostgreSQL 17 kullanır. 9 Aralık 2026 katalog incelemesinde public şemasında RLS etkin 12 tablo, 19 politika ve 63 indeks bulundu.

- Şirket ve organizasyon: `companies`, `departments`, `company_memberships`, `department_memberships`.
- Gayrimenkul: `properties`, `tenants`, `lease_contracts`, `rent_increases`.
- Kira hareketleri: `rent_accruals`, `rent_collections`, `rent_collection_allocations`.
- Denetim: `audit_logs`.

Rapor ekranı `get_rent_report_summary`, `get_rent_receivable_aging`, `get_rent_open_receivables` ve `get_rent_tenant_risk_report` fonksiyonlarına şirket kimliği gönderir. Bakiye fonksiyonları ve görünümleri muhasebeleşmiş tahakkuk ve mahsup durumunu sağlar. Özet ölçüleri para birimine göre ayrılır. Özet rapor tarihi Europe/Istanbul üzerinden belirlenir.

Şema tabanı, erişilebilir bir şema dışa aktarımı ve boş bir PostgreSQL/Supabase ortamında geri yükleme doğrulaması gerektiriyor. Bu incelemede canlı şema ve migration geçmişi değiştirilmedi.
