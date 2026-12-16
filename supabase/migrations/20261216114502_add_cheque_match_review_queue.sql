-- Cheque-to-bank-statement REVIEW QUEUE, NOT A BANK CLEARANCE.
-- Bank imported rows remain unverified. Neither proposing nor reviewing a
-- match posts a journal entry, changes a payment or clears any cheque.
-- Production migration intentionally NOT applied until full reconciliation.

ALTER TABLE public.project_cost_payments
  ADD CONSTRAINT project_cost_payments_company_project_id_uq
  UNIQUE (company_id,project_id,id);

CREATE TABLE public.project_cheque_match_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  project_id uuid NOT NULL,
  cheque_payment_id uuid NOT NULL,
  bank_account_code text NOT NULL,
  bank_statement_row_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','reviewed_unverified','rejected')),
  proposal_note text NOT NULL
    CHECK (char_length(proposal_note) BETWEEN 10 AND 500),
  proposed_by uuid NOT NULL REFERENCES auth.users(id),
  proposed_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  FOREIGN KEY (company_id,project_id,cheque_payment_id)
    REFERENCES public.project_cost_payments(company_id,project_id,id),
  FOREIGN KEY (company_id,bank_account_code,bank_statement_row_id)
    REFERENCES public.finance_bank_statement_rows(company_id,bank_account_code,id),
  CHECK (
    (status='pending' AND reviewed_by IS NULL AND
     reviewed_at IS NULL AND review_note IS NULL)
    OR
    (status<>'pending' AND reviewed_by IS NOT NULL AND
     reviewed_at IS NOT NULL AND
     coalesce(char_length(review_note),0) BETWEEN 10 AND 500
     AND reviewed_by<>proposed_by)
  )
);

-- Two different open matches cannot reserve one cheque or bank row.
-- Rejected proposals retain their audit history but release the resources.
CREATE UNIQUE INDEX project_cheque_active_payment_idx
  ON public.project_cheque_match_reviews(company_id,cheque_payment_id)
  WHERE status IN ('pending','reviewed_unverified');
CREATE UNIQUE INDEX project_cheque_active_bank_row_idx
  ON public.project_cheque_match_reviews(company_id,bank_account_code,bank_statement_row_id)
  WHERE status IN ('pending','reviewed_unverified');
CREATE INDEX project_cheque_match_project_recent_idx
  ON public.project_cheque_match_reviews(company_id,project_id,proposed_at DESC);

ALTER TABLE public.project_cheque_match_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_cheque_match_reviews_read ON
  public.project_cheque_match_reviews FOR SELECT TO authenticated
  USING (
    public.can_access_bank_statement(company_id,false)
    AND public.can_access_project_cost(company_id,false)
  );

REVOKE ALL ON TABLE public.project_cheque_match_reviews
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.project_cheque_match_reviews TO authenticated;

CREATE FUNCTION public.propose_project_cheque_bank_match(
  p_company_id uuid,
  p_project_id uuid,
  p_cheque_payment_id uuid,
  p_bank_statement_row_id uuid,
  p_note text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $plpgsql$
DECLARE
  actor uuid := auth.uid();
  note text := btrim(p_note);
  pay public.project_cost_payments%ROWTYPE;
  bank public.finance_bank_statement_rows%ROWTYPE;
  bank_source_status text;
  match_id uuid;
BEGIN
  IF actor IS NULL
    OR public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
    OR public.can_access_project_cost(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Çek/banka mutabakatı önerme yetkiniz yok'
      USING ERRCODE='42501';
  END IF;
  IF char_length(coalesce(note,'')) NOT BETWEEN 10 AND 500
    OR p_project_id IS NULL OR p_cheque_payment_id IS NULL
    OR p_bank_statement_row_id IS NULL
  THEN
    RAISE EXCEPTION 'Mutabakat notu veya kayıt kimliği geçersiz'
      USING ERRCODE='22023';
  END IF;

  SELECT * INTO pay FROM public.project_cost_payments
  WHERE company_id=p_company_id AND project_id=p_project_id
    AND id=p_cheque_payment_id FOR UPDATE;

  IF NOT FOUND OR pay.kind<>'cheque' OR pay.cleared_date IS NOT NULL THEN
    RAISE EXCEPTION 'Sadece ödenmemiş verilen çekler eşleştirilebilir'
      USING ERRCODE='22023';
  END IF;

  SELECT * INTO bank
  FROM public.finance_bank_statement_rows
  WHERE id=p_bank_statement_row_id AND company_id=p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Banka hareketi bulunamadı'
      USING ERRCODE='22023';
  END IF;
  SELECT source_status INTO bank_source_status
  FROM public.finance_bank_statement_imports
  WHERE id=bank.import_id AND company_id=p_company_id
    AND bank_account_code=bank.bank_account_code;

  IF bank_source_status<>'unverified'
    OR bank.signed_amount>=0
    OR bank.signed_amount <> -pay.amount
    OR bank.currency<>pay.currency
    OR bank.transaction_date<pay.issue_date
    OR bank.transaction_date>(now() AT TIME ZONE 'Europe/Istanbul')::date
  THEN
    RAISE EXCEPTION 'Banka çıkışı ile çekin tutar/tarih/para birimi uyuşmuyor'
      USING ERRCODE='22023';
  END IF;

  -- Same active pair: retry returns its original identity, no new audit.
  SELECT id INTO match_id FROM public.project_cheque_match_reviews
  WHERE company_id=p_company_id AND project_id=p_project_id
    AND cheque_payment_id=p_cheque_payment_id
    AND bank_statement_row_id=p_bank_statement_row_id
    AND status IN ('pending','reviewed_unverified');
  IF match_id IS NOT NULL THEN RETURN match_id; END IF;

  INSERT INTO public.project_cheque_match_reviews(
    company_id,project_id,cheque_payment_id,bank_account_code,
    bank_statement_row_id,status,proposal_note,proposed_by
  ) VALUES (
    p_company_id,p_project_id,p_cheque_payment_id,bank.bank_account_code,
    p_bank_statement_row_id,'pending',note,actor
  ) RETURNING id INTO match_id;

  INSERT INTO public.audit_logs(
    company_id,user_id,action,table_name,record_id,new_data
  ) VALUES (
    p_company_id,actor,'project_cheque_bank_match_proposed',
    'project_cheque_match_reviews',match_id::text,
    jsonb_build_object('project_id',p_project_id,
      'cheque_payment_id',p_cheque_payment_id,
      'bank_statement_row_id',p_bank_statement_row_id,
      'bank_account_code',bank.bank_account_code,
      'statement_source_status','unverified')
  );
  RETURN match_id;
END
$plpgsql$;

CREATE FUNCTION public.review_project_cheque_bank_match(
  p_company_id uuid,
  p_match_id uuid,
  p_decision text,
  p_note text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $plpgsql$
DECLARE
  actor uuid := auth.uid();
  note text := btrim(p_note);
  candidate public.project_cheque_match_reviews%ROWTYPE;
  pay public.project_cost_payments%ROWTYPE;
BEGIN
  IF actor IS NULL
    OR public.can_access_bank_statement(p_company_id,true) IS DISTINCT FROM true
    OR public.can_access_project_cost(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Çek/banka inceleme yetkiniz yok'
      USING ERRCODE='42501';
  END IF;

  IF p_decision NOT IN ('reviewed_unverified','rejected') OR p_decision IS NULL
     OR char_length(coalesce(note,'')) NOT BETWEEN 10 AND 500 THEN
    RAISE EXCEPTION 'İnceleme sonucu veya açıklaması geçersiz'
      USING ERRCODE='22023';
  END IF;

  SELECT * INTO candidate FROM public.project_cheque_match_reviews
  WHERE id=p_match_id AND company_id=p_company_id FOR UPDATE;
  IF NOT FOUND OR candidate.status<>'pending' THEN
    RAISE EXCEPTION 'İncelenecek açık öneri bulunmuyor'
      USING ERRCODE='22023';
  END IF;
  IF candidate.proposed_by=actor THEN
    RAISE EXCEPTION 'Öneriyi oluşturan kişi ikinci incelemeyi yapamaz'
      USING ERRCODE='42501';
  END IF;
  SELECT * INTO pay FROM public.project_cost_payments
  WHERE id=candidate.cheque_payment_id AND company_id=p_company_id
    AND project_id=candidate.project_id FOR UPDATE;
  IF NOT FOUND OR pay.cleared_date IS NOT NULL OR pay.kind<>'cheque' THEN
    RAISE EXCEPTION 'Çek durumu değişmiş; inceleme tamamlanamaz'
      USING ERRCODE='22023';
  END IF;

  UPDATE public.project_cheque_match_reviews
  SET status=p_decision,review_note=note,reviewed_by=actor,reviewed_at=now()
  WHERE id=candidate.id;

  INSERT INTO public.audit_logs(
    company_id,user_id,action,table_name,record_id,new_data
  ) VALUES (
    p_company_id,actor,'project_cheque_bank_match_reviewed',
    'project_cheque_match_reviews',candidate.id::text,
    jsonb_build_object('decision',p_decision,
      'bank_confirmation',false,'cheque_cleared',false,
      'reviewed_by',actor)
  );
  RETURN candidate.id;
END
$plpgsql$;

REVOKE ALL ON FUNCTION public.propose_project_cheque_bank_match(
  uuid,uuid,uuid,uuid,text
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.propose_project_cheque_bank_match(
  uuid,uuid,uuid,uuid,text
) TO authenticated;

REVOKE ALL ON FUNCTION public.review_project_cheque_bank_match(
  uuid,uuid,text,text
) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.review_project_cheque_bank_match(
  uuid,uuid,text,text
) TO authenticated;

-- Defense in depth: no user-callable manual clearance RPC.
REVOKE ALL ON FUNCTION public.clear_project_cost_cheque(
  uuid,uuid,date,text
) FROM PUBLIC,anon,authenticated,service_role;
