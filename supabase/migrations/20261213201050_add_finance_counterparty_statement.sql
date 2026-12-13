-- The public RPC uses invoker rights. Its scoped reader stays outside the API schema.
CREATE SCHEMA finance_reporting_internal;
REVOKE ALL ON SCHEMA finance_reporting_internal FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA finance_reporting_internal TO authenticated;

CREATE FUNCTION finance_reporting_internal.read_counterparty_statement(
    p_company_id uuid, p_account_code text, p_currency text,
    p_start_date date, p_end_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    opening numeric;
    period_debit numeric;
    period_credit numeric;
    movement_count integer;
    movements jsonb;
BEGIN
    -- Same finance/CARI read roles as the existing counterparty overview.
    IF actor IS NULL OR (
        public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true
        AND NOT EXISTS (
            SELECT 1
            FROM public.company_memberships m
            JOIN public.companies c ON c.id = m.company_id AND c.is_active
            JOIN public.department_memberships dm
              ON dm.company_id = m.company_id AND dm.user_id = m.user_id AND dm.is_active
            JOIN public.departments d
              ON d.id = dm.department_id AND d.company_id = dm.company_id AND d.is_active
            WHERE m.company_id = p_company_id AND m.user_id = actor
              AND m.is_active AND d.code = 'CARI'
        )
    ) THEN
        RAISE EXCEPTION 'Bu şirketin cari ekstresini görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;

    IF p_start_date IS NULL OR p_end_date IS NULL
       OR NOT isfinite(p_start_date) OR NOT isfinite(p_end_date)
       OR p_start_date > p_end_date OR p_end_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
       OR p_currency IS NULL OR p_currency NOT IN ('TRY', 'USD', 'EUR')
       OR p_account_code IS NULL OR p_account_code !~ '^[0-9][0-9A-Z.-]{0,31}$' THEN
        RAISE EXCEPTION 'Cari hesap, dönem veya para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.finance_counterparties c
        WHERE c.company_id = p_company_id AND c.account_code = p_account_code
    ) THEN
        RAISE EXCEPTION 'Seçilen şirkette bu cari hesap bulunamadı.' USING ERRCODE = '22023';
    END IF;

    -- Check the full in-period row count before returning any balances.
    WITH period AS (
        SELECT j.id, j.entry_date, j.recorded_at, j.source_reference, j.description, j.amount,
               CASE WHEN j.debit_account = p_account_code THEN 'debit' ELSE 'credit' END AS side
        FROM public.finance_journal_entries j
        WHERE j.company_id = p_company_id AND j.currency = p_currency
          AND j.entry_date BETWEEN p_start_date AND p_end_date
          AND p_account_code IN (j.debit_account, j.credit_account)
        ORDER BY j.entry_date, j.recorded_at, j.id
        LIMIT 501
    )
    SELECT count(*)::integer,
           coalesce(sum(amount) FILTER (WHERE side = 'debit'), 0),
           coalesce(sum(amount) FILTER (WHERE side = 'credit'), 0),
           coalesce(jsonb_agg(jsonb_build_object(
               'id', id, 'date', entry_date, 'source_reference', source_reference,
               'description', description, 'side', side, 'amount', amount::text
           ) ORDER BY entry_date, recorded_at, id), '[]'::jsonb)
    INTO movement_count, period_debit, period_credit, movements
    FROM period;

    IF movement_count > 500 THEN
        RAISE EXCEPTION 'Cari ekstre dönemi 500 hareketi aşıyor. Tarih aralığını daraltın.'
            USING ERRCODE = '54000';
    END IF;

    SELECT coalesce(sum(CASE WHEN j.debit_account = p_account_code THEN j.amount ELSE -j.amount END), 0)
    INTO opening
    FROM public.finance_journal_entries j
    WHERE j.company_id = p_company_id AND j.currency = p_currency
      AND j.entry_date < p_start_date
      AND p_account_code IN (j.debit_account, j.credit_account);

    RETURN jsonb_build_object(
        'company_id', p_company_id, 'account_code', p_account_code, 'currency', p_currency,
        'start_date', p_start_date, 'end_date', p_end_date,
        'opening', opening::text, 'debit', period_debit::text, 'credit', period_credit::text,
        'closing', (opening + period_debit - period_credit)::text,
        'movement_count', movement_count, 'movements', movements
    );
END
$function$;

REVOKE ALL ON FUNCTION finance_reporting_internal.read_counterparty_statement(uuid, text, text, date, date)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION finance_reporting_internal.read_counterparty_statement(uuid, text, text, date, date)
    TO authenticated;

CREATE FUNCTION public.get_finance_counterparty_statement(
    p_company_id uuid, p_account_code text, p_currency text,
    p_start_date date, p_end_date date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT finance_reporting_internal.read_counterparty_statement(
        p_company_id, p_account_code, p_currency, p_start_date, p_end_date
    );
$function$;

REVOKE ALL ON FUNCTION public.get_finance_counterparty_statement(uuid, text, text, date, date)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_finance_counterparty_statement(uuid, text, text, date, date)
    TO authenticated;
