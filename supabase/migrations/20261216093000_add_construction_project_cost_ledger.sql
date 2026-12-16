-- SECURITY: Bank confirmation has NOT been implemented.
-- The historical clear_project_cost_cheque RPC is retained solely to preserve
-- the migration signature but MUST NOT be executable by clients. Never grant
-- authenticated or anon access until verified bank evidence and independent
-- approval exist. A typed reference is NOT proof that a cheque was paid.
-- Project cost operational ledger. All changes must be tested on an isolated
-- Supabase project before the production migration is approved.
-- Management reporting only; this is not an automatic legal ledger posting.

CREATE TABLE public.construction_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  code text NOT NULL CHECK (char_length(code) BETWEEN 2 AND 64),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 200),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, id),
  UNIQUE (company_id, code)
);

CREATE TABLE public.project_cost_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  project_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('invoice','approved_work','cash_expense')),
  document_date date NOT NULL,
  currency text NOT NULL DEFAULT 'TRY' CHECK (currency IN ('TRY','USD','EUR')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  reference text NOT NULL CHECK (char_length(reference) BETWEEN 1 AND 100),
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 500),
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, project_id)
    REFERENCES public.construction_projects(company_id, id),
  UNIQUE (company_id, project_id, id),
  UNIQUE (company_id, project_id, reference)
);

CREATE TABLE public.project_cost_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  project_id uuid NOT NULL,
  document_id uuid,
  kind text NOT NULL CHECK (kind IN ('bank','cash','cheque')),
  reference text NOT NULL CHECK (char_length(reference) BETWEEN 1 AND 120),
  issue_date date NOT NULL,
  due_date date,
  cleared_date date,
  bank_clearance_reference text,
  currency text NOT NULL DEFAULT 'TRY' CHECK (currency IN ('TRY','USD','EUR')),
  amount numeric(18,2) NOT NULL CHECK (amount > 0),
  recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (company_id, project_id)
    REFERENCES public.construction_projects(company_id, id),
  FOREIGN KEY (company_id, project_id, document_id)
    REFERENCES public.project_cost_documents(company_id, project_id, id),
  UNIQUE (company_id, project_id, reference),
  CHECK ((cleared_date IS NULL AND bank_clearance_reference IS NULL)
    OR (cleared_date IS NOT NULL AND char_length(bank_clearance_reference) BETWEEN 6 AND 120)),
  CHECK (
    (kind = 'cheque' AND due_date IS NOT NULL
       AND due_date >= issue_date
       AND (cleared_date IS NULL OR cleared_date >= issue_date))
    OR
    (kind <> 'cheque' AND due_date IS NULL AND cleared_date IS NULL)
  )
);

CREATE INDEX construction_projects_company_idx
  ON public.construction_projects(company_id, created_at DESC);
CREATE INDEX project_cost_documents_project_idx
  ON public.project_cost_documents(company_id, project_id, document_date, id);
CREATE INDEX project_cost_payments_project_idx
  ON public.project_cost_payments(company_id, project_id, issue_date, id);
CREATE INDEX project_cost_payments_cheques_idx
  ON public.project_cost_payments(company_id, due_date)
  WHERE kind='cheque' AND cleared_date IS NULL;

ALTER TABLE public.construction_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_cost_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_cost_payments ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_access_project_cost(
  p_company_id uuid, p_write boolean DEFAULT false
)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT EXISTS(
    SELECT 1
    FROM public.company_memberships cm
    JOIN public.companies c ON c.id = cm.company_id
    WHERE cm.company_id=p_company_id
      AND cm.user_id=(SELECT auth.uid())
      AND cm.is_active AND c.is_active
      AND (
        cm.role IN ('owner','admin')
        OR EXISTS (
          SELECT 1
          FROM public.department_memberships dm
          JOIN public.departments d
            ON d.id=dm.department_id AND d.company_id=dm.company_id
          WHERE dm.user_id=cm.user_id AND dm.company_id=cm.company_id
            AND dm.is_active AND d.is_active
            AND d.code IN ('PRJ','FIN')
            AND (p_write IS FALSE OR dm.role='manager')
        )
      )
  );
$$;

CREATE POLICY construction_projects_read ON public.construction_projects
  FOR SELECT TO authenticated
  USING (public.can_access_project_cost(company_id, false));
CREATE POLICY project_cost_documents_read ON public.project_cost_documents
  FOR SELECT TO authenticated
  USING (public.can_access_project_cost(company_id, false));
CREATE POLICY project_cost_payments_read ON public.project_cost_payments
  FOR SELECT TO authenticated
  USING (public.can_access_project_cost(company_id, false));

REVOKE ALL ON TABLE public.construction_projects,
  public.project_cost_documents, public.project_cost_payments
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.construction_projects,
  public.project_cost_documents, public.project_cost_payments
  TO authenticated;

CREATE FUNCTION public.create_construction_project(
  p_company_id uuid, p_code text, p_name text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_code text := upper(btrim(p_code));
  v_name text := btrim(p_name);
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL
    OR public.can_access_project_cost(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Proje yazma yetkiniz yok' USING ERRCODE='42501';
  END IF;
  IF coalesce(v_code,'') !~ '^[A-Z0-9_-]{2,64}$'
    OR char_length(coalesce(v_name,'')) NOT BETWEEN 2 AND 200
  THEN
    RAISE EXCEPTION 'Geçersiz proje bilgileri' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.construction_projects(company_id,code,name,created_by)
  VALUES(p_company_id,v_code,v_name,auth.uid())
  ON CONFLICT DO NOTHING RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.construction_projects
    WHERE company_id=p_company_id AND code=v_code AND name=v_name;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Bu proje kodu başka bir kayıtta kullanılıyor'
        USING ERRCODE='23505';
    END IF;
    RETURN v_id;
  END IF;

  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES(p_company_id,auth.uid(),'construction_project_created',
    'construction_projects',v_id::text,
    jsonb_build_object('code',v_code,'name',v_name));
  RETURN v_id;
END
$$;

CREATE FUNCTION public.post_project_cost_document(
  p_company_id uuid,
  p_project_id uuid,
  p_kind text,
  p_date date,
  p_currency text,
  p_amount text,
  p_reference text,
  p_description text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_reference text := btrim(p_reference);
  v_description text := btrim(p_description);
  v_amount numeric(18,2);
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR
    public.can_access_project_cost(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Maliyet yazma yetkiniz yok' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.construction_projects
    WHERE id=p_project_id AND company_id=p_company_id AND is_active
  ) THEN
    RAISE EXCEPTION 'Aktif proje bulunamadı' USING ERRCODE='22023';
  END IF;
  IF p_kind NOT IN ('invoice','approved_work','cash_expense')
    OR p_kind IS NULL
    OR p_date IS NULL
    OR p_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
    OR p_currency NOT IN ('TRY','USD','EUR') OR p_currency IS NULL
    OR coalesce(p_amount,'') !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$'
    OR char_length(coalesce(v_reference,'')) NOT BETWEEN 1 AND 100
    OR char_length(coalesce(v_description,'')) NOT BETWEEN 1 AND 500
  THEN
    RAISE EXCEPTION 'Geçersiz maliyet kaydı' USING ERRCODE='22023';
  END IF;
  v_amount := p_amount::numeric;
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Maliyet sıfır olamaz' USING ERRCODE='22023';
  END IF;

  INSERT INTO public.project_cost_documents (
    company_id, project_id, kind, document_date,
    currency, amount, reference, description, recorded_by
  ) VALUES (
    p_company_id,p_project_id,p_kind,p_date,
    p_currency,v_amount,v_reference,v_description,auth.uid()
  ) ON CONFLICT DO NOTHING RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.project_cost_documents
    WHERE company_id=p_company_id AND project_id=p_project_id
      AND kind=p_kind AND document_date=p_date
      AND currency=p_currency AND amount=v_amount
      AND reference=v_reference AND description=v_description;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Farklı içerikle kullanılan maliyet referansı'
        USING ERRCODE='23505';
    END IF;
    RETURN v_id;
  END IF;

  -- Same economic event: one cost, one cash settlement. Never two costs.
  IF p_kind='cash_expense' THEN
    INSERT INTO public.project_cost_payments (
      company_id, project_id, document_id, kind, reference, issue_date,
      currency, amount, recorded_by
    ) VALUES (
      p_company_id,p_project_id,v_id,'cash',
      'KASA-' || v_id::text,p_date,p_currency,v_amount,auth.uid()
    );
  END IF;

  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES(p_company_id,auth.uid(),'project_cost_document_posted',
    'project_cost_documents',v_id::text,
    jsonb_build_object('project_id',p_project_id,'source',v_reference,
      'kind',p_kind,'amount',v_amount,'currency',p_currency));
  RETURN v_id;
END
$$;

CREATE FUNCTION public.post_project_cost_payment(
  p_company_id uuid,
  p_project_id uuid,
  p_document_id uuid,
  p_kind text,
  p_date date,
  p_due_date date,
  p_currency text,
  p_amount text,
  p_reference text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_reference text := btrim(p_reference);
  v_amount numeric(18,2);
  v_id uuid;
  v_doc_amount numeric(18,2);
  v_doc_currency text;
  v_allocated numeric(18,2);
BEGIN
  IF auth.uid() IS NULL OR
    public.can_access_project_cost(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Ödeme yazma yetkiniz yok' USING ERRCODE='42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.construction_projects
    WHERE company_id=p_company_id AND id=p_project_id AND is_active
  ) THEN
    RAISE EXCEPTION 'Aktif proje bulunamadı' USING ERRCODE='22023';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('bank','cash','cheque')
    OR p_date IS NULL OR p_date > (now() AT TIME ZONE 'Europe/Istanbul')::date
    OR (p_kind='cheque' AND (p_due_date IS NULL OR p_due_date<p_date))
    OR (p_kind<>'cheque' AND p_due_date IS NOT NULL)
    OR p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR')
    OR coalesce(p_amount,'') !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$'
    OR char_length(coalesce(v_reference,'')) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'Geçersiz ödeme/çek kaydı' USING ERRCODE='22023';
  END IF;
  v_amount:=p_amount::numeric;
  IF v_amount<=0 THEN
    RAISE EXCEPTION 'Sıfır ödeme olamaz' USING ERRCODE='22023';
  END IF;

  -- Two simultaneous payments cannot over-allocate the same invoice.
  IF p_document_id IS NOT NULL THEN
    SELECT amount,currency INTO v_doc_amount,v_doc_currency
    FROM public.project_cost_documents
    WHERE company_id=p_company_id AND project_id=p_project_id AND id=p_document_id
    FOR UPDATE;
    IF v_doc_amount IS NULL OR v_doc_currency<>p_currency THEN
      RAISE EXCEPTION 'Maliyet/ödeme eşleşmesi geçersiz' USING ERRCODE='22023';
    END IF;

    -- Duplicate retry: return original without counting it again.
    SELECT id INTO v_id FROM public.project_cost_payments
    WHERE company_id=p_company_id AND project_id=p_project_id
      AND reference=v_reference AND document_id=p_document_id
      AND kind=p_kind AND issue_date=p_date
      AND due_date IS NOT DISTINCT FROM p_due_date
      AND currency=p_currency AND amount=v_amount;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;

    SELECT coalesce(sum(amount),0) INTO v_allocated
    FROM public.project_cost_payments
    WHERE company_id=p_company_id AND project_id=p_project_id
      AND document_id=p_document_id;
    IF v_allocated+v_amount>v_doc_amount THEN
      RAISE EXCEPTION 'Ödeme ve çek toplamı maliyet tutarını aşıyor'
        USING ERRCODE='22023';
    END IF;
  ELSE
    -- Duplicate retry for advances.
    SELECT id INTO v_id FROM public.project_cost_payments
    WHERE company_id=p_company_id AND project_id=p_project_id
      AND reference=v_reference AND document_id IS NULL
      AND kind=p_kind AND issue_date=p_date
      AND due_date IS NOT DISTINCT FROM p_due_date
      AND currency=p_currency AND amount=v_amount;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END IF;

  INSERT INTO public.project_cost_payments (
    company_id,project_id,document_id,kind,reference,issue_date,due_date,
    currency,amount,recorded_by
  ) VALUES(
    p_company_id,p_project_id,p_document_id,p_kind,v_reference,p_date,p_due_date,
    p_currency,v_amount,auth.uid()
  ) ON CONFLICT DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Farklı içerikle kullanılan ödeme/çek referansı'
      USING ERRCODE='23505';
  END IF;

  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES(p_company_id,auth.uid(),'project_cost_payment_posted',
    'project_cost_payments',v_id::text,
    jsonb_build_object('project_id',p_project_id,'document_id',p_document_id,
      'kind',p_kind,'amount',v_amount,'currency',p_currency,'reference',v_reference));
  RETURN v_id;
END
$$;

CREATE FUNCTION public.clear_project_cost_cheque(
  p_company_id uuid, p_payment_id uuid, p_cleared_date date,
  p_bank_reference text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_record public.project_cost_payments%ROWTYPE;
  v_bank_reference text := btrim(p_bank_reference);
BEGIN
  IF auth.uid() IS NULL OR
    public.can_access_project_cost(p_company_id,true) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Çek ödeme kaydı yazma yetkiniz yok' USING ERRCODE='42501';
  END IF;
  SELECT * INTO v_record FROM public.project_cost_payments
  WHERE company_id=p_company_id AND id=p_payment_id FOR UPDATE;
  IF NOT FOUND OR v_record.kind<>'cheque'
    OR p_cleared_date IS NULL OR p_cleared_date<v_record.issue_date
    OR p_cleared_date>(now() AT TIME ZONE 'Europe/Istanbul')::date
    OR char_length(coalesce(v_bank_reference,'')) NOT BETWEEN 6 AND 120 THEN
    RAISE EXCEPTION 'Geçersiz çek ödeme tarihi veya çek kaydı' USING ERRCODE='22023';
  END IF;
  IF v_record.cleared_date IS NOT NULL THEN
    IF v_record.cleared_date=p_cleared_date
      AND v_record.bank_clearance_reference=v_bank_reference
    THEN RETURN v_record.id; END IF;
    RAISE EXCEPTION 'Çek daha önce farklı tarihte ödendi; düzeltme gerekir'
      USING ERRCODE='23505';
  END IF;
  UPDATE public.project_cost_payments
  SET cleared_date=p_cleared_date,bank_clearance_reference=v_bank_reference
  WHERE id=v_record.id;
  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES(p_company_id,auth.uid(),'project_cost_cheque_cleared',
    'project_cost_payments',v_record.id::text,
    jsonb_build_object('amount',v_record.amount,'cleared_date',p_cleared_date,
      'bank_confirmation_reference',v_bank_reference,
      'reference',v_record.reference));
  RETURN v_record.id;
END
$$;

REVOKE ALL ON FUNCTION public.can_access_project_cost(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_access_project_cost(uuid,boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.create_construction_project(uuid,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_construction_project(uuid,text,text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.post_project_cost_document(uuid,uuid,text,date,text,text,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.post_project_cost_document(uuid,uuid,text,date,text,text,text,text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.post_project_cost_payment(uuid,uuid,uuid,text,date,date,text,text,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.post_project_cost_payment(uuid,uuid,uuid,text,date,date,text,text,text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.clear_project_cost_cheque(uuid,uuid,date,text)
  FROM PUBLIC,anon,authenticated,service_role;
-- INTENTIONALLY NO GRANT: manual bank reference is not independent verification.
-- Even in a fresh install where only the project migration is installed,
-- clients cannot mark cheques as settled. The bank-import migration also
-- reasserts this revoke as defense in depth.
