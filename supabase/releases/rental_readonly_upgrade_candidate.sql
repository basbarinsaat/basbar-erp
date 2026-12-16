-- BAŞBAR ERP | RENTAL-ONLY PRODUCTION RELEASE CANDIDATE
-- DO NOT RUN AUTOMATICALLY. Requires verified backup/restore, written release
-- approval and reconciliation of the *different* test/production migration
-- histories. Does NOT modify customer, rent, bank or finance records.
-- These are read-only SECURITY INVOKER functions. This bundle is intentionally
-- outside supabase/migrations to prevent accidental supabase db push/replay.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
  required_name text;
BEGIN
  FOREACH required_name IN ARRAY ARRAY[
    'properties', 'lease_contracts', 'rent_accruals',
    'rent_collections', 'rent_increases'
  ] LOOP
    IF to_regclass('public.' || required_name) IS NULL THEN
      RAISE EXCEPTION 'Missing core rental table: %', required_name;
    END IF;
  END LOOP;

  FOREACH required_name IN ARRAY ARRAY[
    'can_read_properties', 'can_read_leases',
    'can_read_rent_reports', 'can_read_rent_increases'
  ] LOOP
    IF to_regprocedure('public.' || required_name || '(uuid)') IS NULL THEN
      RAISE EXCEPTION 'Missing tenant-aware permission function: %', required_name;
    END IF;
  END LOOP;

  FOREACH required_name IN ARRAY ARRAY[
    'get_rent_cash_flow_projection',
    'get_property_investment_report',
    'get_rent_reporting_history'
  ] LOOP
    IF to_regprocedure('public.' || required_name || '(uuid,text)') IS NOT NULL THEN
      RAISE EXCEPTION 'Function already installed: %. Stop, compare and reconcile; never overwrite.', required_name;
    END IF;
  END LOOP;
END
$preflight$;

-- Original audited isolated-test migration: supabase/migrations/20261209150516_add_rent_cash_flow_projection.sql
CREATE FUNCTION public.get_rent_cash_flow_projection(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    report_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
    IF public.can_read_rent_reports(p_company_id) IS DISTINCT FROM true
       OR public.can_read_rent_increases(p_company_id) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Kira projeksiyonu görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY', 'USD', 'EUR') THEN
        RAISE EXCEPTION 'Geçersiz para birimi.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH leases AS (
            SELECT l.id, l.start_date, l.end_date, l.payment_day, l.monthly_rent,
                   l.vat_type, l.vat_rate, l.next_increase_date,
                   CASE l.payment_frequency WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3
                       WHEN 'semiannual' THEN 6 WHEN 'annual' THEN 12 END AS months,
                   date_trunc('month', l.start_date::timestamp)::date AS start_month
            FROM public.lease_contracts l
            WHERE l.company_id = p_company_id AND l.currency = p_currency
              AND l.status = 'active'
              AND l.start_date <= report_day + 365
              AND (l.end_date IS NULL OR l.end_date >= report_day)
        ), anchored AS (
            SELECT *, CASE WHEN start_month < start_date
                           THEN (start_month + interval '1 month')::date
                           ELSE start_month END AS anchor
            FROM leases
        ), periods AS (
            SELECT l.*, cycle.start_date::date AS period_start,
                   (cycle.start_date + make_interval(months => l.months))::date - 1 AS period_end,
                   cycle.start_date::date + least(l.payment_day,
                       extract(day FROM cycle.start_date + interval '1 month - 1 day')::integer) - 1 AS due_date
            FROM anchored l
            CROSS JOIN LATERAL generate_series(
                greatest(l.anchor, (date_trunc('month', report_day::timestamp)::date -
                    make_interval(months => mod(
                        (extract(year FROM report_day)::integer - extract(year FROM l.anchor)::integer) * 12
                        + extract(month FROM report_day)::integer - extract(month FROM l.anchor)::integer,
                        l.months)))::date),
                report_day + 365,
                make_interval(months => l.months)
            ) AS cycle(start_date)
            WHERE l.payment_day IS NOT NULL AND l.months IS NOT NULL
        ), classified AS (
            SELECT p.*, adjustment.new_rent, adjustment.effective_date,
                   CASE
                       WHEN EXISTS (SELECT 1 FROM public.rent_accruals a
                           WHERE a.company_id = p_company_id AND a.lease_id = p.id
                             AND a.status = 'posted'
                             AND a.period_start <= p.period_start AND a.period_end >= p.period_end)
                           THEN 'posted'
                       WHEN EXISTS (SELECT 1 FROM public.rent_accruals a
                           WHERE a.company_id = p_company_id AND a.lease_id = p.id
                             AND a.status IN ('draft','posted')
                             AND a.period_start <= p.period_end AND a.period_end >= p.period_start)
                           THEN 'overlap'
                       WHEN p.end_date IS NOT NULL AND p.period_end > p.end_date THEN 'partial'
                       WHEN p.vat_type NOT IN ('included','excluded','exempt')
                            OR (p.vat_type <> 'exempt' AND p.vat_rate IS NULL) THEN 'vat'
                       WHEN EXISTS (SELECT 1 FROM public.rent_increases i
                           WHERE i.company_id = p_company_id AND i.lease_id = p.id
                             AND i.currency = p_currency AND i.status = 'approved'
                             AND i.effective_date > p.period_start AND i.effective_date <= p.period_end)
                           THEN 'increase'
                       WHEN p.next_increase_date <= p.period_end
                            AND (adjustment.effective_date IS NULL OR adjustment.effective_date < p.next_increase_date)
                           THEN 'increase'
                       ELSE 'estimated'
                   END AS basis
            FROM periods p
            LEFT JOIN LATERAL (
                SELECT i.new_rent, i.effective_date
                FROM public.rent_increases i
                WHERE i.company_id = p_company_id AND i.lease_id = p.id
                  AND i.currency = p_currency AND i.status = 'approved'
                  AND i.effective_date <= p.period_start
                ORDER BY i.effective_date DESC
                LIMIT 1
            ) adjustment ON true
            WHERE p.due_date BETWEEN report_day AND report_day + 365
              AND (p.end_date IS NULL OR p.period_start <= p.end_date)
        ), amounts AS (
            SELECT *, coalesce(new_rent, monthly_rent) * months AS amount
            FROM classified WHERE basis = 'estimated'
        ), estimates AS (
            SELECT due_date,
                   CASE WHEN vat_type = 'included' THEN round(amount / (1 + vat_rate / 100), 2)
                        ELSE amount END AS net,
                   CASE WHEN vat_type = 'excluded' THEN amount + round(amount * vat_rate / 100, 2)
                        ELSE amount END AS gross
            FROM amounts
        )
        SELECT jsonb_build_object(
            'report_date', report_day,
            'currency', p_currency,
            'incomplete_leases', (SELECT count(*) FROM anchored
                                  WHERE payment_day IS NULL OR months IS NULL OR anchor > start_date),
            'horizons', (
                SELECT jsonb_agg(jsonb_build_object(
                    'days', horizon.days,
                    'net', coalesce((SELECT sum(e.net) FROM estimates e
                                     WHERE e.due_date <= report_day + horizon.days), 0)::text,
                    'vat', coalesce((SELECT sum(e.gross - e.net) FROM estimates e
                                     WHERE e.due_date <= report_day + horizon.days), 0)::text,
                    'gross', coalesce((SELECT sum(e.gross) FROM estimates e
                                       WHERE e.due_date <= report_day + horizon.days), 0)::text,
                    'uncertain_periods', (SELECT count(*) FROM classified c
                        WHERE c.basis NOT IN ('posted','estimated') AND c.due_date <= report_day + horizon.days)
                ) ORDER BY horizon.days)
                FROM (VALUES (30), (60), (90), (365)) horizon(days)
            )
        )
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_rent_cash_flow_projection(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rent_cash_flow_projection(uuid, text) TO authenticated;

-- Original audited isolated-test migration: supabase/migrations/20261209151023_add_property_investment_report.sql
CREATE FUNCTION public.get_property_investment_report(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    report_day date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
    IF public.can_read_properties(p_company_id) IS DISTINCT FROM true
       OR public.can_read_leases(p_company_id) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Taşınmaz yatırım raporunu görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Geçersiz para birimi.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH portfolio AS (
            SELECT p.id, p.property_code, p.name, p.status, p.currency,
                   p.acquisition_cost, p.book_value, p.market_value, p.valuation_date,
                   p.expected_monthly_rent,
                   sum(p.market_value) OVER () AS portfolio_value,
                   count(*) FILTER (WHERE p.market_value IS NULL) OVER () AS missing_valuations
            FROM public.properties p
            WHERE p.company_id = p_company_id AND p.currency = p_currency
              AND p.is_active AND p.status <> 'sold'
        ), investments AS (
            SELECT p.*, rents.lease_count, CASE WHEN rents.lease_count > 0
                                  AND rents.lease_count = rents.rent_count
                             THEN round(rents.monthly_net * 12, 2) END AS annual_rent
            FROM portfolio p
            CROSS JOIN LATERAL (
                SELECT count(*) AS lease_count, count(monthly_net) AS rent_count,
                       sum(monthly_net) AS monthly_net
                FROM (
                    SELECT CASE
                        WHEN l.currency <> p.currency THEN NULL
                        WHEN l.vat_type IN ('exempt','excluded') THEN l.monthly_rent
                        WHEN l.vat_type = 'included' AND l.vat_rate IS NOT NULL
                            THEN l.monthly_rent / (1 + l.vat_rate / 100)
                    END AS monthly_net
                    FROM public.lease_contracts l
                    WHERE l.company_id = p_company_id AND l.property_id = p.id
                      AND l.status = 'active' AND l.start_date <= report_day
                      AND (l.end_date IS NULL OR l.end_date >= report_day)
                ) amount
            ) rents
        )
        SELECT coalesce(jsonb_agg(jsonb_build_object(
            'id', i.id, 'code', i.property_code, 'name', i.name,
            'acquisition_cost', i.acquisition_cost::text,
            'book_value', i.book_value::text,
            'market_value', i.market_value::text,
            'valuation_date', i.valuation_date,
            'annual_rent', i.annual_rent::text,
            'gross_yield', round(100 * i.annual_rent / nullif(i.market_value, 0), 2)::text,
            'gross_payback_years', round(i.acquisition_cost / nullif(i.annual_rent, 0), 2)::text,
            'appreciation', (i.market_value - i.acquisition_cost)::text,
            'monthly_vacancy_cost', CASE WHEN i.status = 'vacant' AND i.lease_count = 0
                                         THEN i.expected_monthly_rent::text END,
            'portfolio_share', CASE WHEN i.missing_valuations = 0
                               THEN round(100 * i.market_value / nullif(i.portfolio_value, 0), 2)::text END
        ) ORDER BY i.property_code, i.id), '[]'::jsonb)
        FROM investments i
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_property_investment_report(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_property_investment_report(uuid, text) TO authenticated;

-- Original audited isolated-test migration: supabase/migrations/20261209151522_add_rent_reporting_history.sql
CREATE FUNCTION public.get_rent_reporting_history(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    current_month date := date_trunc('month', now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
    IF public.can_read_rent_reports(p_company_id) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Kira geçmişini görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Geçersiz para birimi.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH months AS (
            SELECT period::date AS month
            FROM generate_series(current_month - interval '24 months',
                                 current_month - interval '1 month', interval '1 month') AS period
        ), accruals AS (
            SELECT date_trunc('month', a.accrual_date::timestamp)::date AS month,
                   sum(a.gross_amount) AS gross
            FROM public.rent_accruals a
            WHERE a.company_id = p_company_id AND a.currency = p_currency
              AND a.status = 'posted'
              AND a.accrual_date >= current_month - interval '24 months'
              AND a.accrual_date < current_month
            GROUP BY 1
        ), collections AS (
            SELECT date_trunc('month', c.collection_date::timestamp)::date AS month,
                   sum(c.amount) AS cash
            FROM public.rent_collections c
            WHERE c.company_id = p_company_id AND c.currency = p_currency
              AND c.status = 'posted'
              AND c.collection_date >= current_month - interval '24 months'
              AND c.collection_date < current_month
            GROUP BY 1
        ), points AS (
            SELECT m.month, coalesce(a.gross, 0) AS gross, coalesce(c.cash, 0) AS cash
            FROM months m
            LEFT JOIN accruals a USING (month)
            LEFT JOIN collections c USING (month)
        ), comparisons AS (
            SELECT month, gross, cash,
                   lag(gross, 12) OVER (ORDER BY month) AS last_year_gross,
                   lag(cash, 12) OVER (ORDER BY month) AS last_year_cash
            FROM points
        )
        SELECT jsonb_build_object(
            'months', (SELECT jsonb_agg(jsonb_build_object(
                'month', month, 'gross', gross::text, 'cash', cash::text,
                'last_year_gross', last_year_gross::text, 'last_year_cash', last_year_cash::text
            ) ORDER BY month DESC)
            FROM comparisons WHERE month >= current_month - interval '12 months'),
            'totals', (SELECT jsonb_build_object(
                'gross', sum(gross) FILTER (WHERE month >= current_month - interval '12 months')::text,
                'cash', sum(cash) FILTER (WHERE month >= current_month - interval '12 months')::text,
                'last_year_gross', sum(gross) FILTER (WHERE month < current_month - interval '12 months')::text,
                'last_year_cash', sum(cash) FILTER (WHERE month < current_month - interval '12 months')::text
            ) FROM points)
        )
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_rent_reporting_history(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_rent_reporting_history(uuid, text) TO authenticated;

DO $postflight$
DECLARE
  function_name text;
  fn regprocedure;
BEGIN
  FOREACH function_name IN ARRAY ARRAY[
    'get_rent_cash_flow_projection',
    'get_property_investment_report',
    'get_rent_reporting_history'
  ] LOOP
    fn := to_regprocedure('public.' || function_name || '(uuid,text)');
    IF fn IS NULL OR has_function_privilege('anon', fn, 'EXECUTE') OR
       NOT has_function_privilege('authenticated', fn, 'EXECUTE') OR
       EXISTS (SELECT 1 FROM pg_proc WHERE oid = fn::oid AND prosecdef) THEN
      RAISE EXCEPTION 'Rental reporting RPC security gate failed: %', function_name;
    END IF;
  END LOOP;
END
$postflight$;
COMMIT;
