-- Site operations registry, separate from property leases and financial dues.
CREATE TABLE public.company_sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  code text NOT NULL CHECK(code ~ '^[A-Z0-9_-]{2,32}$'),
  name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 2 AND 160),
  address_note text NOT NULL DEFAULT '' CHECK(char_length(address_note)<=500),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id), UNIQUE(company_id,code)
);
CREATE TABLE public.site_service_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  site_id uuid NOT NULL,
  category text NOT NULL CHECK(category IN ('maintenance','cleaning','security','other')),
  subject text NOT NULL CHECK(char_length(btrim(subject)) BETWEEN 3 AND 200),
  description text NOT NULL DEFAULT '' CHECK(char_length(description)<=1000),
  priority text NOT NULL CHECK(priority IN ('low','normal','high')),
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved')),
  opened_on date NOT NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,site_id) REFERENCES public.company_sites(company_id,id)
);
CREATE INDEX site_service_tickets_company_idx
 ON public.site_service_tickets(company_id,site_id,status,opened_on DESC);
ALTER TABLE public.company_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_service_tickets ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_access_site_operations(p_company_id uuid,p_write boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (
  SELECT 1 FROM public.company_memberships cm
  JOIN public.companies c ON c.id=cm.company_id
  WHERE cm.company_id=p_company_id AND cm.user_id=auth.uid()
   AND cm.is_active AND c.is_active AND (
    cm.role IN ('owner','admin')
    OR EXISTS (
     SELECT 1 FROM public.department_memberships dm
     JOIN public.departments d ON d.company_id=dm.company_id AND d.id=dm.department_id
     WHERE dm.company_id=cm.company_id AND dm.user_id=cm.user_id AND
      dm.is_active AND d.is_active AND d.code='STE' AND
      (p_write IS FALSE OR dm.role='manager')
    )
   )
 );
$$;
CREATE POLICY company_sites_read ON public.company_sites FOR SELECT TO authenticated
 USING(public.can_access_site_operations(company_id,false));
CREATE POLICY site_service_tickets_read ON public.site_service_tickets FOR SELECT TO authenticated
 USING(public.can_access_site_operations(company_id,false));
REVOKE ALL ON TABLE public.company_sites,public.site_service_tickets FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.company_sites,public.site_service_tickets TO authenticated;
REVOKE ALL ON FUNCTION public.can_access_site_operations(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_access_site_operations(uuid,boolean) TO authenticated;

CREATE FUNCTION public.create_company_site(
 p_company_id uuid,p_code text,p_name text,p_address_note text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_code text:=upper(btrim(p_code));v_name text:=btrim(p_name);
 v_address text:=btrim(coalesce(p_address_note,''));v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_site_operations(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Site oluşturma yetkisi yok' USING ERRCODE='42501'; END IF;
 IF coalesce(v_code,'') !~ '^[A-Z0-9_-]{2,32}$'
   OR char_length(coalesce(v_name,'')) NOT BETWEEN 2 AND 160 OR char_length(v_address)>500
 THEN RAISE EXCEPTION 'Site kodu, adı veya açıklaması geçersiz' USING ERRCODE='22023'; END IF;
 INSERT INTO public.company_sites(company_id,code,name,address_note,created_by)
 VALUES(p_company_id,v_code,v_name,v_address,auth.uid()) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'company_site_created','company_sites',v_id::text,
  jsonb_build_object('code',v_code));
 RETURN v_id;
END
$$;

CREATE FUNCTION public.create_site_service_ticket(
 p_company_id uuid,p_site_id uuid,p_category text,p_subject text,
 p_description text,p_priority text,p_opened_on date
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 v_subject text:=btrim(p_subject);
 v_description text:=btrim(coalesce(p_description,''));
 v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_site_operations(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Site iş emri yetkisi yok' USING ERRCODE='42501'; END IF;
 IF p_category IS NULL OR p_category NOT IN ('maintenance','cleaning','security','other')
  OR char_length(coalesce(v_subject,'')) NOT BETWEEN 3 AND 200
  OR char_length(v_description)>1000
  OR p_priority IS NULL OR p_priority NOT IN ('low','normal','high')
  OR p_opened_on IS NULL OR p_opened_on>(now() AT TIME ZONE 'Europe/Istanbul')::date
 THEN RAISE EXCEPTION 'İş emri alanları geçersiz' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.company_sites
   WHERE company_id=p_company_id AND id=p_site_id AND is_active)
 THEN RAISE EXCEPTION 'Şirkette aktif site bulunamadı' USING ERRCODE='22023'; END IF;
 INSERT INTO public.site_service_tickets(
  company_id,site_id,category,subject,description,priority,opened_on,created_by
 ) VALUES(
  p_company_id,p_site_id,p_category,v_subject,v_description,p_priority,p_opened_on,auth.uid()
 ) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'site_service_ticket_created','site_service_tickets',v_id::text,
  jsonb_build_object('site_id',p_site_id,'category',p_category,'priority',p_priority));
 RETURN v_id;
END
$$;

CREATE FUNCTION public.set_site_service_ticket_status(
 p_company_id uuid,p_ticket_id uuid,p_status text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_site_operations(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Site iş emri yönetim yetkisi yok' USING ERRCODE='42501'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('open','in_progress','resolved')
 THEN RAISE EXCEPTION 'İş emri durumu geçersiz' USING ERRCODE='22023'; END IF;
 UPDATE public.site_service_tickets SET status=p_status,updated_at=now()
 WHERE company_id=p_company_id AND id=p_ticket_id RETURNING id INTO v_id;
 IF v_id IS NULL THEN RAISE EXCEPTION 'Bu şirkette iş emri bulunamadı' USING ERRCODE='22023'; END IF;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'site_service_ticket_status_updated',
  'site_service_tickets',v_id::text,jsonb_build_object('status',p_status));
 RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.create_company_site(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_company_site(uuid,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_site_service_ticket(uuid,uuid,text,text,text,text,date)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_site_service_ticket(uuid,uuid,text,text,text,text,date) TO authenticated;
REVOKE ALL ON FUNCTION public.set_site_service_ticket_status(uuid,uuid,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_site_service_ticket_status(uuid,uuid,text) TO authenticated;
