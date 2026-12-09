CREATE FUNCTION public.get_finance_trial_balance(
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
        RAISE EXCEPTION 'Mizanı görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
       OR p_start_date IS NULL OR p_end_date IS NULL OR p_start_date > p_end_date
       OR p_end_date > (now() AT TIME ZONE 'Europe/Istanbul')::date THEN
        RAISE EXCEPTION 'Mizan dönemi veya para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH entries AS (
            SELECT entry_date, debit_account, credit_account, amount
            FROM public.finance_journal_entries
            WHERE company_id = p_company_id AND currency = p_currency
              AND entry_date <= p_end_date
        ), accounts AS (
            SELECT leg.account,
                   coalesce(sum(leg.debit - leg.credit) FILTER (WHERE e.entry_date < p_start_date), 0) opening,
                   coalesce(sum(leg.debit) FILTER (WHERE e.entry_date >= p_start_date), 0) period_debit,
                   coalesce(sum(leg.credit) FILTER (WHERE e.entry_date >= p_start_date), 0) period_credit
            FROM entries e
            CROSS JOIN LATERAL (VALUES (e.debit_account, e.amount, 0::numeric),
                                        (e.credit_account, 0::numeric, e.amount)) leg(account, debit, credit)
            GROUP BY leg.account
        ), balances AS (
            SELECT account, opening, period_debit, period_credit,
                   opening + period_debit - period_credit AS closing
            FROM accounts
        )
        SELECT jsonb_build_object(
            'period_entry_count', (SELECT count(*) FROM entries WHERE entry_date >= p_start_date),
            'rows', coalesce(jsonb_agg(jsonb_build_object(
                'account', account, 'opening', opening::text, 'debit', period_debit::text,
                'credit', period_credit::text, 'closing', closing::text
            ) ORDER BY account), '[]'::jsonb),
            'totals', jsonb_build_object(
                'opening_debit', coalesce(sum(greatest(opening, 0)), 0)::text,
                'opening_credit', coalesce(sum(greatest(-opening, 0)), 0)::text,
                'debit', coalesce(sum(period_debit), 0)::text,
                'credit', coalesce(sum(period_credit), 0)::text,
                'closing_debit', coalesce(sum(greatest(closing, 0)), 0)::text,
                'closing_credit', coalesce(sum(greatest(-closing, 0)), 0)::text
            )
        )
        FROM balances
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_finance_trial_balance(uuid, text, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_trial_balance(uuid, text, date, date) TO authenticated;
