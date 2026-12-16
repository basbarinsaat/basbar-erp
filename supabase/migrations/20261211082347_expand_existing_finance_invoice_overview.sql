-- Completion of the EXISTING finance invoice overview (not a new module).
-- The original RPC silently dropped invoices, invoice candidate journal legs
-- and payment candidates after 100 records each. Return up to 20k per list.
-- UI MUST treat exactly 20k as incomplete and block financial allocations.
-- Apply only to isolated Supabase first; never production without acceptance.
CREATE OR REPLACE FUNCTION public.get_finance_invoice_overview(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    can_edit boolean := public.can_access_finance_journal(p_company_id, true);
    today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
    IF actor IS NULL OR (
        public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true
        AND NOT EXISTS (
            SELECT 1 FROM public.company_memberships m
            JOIN public.companies c ON c.id = m.company_id AND c.is_active
            JOIN public.department_memberships dm
              ON dm.company_id = m.company_id AND dm.user_id = m.user_id AND dm.is_active
            JOIN public.departments d
              ON d.id = dm.department_id AND d.company_id = dm.company_id AND d.is_active
            WHERE m.company_id = p_company_id AND m.user_id = actor AND m.is_active AND d.code = 'FAT'
        )
    ) THEN
        RAISE EXCEPTION 'Fatura bilgilerini görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH invoices AS (
            SELECT i.id, i.number, i.account_code, c.name AS party_name, i.recorded_at,
                CASE acc.kind WHEN 'asset' THEN 'customer' ELSE 'supplier' END AS kind,
                j.entry_date AS issue_date, i.due_date, j.amount, j.source_reference,
                EXISTS (SELECT 1 FROM public.finance_journal_entries r
                    WHERE r.company_id = p_company_id AND r.reverses_entry_id = j.id) AS reversed
            FROM public.finance_invoices i
            JOIN public.finance_journal_entries j ON j.company_id = i.company_id AND j.id = i.journal_entry_id
            JOIN public.finance_counterparties c ON c.company_id = i.company_id AND c.account_code = i.account_code
            JOIN public.finance_accounts acc ON acc.company_id = i.company_id AND acc.code = i.account_code
            WHERE i.company_id = p_company_id AND j.currency = p_currency
            ORDER BY j.entry_date DESC, i.recorded_at DESC, i.id
            LIMIT 20000
        ), invoice_balances AS (
            SELECT i.*, x.allocated,
                CASE WHEN i.reversed THEN 0 ELSE i.amount - x.allocated END AS remaining
            FROM invoices i
            CROSS JOIN LATERAL (
                SELECT coalesce(sum(a.amount),0) AS allocated
                FROM public.finance_effective_invoice_allocations a
                WHERE a.company_id = p_company_id AND a.invoice_id = i.id
            ) x
        )
        SELECT jsonb_build_object(
            'can_edit', can_edit,
            'invoices', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'id', i.id, 'number', i.number, 'account_code', i.account_code, 'party_name', i.party_name,
                'kind', i.kind, 'issue_date', i.issue_date, 'due_date', i.due_date,
                'amount', i.amount::text, 'allocated', i.allocated::text, 'remaining', i.remaining::text,
                'source_reference', i.source_reference,
                'status', CASE WHEN i.reversed THEN 'reversed' WHEN i.remaining = 0 THEN 'settled'
                               WHEN i.due_date < today THEN 'overdue' ELSE 'open' END
            ) ORDER BY i.issue_date DESC, i.recorded_at DESC, i.id),'[]'::jsonb) FROM invoice_balances i),
            'invoice_sources', CASE WHEN can_edit THEN (
                SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'id', j.id, 'account_code', j.account_code, 'party_name', j.party_name, 'kind', j.kind,
                    'entry_date', j.entry_date, 'source_reference', j.source_reference, 'amount', j.amount::text
                ) ORDER BY j.entry_date DESC, j.id, j.account_code),'[]'::jsonb)
                FROM (
                    SELECT * FROM public.finance_invoice_journal_legs l
                    WHERE l.company_id = p_company_id AND l.currency = p_currency AND l.increases_balance
                      AND NOT l.cash_counterpart AND NOT l.party_counterpart
                      AND NOT EXISTS (SELECT 1 FROM public.finance_invoices i
                          WHERE i.company_id = p_company_id AND i.journal_entry_id = l.id)
                    ORDER BY l.entry_date DESC, l.id, l.account_code LIMIT 20000
                ) j
            ) ELSE '[]'::jsonb END,
            'payment_sources', CASE WHEN can_edit THEN (
                SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'id', j.id, 'account_code', j.account_code, 'party_name', j.party_name, 'kind', j.kind,
                    'entry_date', j.entry_date, 'source_reference', j.source_reference, 'available', j.available::text
                ) ORDER BY j.entry_date DESC, j.id, j.account_code),'[]'::jsonb)
                FROM (
                    SELECT l.*, l.amount - x.used AS available
                    FROM public.finance_invoice_journal_legs l
                    CROSS JOIN LATERAL (
                        SELECT coalesce(sum(a.amount),0) AS used
                        FROM public.finance_effective_invoice_allocations a
                        WHERE a.company_id = p_company_id AND a.payment_entry_id = l.id
                    ) x
                    WHERE l.company_id = p_company_id AND l.currency = p_currency AND NOT l.increases_balance
                      AND l.cash_counterpart AND l.amount > x.used
                    ORDER BY l.entry_date DESC, l.id, l.account_code LIMIT 20000
                ) j
            ) ELSE '[]'::jsonb END
        )
    );
END
$function$;

COMMENT ON FUNCTION public.get_finance_invoice_overview(uuid,text) IS
  'Company-authorized finance invoice overview. Capped at 20000 per list; client rejects cap saturation. No new payment or GL write.';
