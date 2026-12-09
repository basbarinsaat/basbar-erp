ALTER TABLE public.finance_accounts ADD COLUMN cash_kind text
    CHECK (cash_kind IS NULL OR (kind = 'asset' AND cash_kind IN ('bank', 'cash')));

CREATE FUNCTION public.set_finance_cash_account(
    p_company_id uuid, p_code text, p_cash_kind text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    saved_code text;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Banka ve kasa hesabı tanımlama yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_cash_kind IS NOT NULL AND p_cash_kind NOT IN ('bank','cash') THEN
        RAISE EXCEPTION 'Banka veya kasa türü geçersiz.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.finance_accounts a SET cash_kind = p_cash_kind, updated_at = now()
    WHERE a.company_id = p_company_id AND a.code = p_code AND a.kind = 'asset'
    RETURNING a.code INTO saved_code;
    IF saved_code IS NULL THEN
        RAISE EXCEPTION 'Bir varlık hesabı seçin.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.audit_logs (company_id,user_id,action,table_name,record_id,new_data)
    VALUES (p_company_id,actor,'finance_cash_account_configured','finance_accounts',saved_code,
        jsonb_build_object('code',saved_code,'cash_kind',p_cash_kind));
    RETURN saved_code;
END
$function$;

REVOKE ALL ON FUNCTION public.set_finance_cash_account(uuid, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_finance_cash_account(uuid, text, text) TO authenticated;

CREATE FUNCTION public.get_finance_cash_accounts(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
    IF auth.uid() IS NULL OR (
        public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true
        AND NOT EXISTS (
            SELECT 1
            FROM public.company_memberships m
            JOIN public.companies c ON c.id = m.company_id AND c.is_active
            JOIN public.department_memberships dm
              ON dm.company_id = m.company_id AND dm.user_id = m.user_id AND dm.is_active
            JOIN public.departments d
              ON d.id = dm.department_id AND d.company_id = dm.company_id AND d.is_active
            WHERE m.company_id = p_company_id AND m.user_id = (SELECT auth.uid())
              AND m.is_active AND d.code = 'BNK'
        )
    ) THEN
        RAISE EXCEPTION 'Banka ve kasa bilgilerini görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH accounts AS (
            SELECT code, name, cash_kind, is_active
            FROM public.finance_accounts
            WHERE company_id = p_company_id AND cash_kind IS NOT NULL
        ), movements AS (
            SELECT a.code, j.id, j.entry_date, j.recorded_at, j.source_reference,
                   j.description, leg.net_amount
            FROM public.finance_journal_entries j
            CROSS JOIN LATERAL (VALUES (j.debit_account, j.amount),
                                        (j.credit_account, -j.amount)) leg(code, net_amount)
            JOIN accounts a ON a.code = leg.code
            WHERE j.company_id = p_company_id AND j.currency = p_currency
        ), balances AS (
            SELECT code, sum(net_amount) AS balance FROM movements GROUP BY code
        )
        SELECT jsonb_build_object(
            'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'code', a.code, 'name', a.name, 'kind', a.cash_kind, 'is_active', a.is_active,
                'balance', coalesce(b.balance, 0)::text
            ) ORDER BY a.cash_kind, a.code), '[]'::jsonb) FROM accounts a LEFT JOIN balances b USING (code)),
            'movements', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'id', j.id, 'code', j.code, 'date', j.entry_date, 'source_reference', j.source_reference,
                'description', j.description, 'amount', j.net_amount::text
            ) ORDER BY j.entry_date DESC, j.recorded_at DESC, j.id, j.code), '[]'::jsonb)
            FROM (SELECT * FROM movements ORDER BY entry_date DESC, recorded_at DESC, id, code LIMIT 50) j)
        )
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_finance_cash_accounts(uuid, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_finance_cash_accounts(uuid, text) TO authenticated;
