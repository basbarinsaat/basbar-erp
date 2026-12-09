CREATE FUNCTION public.validate_finance_journal_accounts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    account record;
BEGIN
    IF NEW.reverses_entry_id IS NOT NULL OR EXISTS (
        SELECT 1 FROM public.finance_journal_entries j
        WHERE j.company_id = NEW.company_id AND j.source_reference = NEW.source_reference
    ) THEN
        RETURN NEW;
    END IF;

    FOR account IN
        SELECT a.is_active FROM public.finance_accounts a
        WHERE a.company_id = NEW.company_id
          AND a.code IN (NEW.debit_account, NEW.credit_account)
        ORDER BY a.code FOR SHARE
    LOOP
        IF NOT account.is_active THEN
            RAISE EXCEPTION 'Pasif bir hesaba yeni fiş kaydedilemez.' USING ERRCODE = '22023';
        END IF;
    END LOOP;
    RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION public.validate_finance_journal_accounts()
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER finance_journal_validate_accounts
    BEFORE INSERT ON public.finance_journal_entries
    FOR EACH ROW EXECUTE FUNCTION public.validate_finance_journal_accounts();
