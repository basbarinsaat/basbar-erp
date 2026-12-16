-- Company contract metadata registry. No contract text, uploads, lease/property
-- mutations, financial ledger entries, or automatic legal determinations.
CREATE TABLE public.company_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  contract_no text NOT NULL CHECK(contract_no ~ '^[A-Z0-9_-]{2,48}$'),
  title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 2 AND 200),
  counterparty_name text NOT NULL CHECK(char_length(btrim(counterparty_name)) BETWEEN 2 AND 200),
  category text NOT NULL CHECK(category IN ('construction','service','supply','other')),
  signed_on date,
  starts_on date,
  ends_on date,
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','terminated','completed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),UNIQUE(company_id,contract_no),
  CHECK(ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);
CREATE INDEX company_contracts_company_idx ON public.company_contracts(company_id,status,contract_no);
ALTER TABLE public.company_contracts ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_access_company_contracts(
 p_company_id uuid,p_write boolean DEFAULT false
) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(
   SELECT 1 FROM public.company_memberships cm
   JOIN public.companies c ON c.id=cm.company_id
   WHERE cm.company_id=p_company_id AND cm.user_id=auth.uid()
      AND cm.is_active AND c.is_active AND (
        cm.role IN ('owner','admin')
        OR EXISTS(
          SELECT 1 FROM public.department_memberships dm
          JOIN public.departments d ON d.id=dm.department_id AND d.company_id=dm.company_id
          WHERE dm.company_id=cm.company_id AND dm.user_id=cm.user_id
            AND dm.is_active AND d.is_active AND d.code='HUK'
            AND (p_write IS FALSE OR dm.role='manager')
        )
      )
 );
$$;
CREATE POLICY company_contracts_read ON public.company_contracts
 FOR SELECT TO authenticated USING (public.can_access_company_contracts(company_id,false));
REVOKE ALL ON TABLE public.company_contracts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.company_contracts TO authenticated;
REVOKE ALL ON FUNCTION public.can_access_company_contracts(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_access_company_contracts(uuid,boolean) TO authenticated;

CREATE FUNCTION public.create_company_contract(
 p_company_id uuid,p_contract_no text,p_title text,p_counterparty_name text,
 p_category text,p_starts_on date DEFAULT NULL,p_ends_on date DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_no text:=upper(btrim(p_contract_no));
  v_title text:=btrim(p_title);
  v_party text:=btrim(p_counterparty_name);
  v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_company_contracts(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Sözleşme kayıt yetkisi yok' USING ERRCODE='42501'; END IF;
 IF coalesce(v_no,'') !~ '^[A-Z0-9_-]{2,48}$'
 OR char_length(coalesce(v_title,'')) NOT BETWEEN 2 AND 200
 OR char_length(coalesce(v_party,'')) NOT BETWEEN 2 AND 200
 OR p_category IS NULL OR p_category NOT IN ('construction','service','supply','other')
 OR (p_starts_on IS NOT NULL AND p_ends_on IS NOT NULL AND p_ends_on<p_starts_on)
 THEN RAISE EXCEPTION 'Sözleşme kartı alanları geçersiz' USING ERRCODE='22023'; END IF;

 INSERT INTO public.company_contracts(
 company_id,contract_no,title,counterparty_name,category,starts_on,ends_on,created_by
 ) VALUES(p_company_id,v_no,v_title,v_party,p_category,p_starts_on,p_ends_on,auth.uid())
 RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'company_contract_created','company_contracts',v_id::text,
   jsonb_build_object('contract_no',v_no,'category',p_category,'status','draft'));
 RETURN v_id;
END
$$;

CREATE FUNCTION public.update_company_contract(
 p_company_id uuid,p_contract_id uuid,p_title text,p_counterparty_name text,
 p_signed_on date,p_starts_on date,p_ends_on date,p_status text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  v_title text:=btrim(p_title);
  v_party text:=btrim(p_counterparty_name);
  v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_company_contracts(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Sözleşme değiştirme yetkisi yok' USING ERRCODE='42501'; END IF;
 IF char_length(coalesce(v_title,'')) NOT BETWEEN 2 AND 200
 OR char_length(coalesce(v_party,'')) NOT BETWEEN 2 AND 200
 OR p_status IS NULL OR p_status NOT IN ('draft','active','terminated','completed')
 OR (p_starts_on IS NOT NULL AND p_ends_on IS NOT NULL AND p_ends_on<p_starts_on)
 OR (p_signed_on IS NOT NULL AND p_signed_on>(now() AT TIME ZONE 'Europe/Istanbul')::date)
 OR (p_status='active' AND p_signed_on IS NULL)
 THEN RAISE EXCEPTION 'Sözleşme tarihleri, imzası veya durumu geçersiz' USING ERRCODE='22023'; END IF;
 UPDATE public.company_contracts
 SET title=v_title,counterparty_name=v_party,signed_on=p_signed_on,
     starts_on=p_starts_on,ends_on=p_ends_on,status=p_status,updated_at=now()
 WHERE company_id=p_company_id AND id=p_contract_id
 RETURNING id INTO v_id;
 IF v_id IS NULL THEN RAISE EXCEPTION 'Şirkette sözleşme bulunamadı' USING ERRCODE='22023'; END IF;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'company_contract_updated','company_contracts',v_id::text,
   jsonb_build_object('status',p_status,'signed_on',p_signed_on,'ends_on',p_ends_on));
 RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.create_company_contract(uuid,text,text,text,text,date,date)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_company_contract(uuid,text,text,text,text,date,date) TO authenticated;
REVOKE ALL ON FUNCTION public.update_company_contract(uuid,uuid,text,text,date,date,date,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_company_contract(uuid,uuid,text,text,date,date,date,text) TO authenticated;
