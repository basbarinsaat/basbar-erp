-- BAŞBAR ERP: READ-ONLY schema readiness checklist.
-- Works in isolated and production Supabase. Never writes, migrates, or touches financial rows.
WITH requirements(module, kind, name) AS (
  VALUES
  ('Ortak güvenlik','table','companies'),
  ('Ortak güvenlik','table','company_memberships'),
  ('Kira ve gayrimenkul','table','properties'),
  ('Kira ve gayrimenkul','table','tenants'),
  ('Kira ve gayrimenkul','table','lease_contracts'),
  ('Kira ve gayrimenkul','table','rent_accruals'),
  ('Kira ve gayrimenkul','table','rent_collections'),
  ('Kira ve gayrimenkul','table','rent_collection_allocations'),
  ('Kira ve gayrimenkul','table','rent_increases'),
  ('Finans ve muhasebe','table','finance_accounts'),
  ('Finans ve muhasebe','table','finance_journal_entries'),
  ('Fatura ve cari','table','finance_invoices'),
  ('Fatura ve cari','table','finance_invoice_allocations'),
  ('Fatura ve cari','table','finance_counterparties'),
  ('Banka ve ekstre','table','finance_bank_statement_imports'),
  ('Banka ve ekstre','table','finance_bank_statement_rows'),
  ('Çek ve senet','table','project_cheque_match_reviews'),
  ('Çek ve senet','table','finance_received_instruments'),
  ('Çek ve senet','table','finance_received_instrument_events'),
  ('Proje ve maliyet','table','construction_projects'),
  ('Proje ve maliyet','table','project_cost_documents'),
  ('Proje ve maliyet','table','project_cost_payments'),
  ('Kira ve gayrimenkul','function','get_rent_report_summary'),
  ('Kira ve gayrimenkul','function','get_rent_open_receivables'),
  ('Kira ve gayrimenkul','function','get_rent_tenant_risk_report'),
  ('Analiz ve döviz','function','get_rent_reporting_history'),
  ('Analiz ve döviz','function','get_rent_cash_flow_projection'),
  ('Analiz ve döviz','function','get_property_investment_report'),
  ('Finans ve muhasebe','function','get_finance_journal'),
  ('Finans ve muhasebe','function','get_finance_trial_balance'),
  ('Finans ve muhasebe','function','get_finance_income_report'),
  ('Banka ve ekstre','function','get_finance_cash_accounts'),
  ('Banka ve ekstre','function','import_finance_bank_statement'),
  ('Çek ve senet','function','register_received_instrument'),
  ('Proje ve maliyet','function','create_construction_project'),
  ('Fatura ve cari','function','get_finance_invoice_overview'),
  ('Fatura ve cari','version-marker','get_finance_invoice_overview')
),
checks AS (
  SELECT module, kind, name,
    CASE
      WHEN kind='table' THEN to_regclass('public.'||name) IS NOT NULL
      WHEN kind='version-marker' THEN EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname=requirements.name
          AND position('source_row_limit' IN pg_get_functiondef(p.oid)) > 0
          AND position('LIMIT 20000' IN upper(pg_get_functiondef(p.oid))) > 0
      )
      ELSE EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname=requirements.name
      )
    END AS installed,
    CASE WHEN kind='table' THEN (
      SELECT c.relrowsecurity FROM pg_class c
      WHERE c.oid=to_regclass('public.'||name)
    ) ELSE NULL END AS rls_enabled
  FROM requirements
)
SELECT module,
       count(*)::integer AS checks_total,
       count(*) FILTER (WHERE installed AND (kind <> 'table' OR rls_enabled))::integer AS checks_passed,
       coalesce(jsonb_agg(kind || ':' || name ORDER BY kind,name)
                FILTER (WHERE NOT installed OR (kind='table' AND rls_enabled IS DISTINCT FROM true)),
                '[]'::jsonb) AS missing_or_insecure
FROM checks
GROUP BY module
ORDER BY module;
