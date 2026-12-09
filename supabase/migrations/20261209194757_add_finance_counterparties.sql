CREATE TABLE public.finance_counterparties (
    company_id uuid NOT NULL,
    account_code text NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    is_active boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, account_code),
    FOREIGN KEY (company_id, account_code) REFERENCES public.finance_accounts(company_id, code)
);

ALTER TABLE public.finance_counterparties ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_counterparties_read_authorized ON public.finance_counterparties
    FOR SELECT TO authenticated USING (public.can_access_finance_journal(company_id, false));
REVOKE ALL ON TABLE public.finance_counterparties FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.finance_counterparties TO authenticated, service_role;

CREATE FUNCTION public.save_finance_counterparty(
    p_company_id uuid, p_account_code text, p_name text, p_is_active boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    party_name text := btrim(p_name);
    old_party jsonb;
    account public.finance_accounts%ROWTYPE;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Cari hesap tanımlama yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF coalesce(char_length(party_name), 0) NOT BETWEEN 1 AND 120 OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Cari hesap adı veya durumu geçersiz.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO account FROM public.finance_accounts a
    WHERE a.company_id = p_company_id AND a.code = p_account_code
    FOR UPDATE;

    IF NOT FOUND OR account.kind NOT IN ('asset','liability') OR account.cash_kind IS NOT NULL THEN
        RAISE EXCEPTION 'Banka veya kasa olarak kullanılmayan bir varlık ya da yükümlülük hesabı seçin.'
            USING ERRCODE = '22023';
    END IF;

    SELECT jsonb_build_object('name', c.name, 'is_active', c.is_active) INTO old_party
    FROM public.finance_counterparties c
    WHERE c.company_id = p_company_id AND c.account_code = account.code;

    IF old_party IS NOT NULL
       AND old_party = jsonb_build_object('name', party_name, 'is_active', p_is_active) THEN
        RETURN account.code;
    END IF;
    IF old_party IS NULL AND NOT account.is_active THEN
        RAISE EXCEPTION 'Yeni cari kayıt için aktif bir muhasebe hesabı seçin.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.finance_counterparties (company_id, account_code, name, is_active)
    VALUES (p_company_id, account.code, party_name, p_is_active)
    ON CONFLICT (company_id, account_code) DO UPDATE SET
        name = EXCLUDED.name, is_active = EXCLUDED.is_active, updated_at = now();

    INSERT INTO public.audit_logs (company_id,user_id,action,table_name,record_id,old_data,new_data)
    VALUES (p_company_id,actor,'finance_counterparty_saved','finance_counterparties',account.code,old_party,
        jsonb_build_object('name',party_name,'is_active',p_is_active));
    RETURN account.code;
END
$function$;

REVOKE ALL ON FUNCTION public.save_finance_counterparty(uuid, text, text, boolean)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_finance_counterparty(uuid, text, text, boolean) TO authenticated;

CREATE FUNCTION public.validate_finance_cash_account()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    IF NEW.cash_kind IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.finance_counterparties c
        WHERE c.company_id = NEW.company_id AND c.account_code = NEW.code
    ) THEN
        RAISE EXCEPTION 'Cari hesap banka veya kasa olarak kullanılamaz.' USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION public.validate_finance_cash_account()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER finance_accounts_validate_cash_kind
    BEFORE UPDATE OF cash_kind ON public.finance_accounts
    FOR EACH ROW EXECUTE FUNCTION public.validate_finance_cash_account();

CREATE FUNCTION public.get_finance_counterparties(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    can_edit boolean := public.can_access_finance_journal(p_company_id, true);
BEGIN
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
        RAISE EXCEPTION 'Cari hesapları görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH parties AS (
            SELECT c.account_code AS code, c.name, c.is_active,
                   CASE a.kind WHEN 'asset' THEN 'customer' ELSE 'supplier' END AS kind
            FROM public.finance_counterparties c
            JOIN public.finance_accounts a ON a.company_id = c.company_id AND a.code = c.account_code
            WHERE c.company_id = p_company_id
        ), movements AS (
            SELECT p.code, j.id, j.entry_date, j.recorded_at, j.source_reference, j.description,
                   CASE p.kind WHEN 'customer' THEN leg.debit_effect ELSE -leg.debit_effect END AS amount
            FROM public.finance_journal_entries j
            CROSS JOIN LATERAL (VALUES (j.debit_account, j.amount),
                                        (j.credit_account, -j.amount)) leg(code, debit_effect)
            JOIN parties p ON p.code = leg.code
            WHERE j.company_id = p_company_id AND j.currency = p_currency
        ), balances AS (
            SELECT code, sum(amount) AS balance FROM movements GROUP BY code
        )
        SELECT jsonb_build_object(
            'can_edit', can_edit,
            'parties', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'code', p.code, 'name', p.name, 'kind', p.kind, 'is_active', p.is_active,
                'balance', coalesce(b.balance, 0)::text
            ) ORDER BY p.code), '[]'::jsonb) FROM parties p LEFT JOIN balances b USING (code)),
            'movements', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'id', j.id, 'code', j.code, 'date', j.entry_date, 'source_reference', j.source_reference,
                'description', j.description, 'amount', j.amount::text
            ) ORDER BY j.entry_date DESC, j.recorded_at DESC, j.id, j.code), '[]'::jsonb)
            FROM (SELECT * FROM movements ORDER BY entry_date DESC, recorded_at DESC, id, code LIMIT 50) j),
            'editable_accounts', CASE WHEN can_edit THEN (
                SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name, 'kind', a.kind)
                   ORDER BY a.code), '[]'::jsonb)
                FROM public.finance_accounts a
                WHERE a.company_id = p_company_id AND a.kind IN ('asset','liability')
                  AND a.is_active AND a.cash_kind IS NULL
                  AND NOT EXISTS (SELECT 1 FROM parties p WHERE p.code = a.code)
            ) ELSE '[]'::jsonb END
        )
    );
END
$function$;

REVOKE ALL ON FUNCTION public.get_finance_counterparties(uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_finance_counterparties(uuid, text) TO authenticated;
