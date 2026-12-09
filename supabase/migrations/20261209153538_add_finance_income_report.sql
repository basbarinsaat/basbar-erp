CREATE FUNCTION public.get_finance_income_report(
    p_company_id uuid, p_currency text, p_start_date date, p_end_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Dönem gelir ve gider raporunu görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
       OR p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date
       OR p_end_date > (now() AT TIME ZONE 'Europe/Istanbul')::date THEN
        RAISE EXCEPTION 'Rapor dönemi veya para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH entries AS (
            SELECT debit_account, credit_account, amount
            FROM public.finance_journal_entries
            WHERE company_id = p_company_id AND currency = p_currency
              AND entry_date BETWEEN p_start_date AND p_end_date
        ), account_movements AS (
            SELECT leg.code, a.name, a.kind, sum(leg.net_credit) AS net_credit
            FROM entries e
            CROSS JOIN LATERAL (VALUES (e.debit_account, -e.amount),
                                        (e.credit_account, e.amount)) leg(code, net_credit)
            LEFT JOIN public.finance_accounts a ON a.company_id = p_company_id AND a.code = leg.code
            GROUP BY leg.code, a.name, a.kind
        ), totals AS (
            SELECT coalesce(sum(net_credit) FILTER (WHERE kind = 'revenue'), 0) AS revenue,
                   coalesce(sum(-net_credit) FILTER (WHERE kind = 'expense'), 0) AS expense,
                   coalesce(jsonb_agg(code ORDER BY code) FILTER (WHERE kind IS NULL), '[]'::jsonb) AS unclassified
            FROM account_movements
        )
        SELECT jsonb_build_object(
            'entry_count', (SELECT count(*) FROM entries),
            'revenue', revenue::text,
            'expense', expense::text,
            'result', CASE WHEN unclassified = '[]'::jsonb AND EXISTS (SELECT 1 FROM entries)
                           THEN (revenue - expense)::text END,
            'unclassified', unclassified,
            'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'code', code, 'name', name, 'kind', kind,
                'amount', (CASE WHEN kind = 'expense' THEN -net_credit ELSE net_credit END)::text
            ) ORDER BY kind, code), '[]'::jsonb)
            FROM account_movements WHERE kind IN ('revenue','expense'))
        )
        FROM totals
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_finance_income_report(uuid, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_income_report(uuid, text, date, date) TO authenticated;
