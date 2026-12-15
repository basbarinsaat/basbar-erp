-- Private IBAN details and internal bank/card relationship. Never store card PAN or CVV.
CREATE TABLE public.family_account_bank_details (
 household_id uuid NOT NULL,
 account_id uuid PRIMARY KEY,
 bank_code text NOT NULL CHECK (bank_code IN
  ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')),
 branch_name text NOT NULL DEFAULT '' CHECK (length(branch_name)<=160),
 iban text CHECK (iban IS NULL OR iban ~ '^TR[0-9]{24}$'),
 card_last4 text CHECK (card_last4 IS NULL OR card_last4 ~ '^[0-9]{4}
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 card_first4 text CHECK (card_first4 IS NULL OR card_first4 ~ '^[0-9]{4}
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}$'
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}$'
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;

    OR p_card_first4 IS NULL OR p_card_first4 !~ '^[0-9]{4}
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 card_first4 text CHECK (card_first4 IS NULL OR card_first4 ~ '^[0-9]{4}
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}$'
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}$'
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;

   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 card_first4 text CHECK (card_first4 IS NULL OR card_first4 ~ '^[0-9]{4}
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}$'
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;

    OR p_card_first4 IS NULL OR p_card_first4 !~ '^[0-9]{4}
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}$'
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;

   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
),
 parent_bank_account_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 FOREIGN KEY(household_id,parent_bank_account_id) REFERENCES public.family_accounts(household_id,id)
);
ALTER TABLE public.family_account_bank_details ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_account_bank_details_read ON public.family_account_bank_details
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,true));
REVOKE ALL ON public.family_account_bank_details FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_account_bank_details TO authenticated;

-- Atomic account + metadata creation so we do not leave unlinked half-records.
CREATE FUNCTION public.create_family_bank_card(
 p_household uuid,p_owner uuid,p_kind text,p_label text,
 p_bank_code text,p_bank_name text,p_branch text,p_iban text,
 p_card_last4 text,p_card_first4 text,p_parent_bank_account uuid,p_currency text,
 p_opening_balance numeric,p_credit_limit numeric,
 p_statement_day integer,p_due_day integer,p_statement_cycle integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE result_id uuid; parent_kind text; parent_bank text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family account write access denied' USING ERRCODE='42501'; END IF;
 IF p_kind NOT IN ('bank','credit_card')
  OR p_bank_code NOT IN ('garanti','yapi_kredi','ziraat','enpara','isbank','akbank','vakifbank','halkbank','qnb','denizbank','teb','kuveyt_turk','other')
  OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_label IS NULL OR length(btrim(p_label)) NOT BETWEEN 2 AND 160
  OR p_bank_name IS NULL OR length(btrim(p_bank_name)) NOT BETWEEN 2 AND 160
  OR length(coalesce(p_branch,''))>160
  OR p_opening_balance IS NULL OR abs(p_opening_balance)>100000000000
  OR (p_credit_limit IS NOT NULL AND p_credit_limit<0)
  OR (p_statement_day IS NOT NULL AND p_statement_day NOT BETWEEN 1 AND 28)
  OR (p_due_day IS NOT NULL AND p_due_day NOT BETWEEN 1 AND 28)
  OR p_statement_cycle NOT IN (1,3)
 THEN RAISE EXCEPTION 'Invalid bank/card record' USING ERRCODE='22023'; END IF;
 IF p_owner IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM public.family_people WHERE id=p_owner AND household_id=p_household)
 THEN RAISE EXCEPTION 'Account holder outside household' USING ERRCODE='22023'; END IF;
 IF p_kind='bank' THEN
  IF p_iban IS NULL OR p_iban !~ '^TR[0-9]{24}$'
    OR p_card_last4 IS NOT NULL OR p_card_first4 IS NOT NULL OR p_parent_bank_account IS NOT NULL
  THEN RAISE EXCEPTION 'Valid Turkish IBAN required only for bank account' USING ERRCODE='22023'; END IF;
 ELSE
  IF p_card_last4 IS NULL OR p_card_last4 !~ '^[0-9]{4}
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;

    OR p_card_first4 IS NULL OR p_card_first4 !~ '^[0-9]{4}
   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;

   OR p_iban IS NOT NULL
  THEN RAISE EXCEPTION 'Card last four digits required; full card number is not stored' USING ERRCODE='22023'; END IF;
  IF p_parent_bank_account IS NOT NULL THEN
   SELECT a.kind,d.bank_code INTO parent_kind,parent_bank
   FROM public.family_accounts a
   JOIN public.family_account_bank_details d ON d.account_id=a.id AND d.household_id=a.household_id
   WHERE a.household_id=p_household AND a.id=p_parent_bank_account;
   IF parent_kind IS DISTINCT FROM 'bank' OR parent_bank IS DISTINCT FROM p_bank_code
   THEN RAISE EXCEPTION 'Card must be linked to bank account at same bank and family' USING ERRCODE='22023'; END IF;
  END IF;
 END IF;
 INSERT INTO public.family_accounts(household_id,owner_person_id,kind,label,institution,
  currency,opening_balance,credit_limit,statement_day,due_day,statement_cycle_months)
 VALUES(p_household,p_owner,p_kind,btrim(p_label),btrim(p_bank_name),
  p_currency,p_opening_balance,p_credit_limit,p_statement_day,p_due_day,p_statement_cycle)
 RETURNING id INTO result_id;
 INSERT INTO public.family_account_bank_details(household_id,account_id,bank_code,
  branch_name,iban,card_last4,card_first4,parent_bank_account_id)
 VALUES(p_household,result_id,p_bank_code,coalesce(btrim(p_branch),''),
  p_iban,p_card_last4,p_card_first4,p_parent_bank_account);
 RETURN result_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_bank_card(
 uuid,uuid,text,text,text,text,text,text,text,text,uuid,text,numeric,numeric,integer,integer,integer
) TO authenticated;
