-- Statement schedule and coverage receipts. No automatic bank access or passwords.
ALTER TABLE public.family_accounts
 ADD COLUMN statement_cycle_months smallint NOT NULL DEFAULT 1
 CHECK(statement_cycle_months IN (1,3));
GRANT UPDATE(statement_cycle_months) ON public.family_accounts TO authenticated;

CREATE TABLE public.family_statement_submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 account_id uuid NOT NULL,
 period_start date NOT NULL,
 period_end date NOT NULL,
 uploaded_by uuid NOT NULL REFERENCES auth.users(id),
 imported_lines integer NOT NULL CHECK(imported_lines BETWEEN 1 AND 1000),
 submitted_at timestamptz NOT NULL DEFAULT now(),
 source_type text NOT NULL DEFAULT 'manual_csv' CHECK(source_type='manual_csv'),
 UNIQUE(household_id,account_id,period_start,period_end),
 FOREIGN KEY(household_id,account_id) REFERENCES public.family_accounts(household_id,id),
 CHECK(period_start<=period_end)
);
CREATE INDEX family_statement_submission_due_idx
 ON public.family_statement_submissions(household_id,account_id,period_end DESC);
ALTER TABLE public.family_statement_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_statement_submission_read ON public.family_statement_submissions
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
REVOKE ALL ON public.family_statement_submissions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_statement_submissions TO authenticated;

CREATE FUNCTION public.confirm_family_statement_import(
 p_household_id uuid,p_account_id uuid,p_period_start date,p_period_end date,
 p_external_refs text[],p_cycle_months integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE aid uuid; kind text; count_verified integer; receipt uuid;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'No permission to confirm family statements' USING ERRCODE='42501'; END IF;
 IF p_cycle_months NOT IN (1,3) OR p_period_start IS NULL OR p_period_end IS NULL
  OR extract(day from p_period_start)<>1
  OR p_period_end<>(p_period_start+(p_cycle_months||' months')::interval-interval '1 day')::date
  OR p_period_end>(now() AT TIME ZONE 'Europe/Istanbul')::date
  OR p_period_start<date '2000-01-01'
  OR p_external_refs IS NULL OR cardinality(p_external_refs) NOT BETWEEN 1 AND 1000
 THEN RAISE EXCEPTION 'Invalid statement coverage' USING ERRCODE='22023'; END IF;
 SELECT a.id,a.kind INTO aid,kind FROM public.family_accounts a
  WHERE a.id=p_account_id AND a.household_id=p_household_id AND a.is_active
  FOR UPDATE;
 IF aid IS NULL OR kind NOT IN ('bank','credit_card')
 THEN RAISE EXCEPTION 'Active bank or card account required' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT x) FROM unnest(p_external_refs) x)<>cardinality(p_external_refs)
 THEN RAISE EXCEPTION 'Duplicate imported transaction references' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO count_verified FROM public.family_transactions t
  WHERE t.household_id=p_household_id AND t.account_id=p_account_id
    AND t.external_ref=ANY(p_external_refs)
    AND t.occurred_on BETWEEN p_period_start AND p_period_end
    AND t.recorded_by=auth.uid()
    AND t.reverses_transaction_id IS NULL;
 IF count_verified<>cardinality(p_external_refs)
 THEN RAISE EXCEPTION 'Statement entries are not in confirmed household period' USING ERRCODE='22023'; END IF;
 UPDATE public.family_accounts SET statement_cycle_months=p_cycle_months
 WHERE id=aid AND household_id=p_household_id;
 INSERT INTO public.family_statement_submissions(
  household_id,account_id,period_start,period_end,uploaded_by,imported_lines
 ) VALUES(p_household_id,p_account_id,p_period_start,p_period_end,auth.uid(),count_verified)
 RETURNING id INTO receipt;
 RETURN receipt;
END $fn$;
REVOKE ALL ON FUNCTION public.confirm_family_statement_import(uuid,uuid,date,date,text[],integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.confirm_family_statement_import(uuid,uuid,date,date,text[],integer) TO authenticated;
