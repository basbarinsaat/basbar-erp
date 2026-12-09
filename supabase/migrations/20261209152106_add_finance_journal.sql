CREATE TABLE public.finance_journal_entries (
    id uuid PRIMARY KEY,
    company_id uuid NOT NULL REFERENCES public.companies(id),
    entry_date date NOT NULL,
    currency text NOT NULL CHECK (currency IN ('TRY', 'USD', 'EUR')),
    debit_account text NOT NULL CHECK (debit_account ~ '^[0-9][0-9A-Z.-]{0,31}$'),
    credit_account text NOT NULL CHECK (credit_account ~ '^[0-9][0-9A-Z.-]{0,31}$'),
    amount numeric(18,2) NOT NULL CHECK (amount > 0),
    description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 500),
    source_reference text NOT NULL CHECK (char_length(source_reference) BETWEEN 1 AND 120),
    recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    CHECK (debit_account <> credit_account),
    UNIQUE (company_id, source_reference)
);

CREATE INDEX finance_journal_entries_recent_idx
    ON public.finance_journal_entries (company_id, currency, entry_date DESC, recorded_at DESC, id);

ALTER TABLE public.finance_journal_entries ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_access_finance_journal(p_company_id uuid, p_post boolean)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships m
        JOIN public.companies c ON c.id = m.company_id
        WHERE m.company_id = p_company_id AND m.user_id = (SELECT auth.uid())
          AND m.is_active AND c.is_active
          AND (m.role IN ('owner','admin') OR EXISTS (
              SELECT 1
              FROM public.department_memberships dm
              JOIN public.departments d ON d.id = dm.department_id AND d.company_id = dm.company_id
              WHERE dm.company_id = m.company_id AND dm.user_id = m.user_id
                AND dm.is_active AND d.is_active AND d.code = 'FIN'
                AND (p_post IS FALSE OR dm.role = 'manager')
          ))
    );
$function$;

CREATE POLICY finance_journal_read_authorized ON public.finance_journal_entries
    FOR SELECT TO authenticated USING (public.can_access_finance_journal(company_id, false));

CREATE FUNCTION public.post_finance_journal_entry(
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
    description text := btrim(p_description);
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
       OR coalesce(char_length(description), 0) NOT BETWEEN 1 AND 500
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
        entry_amount, description, source, actor
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO inserted_id;

    IF inserted_id IS NULL THEN
        SELECT j.id INTO inserted_id
        FROM public.finance_journal_entries j
        WHERE j.company_id = p_company_id AND j.source_reference = source
          AND j.entry_date = p_entry_date AND j.currency = p_currency
          AND j.debit_account = debit AND j.credit_account = credit
          AND j.amount = entry_amount AND j.description = description;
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

REVOKE ALL ON TABLE public.finance_journal_entries FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.finance_journal_entries TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.can_access_finance_journal(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_finance_journal(uuid, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.post_finance_journal_entry(uuid, uuid, date, text, text, text, text, text, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.post_finance_journal_entry(uuid, uuid, date, text, text, text, text, text, text)
    TO authenticated;

CREATE FUNCTION public.get_finance_journal(p_company_id uuid, p_currency text)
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
            'description', j.description, 'source_reference', j.source_reference
        ) ORDER BY j.entry_date DESC, j.recorded_at DESC, j.id), '[]'::jsonb)
        FROM (
            SELECT id, entry_date, debit_account, credit_account, amount,
                   description, source_reference, recorded_at
            FROM public.finance_journal_entries
            WHERE company_id = p_company_id AND currency = p_currency
            ORDER BY entry_date DESC, recorded_at DESC, id
            LIMIT 50
        ) j
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_finance_journal(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_finance_journal(uuid, text) TO authenticated;
