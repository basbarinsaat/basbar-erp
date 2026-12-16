CREATE TABLE public.finance_monthly_budgets (
    company_id uuid NOT NULL REFERENCES public.companies(id),
    currency text NOT NULL CHECK (currency IN ('TRY', 'USD', 'EUR')),
    month date NOT NULL CHECK (
        month BETWEEN DATE '0001-01-01' AND DATE '9999-12-01'
        AND extract(day FROM month) = 1
    ),
    planned_revenue numeric(18,2) NOT NULL CHECK (planned_revenue >= 0),
    planned_expense numeric(18,2) NOT NULL CHECK (planned_expense >= 0),
    source_reference text NOT NULL CHECK (char_length(source_reference) BETWEEN 1 AND 120),
    revision integer NOT NULL CHECK (revision >= 1),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, currency, month)
);

ALTER TABLE public.finance_monthly_budgets ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_monthly_budgets_read_authorized ON public.finance_monthly_budgets
    FOR SELECT TO authenticated USING (public.can_access_finance_journal(company_id, false));
REVOKE ALL ON public.finance_monthly_budgets FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.finance_monthly_budgets TO authenticated;

CREATE FUNCTION finance_reporting_internal.write_monthly_budget(
    p_company_id uuid, p_currency text, p_month date,
    p_planned_revenue text, p_planned_expense text, p_source_reference text,
    p_expected_revision integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    -- Match the application's trim behavior, including non-breaking spaces.
    source text := btrim(p_source_reference, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
    revenue numeric(18,2);
    expense numeric(18,2);
    existing public.finance_monthly_budgets%ROWTYPE;
    previous jsonb;
    saved_revision integer;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Bütçe düzenleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
       OR p_month IS NULL OR p_month NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-01'
       OR extract(day FROM p_month) <> 1
       OR coalesce(p_planned_revenue, '') !~ '^[0-9]{1,16}([.][0-9]{1,2})?$'
       OR coalesce(p_planned_expense, '') !~ '^[0-9]{1,16}([.][0-9]{1,2})?$'
       OR coalesce(char_length(source), 0) NOT BETWEEN 1 AND 120 OR source ~ '[[:cntrl:]]'
       OR p_expected_revision IS NULL OR p_expected_revision < 0 THEN
        RAISE EXCEPTION 'Bütçe dönemi, tutarı veya kaynak numarası geçersiz.' USING ERRCODE = '22023';
    END IF;
    revenue := p_planned_revenue::numeric;
    expense := p_planned_expense::numeric;

    IF p_expected_revision = 0 THEN
        INSERT INTO public.finance_monthly_budgets (
            company_id, currency, month, planned_revenue, planned_expense, source_reference, revision
        ) VALUES (p_company_id, p_currency, p_month, revenue, expense, source, 1)
        ON CONFLICT (company_id, currency, month) DO NOTHING
        RETURNING revision INTO saved_revision;
    END IF;

    IF saved_revision IS NULL THEN
        SELECT * INTO existing FROM public.finance_monthly_budgets b
        WHERE b.company_id = p_company_id AND b.currency = p_currency AND b.month = p_month
        FOR UPDATE;

        IF FOUND AND (existing.planned_revenue, existing.planned_expense, existing.source_reference)
                    = (revenue, expense, source) THEN
            RETURN existing.revision;
        END IF;
        IF NOT FOUND OR existing.revision <> p_expected_revision THEN
            RAISE EXCEPTION 'Bütçe başka bir işlemde değiştirildi. Raporu yenileyin.' USING ERRCODE = '40001';
        END IF;

        previous := jsonb_build_object('planned_revenue', existing.planned_revenue::text,
            'planned_expense', existing.planned_expense::text,
            'source_reference', existing.source_reference, 'revision', existing.revision);
        UPDATE public.finance_monthly_budgets b
        SET planned_revenue = revenue, planned_expense = expense, source_reference = source,
            revision = b.revision + 1, updated_at = now()
        WHERE b.company_id = p_company_id AND b.currency = p_currency AND b.month = p_month
        RETURNING b.revision INTO saved_revision;
    END IF;

    INSERT INTO public.audit_logs (company_id, user_id, action, table_name, record_id, old_data, new_data)
    VALUES (p_company_id, actor, 'finance_monthly_budget_saved', 'finance_monthly_budgets',
        p_currency || '/' || p_month::text, previous,
        jsonb_build_object('planned_revenue', revenue::text, 'planned_expense', expense::text,
            'source_reference', source, 'revision', saved_revision, 'month', p_month, 'currency', p_currency));
    RETURN saved_revision;
END
$function$;

REVOKE ALL ON FUNCTION finance_reporting_internal.write_monthly_budget(uuid,text,date,text,text,text,integer)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION finance_reporting_internal.write_monthly_budget(uuid,text,date,text,text,text,integer)
    TO authenticated;

CREATE FUNCTION public.save_finance_monthly_budget(
    p_company_id uuid, p_currency text, p_month date,
    p_planned_revenue text, p_planned_expense text, p_source_reference text,
    p_expected_revision integer
)
RETURNS integer
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT finance_reporting_internal.write_monthly_budget(
        p_company_id, p_currency, p_month, p_planned_revenue,
        p_planned_expense, p_source_reference, p_expected_revision
    );
$function$;

CREATE FUNCTION public.get_finance_monthly_budget(p_company_id uuid, p_currency text, p_month date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    as_of date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
    plan jsonb;
    actual_through date;
    actual jsonb;
BEGIN
    IF public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Bütçe görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
       OR p_month IS NULL OR p_month NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-01'
       OR extract(day FROM p_month) <> 1 THEN
        RAISE EXCEPTION 'Bütçe dönemi veya para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    SELECT jsonb_build_object('planned_revenue', b.planned_revenue::text,
        'planned_expense', b.planned_expense::text, 'source_reference', b.source_reference,
        'revision', b.revision, 'updated_at', b.updated_at)
    INTO plan FROM public.finance_monthly_budgets b
    WHERE b.company_id = p_company_id AND b.currency = p_currency AND b.month = p_month;

    IF p_month <= as_of THEN
        actual_through := least(as_of, (p_month + interval '1 month')::date - 1);
        actual := public.get_finance_income_report(p_company_id, p_currency, p_month, actual_through);
    END IF;

    RETURN jsonb_build_object('company_id', p_company_id, 'currency', p_currency, 'month', p_month,
        'report_date', as_of, 'can_edit', public.can_access_finance_journal(p_company_id, true),
        'plan', plan, 'actual_through', actual_through, 'actual', actual);
END
$function$;

REVOKE ALL ON FUNCTION public.save_finance_monthly_budget(uuid,text,date,text,text,text,integer),
    public.get_finance_monthly_budget(uuid,text,date) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_finance_monthly_budget(uuid,text,date,text,text,text,integer),
    public.get_finance_monthly_budget(uuid,text,date) TO authenticated;
