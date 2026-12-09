ALTER TABLE public.finance_journal_entries
    ADD COLUMN reverses_entry_id uuid,
    ADD CONSTRAINT finance_journal_company_entry_unique UNIQUE (company_id, id),
    ADD CONSTRAINT finance_journal_reversal_same_company
        FOREIGN KEY (company_id, reverses_entry_id)
        REFERENCES public.finance_journal_entries (company_id, id),
    ADD CONSTRAINT finance_journal_reversal_not_self CHECK (reverses_entry_id <> id);

CREATE UNIQUE INDEX finance_journal_one_reversal_idx
    ON public.finance_journal_entries (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL;

CREATE FUNCTION public.reverse_finance_journal_entry(
    p_company_id uuid, p_entry_id uuid, p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    original public.finance_journal_entries%ROWTYPE;
    reversal_id uuid;
    reason_text text := btrim(p_reason);
    today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Mali fiş ters kaydı oluşturma yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF coalesce(char_length(reason_text), 0) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'Ters kayıt gerekçesi 1–500 karakter olmalıdır.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO original
    FROM public.finance_journal_entries
    WHERE id = p_entry_id AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Mali fiş bulunamadı.' USING ERRCODE = 'P0002';
    END IF;
    IF original.reverses_entry_id IS NOT NULL OR original.entry_date > today THEN
        RAISE EXCEPTION 'Bu fiş için ters kayıt oluşturulamaz.' USING ERRCODE = '22023';
    END IF;

    SELECT j.id INTO reversal_id
    FROM public.finance_journal_entries j
    WHERE j.company_id = p_company_id AND j.reverses_entry_id = p_entry_id;

    IF reversal_id IS NOT NULL THEN
        RETURN reversal_id;
    END IF;

    reversal_id := gen_random_uuid();
    INSERT INTO public.finance_journal_entries (
        id, company_id, entry_date, currency, debit_account, credit_account,
        amount, description, source_reference, recorded_by, reverses_entry_id
    ) VALUES (
        reversal_id, p_company_id, today, original.currency, original.credit_account,
        original.debit_account, original.amount, reason_text, 'TERS-' || reversal_id,
        actor, original.id
    );

    INSERT INTO public.audit_logs (company_id, user_id, action, table_name, record_id, new_data)
    VALUES (p_company_id, actor, 'finance_journal_reversed', 'finance_journal_entries',
        reversal_id::text, jsonb_build_object(
            'original_id', original.id, 'original_source_reference', original.source_reference,
            'reason', reason_text, 'amount', original.amount, 'currency', original.currency
        ));
    RETURN reversal_id;
END
$function$;

REVOKE ALL ON FUNCTION public.reverse_finance_journal_entry(uuid, uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reverse_finance_journal_entry(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_finance_journal(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
    IF public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Mali fişleri görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Geçersiz para birimi.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
            'id', j.id, 'entry_date', j.entry_date, 'debit_account', j.debit_account,
            'credit_account', j.credit_account, 'amount', j.amount::text,
            'description', j.description, 'source_reference', j.source_reference,
            'reverses_entry_id', j.reverses_entry_id,
            'is_reversed', EXISTS (SELECT 1 FROM public.finance_journal_entries r
                WHERE r.company_id = p_company_id AND r.reverses_entry_id = j.id)
        ) ORDER BY j.entry_date DESC, j.recorded_at DESC, j.id), '[]'::jsonb)
        FROM (
            SELECT id, entry_date, debit_account, credit_account, amount,
                   description, source_reference, recorded_at, reverses_entry_id
            FROM public.finance_journal_entries
            WHERE company_id = p_company_id AND currency = p_currency
            ORDER BY entry_date DESC, recorded_at DESC, id
            LIMIT 50
        ) j
    );
END
$function$;
