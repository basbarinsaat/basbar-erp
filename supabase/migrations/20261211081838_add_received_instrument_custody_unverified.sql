-- Received cheque and note custody: DRAFT/UNVERIFIED ONLY.
-- SOURCE-CONTROL PREPARATION. Do not apply to production until isolated
-- authentication, RLS, migration/rollback and company-isolation tests pass.
-- This migration has NO bank-confirmed collection, cheque clearance,
-- settlement link, journal posting, balance or GL-recognition RPC.
--
-- Separate the physical instrument's nominal claim from real cash.
CREATE TABLE public.finance_received_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  kind text NOT NULL CHECK (kind IN ('received_cheque','received_note')),
  reference text NOT NULL CHECK (char_length(reference) BETWEEN 1 AND 100),
  counterparty text NOT NULL CHECK (char_length(counterparty) BETWEEN 1 AND 160),
  issue_date date NOT NULL,
  due_date date NOT NULL,
  currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
  nominal_amount numeric(18,2) NOT NULL CHECK (nominal_amount > 0),
  custody_status text NOT NULL DEFAULT 'unverified'
    CHECK (custody_status = 'unverified'),
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id,id),
  UNIQUE (company_id,kind,reference),
  CHECK (due_date >= issue_date)
);

-- Reject case-only duplicate physical references within each company/type.
-- Keep the original reference for faithful presentation and audit.
CREATE UNIQUE INDEX finance_received_instruments_ref_normalized_uq
  ON public.finance_received_instruments(company_id,kind,lower(btrim(reference)));

CREATE INDEX finance_received_instruments_due_idx
  ON public.finance_received_instruments(company_id,currency,due_date,id);

-- Immutable factual custody events. No "settled", "paid", "bank verified"
-- value is permitted; events cannot move money or close the document.
CREATE TABLE public.finance_received_instrument_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  instrument_id uuid NOT NULL,
  event_kind text NOT NULL
    CHECK (event_kind IN ('registered','custody_note','dispute_noted')),
  event_note text NOT NULL CHECK (char_length(event_note) BETWEEN 10 AND 500),
  actor_id uuid NOT NULL REFERENCES auth.users(id),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id,instrument_id)
    REFERENCES public.finance_received_instruments(company_id,id)
);

CREATE INDEX finance_received_instrument_events_idx
  ON public.finance_received_instrument_events(company_id,instrument_id,occurred_at,id);

ALTER TABLE public.finance_received_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_received_instrument_events ENABLE ROW LEVEL SECURITY;

-- Existing independent FIN/BNK company authorization. A PRJ-only user
-- does not automatically receive a company's received cheque portfolio.
CREATE POLICY finance_received_instruments_read
  ON public.finance_received_instruments FOR SELECT TO authenticated
  USING (public.can_access_bank_statement(company_id,false));

CREATE POLICY finance_received_instrument_events_read
  ON public.finance_received_instrument_events FOR SELECT TO authenticated
  USING (public.can_access_bank_statement(company_id,false));

REVOKE ALL ON TABLE public.finance_received_instruments,
  public.finance_received_instrument_events
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.finance_received_instruments,
  public.finance_received_instrument_events TO authenticated;

-- Company-scoped atomic entry creation, audited before returning. The
-- (company,kind,reference) unique constraint prevents concurrent duplicates.
CREATE FUNCTION public.register_received_instrument(
  p_company_id uuid,
  p_kind text,
  p_reference text,
  p_counterparty text,
  p_issue_date date,
  p_due_date date,
  p_currency text,
  p_nominal_amount numeric
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
  v_reference text := btrim(p_reference);
  v_counterparty text := btrim(p_counterparty);
BEGIN
  IF v_actor IS NULL OR
    public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Alınan çek/senet kayıt yetkiniz yok'
      USING ERRCODE='42501';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('received_cheque','received_note')
    OR char_length(coalesce(v_reference,'')) NOT BETWEEN 1 AND 100
    OR char_length(coalesce(v_counterparty,'')) NOT BETWEEN 1 AND 160
    OR p_issue_date IS NULL OR p_due_date IS NULL
    OR p_issue_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
    OR p_due_date < p_issue_date
    OR p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
    OR p_nominal_amount IS NULL OR p_nominal_amount <= 0
    OR p_nominal_amount <> trunc(p_nominal_amount,2)
    OR p_nominal_amount > 9999999999999999.99
  THEN
    RAISE EXCEPTION 'Alınan çek/senet bilgileri geçersiz'
      USING ERRCODE='22023';
  END IF;

  -- Deliberately no ON CONFLICT UPDATE: an existing instrument must never
  -- be silently rewritten. A retry with a reused reference fails safely.
  INSERT INTO public.finance_received_instruments(
    company_id,kind,reference,counterparty,issue_date,due_date,
    currency,nominal_amount,created_by
  ) VALUES (
    p_company_id,p_kind,v_reference,v_counterparty,p_issue_date,p_due_date,
    p_currency,p_nominal_amount,v_actor
  ) RETURNING id INTO v_id;

  INSERT INTO public.finance_received_instrument_events(
    company_id,instrument_id,event_kind,event_note,actor_id
  ) VALUES (
    p_company_id,v_id,'registered','Belge teslim kaydı oluşturuldu',v_actor
  );

  INSERT INTO public.audit_logs(
    company_id,user_id,action,table_name,record_id,new_data
  ) VALUES (
    p_company_id,v_actor,'received_instrument_registered',
    'finance_received_instruments',v_id::text,
    jsonb_build_object('kind',p_kind,'reference',v_reference,
      'currency',p_currency,'nominal_amount',p_nominal_amount,
      'status','unverified')
  );

  RETURN v_id;
END
$function$;

-- Custody comments do not authorize edits to nominal amount/due date/status.
CREATE FUNCTION public.note_received_instrument(
  p_company_id uuid,
  p_instrument_id uuid,
  p_kind text,
  p_note text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
  v_note text := btrim(p_note);
BEGIN
  IF v_actor IS NULL OR
    public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Alınan çek/senet olay ekleme yetkiniz yok'
      USING ERRCODE='42501';
  END IF;

  IF p_kind IS NULL OR p_kind NOT IN ('custody_note','dispute_noted')
    OR char_length(coalesce(v_note,'')) NOT BETWEEN 10 AND 500
  THEN
    RAISE EXCEPTION 'Alınan çek/senet olay açıklaması geçersiz'
      USING ERRCODE='22023';
  END IF;

  PERFORM 1 FROM public.finance_received_instruments
    WHERE company_id=p_company_id AND id=p_instrument_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bu şirkette alınan çek/senet bulunamadı'
      USING ERRCODE='22023';
  END IF;

  INSERT INTO public.finance_received_instrument_events(
    company_id,instrument_id,event_kind,event_note,actor_id
  ) VALUES (
    p_company_id,p_instrument_id,p_kind,v_note,v_actor
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_logs(
    company_id,user_id,action,table_name,record_id,new_data
  ) VALUES (
    p_company_id,v_actor,'received_instrument_event_added',
    'finance_received_instrument_events',v_id::text,
    jsonb_build_object('instrument_id',p_instrument_id,
      'kind',p_kind)
  );
  RETURN v_id;
END
$function$;

REVOKE ALL ON FUNCTION public.register_received_instrument(
  uuid,text,text,text,date,date,text,numeric
) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.note_received_instrument(
  uuid,uuid,text,text
) FROM PUBLIC,anon,authenticated,service_role;

GRANT EXECUTE ON FUNCTION public.register_received_instrument(
  uuid,text,text,text,date,date,text,numeric
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.note_received_instrument(
  uuid,uuid,text,text
) TO authenticated;

-- These are merely stored nominal documents, never cleared or collected.
COMMENT ON TABLE public.finance_received_instruments IS
  'Unverified custody records; NOT receivables, cash, or bank settlements.';
COMMENT ON TABLE public.finance_received_instrument_events IS
  'Append-only custody notes; not payment events.';
