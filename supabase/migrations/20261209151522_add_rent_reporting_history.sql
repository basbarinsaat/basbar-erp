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
