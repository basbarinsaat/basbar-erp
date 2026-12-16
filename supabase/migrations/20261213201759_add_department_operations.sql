-- Public RPCs are invokers; the checked write implementation stays outside the API schema.
CREATE SCHEMA operations_internal;
REVOKE ALL ON SCHEMA operations_internal FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA operations_internal TO authenticated;

CREATE FUNCTION operations_internal.normalize_input(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
SET search_path = ''
AS $function$
    -- The same whitespace set as String.trim() in the application.
    SELECT btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
$function$;

REVOKE ALL ON FUNCTION operations_internal.normalize_input(text)
    FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.operations_work_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL REFERENCES public.companies(id),
    department_code text NOT NULL,
    kind text NOT NULL,
    title text NOT NULL CHECK (title = operations_internal.normalize_input(title) AND char_length(title) BETWEEN 1 AND 160),
    reference text NOT NULL CHECK (reference = operations_internal.normalize_input(reference) AND char_length(reference) BETWEEN 1 AND 120),
    details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 1200),
    due_date date CHECK (due_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','closed','cancelled')),
    version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    UNIQUE (company_id, department_code, reference),
    CHECK (
        (department_code = 'STE' AND kind IN ('maintenance','inspection','resident_request'))
        OR (department_code = 'IK' AND kind IN ('onboarding','leave','training'))
        OR (department_code = 'HUK' AND kind IN ('contract','litigation','compliance'))
        OR (department_code = 'BT' AND kind IN ('incident','access_review','maintenance'))
    )
);

CREATE INDEX operations_work_items_company_department_recent_idx
    ON public.operations_work_items (company_id, department_code, created_at DESC, id DESC);

CREATE INDEX operations_work_items_company_open_due_idx
    ON public.operations_work_items (company_id, due_date, id)
    WHERE status IN ('open','in_progress') AND due_date IS NOT NULL;

CREATE FUNCTION public.can_access_operations_work_items(
    p_company_id uuid, p_department_code text, p_write boolean
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT p_department_code IS NOT NULL
       AND p_department_code IN ('STE','IK','HUK','BT')
       AND p_write IS NOT NULL
       AND EXISTS (
           SELECT 1
           FROM public.company_memberships m
           JOIN public.companies c ON c.id = m.company_id AND c.is_active
           WHERE m.company_id = p_company_id
             AND m.user_id = (SELECT auth.uid())
             AND m.is_active
             AND (
                 m.role IN ('owner','admin')
                 OR EXISTS (
                     SELECT 1
                     FROM public.department_memberships dm
                     JOIN public.departments d
                       ON d.company_id = dm.company_id AND d.id = dm.department_id
                     WHERE dm.company_id = m.company_id AND dm.user_id = m.user_id
                       AND dm.is_active AND d.is_active AND d.code = p_department_code
                       AND (NOT p_write OR dm.role = 'manager')
                 )
             )
       );
$function$;

REVOKE ALL ON FUNCTION public.can_access_operations_work_items(uuid, text, boolean)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_access_operations_work_items(uuid, text, boolean) TO authenticated;

ALTER TABLE public.operations_work_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY operations_work_items_read ON public.operations_work_items
    FOR SELECT TO authenticated
    USING (public.can_access_operations_work_items(company_id, department_code, false));
REVOKE ALL ON TABLE public.operations_work_items FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.operations_work_items TO authenticated;

CREATE FUNCTION operations_internal.create_work_item(
    p_company_id uuid, p_department_code text, p_kind text, p_title text,
    p_reference text, p_details text, p_due_date date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    normalized_title text := operations_internal.normalize_input(p_title);
    normalized_reference text := operations_internal.normalize_input(p_reference);
    normalized_details text := coalesce(operations_internal.normalize_input(p_details), '');
    item public.operations_work_items%ROWTYPE;
BEGIN
    IF actor IS NULL OR public.can_access_operations_work_items(
        p_company_id, p_department_code, true
    ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Bu departmana iş kaydı ekleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;

    IF coalesce(char_length(normalized_title), 0) NOT BETWEEN 1 AND 160
       OR coalesce(char_length(normalized_reference), 0) NOT BETWEEN 1 AND 120
       OR char_length(normalized_details) > 1200
       OR p_due_date NOT BETWEEN DATE '0001-01-01' AND DATE '9999-12-31'
       OR p_kind IS NULL OR NOT (
           (p_department_code = 'STE' AND p_kind IN ('maintenance','inspection','resident_request'))
           OR (p_department_code = 'IK' AND p_kind IN ('onboarding','leave','training'))
           OR (p_department_code = 'HUK' AND p_kind IN ('contract','litigation','compliance'))
           OR (p_department_code = 'BT' AND p_kind IN ('incident','access_review','maintenance'))
       ) THEN
        RAISE EXCEPTION 'İş kaydının başlığını, referansını, türünü ve tarihini kontrol edin.'
            USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.operations_work_items (
        company_id, department_code, kind, title, reference, details, due_date, created_by
    ) VALUES (
        p_company_id, p_department_code, p_kind, normalized_title, normalized_reference,
        normalized_details, p_due_date, actor
    )
    ON CONFLICT (company_id, department_code, reference) DO NOTHING
    RETURNING * INTO item;

    IF NOT FOUND THEN
        SELECT * INTO item FROM public.operations_work_items w
        WHERE w.company_id = p_company_id AND w.department_code = p_department_code
          AND w.reference = normalized_reference;
        IF NOT FOUND OR (item.kind, item.title, item.details, item.due_date)
             IS DISTINCT FROM (p_kind, normalized_title, normalized_details, p_due_date) THEN
            RAISE EXCEPTION 'Bu referans başka bilgilerle kayıtlı.' USING ERRCODE = '23505';
        END IF;
        RETURN item.id;
    END IF;

    INSERT INTO public.audit_logs (company_id,user_id,action,table_name,record_id,new_data)
    VALUES (p_company_id,actor,'operations_work_item_created','operations_work_items',item.id::text,
        jsonb_build_object('department_code',item.department_code,'kind',item.kind,
            'reference',item.reference,'status',item.status,'version',item.version,'due_date',item.due_date));
    RETURN item.id;
END
$function$;

CREATE FUNCTION operations_internal.transition_work_item(
    p_company_id uuid, p_department_code text, p_work_item_id uuid,
    p_expected_version integer, p_status text, p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    normalized_reason text := operations_internal.normalize_input(p_reason);
    item public.operations_work_items%ROWTYPE;
BEGIN
    IF actor IS NULL OR public.can_access_operations_work_items(
        p_company_id, p_department_code, true
    ) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Bu departmanın iş kaydını güncelleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_expected_version IS NULL OR p_expected_version < 1 OR p_status IS NULL
       OR p_status NOT IN ('in_progress','closed','cancelled')
       OR coalesce(char_length(normalized_reason), 0) NOT BETWEEN 1 AND 500 THEN
        RAISE EXCEPTION 'Geçerli bir durum ve 1–500 karakterlik gerekçe girin.'
            USING ERRCODE = '22023';
    END IF;

    SELECT * INTO item FROM public.operations_work_items w
    WHERE w.company_id = p_company_id AND w.department_code = p_department_code
      AND w.id = p_work_item_id
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'İş kaydı bulunamadı.' USING ERRCODE = 'P0002';
    END IF;
    IF item.version <> p_expected_version THEN
        RAISE EXCEPTION 'İş kaydı değişti. Listeyi yenileyin.' USING ERRCODE = '40001';
    END IF;
    IF NOT (item.status = 'open' OR (item.status = 'in_progress' AND p_status IN ('closed','cancelled'))) THEN
        RAISE EXCEPTION 'İş kaydı bu duruma geçirilemez.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.operations_work_items w
    SET status = p_status, version = item.version + 1, updated_at = now()
    WHERE w.company_id = p_company_id AND w.department_code = p_department_code
      AND w.id = item.id;

    INSERT INTO public.audit_logs (company_id,user_id,action,table_name,record_id,old_data,new_data)
    VALUES (p_company_id,actor,'operations_work_item_transitioned','operations_work_items',item.id::text,
        jsonb_build_object('department_code',item.department_code,'status',item.status,'version',item.version),
        jsonb_build_object('department_code',item.department_code,'reference',item.reference,
            'status',p_status,'version',item.version + 1,'reason',normalized_reason));
    RETURN item.id;
END
$function$;

REVOKE ALL ON FUNCTION operations_internal.create_work_item(uuid,text,text,text,text,text,date),
    operations_internal.transition_work_item(uuid,text,uuid,integer,text,text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION operations_internal.create_work_item(uuid,text,text,text,text,text,date),
    operations_internal.transition_work_item(uuid,text,uuid,integer,text,text)
    TO authenticated;

CREATE FUNCTION public.create_operations_work_item(
    p_company_id uuid, p_department_code text, p_kind text, p_title text,
    p_reference text, p_details text, p_due_date date
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT operations_internal.create_work_item(
        p_company_id,p_department_code,p_kind,p_title,p_reference,p_details,p_due_date
    );
$function$;

CREATE FUNCTION public.transition_operations_work_item(
    p_company_id uuid, p_department_code text, p_work_item_id uuid,
    p_expected_version integer, p_status text, p_reason text
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
    SELECT operations_internal.transition_work_item(
        p_company_id,p_department_code,p_work_item_id,p_expected_version,p_status,p_reason
    );
$function$;

REVOKE ALL ON FUNCTION public.create_operations_work_item(uuid,text,text,text,text,text,date),
    public.transition_operations_work_item(uuid,text,uuid,integer,text,text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_operations_work_item(uuid,text,text,text,text,text,date),
    public.transition_operations_work_item(uuid,text,uuid,integer,text,text)
    TO authenticated;
