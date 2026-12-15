CREATE SCHEMA finance_invoice_internal;
REVOKE ALL ON SCHEMA finance_invoice_internal FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA finance_invoice_internal TO authenticated;

CREATE FUNCTION finance_invoice_internal.reverse_source(
    p_company_id uuid, p_invoice_id uuid, p_currency text,
    p_expected_allocated text, p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    source_id uuid;
    allocated numeric;
    reason text := regexp_replace(p_reason, '^[[:space:]]+|[[:space:]]+$', '', 'g');
BEGIN
    IF auth.uid() IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Fatura kaynağını tersleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY', 'USD', 'EUR')
       OR coalesce(p_expected_allocated, '') !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$'
       OR coalesce(char_length(reason), 0) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'Para birimi, mahsup tutarı veya gerekçe geçersiz.' USING ERRCODE = '22023';
    END IF;

    -- Allocation locks this same source before recalculating its remaining balance.
    SELECT j.id INTO source_id
    FROM public.finance_invoices i
    JOIN public.finance_journal_entries j
      ON j.company_id = i.company_id AND j.id = i.journal_entry_id
    WHERE i.company_id = p_company_id AND i.id = p_invoice_id AND j.currency = p_currency
    FOR UPDATE OF j;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Seçilen şirket ve para biriminde fatura bulunamadı.' USING ERRCODE = 'P0002';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.finance_journal_entries r
        WHERE r.company_id = p_company_id AND r.reverses_entry_id = source_id
    ) THEN
        SELECT coalesce(sum(a.amount), 0) INTO allocated
        FROM public.finance_effective_invoice_allocations a
        WHERE a.company_id = p_company_id AND a.invoice_id = p_invoice_id;
        IF allocated <> p_expected_allocated::numeric THEN
            RAISE EXCEPTION 'Fatura mahsubu değişti. Güncel durumu kontrol edin.' USING ERRCODE = '40001';
        END IF;
    END IF;

    -- The original journal and allocation rows are retained. The existing
    -- journal workflow records the inverse entry and its audit atomically.
    RETURN public.reverse_finance_journal_entry(p_company_id, source_id, reason);
END
$function$;

REVOKE ALL ON FUNCTION finance_invoice_internal.reverse_source(uuid, uuid, text, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION finance_invoice_internal.reverse_source(uuid, uuid, text, text, text)
    TO authenticated;

CREATE FUNCTION public.reverse_finance_invoice_source(
    p_company_id uuid, p_invoice_id uuid, p_currency text,
    p_expected_allocated text, p_reason text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT finance_invoice_internal.reverse_source(
        p_company_id, p_invoice_id, p_currency, p_expected_allocated, p_reason
    );
$function$;

REVOKE ALL ON FUNCTION public.reverse_finance_invoice_source(uuid, uuid, text, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reverse_finance_invoice_source(uuid, uuid, text, text, text)
    TO authenticated;
