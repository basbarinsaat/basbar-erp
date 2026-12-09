CREATE OR REPLACE FUNCTION public.post_finance_journal_entry(
    p_company_id uuid, p_request_id uuid, p_entry_date date, p_currency text,
    p_debit_account text, p_credit_account text, p_amount text,
    p_description text, p_source_reference text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    inserted_id uuid;
    entry_amount numeric(18,2);
    debit text := upper(btrim(p_debit_account));
    credit text := upper(btrim(p_credit_account));
    entry_description text := btrim(p_description);
    source text := btrim(p_source_reference);
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Mali fiş kaydetme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;

    IF p_request_id IS NULL OR p_entry_date IS NULL
       OR p_entry_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
       OR p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
       OR coalesce(debit, '') !~ '^[0-9][0-9A-Z.-]{0,31}$'
       OR coalesce(credit, '') !~ '^[0-9][0-9A-Z.-]{0,31}$'
       OR debit = credit
       OR coalesce(p_amount, '') !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$'
       OR coalesce(char_length(entry_description), 0) NOT BETWEEN 1 AND 500
       OR coalesce(char_length(source), 0) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'Mali fiş bilgileri geçersiz.' USING ERRCODE = '22023';
    END IF;

    entry_amount := p_amount::numeric;
    IF entry_amount <= 0 THEN
        RAISE EXCEPTION 'Mali fiş tutarı sıfırdan büyük olmalıdır.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.finance_journal_entries (
        id, company_id, entry_date, currency, debit_account, credit_account,
        amount, description, source_reference, recorded_by
    ) VALUES (
        p_request_id, p_company_id, p_entry_date, p_currency, debit, credit,
        entry_amount, entry_description, source, actor
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO inserted_id;

    IF inserted_id IS NULL THEN
        SELECT j.id INTO inserted_id
        FROM public.finance_journal_entries j
        WHERE j.company_id = p_company_id AND j.source_reference = source
          AND j.entry_date = p_entry_date AND j.currency = p_currency
          AND j.debit_account = debit AND j.credit_account = credit
          AND j.amount = entry_amount AND j.description = entry_description;
        IF inserted_id IS NULL THEN
            RAISE EXCEPTION 'Bu kaynak numarası farklı bir fişte kullanılmış.' USING ERRCODE = '23505';
        END IF;
        RETURN inserted_id;
    END IF;

    INSERT INTO public.audit_logs (company_id, user_id, action, table_name, record_id, new_data)
    VALUES (p_company_id, actor, 'finance_journal_posted', 'finance_journal_entries',
            inserted_id::text, jsonb_build_object('source_reference', source, 'currency', p_currency,
                'amount', entry_amount, 'debit_account', debit, 'credit_account', credit));
    RETURN inserted_id;
END
$function$;
