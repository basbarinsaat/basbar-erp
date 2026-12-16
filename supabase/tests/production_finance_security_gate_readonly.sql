-- BAŞBAR ERP: READ-ONLY financial release security gate.
-- This SELECT-only script inspects schema metadata, not customer/finance rows.
-- It must run on isolated test and production BEFORE any proposed deployment.
WITH sensitive_tables(name) AS (
  VALUES ('rent_collection_allocations'),('finance_journal_entries'),
  ('finance_invoices'),('finance_invoice_allocations'),
  ('finance_bank_statement_imports'),('finance_bank_statement_rows'),
  ('finance_received_instruments'),('finance_received_instrument_events'),
  ('project_cost_documents'),('project_cost_payments'),
  ('project_cheque_match_reviews')
), critical_rpcs(name) AS (
  VALUES ('post_finance_journal_entry'),('reverse_finance_journal_entry'),
  ('register_finance_invoice'),('allocate_finance_invoice_payment'),
  ('create_rent_collection'),('allocate_rent_collection'),
  ('import_finance_bank_statement'),('create_construction_project'),
  ('post_project_cost_document'),('post_project_cost_payment'),
  ('clear_project_cost_cheque'),('propose_project_cheque_bank_match'),
  ('review_project_cheque_bank_match'),
  ('register_received_instrument'),('note_received_instrument'),
  ('get_rent_reporting_history'),('get_rent_cash_flow_projection'),
  ('get_property_investment_report')
), checks AS (
  SELECT 'table'::text AS kind, t.name,
    CASE
      WHEN c.oid IS NULL THEN 'NOT_INSTALLED'
      WHEN c.relrowsecurity IS DISTINCT FROM true THEN 'FAIL_RLS_DISABLED'
      WHEN has_table_privilege('anon',c.oid,'INSERT') OR
           has_table_privilege('anon',c.oid,'UPDATE') OR
           has_table_privilege('anon',c.oid,'DELETE') THEN 'FAIL_ANON_WRITE'
      WHEN has_table_privilege('authenticated',c.oid,'INSERT') OR
           has_table_privilege('authenticated',c.oid,'UPDATE') OR
           has_table_privilege('authenticated',c.oid,'DELETE') THEN 'FAIL_DIRECT_WRITE'
      ELSE 'PASS'
    END AS status
  FROM sensitive_tables t
  LEFT JOIN pg_class c ON c.oid=to_regclass('public.'||t.name)
  UNION ALL
  SELECT 'rpc'::text, r.name,
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        WHERE p.pronamespace='public'::regnamespace AND p.proname=r.name
      ) THEN 'NOT_INSTALLED'
      WHEN EXISTS (
        SELECT 1 FROM pg_proc p
        WHERE p.pronamespace='public'::regnamespace AND p.proname=r.name
          AND has_function_privilege('anon',p.oid,'EXECUTE')
      ) THEN 'FAIL_ANON_EXECUTE'
      ELSE 'PASS'
    END
  FROM critical_rpcs r
  UNION ALL
  SELECT 'admin_trigger'::text, 'rls_auto_enable',
    CASE
      WHEN NOT EXISTS (
        SELECT 1 FROM pg_proc p
        WHERE p.pronamespace='public'::regnamespace AND p.proname='rls_auto_enable'
      ) THEN 'NOT_INSTALLED'
      WHEN EXISTS (
        SELECT 1 FROM pg_proc p
        WHERE p.pronamespace='public'::regnamespace AND p.proname='rls_auto_enable'
          AND (has_function_privilege('anon',p.oid,'EXECUTE') OR
               has_function_privilege('authenticated',p.oid,'EXECUTE'))
      ) THEN 'FAIL_TRIGGER_EXPOSED'
      ELSE 'PASS'
    END
)
SELECT kind, name, status
FROM checks
ORDER BY CASE WHEN status LIKE 'FAIL%' THEN 0
              WHEN status='NOT_INSTALLED' THEN 1 ELSE 2 END,
         kind, name;
