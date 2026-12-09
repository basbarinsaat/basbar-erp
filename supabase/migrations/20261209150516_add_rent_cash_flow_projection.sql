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
