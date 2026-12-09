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
