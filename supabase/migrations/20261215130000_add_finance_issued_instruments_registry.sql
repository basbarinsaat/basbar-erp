-- BAŞBAR OUTGOING non-project instruments registry: issued only.
-- Received cheques and notes belong exclusively to finance_received_instruments.
-- No bank-confirmation state, no journal entries, no automatic cheque clearance.
-- Production deployment requires separate migration-history/back-up approval.
CREATE SCHEMA finance_issued_internal;
REVOKE ALL ON SCHEMA finance_issued_internal FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA finance_issued_internal TO authenticated;

CREATE FUNCTION finance_issued_internal.normalize_input(value text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path=''
AS $fn$
  SELECT btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$fn$;
REVOKE ALL ON FUNCTION finance_issued_internal.normalize_input(text)
 FROM PUBLIC,anon,authenticated,service_role;

CREATE TABLE public.finance_issued_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  instrument_type text NOT NULL CHECK (instrument_type IN ('cheque','promissory_note')),
  direction text NOT NULL DEFAULT 'issued' CHECK (direction = 'issued'),
  reference text NOT NULL CHECK (char_length(reference) BETWEEN 6 AND 120),
  counterparty text NOT NULL CHECK (char_length(counterparty) BETWEEN 2 AND 200),
  bank_name text CHECK (bank_name IS NULL OR char_length(bank_name) BETWEEN 2 AND 150),
  issue_date date NOT NULL CHECK (issue_date BETWEEN DATE '2005-01-01' AND DATE '9999-12-31'),
  maturity_date date NOT NULL CHECK (maturity_date BETWEEN issue_date AND DATE '9999-12-31'),
  currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
  face_amount numeric(18,2) NOT NULL CHECK (face_amount BETWEEN 0.01 AND 9999999999999999.99),
  memo text NOT NULL DEFAULT '' CHECK (char_length(memo) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','cancelled')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_at timestamptz,
  cancel_reason text,
  UNIQUE (company_id,instrument_type,direction,reference),
  CHECK ((status='open' AND cancelled_by IS NULL AND cancelled_at IS NULL AND cancel_reason IS NULL)
     OR (status='cancelled' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL
         AND cancel_reason = finance_issued_internal.normalize_input(cancel_reason)
         AND char_length(cancel_reason) BETWEEN 10 AND 500))
);
CREATE INDEX finance_instrument_due_idx ON
  public.finance_issued_instruments(company_id,currency,maturity_date)
  WHERE status='open';
ALTER TABLE public.finance_issued_instruments ENABLE ROW LEVEL SECURITY;
CREATE POLICY finance_issued_instruments_read
  ON public.finance_issued_instruments FOR SELECT TO authenticated
  USING (public.can_access_bank_statement(company_id,false));
REVOKE ALL ON TABLE public.finance_issued_instruments FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.finance_issued_instruments TO authenticated;

CREATE FUNCTION finance_issued_internal.register_instrument(
  p_company_id uuid,p_type text,p_direction text,p_reference text,
  p_counterparty text,p_bank_name text,p_issue_date date,
  p_maturity_date date,p_currency text,p_amount numeric,p_memo text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE
 actor uuid:=auth.uid();
 v_id uuid;
 v_reference text:=upper(finance_issued_internal.normalize_input(p_reference));
 v_counterparty text:=finance_issued_internal.normalize_input(p_counterparty);
 v_bank text:=nullif(finance_issued_internal.normalize_input(p_bank_name),'');
 v_memo text:=coalesce(finance_issued_internal.normalize_input(p_memo),'');
BEGIN
 IF actor IS NULL OR public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Finansal evrak kaydetme yetkiniz yok' USING ERRCODE='42501'; END IF;
 IF p_type IS NULL OR p_type NOT IN ('cheque','promissory_note')
  OR p_direction IS NULL OR p_direction <> 'issued'
  OR char_length(coalesce(v_reference,'')) NOT BETWEEN 6 AND 120
  OR char_length(coalesce(v_counterparty,'')) NOT BETWEEN 2 AND 200
  OR (v_bank IS NOT NULL AND char_length(v_bank) NOT BETWEEN 2 AND 150)
  OR p_issue_date IS NULL OR p_maturity_date IS NULL
  OR p_issue_date NOT BETWEEN DATE '2005-01-01' AND DATE '9999-12-31'
  OR p_issue_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
  OR p_maturity_date NOT BETWEEN p_issue_date AND DATE '9999-12-31'
  OR p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
  OR p_amount IS NULL OR p_amount<=0 OR p_amount>9999999999999999.99
  OR p_amount<>round(p_amount,2)
  OR char_length(v_memo)>500
 THEN RAISE EXCEPTION 'Finansal evrak alanları geçersiz' USING ERRCODE='22023'; END IF;
 INSERT INTO public.finance_issued_instruments(
  company_id,instrument_type,direction,reference,counterparty,bank_name,
  issue_date,maturity_date,currency,face_amount,memo,created_by
 ) VALUES (
  p_company_id,p_type,p_direction,v_reference,v_counterparty,v_bank,
  p_issue_date,p_maturity_date,p_currency,p_amount,v_memo,actor
 ) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES (p_company_id,actor,'finance_instrument_registered',
  'finance_issued_instruments',v_id::text,
  jsonb_build_object('instrument_type',p_type,'direction',p_direction,
   'reference',v_reference,'currency',p_currency,'face_amount',p_amount,
   'status','open'));
 RETURN v_id;
END $fn$;

CREATE FUNCTION finance_issued_internal.cancel_instrument(
 p_company_id uuid,p_instrument_id uuid,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE
 actor uuid:=auth.uid();
 v_reason text:=finance_issued_internal.normalize_input(p_reason);
 v_id uuid;
BEGIN
 IF actor IS NULL OR public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Finansal evrak iptal etme yetkiniz yok' USING ERRCODE='42501'; END IF;
 IF p_instrument_id IS NULL OR char_length(coalesce(v_reason,'')) NOT BETWEEN 10 AND 500
 THEN RAISE EXCEPTION 'İptal gerekçesi geçersiz' USING ERRCODE='22023'; END IF;
 UPDATE public.finance_issued_instruments
 SET status='cancelled',cancelled_by=actor,cancelled_at=now(),cancel_reason=v_reason
 WHERE company_id=p_company_id AND id=p_instrument_id AND status='open'
 RETURNING id INTO v_id;
 IF v_id IS NULL THEN RAISE EXCEPTION 'Açık evrak bulunamadı veya iptal edilmiş'
 USING ERRCODE='22023'; END IF;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES (p_company_id,actor,'finance_instrument_cancelled',
  'finance_issued_instruments',v_id::text,
  jsonb_build_object('status','cancelled','reason',v_reason));
 RETURN v_id;
END $fn$;

REVOKE ALL ON FUNCTION finance_issued_internal.register_instrument(uuid,text,text,text,text,text,date,date,text,numeric,text),
 finance_issued_internal.cancel_instrument(uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION finance_issued_internal.register_instrument(uuid,text,text,text,text,text,date,date,text,numeric,text),
 finance_issued_internal.cancel_instrument(uuid,uuid,text)
 TO authenticated;

CREATE FUNCTION public.register_finance_instrument(
  p_company_id uuid,p_type text,p_direction text,p_reference text,
  p_counterparty text,p_bank_name text,p_issue_date date,
  p_maturity_date date,p_currency text,p_amount numeric,p_memo text DEFAULT ''
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $fn$
  SELECT finance_issued_internal.register_instrument(
    p_company_id,p_type,p_direction,p_reference,p_counterparty,p_bank_name,
    p_issue_date,p_maturity_date,p_currency,p_amount,p_memo
  );
$fn$;

CREATE FUNCTION public.cancel_finance_instrument(
  p_company_id uuid,p_instrument_id uuid,p_reason text
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $fn$
  SELECT finance_issued_internal.cancel_instrument(p_company_id,p_instrument_id,p_reason);
$fn$;

REVOKE ALL ON FUNCTION public.register_finance_instrument(
 uuid,text,text,text,text,text,date,date,text,numeric,text
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.register_finance_instrument(
 uuid,text,text,text,text,text,date,date,text,numeric,text
) TO authenticated;
REVOKE ALL ON FUNCTION public.cancel_finance_instrument(uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.cancel_finance_instrument(uuid,uuid,text)
 TO authenticated;
