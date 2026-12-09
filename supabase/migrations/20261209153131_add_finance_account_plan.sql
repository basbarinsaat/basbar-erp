CREATE TABLE public.finance_accounts (
    company_id uuid NOT NULL REFERENCES public.companies(id),
    code text NOT NULL CHECK (code ~ '^[0-9][0-9A-Z.-]{0,31}$'),
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
    kind text NOT NULL CHECK (kind IN ('asset','liability','equity','revenue','expense')),
    is_active boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (company_id, code)
);

ALTER TABLE public.finance_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_accounts_read_authorized ON public.finance_accounts
    FOR SELECT TO authenticated USING (public.can_access_finance_journal(company_id, false));
REVOKE ALL ON TABLE public.finance_accounts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.finance_accounts TO authenticated, service_role;

CREATE FUNCTION public.save_finance_account(
    p_company_id uuid, p_code text, p_name text, p_kind text, p_is_active boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    account_code text := upper(btrim(p_code));
    account_name text := btrim(p_name);
    saved_code text;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Hesap planını güncelleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF coalesce(account_code, '') !~ '^[0-9][0-9A-Z.-]{0,31}$'
       OR coalesce(char_length(account_name), 0) NOT BETWEEN 1 AND 120
       OR p_kind IS NULL OR p_kind NOT IN ('asset','liability','equity','revenue','expense')
       OR p_is_active IS NULL THEN
        RAISE EXCEPTION 'Hesap planı bilgileri geçersiz.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.finance_accounts AS a (company_id, code, name, kind, is_active)
    VALUES (p_company_id, account_code, account_name, p_kind, p_is_active)
    ON CONFLICT (company_id, code) DO UPDATE SET
        name = EXCLUDED.name, is_active = EXCLUDED.is_active, updated_at = now()
    WHERE a.kind = EXCLUDED.kind
    RETURNING a.code INTO saved_code;

    IF saved_code IS NULL THEN
        RAISE EXCEPTION 'Var olan hesabın sınıfı değiştirilemez.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.audit_logs (company_id, user_id, action, table_name, record_id, new_data)
    VALUES (p_company_id, actor, 'finance_account_saved', 'finance_accounts', saved_code,
        jsonb_build_object('code', saved_code, 'name', account_name, 'kind', p_kind, 'is_active', p_is_active));
    RETURN saved_code;
END
$function$;

REVOKE ALL ON FUNCTION public.save_finance_account(uuid, text, text, text, boolean)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_finance_account(uuid, text, text, text, boolean) TO authenticated;
