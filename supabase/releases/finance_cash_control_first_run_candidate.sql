-- BAŞBAR ERP | CASH CONTROL FIRST-RUN RPC ONLY, PRODUCTION CANDIDATE
-- This script DOES NOT create any financial account on installation.
-- Future 100/102 control-account creation requires the separately
-- authorized user to click the existing UI action for their company.
-- Never use supabase db push to reconcile divergent migration histories.
-- Requires separate release approval, fresh backup and isolated restoration.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $preflight$
DECLARE
 n text;
BEGIN
 FOREACH n IN ARRAY ARRAY[
  'companies','company_memberships','finance_accounts',
  'finance_counterparties','audit_logs'
 ] LOOP
  IF to_regclass('public.'||n) IS NULL THEN
    RAISE EXCEPTION 'Missing finance account prerequisite: %', n;
  END IF;
 END LOOP;
 IF to_regprocedure('auth.uid()') IS NULL OR
    to_regprocedure('public.can_access_finance_journal(uuid,boolean)') IS NULL THEN
   RAISE EXCEPTION 'Required Auth/finance permission helper is missing';
 END IF;
 IF to_regprocedure('public.initialize_finance_cash_control_accounts(uuid,boolean)') IS NOT NULL THEN
   RAISE EXCEPTION 'First-run cash-control RPC already exists: no replay permitted';
 END IF;
END $preflight$;

CREATE FUNCTION public.initialize_finance_cash_control_accounts(
    p_company_id uuid, p_apply boolean
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    target record;
    account public.finance_accounts%ROWTYPE;
    inserted_code text;
    changed integer := 0;
BEGIN
    IF actor IS NULL
       OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Kontrol hesaplarını hazırlama yetkiniz yok.'
            USING ERRCODE = '42501';
    END IF;
    IF p_apply IS NULL THEN
        RAISE EXCEPTION 'Kurulum işlemi belirtilmedi.' USING ERRCODE = '22023';
    END IF;

    -- A consistent account order prevents crossed locks between concurrent
    -- setup requests. PostgreSQL executes each RPC as a single transaction.
    FOR target IN
        SELECT * FROM (VALUES
            ('100','Kasa','cash'),
            ('102','Bankalar','bank')
        ) v(code,name,cash_kind)
        ORDER BY code
    LOOP
        inserted_code := NULL;
        IF p_apply THEN
            INSERT INTO public.finance_accounts (
                company_id, code, name, kind, is_active, cash_kind
            )
            VALUES (
                p_company_id, target.code, target.name,
                'asset', true, target.cash_kind
            )
            ON CONFLICT (company_id, code) DO NOTHING
            RETURNING code INTO inserted_code;

            SELECT * INTO STRICT account FROM public.finance_accounts a
            WHERE a.company_id = p_company_id AND a.code = target.code
            FOR UPDATE;
        ELSE
            SELECT * INTO account FROM public.finance_accounts a
            WHERE a.company_id = p_company_id AND a.code = target.code;
            IF NOT FOUND THEN
                changed := changed + 1;
                CONTINUE;
            END IF;
        END IF;

        IF account.kind <> 'asset'
           OR NOT account.is_active
           OR (account.cash_kind IS NOT NULL AND
               account.cash_kind <> target.cash_kind)
           OR EXISTS (
                SELECT 1 FROM public.finance_counterparties c
                WHERE c.company_id = p_company_id
                  AND c.account_code = target.code
           ) THEN
            RAISE EXCEPTION '% kontrol hesabı mevcut hesap planıyla çakışıyor.',
                target.code USING ERRCODE = '22023';
        END IF;

        IF inserted_code IS NULL AND account.cash_kind IS NOT NULL THEN
            CONTINUE;
        END IF;

        changed := changed + 1;
        IF NOT p_apply THEN CONTINUE; END IF;

        IF inserted_code IS NULL THEN
            UPDATE public.finance_accounts a
            SET cash_kind = target.cash_kind, updated_at = now()
            WHERE a.company_id = p_company_id AND a.code = target.code
              AND a.cash_kind IS NULL;
        END IF;

        INSERT INTO public.audit_logs (
            company_id,user_id,action,table_name,record_id,old_data,new_data
        )
        VALUES (
            p_company_id,actor,'finance_cash_control_initialized',
            'finance_accounts',target.code,
            CASE WHEN inserted_code IS NULL
                 THEN jsonb_build_object('cash_kind',account.cash_kind)
            END,
            jsonb_build_object(
                'code',target.code,'name',account.name,
                'cash_kind',target.cash_kind,
                'created',inserted_code IS NOT NULL
            )
        );
    END LOOP;
    RETURN changed;
END
$function$;

REVOKE ALL ON FUNCTION public.initialize_finance_cash_control_accounts(
    uuid, boolean
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.initialize_finance_cash_control_accounts(
    uuid, boolean
) TO authenticated;


DO $postflight$
DECLARE
 fn regprocedure:=
   to_regprocedure('public.initialize_finance_cash_control_accounts(uuid,boolean)');
BEGIN
 IF fn IS NULL OR has_function_privilege('anon',fn,'EXECUTE')
    OR NOT has_function_privilege('authenticated',fn,'EXECUTE')
    OR NOT (SELECT prosecdef FROM pg_proc WHERE oid=fn::oid)
    OR NOT EXISTS(
      SELECT 1 FROM pg_proc WHERE oid=fn::oid
      AND 'search_path=""'=ANY(proconfig)
    ) THEN
    RAISE EXCEPTION 'Cash control initializer authorization is unsafe';
 END IF;
END $postflight$;
COMMIT;
