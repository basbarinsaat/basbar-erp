-- BAŞBAR ERP / Personnel directory: company-isolated, auditable and non-payroll.
-- Independent from authentication users. No personal salary, identity numbers
-- or medical data are stored in this initial personnel directory.

CREATE TABLE public.company_employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  employee_code text NOT NULL CHECK (employee_code ~ '^[A-Z0-9_-]{2,32}$'),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 160),
  job_title text NOT NULL CHECK (char_length(btrim(job_title)) BETWEEN 2 AND 160),
  department_id uuid,
  hired_on date,
  employment_status text NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active','on_leave','departed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id),
  UNIQUE(company_id,employee_code),
  FOREIGN KEY(company_id,department_id)
    REFERENCES public.departments(company_id,id)
);

CREATE INDEX company_employees_company_status_idx
  ON public.company_employees(company_id,employment_status,employee_code);

ALTER TABLE public.company_employees ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_access_company_employees(
  p_company_id uuid, p_write boolean DEFAULT false
) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT (auth.uid() IS NOT NULL) AND EXISTS(
    SELECT 1 FROM public.company_memberships cm
    JOIN public.companies c ON c.id=cm.company_id
    WHERE cm.company_id=p_company_id AND cm.user_id=auth.uid()
      AND cm.is_active AND c.is_active AND
      (
        cm.role IN ('owner','admin')
        OR EXISTS(
          SELECT 1 FROM public.department_memberships dm
          JOIN public.departments d ON d.id=dm.department_id AND d.company_id=dm.company_id
          WHERE dm.company_id=cm.company_id AND dm.user_id=cm.user_id
            AND dm.is_active AND d.is_active AND d.code='IK'
            AND (p_write IS FALSE OR dm.role='manager')
        )
      )
  );
$$;

CREATE POLICY company_employees_read ON public.company_employees
  FOR SELECT TO authenticated
  USING (public.can_access_company_employees(company_id,false));

REVOKE ALL ON TABLE public.company_employees FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.company_employees TO authenticated;
REVOKE ALL ON FUNCTION public.can_access_company_employees(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_access_company_employees(uuid,boolean) TO authenticated;

CREATE FUNCTION public.create_company_employee(
  p_company_id uuid,p_employee_code text,p_full_name text,p_job_title text,
  p_department_id uuid DEFAULT NULL,p_hired_on date DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_code text := upper(btrim(p_employee_code));
  v_name text := btrim(p_full_name);
  v_job text := btrim(p_job_title);
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL OR
     public.can_access_company_employees(p_company_id,true) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Personel kaydı yetkisi yok' USING ERRCODE='42501'; END IF;
  IF coalesce(v_code,'') !~ '^[A-Z0-9_-]{2,32}$'
     OR char_length(coalesce(v_name,'')) NOT BETWEEN 2 AND 160
     OR char_length(coalesce(v_job,'')) NOT BETWEEN 2 AND 160
     OR (p_hired_on IS NOT NULL AND p_hired_on > (now() AT TIME ZONE 'Europe/Istanbul')::date)
  THEN RAISE EXCEPTION 'Personel kartı alanları geçersiz' USING ERRCODE='22023'; END IF;
  IF p_department_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.departments d
    WHERE d.company_id=p_company_id AND d.id=p_department_id AND d.is_active
  ) THEN RAISE EXCEPTION 'Departman bu şirkette aktif değil' USING ERRCODE='22023'; END IF;

  INSERT INTO public.company_employees (
    company_id,employee_code,full_name,job_title,department_id,hired_on,created_by
  ) VALUES(
    p_company_id,v_code,v_name,v_job,p_department_id,p_hired_on,auth.uid()
  ) RETURNING id INTO v_id;
  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES(p_company_id,auth.uid(),'company_employee_created','company_employees',
    v_id::text,jsonb_build_object('employee_code',v_code,'status','active'));
  RETURN v_id;
END
$$;

CREATE FUNCTION public.update_company_employee(
  p_company_id uuid,p_employee_id uuid,p_full_name text,p_job_title text,
  p_department_id uuid,p_hired_on date,p_employment_status text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_name text := btrim(p_full_name);
  v_job text := btrim(p_job_title);
  v_updated uuid;
BEGIN
  IF auth.uid() IS NULL OR
     public.can_access_company_employees(p_company_id,true) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Personel güncelleme yetkisi yok' USING ERRCODE='42501'; END IF;
  IF char_length(coalesce(v_name,'')) NOT BETWEEN 2 AND 160
     OR char_length(coalesce(v_job,'')) NOT BETWEEN 2 AND 160
     OR p_employment_status IS NULL
     OR p_employment_status NOT IN ('active','on_leave','departed')
     OR (p_hired_on IS NOT NULL AND p_hired_on > (now() AT TIME ZONE 'Europe/Istanbul')::date)
  THEN RAISE EXCEPTION 'Personel alanları geçersiz' USING ERRCODE='22023'; END IF;
  IF p_department_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM public.departments d
    WHERE d.company_id=p_company_id AND d.id=p_department_id AND d.is_active
  ) THEN RAISE EXCEPTION 'Departman bu şirkette aktif değil' USING ERRCODE='22023'; END IF;
  UPDATE public.company_employees
    SET full_name=v_name,job_title=v_job,department_id=p_department_id,
        hired_on=p_hired_on,employment_status=p_employment_status,
        updated_at=now()
    WHERE company_id=p_company_id AND id=p_employee_id
    RETURNING id INTO v_updated;
  IF v_updated IS NULL THEN RAISE EXCEPTION 'Şirkette personel bulunamadı' USING ERRCODE='22023'; END IF;
  INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
  VALUES(p_company_id,auth.uid(),'company_employee_updated','company_employees',
    v_updated::text,jsonb_build_object('status',p_employment_status));
  RETURN v_updated;
END
$$;

REVOKE ALL ON FUNCTION public.create_company_employee(uuid,text,text,text,uuid,date)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_company_employee(uuid,text,text,text,uuid,date)
  TO authenticated;
REVOKE ALL ON FUNCTION public.update_company_employee(uuid,uuid,text,text,uuid,date,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.update_company_employee(uuid,uuid,text,text,uuid,date,text)
  TO authenticated;
