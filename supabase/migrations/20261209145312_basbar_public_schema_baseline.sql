-- BAŞBAR ERP public schema baseline. Application objects only; no row data.
SET LOCAL search_path TO public, extensions;
SET LOCAL check_function_bodies = off;

CREATE TABLE public."audit_logs" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid,
  "user_id" uuid,
  "department_id" uuid,
  "action" text NOT NULL,
  "table_name" text,
  "record_id" text,
  "old_data" jsonb,
  "new_data" jsonb,
  "description" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."companies" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "legal_name" text,
  "tax_number" text,
  "tax_office" text,
  "mersis_number" text,
  "trade_registry_number" text,
  "establishment_date" date,
  "capital" numeric(18,2),
  "address" text,
  "phone" text,
  "email" text,
  "website" text,
  "logo_url" text
);

CREATE TABLE public."company_memberships" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."department_memberships" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "department_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."departments" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "name" text NOT NULL,
  "code" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."lease_contracts" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "property_id" uuid NOT NULL,
  "tenant_id" uuid NOT NULL,
  "contract_code" text NOT NULL,
  "signature_date" date,
  "start_date" date NOT NULL,
  "end_date" date,
  "monthly_rent" numeric(18,2) NOT NULL,
  "currency" text DEFAULT 'TRY'::text NOT NULL,
  "vat_type" text DEFAULT 'unknown'::text NOT NULL,
  "vat_rate" numeric(5,2),
  "payment_day" integer,
  "payment_frequency" text DEFAULT 'monthly'::text NOT NULL,
  "deposit_amount" numeric(18,2),
  "deposit_currency" text,
  "guarantee_amount" numeric(18,2),
  "guarantee_currency" text,
  "guarantee_description" text,
  "next_increase_date" date,
  "increase_type" text DEFAULT 'unknown'::text NOT NULL,
  "increase_rate" numeric(7,2),
  "status" text DEFAULT 'draft'::text NOT NULL,
  "termination_date" date,
  "termination_reason" text,
  "notes" text,
  "source_reference" text,
  "verified_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."properties" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "property_code" text NOT NULL,
  "name" text NOT NULL,
  "project_name" text,
  "property_type" text NOT NULL,
  "province" text,
  "district" text,
  "neighborhood" text,
  "block_number" text,
  "parcel_number" text,
  "building_block" text,
  "floor_number" text,
  "independent_unit_number" text,
  "address" text,
  "gross_area" numeric(12,2),
  "net_area" numeric(12,2),
  "room_count" text,
  "acquisition_date" date,
  "acquisition_cost" numeric(18,2),
  "book_value" numeric(18,2),
  "market_value" numeric(18,2),
  "valuation_date" date,
  "expected_monthly_rent" numeric(18,2),
  "currency" text DEFAULT 'TRY'::text NOT NULL,
  "status" text DEFAULT 'unknown'::text NOT NULL,
  "notes" text,
  "source_reference" text,
  "verified_at" timestamp with time zone,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."rent_accruals" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "lease_id" uuid NOT NULL,
  "accrual_code" text NOT NULL,
  "period_start" date NOT NULL,
  "period_end" date NOT NULL,
  "accrual_date" date NOT NULL,
  "due_date" date NOT NULL,
  "currency" text DEFAULT 'TRY'::text NOT NULL,
  "net_amount" numeric(18,2) NOT NULL,
  "vat_rate" numeric(5,2) NOT NULL,
  "vat_amount" numeric(18,2) NOT NULL,
  "gross_amount" numeric(18,2) GENERATED ALWAYS AS ((net_amount + vat_amount)) STORED,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "generation_type" text DEFAULT 'manual'::text NOT NULL,
  "cancellation_reason" text,
  "cancelled_at" timestamp with time zone,
  "notes" text,
  "source_reference" text,
  "posted_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."rent_collection_allocations" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "lease_id" uuid NOT NULL,
  "collection_id" uuid NOT NULL,
  "accrual_id" uuid NOT NULL,
  "currency" text NOT NULL,
  "amount" numeric(18,2) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."rent_collections" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "lease_id" uuid NOT NULL,
  "collection_code" text NOT NULL,
  "collection_date" date NOT NULL,
  "amount" numeric(18,2) NOT NULL,
  "currency" text DEFAULT 'TRY'::text NOT NULL,
  "payment_method" text NOT NULL,
  "bank_reference" text,
  "description" text,
  "source_reference" text,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "posted_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone,
  "cancellation_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."rent_increases" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "lease_id" uuid NOT NULL,
  "increase_code" text NOT NULL,
  "effective_date" date NOT NULL,
  "previous_rent" numeric(18,2) NOT NULL,
  "new_rent" numeric(18,2) NOT NULL,
  "increase_rate" numeric(30,6) GENERATED ALWAYS AS (round((((new_rent - previous_rent) / previous_rent) * (100)::numeric), 6)) STORED,
  "currency" text DEFAULT 'TRY'::text NOT NULL,
  "increase_type" text NOT NULL,
  "reference_rate" numeric(9,4),
  "next_increase_date" date,
  "source_reference" text,
  "description" text,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "approved_by" uuid,
  "approved_at" timestamp with time zone,
  "applied_by" uuid,
  "applied_at" timestamp with time zone,
  "cancelled_at" timestamp with time zone,
  "cancellation_reason" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public."tenants" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "tenant_code" text NOT NULL,
  "tenant_type" text NOT NULL,
  "name" text NOT NULL,
  "identity_number" text,
  "tax_number" text,
  "tax_office" text,
  "authorized_person" text,
  "phone" text,
  "email" text,
  "address" text,
  "notes" text,
  "source_reference" text,
  "verified_at" timestamp with time zone,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE VIEW public."rent_accrual_balances" WITH (security_invoker=true, security_barrier=true) AS
SELECT a.id AS accrual_id,
    a.company_id,
    a.lease_id,
    a.accrual_code,
    a.period_start,
    a.period_end,
    a.due_date,
    a.currency,
    a.net_amount,
    a.vat_amount,
    a.gross_amount,
    COALESCE(p.paid_amount, (0)::numeric) AS paid_amount,
    (a.gross_amount - COALESCE(p.paid_amount, (0)::numeric)) AS remaining_amount,
        CASE
            WHEN (COALESCE(p.paid_amount, (0)::numeric) >= a.gross_amount) THEN 'paid'::text
            WHEN (COALESCE(p.paid_amount, (0)::numeric) > (0)::numeric) THEN 'partial'::text
            ELSE 'unpaid'::text
        END AS payment_status,
        CASE
            WHEN (((a.gross_amount - COALESCE(p.paid_amount, (0)::numeric)) > (0)::numeric) AND (a.due_date < ((now() AT TIME ZONE 'Europe/Istanbul'::text))::date)) THEN true
            ELSE false
        END AS is_overdue,
        CASE
            WHEN ((a.gross_amount - COALESCE(p.paid_amount, (0)::numeric)) > (0)::numeric) THEN GREATEST(0, (((now() AT TIME ZONE 'Europe/Istanbul'::text))::date - a.due_date))
            ELSE 0
        END AS overdue_days
   FROM (rent_accruals a
     LEFT JOIN ( SELECT al.company_id,
            al.accrual_id,
            sum(al.amount) AS paid_amount
           FROM (rent_collection_allocations al
             JOIN rent_collections c ON (((c.id = al.collection_id) AND (c.company_id = al.company_id))))
          WHERE (c.status = 'posted'::text)
          GROUP BY al.company_id, al.accrual_id) p ON (((p.company_id = a.company_id) AND (p.accrual_id = a.id))))
  WHERE (a.status = 'posted'::text);

CREATE VIEW public."rent_collection_balances" WITH (security_invoker=true, security_barrier=true) AS
SELECT c.id AS collection_id,
    c.company_id,
    c.lease_id,
    c.collection_code,
    c.collection_date,
    c.currency,
    c.payment_method,
    c.amount,
    COALESCE(p.allocated_amount, (0)::numeric) AS allocated_amount,
    (c.amount - COALESCE(p.allocated_amount, (0)::numeric)) AS available_amount,
        CASE
            WHEN (COALESCE(p.allocated_amount, (0)::numeric) >= c.amount) THEN 'allocated'::text
            WHEN (COALESCE(p.allocated_amount, (0)::numeric) > (0)::numeric) THEN 'partial'::text
            ELSE 'unallocated'::text
        END AS allocation_status
   FROM (rent_collections c
     LEFT JOIN ( SELECT rent_collection_allocations.company_id,
            rent_collection_allocations.collection_id,
            sum(rent_collection_allocations.amount) AS allocated_amount
           FROM rent_collection_allocations
          GROUP BY rent_collection_allocations.company_id, rent_collection_allocations.collection_id) p ON (((p.company_id = c.company_id) AND (p.collection_id = c.id))))
  WHERE (c.status = 'posted'::text);

CREATE OR REPLACE FUNCTION public.activate_lease(p_company_id uuid, p_lease_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_lease public.lease_contracts%ROWTYPE;
    v_property_status text;
    v_tenant_active boolean;
BEGIN
    IF NOT public.can_manage_leases(p_company_id) THEN
        RAISE EXCEPTION 'Sözleşme aktifleştirme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_lease
    FROM public.lease_contracts
    WHERE id = p_lease_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sözleşme bulunamadı.';
    END IF;

    IF v_lease.status <> 'draft' THEN
        RAISE EXCEPTION 'Yalnızca taslak sözleşmeler aktifleştirilebilir.';
    END IF;

    IF v_lease.monthly_rent <= 0 THEN
        RAISE EXCEPTION 'Kira bedeli sıfırdan büyük olmalıdır.';
    END IF;

    IF v_lease.signature_date IS NULL THEN
        RAISE EXCEPTION 'Sözleşme imza tarihi belirtilmelidir.';
    END IF;

    IF v_lease.payment_day IS NULL THEN
        RAISE EXCEPTION 'Kira ödeme günü belirtilmelidir.';
    END IF;

    IF v_lease.vat_type = 'unknown' THEN
        RAISE EXCEPTION 'KDV durumu belirlenmelidir.';
    END IF;

    IF v_lease.start_date >
       (now() AT TIME ZONE 'Europe/Istanbul')::date THEN
        RAISE EXCEPTION 'Sözleşmenin başlangıç tarihi henüz gelmedi.';
    END IF;

    SELECT status
    INTO v_property_status
    FROM public.properties
    WHERE id = v_lease.property_id
      AND company_id = p_company_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Aktif taşınmaz bulunamadı.';
    END IF;

    IF v_property_status IN (
        'sold',
        'under_construction',
        'company_use'
    ) THEN
        RAISE EXCEPTION 'Taşınmazın mevcut durumu kiralamaya uygun değil.';
    END IF;

    SELECT is_active
    INTO v_tenant_active
    FROM public.tenants
    WHERE id = v_lease.tenant_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF v_tenant_active IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Kiracı aktif değil.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.lease_contracts
        WHERE company_id = p_company_id
          AND property_id = v_lease.property_id
          AND status = 'active'
          AND id <> p_lease_id
    ) THEN
        RAISE EXCEPTION 'Bu taşınmazın zaten aktif bir kira sözleşmesi var.';
    END IF;

    UPDATE public.lease_contracts
    SET status = 'active'
    WHERE id = p_lease_id
      AND company_id = p_company_id;

    UPDATE public.properties
    SET status = 'rented'
    WHERE id = v_lease.property_id
      AND company_id = p_company_id;

    RETURN p_lease_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.allocate_rent_collection(p_company_id uuid, p_collection_id uuid, p_accrual_id uuid, p_amount numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_collection public.rent_collections%ROWTYPE;
    v_accrual public.rent_accruals%ROWTYPE;

    v_collection_allocated numeric;
    v_accrual_allocated numeric;

    v_id uuid;

BEGIN

    -- Mali işlem yetkisi

    IF NOT public.can_post_rent_collections(
        p_company_id
    ) THEN

        RAISE EXCEPTION
        'Tahsilat mahsup yetkiniz yok.'
        USING ERRCODE = '42501';

    END IF;

    -- Tutar kontrolü

    IF p_amount IS NULL
       OR p_amount <= 0
       OR p_amount > 9999999999999999.99
       OR p_amount <> round(p_amount, 2)
    THEN

        RAISE EXCEPTION
        'Geçersiz mahsup tutarı.';

    END IF;

    -- Tahsilat kaydını kilitle

    SELECT *
    INTO v_collection
    FROM public.rent_collections
    WHERE company_id = p_company_id
      AND id = p_collection_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tahsilat bulunamadı.';
    END IF;

    IF v_collection.status <> 'posted' THEN

        RAISE EXCEPTION
        'Yalnızca onaylanmış tahsilatlar mahsup edilebilir.';

    END IF;

    -- Tahakkuk kaydını kilitle

    SELECT *
    INTO v_accrual
    FROM public.rent_accruals
    WHERE company_id = p_company_id
      AND id = p_accrual_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tahakkuk bulunamadı.';
    END IF;

    IF v_accrual.status <> 'posted' THEN

        RAISE EXCEPTION
        'Yalnızca onaylanmış tahakkuklara mahsup yapılabilir.';

    END IF;

    -- Sözleşme kontrolü

    IF v_collection.lease_id <> v_accrual.lease_id THEN

        RAISE EXCEPTION
        'Tahsilat ve tahakkuk farklı sözleşmelere ait.';

    END IF;

    -- Para birimi kontrolü

    IF v_collection.currency <> v_accrual.currency THEN

        RAISE EXCEPTION
        'Para birimleri birbiriyle uyumlu değil.';

    END IF;

    -- Daha önce dağıtılmış tahsilat

    SELECT coalesce(sum(amount), 0)
    INTO v_collection_allocated
    FROM public.rent_collection_allocations
    WHERE company_id = p_company_id
      AND collection_id = p_collection_id;

    IF p_amount >
        v_collection.amount - v_collection_allocated
    THEN

        RAISE EXCEPTION
        'Mahsup tutarı kullanılabilir tahsilatı aşıyor.';

    END IF;

    -- Daha önce ödenmiş kira borcu

    SELECT coalesce(sum(amount), 0)
    INTO v_accrual_allocated
    FROM public.rent_collection_allocations
    WHERE company_id = p_company_id
      AND accrual_id = p_accrual_id;

    IF p_amount >
        v_accrual.gross_amount - v_accrual_allocated
    THEN

        RAISE EXCEPTION
        'Mahsup tutarı kalan kira borcunu aşıyor.';

    END IF;

    -- Mahsup kaydı

    INSERT INTO public.rent_collection_allocations (
        company_id,
        lease_id,
        collection_id,
        accrual_id,
        currency,
        amount
    )
    VALUES (
        p_company_id,
        v_collection.lease_id,
        p_collection_id,
        p_accrual_id,
        v_collection.currency,
        p_amount
    )

    ON CONFLICT (
        company_id,
        collection_id,
        accrual_id
    )
    DO UPDATE SET
        amount =
            public.rent_collection_allocations.amount
            + EXCLUDED.amount

    RETURNING id INTO v_id;

    RETURN v_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_rent_increase(p_company_id uuid, p_increase_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_increase public.rent_increases%ROWTYPE;
    v_lease public.lease_contracts%ROWTYPE;
    v_today date;

BEGIN

    IF NOT public.can_approve_rent_increases(
        p_company_id
    ) THEN

        RAISE EXCEPTION
        'Kira artışı uygulama yetkiniz yok.'
        USING ERRCODE = '42501';

    END IF;

    v_today :=
        (now() AT TIME ZONE 'Europe/Istanbul')::date;

    SELECT *
    INTO v_increase
    FROM public.rent_increases
    WHERE company_id = p_company_id
      AND id = p_increase_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Kira artışı bulunamadı.';
    END IF;

    IF v_increase.status <> 'approved' THEN

        RAISE EXCEPTION
        'Yalnızca onaylanmış kira artışları uygulanabilir.';

    END IF;

    IF v_increase.effective_date > v_today THEN

        RAISE EXCEPTION
        'Kira artışının yürürlük tarihi henüz gelmedi.';

    END IF;

    SELECT *
    INTO STRICT v_lease
    FROM public.lease_contracts
    WHERE company_id = p_company_id
      AND id = v_increase.lease_id
    FOR UPDATE;

    IF v_lease.status <> 'active'
       OR v_lease.monthly_rent <>
          v_increase.previous_rent
       OR v_lease.currency <>
          v_increase.currency
       OR v_increase.effective_date <
          v_lease.start_date
       OR (
           v_lease.end_date IS NOT NULL
           AND v_increase.effective_date >
               v_lease.end_date
       )
    THEN

        RAISE EXCEPTION
        'Sözleşme bilgileri değişmiş. Artışı kontrol ediniz.';

    END IF;

    -- Mevcut tahakkukları koru

    IF EXISTS (
        SELECT 1
        FROM public.rent_accruals
        WHERE company_id = p_company_id
          AND lease_id = v_increase.lease_id
          AND status <> 'cancelled'
          AND period_end >= v_increase.effective_date
    ) THEN

        RAISE EXCEPTION
        'Artış tarihini kapsayan tahakkuk mevcut.';

    END IF;

    -- Artış öncesi eksik kira dönemlerini kontrol et

    IF EXISTS (
        SELECT 1
        FROM generate_series(
            date_trunc(
                'month',
                v_lease.start_date::timestamp
            ),
            v_increase.effective_date::timestamp
                - interval '1 month',
            interval '1 month'
        ) AS m(month_start)

        WHERE NOT EXISTS (
            SELECT 1
            FROM public.rent_accruals a
            WHERE a.company_id = p_company_id
              AND a.lease_id = v_increase.lease_id
              AND a.status = 'posted'
              AND a.period_start <= m.month_start::date
              AND a.period_end >= (
                  m.month_start
                  + interval '1 month'
                  - interval '1 day'
              )::date
        )
    ) THEN

        RAISE EXCEPTION
        'Artış öncesinde eksik veya onaylanmamış kira tahakkukları bulunuyor.';

    END IF;

    -- Yeni kira bedelini sözleşmeye aktar

    UPDATE public.lease_contracts
    SET monthly_rent = v_increase.new_rent,
        next_increase_date =
            v_increase.next_increase_date
    WHERE company_id = p_company_id
      AND id = v_increase.lease_id;

    -- Artışı uygulanmış olarak kaydet

    UPDATE public.rent_increases
    SET status = 'applied',
        applied_by = auth.uid(),
        applied_at = now()
    WHERE company_id = p_company_id
      AND id = p_increase_id;

    RETURN p_increase_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.approve_rent_increase(p_company_id uuid, p_increase_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_increase public.rent_increases%ROWTYPE;
    v_lease public.lease_contracts%ROWTYPE;
BEGIN

    IF NOT public.can_approve_rent_increases(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Kira artışı onaylama yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_increase
    FROM public.rent_increases
    WHERE company_id = p_company_id
      AND id = p_increase_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Kira artışı bulunamadı.';
    END IF;

    IF v_increase.status <> 'draft' THEN
        RAISE EXCEPTION
        'Yalnızca taslak artışlar onaylanabilir.';
    END IF;

    SELECT *
    INTO STRICT v_lease
    FROM public.lease_contracts
    WHERE company_id = p_company_id
      AND id = v_increase.lease_id
    FOR UPDATE;

    IF v_lease.status <> 'active'
       OR v_lease.monthly_rent <>
          v_increase.previous_rent
       OR v_lease.currency <>
          v_increase.currency
       OR v_increase.effective_date <
          v_lease.start_date
       OR (
           v_lease.end_date IS NOT NULL
           AND v_increase.effective_date >
               v_lease.end_date
       )
    THEN
        RAISE EXCEPTION
        'Sözleşme bilgileri değişmiş. Artışı kontrol ediniz.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.rent_accruals
        WHERE company_id = p_company_id
          AND lease_id = v_increase.lease_id
          AND status <> 'cancelled'
          AND period_end >= v_increase.effective_date
    ) THEN
        RAISE EXCEPTION
        'Artış tarihini kapsayan tahakkuk mevcut.';
    END IF;

    UPDATE public.rent_increases
    SET status = 'approved',
        approved_by = auth.uid(),
        approved_at = now()
    WHERE company_id = p_company_id
      AND id = p_increase_id;

    RETURN p_increase_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_company_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF OLD IS DISTINCT FROM NEW THEN
        INSERT INTO public.audit_logs (
            company_id,
            user_id,
            action,
            table_name,
            record_id,
            old_data,
            new_data
        )
        VALUES (
            NEW.id,
            auth.uid(),
            'UPDATE',
            'companies',
            NEW.id::text,
            to_jsonb(OLD),
            to_jsonb(NEW)
        );
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_lease_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_old jsonb;
    v_new jsonb;
    v_company_id uuid;
    v_record_id uuid;
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        v_old := to_jsonb(OLD) - ARRAY[
            'notes',
            'guarantee_description',
            'termination_reason',
            'source_reference',
            'updated_at'
        ];

        v_company_id := OLD.company_id;
        v_record_id := OLD.id;

    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        v_new := to_jsonb(NEW) - ARRAY[
            'notes',
            'guarantee_description',
            'termination_reason',
            'source_reference',
            'updated_at'
        ];

        v_company_id := NEW.company_id;
        v_record_id := NEW.id;

    END IF;

    INSERT INTO public.audit_logs (
        company_id,
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data,
        description
    )
    VALUES (
        v_company_id,
        auth.uid(),
        TG_OP,
        'lease_contracts',
        v_record_id::text,
        v_old,
        v_new,
        'Kira sözleşmesi işlemi'
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_rent_accrual_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_old jsonb;
    v_new jsonb;
    v_company_id uuid;
    v_record_id uuid;

BEGIN

    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        v_old := to_jsonb(OLD) - ARRAY[
            'notes',
            'source_reference',
            'cancellation_reason',
            'updated_at'
        ];

        v_company_id := OLD.company_id;
        v_record_id := OLD.id;

    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        v_new := to_jsonb(NEW) - ARRAY[
            'notes',
            'source_reference',
            'cancellation_reason',
            'updated_at'
        ];

        v_company_id := NEW.company_id;
        v_record_id := NEW.id;

    END IF;

    INSERT INTO public.audit_logs (
        company_id,
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data,
        description
    )
    VALUES (
        v_company_id,
        auth.uid(),
        TG_OP,
        'rent_accruals',
        v_record_id::text,
        v_old,
        v_new,
        'Kira tahakkuku işlemi'
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_rent_collection_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_old jsonb;
    v_new jsonb;
    v_row jsonb;

BEGIN

    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        v_old := to_jsonb(OLD) - ARRAY[
            'bank_reference',
            'description',
            'source_reference',
            'cancellation_reason',
            'updated_at'
        ];

    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        v_new := to_jsonb(NEW) - ARRAY[
            'bank_reference',
            'description',
            'source_reference',
            'cancellation_reason',
            'updated_at'
        ];

    END IF;

    v_row := coalesce(v_new, v_old);

    INSERT INTO public.audit_logs (
        company_id,
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data,
        description
    )
    VALUES (
        (v_row ->> 'company_id')::uuid,
        auth.uid(),
        TG_OP,
        TG_TABLE_NAME,
        v_row ->> 'id',
        v_old,
        v_new,
        'Kira tahsilat ve mahsup işlemi'
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_rent_increase_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_old jsonb;
    v_new jsonb;
    v_row jsonb;

BEGIN

    IF TG_OP IN ('UPDATE', 'DELETE') THEN

        v_old := to_jsonb(OLD) - ARRAY[
            'description',
            'source_reference',
            'cancellation_reason',
            'updated_at'
        ];

    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN

        v_new := to_jsonb(NEW) - ARRAY[
            'description',
            'source_reference',
            'cancellation_reason',
            'updated_at'
        ];

    END IF;

    v_row := coalesce(v_new, v_old);

    INSERT INTO public.audit_logs (
        company_id,
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data,
        description
    )
    VALUES (
        (v_row ->> 'company_id')::uuid,
        auth.uid(),
        TG_OP,
        TG_TABLE_NAME,
        v_row ->> 'id',
        v_old,
        v_new,
        'Kira artışı yönetimi'
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.audit_tenant_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_old jsonb;
    v_new jsonb;
    v_company_id uuid;
    v_record_id uuid;
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        v_old := jsonb_build_object(
            'tenant_code', OLD.tenant_code,
            'tenant_type', OLD.tenant_type,
            'is_active', OLD.is_active
        );

        v_company_id := OLD.company_id;
        v_record_id := OLD.id;
    END IF;

    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        v_new := jsonb_build_object(
            'tenant_code', NEW.tenant_code,
            'tenant_type', NEW.tenant_type,
            'is_active', NEW.is_active
        );

        v_company_id := NEW.company_id;
        v_record_id := NEW.id;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD IS NOT DISTINCT FROM NEW THEN
            RETURN NEW;
        END IF;
    END IF;

    INSERT INTO public.audit_logs (
        company_id,
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data,
        description
    )
    VALUES (
        v_company_id,
        auth.uid(),
        TG_OP,
        'tenants',
        v_record_id::text,
        v_old,
        v_new,
        'Kiracı kaydı işlemi'
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.can_approve_rent_increases(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_post_rent_accruals(
        p_company_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_leases(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_manage_tenants(p_company_id);
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_properties(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role IN ('owner', 'admin')
              OR (
                  cm.role IN ('manager', 'staff')
                  AND EXISTS (
                      SELECT 1
                      FROM public.department_memberships dm
                      JOIN public.departments d
                          ON d.id = dm.department_id
                         AND d.company_id = dm.company_id
                      WHERE dm.company_id = cm.company_id
                        AND dm.user_id = auth.uid()
                        AND dm.is_active = true
                        AND dm.role = 'manager'
                        AND d.is_active = true
                        AND d.code = 'GYM'
                  )
              )
          )
    );

$function$;

CREATE OR REPLACE FUNCTION public.can_manage_property_financials(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role = 'owner'
              OR (
                  cm.role IN ('admin', 'manager', 'staff')
                  AND EXISTS (
                      SELECT 1
                      FROM public.department_memberships dm
                      JOIN public.departments d
                          ON d.id = dm.department_id
                         AND d.company_id = dm.company_id
                      WHERE dm.company_id = cm.company_id
                        AND dm.user_id = auth.uid()
                        AND dm.is_active = true
                        AND dm.role = 'manager'
                        AND d.is_active = true
                        AND d.code = 'FIN'
                  )
              )
          )
    );

$function$;

CREATE OR REPLACE FUNCTION public.can_manage_property_status(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role = 'owner'
              OR (
                  cm.role IN ('manager', 'staff')
                  AND EXISTS (
                      SELECT 1
                      FROM public.department_memberships dm
                      JOIN public.departments d
                          ON d.id = dm.department_id
                          AND d.company_id = dm.company_id
                      WHERE dm.company_id = cm.company_id
                        AND dm.user_id = auth.uid()
                        AND dm.is_active = true
                        AND dm.role = 'manager'
                        AND d.is_active = true
                        AND d.code = 'GYM'
                  )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_rent_accruals(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role = 'owner'
              OR (
                  cm.role IN ('admin', 'manager', 'staff')
                  AND EXISTS (
                      SELECT 1
                      FROM public.department_memberships dm
                      JOIN public.departments d
                          ON d.id = dm.department_id
                          AND d.company_id = dm.company_id
                      WHERE dm.company_id = cm.company_id
                        AND dm.user_id = auth.uid()
                        AND dm.is_active = true
                        AND dm.role = 'manager'
                        AND d.is_active = true
                        AND d.code IN ('GYM', 'FIN')
                  )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_rent_collections(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role = 'owner'
              OR (
                  cm.role IN (
                      'admin',
                      'manager',
                      'staff'
                  )
                  AND EXISTS (
                      SELECT 1
                      FROM public.department_memberships dm
                      JOIN public.departments d
                          ON d.id = dm.department_id
                          AND d.company_id = dm.company_id
                      WHERE dm.company_id = cm.company_id
                        AND dm.user_id = auth.uid()
                        AND dm.is_active = true
                        AND d.is_active = true
                        AND (
                            (
                                d.code = 'FAT'
                                AND dm.role IN (
                                    'manager',
                                    'staff'
                                )
                            )
                            OR (
                                d.code = 'FIN'
                                AND dm.role = 'manager'
                            )
                        )
                  )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_rent_increases(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_manage_rent_accruals(
        p_company_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_manage_tenants(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_manage_property_status(
        p_company_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_post_rent_accruals(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role = 'owner'
              OR (
                  cm.role IN ('admin', 'manager', 'staff')
                  AND EXISTS (
                      SELECT 1
                      FROM public.department_memberships dm
                      JOIN public.departments d
                          ON d.id = dm.department_id
                          AND d.company_id = dm.company_id
                      WHERE dm.company_id = cm.company_id
                        AND dm.user_id = auth.uid()
                        AND dm.is_active = true
                        AND dm.role = 'manager'
                        AND d.is_active = true
                        AND d.code = 'FIN'
                  )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_post_rent_collections(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_post_rent_accruals(
        p_company_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_company_profile(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships m
        JOIN public.companies c
            ON c.id = m.company_id
        WHERE m.company_id = p_company_id
        AND m.user_id = (SELECT auth.uid())
        AND m.is_active = true
        AND c.is_active = true
        AND (
            m.role IN ('owner', 'admin')
            OR EXISTS (
                SELECT 1
                FROM public.department_memberships dm
                JOIN public.departments d
                    ON d.id = dm.department_id
                    AND d.company_id = dm.company_id
                WHERE dm.company_id = p_company_id
                AND dm.user_id = m.user_id
                AND dm.is_active = true
                AND d.is_active = true
                AND d.code IN ('GM', 'FIN')
            )
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_leases(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role IN ('owner', 'admin')
              OR EXISTS (
                  SELECT 1
                  FROM public.department_memberships dm
                  JOIN public.departments d
                    ON d.id = dm.department_id
                   AND d.company_id = dm.company_id
                  WHERE dm.company_id = cm.company_id
                    AND dm.user_id = auth.uid()
                    AND dm.is_active = true
                    AND d.is_active = true
                    AND d.code IN (
                        'GYM', 'FIN', 'GM', 'HUK'
                    )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_properties(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role IN ('owner', 'admin')
              OR EXISTS (
                  SELECT 1
                  FROM public.department_memberships dm
                  JOIN public.departments d
                      ON d.id = dm.department_id
                     AND d.company_id = dm.company_id
                  WHERE dm.company_id = cm.company_id
                    AND dm.user_id = auth.uid()
                    AND dm.is_active = true
                    AND d.is_active = true
                    AND d.code IN (
                        'GM',
                        'GYM',
                        'FIN',
                        'RPR'
                    )
              )
          )
    );

$function$;

CREATE OR REPLACE FUNCTION public.can_read_rent_accruals(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role IN ('owner', 'admin')
              OR EXISTS (
                  SELECT 1
                  FROM public.department_memberships dm
                  JOIN public.departments d
                      ON d.id = dm.department_id
                      AND d.company_id = dm.company_id
                  WHERE dm.company_id = cm.company_id
                    AND dm.user_id = auth.uid()
                    AND dm.is_active = true
                    AND d.is_active = true
                    AND d.code IN (
                        'GM',
                        'GYM',
                        'FIN',
                        'FAT',
                        'RPR',
                        'HUK'
                    )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_rent_balances(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT
        public.can_read_rent_accruals(p_company_id)
        AND
        public.can_read_rent_collections(p_company_id);
$function$;

CREATE OR REPLACE FUNCTION public.can_read_rent_collections(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role IN ('owner', 'admin')
              OR EXISTS (
                  SELECT 1
                  FROM public.department_memberships dm
                  JOIN public.departments d
                      ON d.id = dm.department_id
                      AND d.company_id = dm.company_id
                  WHERE dm.company_id = cm.company_id
                    AND dm.user_id = auth.uid()
                    AND dm.is_active = true
                    AND d.is_active = true
                    AND d.code IN (
                        'GM',
                        'GYM',
                        'FIN',
                        'FAT',
                        'BNK',
                        'CARI',
                        'RPR',
                        'HUK'
                    )
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_rent_increases(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_read_rent_accruals(
        p_company_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_read_rent_reports(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT
        public.can_read_rent_balances(p_company_id)
        AND public.can_read_leases(p_company_id)
        AND public.can_read_properties(p_company_id)
        AND public.can_read_tenants(p_company_id);
$function$;

CREATE OR REPLACE FUNCTION public.can_read_tenant_details(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT public.can_manage_tenants(p_company_id);
$function$;

CREATE OR REPLACE FUNCTION public.can_read_tenants(p_company_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND (
              cm.role IN ('owner', 'admin')
              OR EXISTS (
                  SELECT 1
                  FROM public.department_memberships dm
                  JOIN public.departments d
                    ON d.id = dm.department_id
                    AND d.company_id = dm.company_id
                  WHERE dm.company_id = cm.company_id
                    AND dm.user_id = auth.uid()
                    AND dm.is_active = true
                    AND d.is_active = true
                    AND d.code IN ('GYM', 'FIN', 'GM')
              )
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.cancel_rent_accrual(p_company_id uuid, p_accrual_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_accrual public.rent_accruals%ROWTYPE;

BEGIN

    IF NOT public.can_manage_rent_accruals(p_company_id) THEN
        RAISE EXCEPTION
        'Tahakkuk iptal yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    IF p_reason IS NULL
       OR length(trim(p_reason)) < 5
    THEN
        RAISE EXCEPTION
        'İptal gerekçesi belirtilmelidir.';
    END IF;

    SELECT *
    INTO v_accrual
    FROM public.rent_accruals
    WHERE id = p_accrual_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tahakkuk bulunamadı.';
    END IF;

    IF v_accrual.status = 'cancelled' THEN
        RAISE EXCEPTION
        'Bu tahakkuk zaten iptal edilmiş.';
    END IF;

    -- Kesinleşmiş mali kayıtların korunması

    IF v_accrual.status = 'posted' THEN
        RAISE EXCEPTION
        'Onaylanmış tahakkuk doğrudan iptal edilemez. Mali düzeltme işlemi gereklidir.';
    END IF;

    UPDATE public.rent_accruals
    SET status = 'cancelled',
        cancellation_reason = trim(p_reason),
        cancelled_at = now()
    WHERE id = p_accrual_id
      AND company_id = p_company_id;

    RETURN p_accrual_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_rent_collection(p_company_id uuid, p_collection_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_collection public.rent_collections%ROWTYPE;
BEGIN

    IF NOT public.can_manage_rent_collections(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Tahsilat iptal yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    IF p_reason IS NULL
       OR length(trim(p_reason)) < 5
    THEN
        RAISE EXCEPTION
        'İptal gerekçesi belirtilmelidir.';
    END IF;

    SELECT *
    INTO v_collection
    FROM public.rent_collections
    WHERE company_id = p_company_id
      AND id = p_collection_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Tahsilat kaydı bulunamadı.';
    END IF;

    IF v_collection.status <> 'draft' THEN
        RAISE EXCEPTION
        'Yalnızca taslak tahsilatlar iptal edilebilir.';
    END IF;

    UPDATE public.rent_collections
    SET status = 'cancelled',
        cancelled_at = now(),
        cancellation_reason = trim(p_reason)
    WHERE company_id = p_company_id
      AND id = p_collection_id;

    RETURN p_collection_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.cancel_rent_increase(p_company_id uuid, p_increase_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_increase public.rent_increases%ROWTYPE;
BEGIN

    IF NOT public.can_manage_rent_increases(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Kira artışı iptal yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    IF p_reason IS NULL
       OR length(trim(p_reason)) < 5
    THEN
        RAISE EXCEPTION
        'İptal gerekçesi belirtilmelidir.';
    END IF;

    SELECT *
    INTO v_increase
    FROM public.rent_increases
    WHERE company_id = p_company_id
      AND id = p_increase_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Kira artışı bulunamadı.';
    END IF;

    IF v_increase.status NOT IN (
        'draft', 'approved'
    ) THEN
        RAISE EXCEPTION
        'Bu durumdaki kira artışı iptal edilemez.';
    END IF;

    IF v_increase.status = 'approved'
       AND NOT public.can_approve_rent_increases(
           p_company_id
       )
    THEN
        RAISE EXCEPTION
        'Onaylı artışı iptal etme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.rent_increases
    SET status = 'cancelled',
        cancelled_at = now(),
        cancellation_reason = trim(p_reason)
    WHERE company_id = p_company_id
      AND id = p_increase_id;

    RETURN p_increase_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.close_lease(p_company_id uuid, p_lease_id uuid, p_action text, p_date date, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_lease public.lease_contracts%ROWTYPE;
BEGIN
    IF NOT public.can_manage_leases(p_company_id) THEN
        RAISE EXCEPTION 'Sözleşme kapatma yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    IF p_action IS NULL OR p_action NOT IN (
        'terminated',
        'expired',
        'cancelled'
    ) THEN
        RAISE EXCEPTION 'Geçersiz işlem türü.';
    END IF;

    IF p_reason IS NULL OR length(trim(p_reason)) < 5 THEN
        RAISE EXCEPTION 'İşlem gerekçesi belirtilmelidir.';
    END IF;

    SELECT *
    INTO v_lease
    FROM public.lease_contracts
    WHERE id = p_lease_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sözleşme bulunamadı.';
    END IF;

    -- Taslak sözleşmenin iptali

    IF p_action = 'cancelled' THEN

        IF v_lease.status <> 'draft' THEN
            RAISE EXCEPTION
            'Yalnızca taslak sözleşmeler iptal edilebilir.';
        END IF;

        UPDATE public.lease_contracts
        SET status = 'cancelled',
            termination_reason = trim(p_reason)
        WHERE id = p_lease_id
          AND company_id = p_company_id;

        RETURN p_lease_id;

    END IF;

    -- Aktif sözleşmenin sona erdirilmesi

    IF v_lease.status <> 'active' THEN
        RAISE EXCEPTION
        'Yalnızca aktif sözleşmeler sona erdirilebilir.';
    END IF;

    IF p_date IS NULL
       OR p_date < v_lease.start_date
       OR p_date >
          (now() AT TIME ZONE 'Europe/Istanbul')::date
    THEN
        RAISE EXCEPTION 'Geçersiz sözleşme kapanış tarihi.';
    END IF;

    IF p_action = 'expired' AND (
        v_lease.end_date IS NULL
        OR p_date < v_lease.end_date
    ) THEN
        RAISE EXCEPTION
        'Sözleşmenin belirlenen bitiş tarihi henüz gelmedi.';
    END IF;

    -- Taşınmazı eş zamanlı işlemlere karşı kilitle

    PERFORM id
    FROM public.properties
    WHERE id = v_lease.property_id
      AND company_id = p_company_id
    FOR UPDATE;

    UPDATE public.lease_contracts
    SET status = p_action,
        termination_date = p_date,
        termination_reason = trim(p_reason)
    WHERE id = p_lease_id
      AND company_id = p_company_id;

    -- Fiziksel tahliye ayrıca doğrulanacak

    UPDATE public.properties
    SET status = 'unknown'
    WHERE id = v_lease.property_id
      AND company_id = p_company_id
      AND status = 'rented'
      AND NOT EXISTS (
          SELECT 1
          FROM public.lease_contracts
          WHERE company_id = p_company_id
            AND property_id = v_lease.property_id
            AND status = 'active'
      );

    RETURN p_lease_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_rent_accrual(p_company_id uuid, p_lease_id uuid, p_period_start date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_lease public.lease_contracts%ROWTYPE;

    v_id uuid;
    v_months integer;
    v_period_end date;
    v_due_date date;
    v_today date;
    v_last_day integer;

    v_amount numeric;
    v_net numeric;
    v_vat numeric;
    v_rate numeric;

BEGIN

    -- Yetki kontrolü

    IF NOT public.can_manage_rent_accruals(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Kira tahakkuku oluşturma yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    -- Türkiye tarihi

    v_today :=
        (now() AT TIME ZONE 'Europe/Istanbul')::date;

    -- Sözleşmeyi getir ve kilitle

    SELECT *
    INTO v_lease
    FROM public.lease_contracts
    WHERE id = p_lease_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kira sözleşmesi bulunamadı.';
    END IF;

    IF v_lease.status <> 'active' THEN
        RAISE EXCEPTION
        'Yalnızca aktif sözleşmeler için tahakkuk oluşturulabilir.';
    END IF;

    IF p_period_start IS NULL THEN
        RAISE EXCEPTION 'Tahakkuk dönemi belirtilmelidir.';
    END IF;

    IF extract(day FROM p_period_start) <> 1 THEN
        RAISE EXCEPTION
        'Tahakkuk dönemi ayın ilk günü başlamalıdır.';
    END IF;

    IF p_period_start < v_lease.start_date THEN
        RAISE EXCEPTION
        'Tahakkuk dönemi sözleşme başlangıcından önce olamaz.';
    END IF;

    IF p_period_start > v_today THEN
        RAISE EXCEPTION
        'Gelecek dönem için henüz tahakkuk oluşturulamaz.';
    END IF;

    IF v_lease.payment_day IS NULL THEN
        RAISE EXCEPTION
        'Sözleşmenin ödeme günü belirlenmemiş.';
    END IF;

    -- Ödeme periyodu

    v_months := CASE v_lease.payment_frequency

        WHEN 'monthly' THEN 1
        WHEN 'quarterly' THEN 3
        WHEN 'semiannual' THEN 6
        WHEN 'annual' THEN 12

    END;

    IF v_months IS NULL THEN
        RAISE EXCEPTION 'Geçersiz ödeme periyodu.';
    END IF;

    -- Dönem bitiş tarihi

    v_period_end := (
        p_period_start
        + make_interval(months => v_months)
        - interval '1 day'
    )::date;

    -- Sözleşme bitişini aşan dönemleri engelle

    IF v_lease.end_date IS NOT NULL
       AND v_period_end > v_lease.end_date
    THEN
        RAISE EXCEPTION
        'Dönem sözleşme bitişini aşıyor. Sözleşme koşulları kontrol edilmelidir.';
    END IF;

    -- Dönem çakışma kontrolü

    IF EXISTS (
        SELECT 1
        FROM public.rent_accruals
        WHERE company_id = p_company_id
          AND lease_id = p_lease_id
          AND status <> 'cancelled'
          AND period_start <= v_period_end
          AND period_end >= p_period_start
    ) THEN

        RAISE EXCEPTION
        'Bu dönemle çakışan bir kira tahakkuku zaten mevcut.';

    END IF;

    -- Kira artışı kontrolü

    IF v_lease.next_increase_date IS NOT NULL
       AND v_lease.next_increase_date <= v_period_end
    THEN

        RAISE EXCEPTION
        'Kira artış tarihi geldi. Önce kira koşulları güncellenmelidir.';

    END IF;

    -- Ödeme vadesi

    v_last_day := extract(
        day FROM (
            p_period_start
            + interval '1 month'
            - interval '1 day'
        )
    )::integer;

    v_due_date :=
        p_period_start
        + least(
            v_lease.payment_day,
            v_last_day
        ) - 1;

    -- Dönem kira bedeli

    v_amount := round(
        v_lease.monthly_rent * v_months,
        2
    );

    IF v_amount <= 0 THEN
        RAISE EXCEPTION 'Kira bedeli geçersiz.';
    END IF;

    -- KDV hesaplama

    IF v_lease.vat_type = 'exempt' THEN

        v_rate := 0;
        v_net := v_amount;
        v_vat := 0;

    ELSIF v_lease.vat_type = 'excluded' THEN

        v_rate := v_lease.vat_rate;
        v_net := v_amount;
        v_vat := round(v_net * v_rate / 100, 2);

    ELSIF v_lease.vat_type = 'included' THEN

        v_rate := v_lease.vat_rate;

        v_net := round(
            v_amount / (1 + v_rate / 100),
            2
        );

        v_vat := v_amount - v_net;

        IF v_vat <> round(v_net * v_rate / 100, 2) THEN
            RAISE EXCEPTION
            'KDV yuvarlama farkı oluştu. Mali kontrol gerekiyor.';
        END IF;

    ELSE

        RAISE EXCEPTION
        'Sözleşmenin KDV durumu belirlenmemiş.';

    END IF;

    -- Benzersiz tahakkuk kimliği

    v_id := gen_random_uuid();

    INSERT INTO public.rent_accruals (
        id,
        company_id,
        lease_id,
        accrual_code,
        period_start,
        period_end,
        accrual_date,
        due_date,
        currency,
        net_amount,
        vat_rate,
        vat_amount,
        status,
        generation_type
    )
    VALUES (
        v_id,
        p_company_id,
        p_lease_id,
        'KTH-' || to_char(p_period_start, 'YYYYMM')
            || '-' || v_id::text,
        p_period_start,
        v_period_end,
        v_today,
        v_due_date,
        v_lease.currency,
        v_net,
        v_rate,
        v_vat,
        'draft',
        'manual'
    );

    RETURN v_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.create_rent_collection(p_company_id uuid, p_lease_id uuid, p_collection_date date, p_amount numeric, p_currency text, p_payment_method text, p_bank_reference text DEFAULT NULL::text, p_description text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_lease public.lease_contracts%ROWTYPE;
    v_id uuid;
    v_today date;
BEGIN

    IF NOT public.can_manage_rent_collections(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Tahsilat oluşturma yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    v_today :=
        (now() AT TIME ZONE 'Europe/Istanbul')::date;

    IF p_collection_date IS NULL
       OR p_collection_date > v_today
    THEN
        RAISE EXCEPTION
        'Geçersiz tahsilat tarihi.';
    END IF;

    IF p_amount IS NULL
       OR p_amount <= 0
       OR p_amount > 9999999999999999.99
       OR p_amount <> round(p_amount, 2)
    THEN
        RAISE EXCEPTION
        'Geçersiz tahsilat tutarı.';
    END IF;

    IF p_currency IS NULL
       OR p_currency NOT IN ('TRY', 'USD', 'EUR')
    THEN
        RAISE EXCEPTION
        'Geçersiz para birimi.';
    END IF;

    IF p_payment_method IS NULL
       OR p_payment_method NOT IN (
           'bank_transfer',
           'cash',
           'credit_card',
           'other'
       )
    THEN
        RAISE EXCEPTION
        'Geçersiz ödeme yöntemi.';
    END IF;

    SELECT *
    INTO v_lease
    FROM public.lease_contracts
    WHERE company_id = p_company_id
      AND id = p_lease_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Kira sözleşmesi bulunamadı.';
    END IF;

    IF v_lease.status NOT IN (
        'active',
        'expired',
        'terminated'
    ) THEN
        RAISE EXCEPTION
        'Bu sözleşme için tahsilat oluşturulamaz.';
    END IF;

    IF p_currency <> v_lease.currency THEN
        RAISE EXCEPTION
        'Tahsilat para birimi sözleşmeyle uyumlu değil.';
    END IF;

    v_id := gen_random_uuid();

    INSERT INTO public.rent_collections (
        id,
        company_id,
        lease_id,
        collection_code,
        collection_date,
        amount,
        currency,
        payment_method,
        bank_reference,
        description,
        status
    )
    VALUES (
        v_id,
        p_company_id,
        p_lease_id,
        'KTS-' ||
        to_char(p_collection_date, 'YYYYMMDD')
        || '-' || v_id::text,
        p_collection_date,
        p_amount,
        p_currency,
        p_payment_method,
        nullif(trim(p_bank_reference), ''),
        nullif(trim(p_description), ''),
        'draft'
    );

    RETURN v_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.create_rent_increase(p_company_id uuid, p_lease_id uuid, p_effective_date date, p_new_rent numeric, p_increase_type text, p_reference_rate numeric DEFAULT NULL::numeric, p_next_increase_date date DEFAULT NULL::date, p_source_reference text DEFAULT NULL::text, p_description text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_lease public.lease_contracts%ROWTYPE;
    v_id uuid;
BEGIN

    IF NOT public.can_manage_rent_increases(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Kira artışı oluşturma yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_lease
    FROM public.lease_contracts
    WHERE company_id = p_company_id
      AND id = p_lease_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Kira sözleşmesi bulunamadı.';
    END IF;

    IF v_lease.status <> 'active' THEN
        RAISE EXCEPTION
        'Yalnızca aktif sözleşmelerde artış yapılabilir.';
    END IF;

    IF p_effective_date IS NULL
       OR p_effective_date < v_lease.start_date
       OR (
           v_lease.end_date IS NOT NULL
           AND p_effective_date > v_lease.end_date
       )
    THEN
        RAISE EXCEPTION
        'Artış tarihi sözleşme dönemi dışında.';
    END IF;

    IF extract(day FROM p_effective_date) <> 1
    THEN
        RAISE EXCEPTION
        'Artış tarihi ayın ilk günü olmalıdır.';
    END IF;

    IF p_new_rent IS NULL
       OR p_new_rent <= v_lease.monthly_rent
       OR p_new_rent > 9999999999999999.99
       OR p_new_rent <> round(p_new_rent, 2)
    THEN
        RAISE EXCEPTION
        'Yeni kira bedeli geçersiz.';
    END IF;

    IF p_increase_type IS NULL
       OR p_increase_type NOT IN (
           'cpi',
           'fixed',
           'manual',
           'court_decision',
           'mutual_agreement'
       )
    THEN
        RAISE EXCEPTION
        'Geçersiz artış yöntemi.';
    END IF;

    IF p_reference_rate IS NOT NULL
       AND (
           p_reference_rate < 0
           OR p_reference_rate > 99999.9999
           OR p_reference_rate <>
               round(p_reference_rate, 4)
       )
    THEN
        RAISE EXCEPTION
        'Geçersiz referans oranı.';
    END IF;

    IF p_increase_type IN ('cpi', 'fixed')
       AND p_reference_rate IS NULL
    THEN
        RAISE EXCEPTION
        'Referans artış oranı belirtilmelidir.';
    END IF;

    IF p_increase_type IN ('cpi', 'fixed')
       AND p_new_rent <> round(
           v_lease.monthly_rent
           * (1 + p_reference_rate / 100),
           2
       )
    THEN
        RAISE EXCEPTION
        'Yeni kira referans oranıyla uyumlu değil.';
    END IF;

    IF p_next_increase_date IS NOT NULL
       AND p_next_increase_date <= p_effective_date
    THEN
        RAISE EXCEPTION
        'Sonraki artış tarihi geçersiz.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.rent_increases
        WHERE company_id = p_company_id
          AND lease_id = p_lease_id
          AND status IN ('draft', 'approved')
    ) THEN
        RAISE EXCEPTION
        'Bu sözleşmede bekleyen kira artışı bulunuyor.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.rent_increases
        WHERE company_id = p_company_id
          AND lease_id = p_lease_id
          AND status = 'applied'
          AND effective_date >= p_effective_date
    ) THEN
        RAISE EXCEPTION
        'Artış tarihi önceki artışlardan sonra olmalıdır.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.rent_accruals
        WHERE company_id = p_company_id
          AND lease_id = p_lease_id
          AND status <> 'cancelled'
          AND period_end >= p_effective_date
    ) THEN
        RAISE EXCEPTION
        'Artış tarihini kapsayan tahakkuk mevcut.';
    END IF;

    v_id := gen_random_uuid();

    INSERT INTO public.rent_increases (
        id,
        company_id,
        lease_id,
        increase_code,
        effective_date,
        previous_rent,
        new_rent,
        currency,
        increase_type,
        reference_rate,
        next_increase_date,
        source_reference,
        description,
        status
    )
    VALUES (
        v_id,
        p_company_id,
        p_lease_id,
        'KAR-' ||
        to_char(p_effective_date, 'YYYYMM')
        || '-' || v_id::text,
        p_effective_date,
        v_lease.monthly_rent,
        p_new_rent,
        v_lease.currency,
        p_increase_type,
        p_reference_rate,
        p_next_increase_date,
        nullif(trim(p_source_reference), ''),
        nullif(trim(p_description), ''),
        'draft'
    );

    RETURN v_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_company_audit_logs(p_company_id uuid)
 RETURNS TABLE(id uuid, user_id uuid, full_name text, department_id uuid, action text, table_name text, record_id text, description text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.role = 'owner'
          AND cm.is_active = true
          AND c.is_active = true
    ) THEN
        RAISE EXCEPTION
            'İşlem geçmişine erişim izniniz yok.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        a.id,
        a.user_id,
        CASE
            WHEN a.user_id IS NULL
                THEN 'Sistem / SQL işlemi'
            ELSE COALESCE(
                NULLIF(
                    u.raw_user_meta_data->>'full_name',
                    ''
                ),
                u.email::text,
                'Bilinmeyen kullanıcı'
            )
        END,
        a.department_id,
        a.action::text,
        a.table_name::text,
        a.record_id::text,
        a.description::text,
        a.created_at
    FROM public.audit_logs a
    LEFT JOIN auth.users u
        ON u.id = a.user_id
    WHERE a.company_id = p_company_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 500;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_company_permissions(p_company_id uuid)
 RETURNS TABLE(membership_id uuid, user_id uuid, full_name text, email text, company_role text, company_active boolean, department_id uuid, department_name text, department_code text, department_role text, department_active boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND cm.role IN ('owner', 'admin')
    ) THEN
        RAISE EXCEPTION 'Yetki yönetimi erişim izniniz yok.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        cm.id,
        u.id,
        COALESCE(
            NULLIF(u.raw_user_meta_data->>'full_name', ''),
            u.email::text
        ),
        u.email::text,
        cm.role::text,
        cm.is_active,
        d.id,
        d.name::text,
        d.code::text,
        dm.role::text,
        CASE
            WHEN dm.id IS NULL THEN NULL
            ELSE dm.is_active AND d.is_active AND cm.is_active
        END
    FROM public.company_memberships cm
    JOIN auth.users u
        ON u.id = cm.user_id
    LEFT JOIN public.department_memberships dm
        ON dm.user_id = cm.user_id
        AND dm.company_id = cm.company_id
    LEFT JOIN public.departments d
        ON d.id = dm.department_id
        AND d.company_id = cm.company_id
    WHERE cm.company_id = p_company_id
    ORDER BY u.email, d.name;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_company_profile(p_company_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    result jsonb;
BEGIN
    IF NOT public.can_read_company_profile(p_company_id) THEN
        RAISE EXCEPTION 'Şirket künyesine erişim yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'legal_name', c.legal_name,
        'tax_number', c.tax_number,
        'tax_office', c.tax_office,
        'mersis_number', c.mersis_number,
        'trade_registry_number', c.trade_registry_number,
        'establishment_date', c.establishment_date,
        'capital', c.capital,
        'address', c.address,
        'phone', c.phone,
        'email', c.email,
        'website', c.website,
        'logo_url', c.logo_url
    )
    INTO result
    FROM public.companies c
    WHERE c.id = p_company_id
    AND c.is_active = true;

    RETURN result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_company_users(p_company_id uuid)
 RETURNS TABLE(membership_id uuid, user_id uuid, full_name text, email text, role text, is_active boolean, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM public.company_memberships cm
        JOIN public.companies c
            ON c.id = cm.company_id
        WHERE cm.company_id = p_company_id
          AND cm.user_id = auth.uid()
          AND cm.is_active = true
          AND c.is_active = true
          AND cm.role IN ('owner', 'admin')
    ) THEN
        RAISE EXCEPTION 'Kullanıcı yönetimi erişim yetkiniz yok.'
            USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        cm.id,
        u.id,
        COALESCE(
            NULLIF(u.raw_user_meta_data->>'full_name', ''),
            u.email::text
        ),
        u.email::text,
        cm.role::text,
        cm.is_active,
        cm.created_at
    FROM public.company_memberships cm
    JOIN auth.users u
        ON u.id = cm.user_id
    WHERE cm.company_id = p_company_id
    ORDER BY
        CASE cm.role
            WHEN 'owner' THEN 1
            WHEN 'admin' THEN 2
            WHEN 'manager' THEN 3
            WHEN 'staff' THEN 4
            ELSE 5
        END,
        u.email;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_lease_details(p_company_id uuid, p_lease_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    IF NOT public.can_manage_leases(p_company_id) THEN
        RAISE EXCEPTION 'Sözleşme detaylarına erişim yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT to_jsonb(l)
    INTO v_result
    FROM public.lease_contracts l
    WHERE l.id = p_lease_id
      AND l.company_id = p_company_id;

    IF v_result IS NULL THEN
        RAISE EXCEPTION 'Sözleşme bulunamadı.';
    END IF;

    RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_rent_accrual_balances(p_company_id uuid)
 RETURNS SETOF rent_accrual_balances
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT public.can_read_rent_balances(p_company_id)
    THEN
        RAISE EXCEPTION
        'Kira bakiyelerini görüntüleme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    RETURN QUERY

    SELECT *
    FROM public.rent_accrual_balances
    WHERE company_id = p_company_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_rent_collection_balances(p_company_id uuid)
 RETURNS SETOF rent_collection_balances
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NOT public.can_read_rent_balances(p_company_id)
    THEN
        RAISE EXCEPTION
        'Tahsilat bakiyelerini görüntüleme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    RETURN QUERY

    SELECT *
    FROM public.rent_collection_balances
    WHERE company_id = p_company_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_rent_open_receivables(p_company_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN

    IF NOT public.can_read_rent_reports(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Açık alacak raporunu görüntüleme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(

        jsonb_agg(
            to_jsonb(r)
            ORDER BY
                r.currency,
                r.overdue_days DESC,
                r.due_date,
                r.accrual_id
        ),

        '[]'::jsonb

    )
    INTO v_result

    FROM (

        SELECT

            a.accrual_id,
            a.accrual_code,

            l.id AS lease_id,
            l.contract_code,

            t.id AS tenant_id,
            t.name AS tenant_name,

            p.id AS property_id,
            p.property_code,
            p.name AS property_name,

            a.period_start,
            a.period_end,
            a.due_date,

            a.currency,
            a.net_amount,
            a.vat_amount,
            a.gross_amount,
            a.paid_amount,
            a.remaining_amount,

            a.payment_status,
            a.is_overdue,
            a.overdue_days

        FROM public.rent_accrual_balances a

        JOIN public.lease_contracts l
          ON l.company_id = a.company_id
         AND l.id = a.lease_id

        JOIN public.tenants t
          ON t.company_id = l.company_id
         AND t.id = l.tenant_id

        JOIN public.properties p
          ON p.company_id = l.company_id
         AND p.id = l.property_id

        WHERE a.company_id = p_company_id
          AND a.remaining_amount > 0

    ) r;

    RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_rent_receivable_aging(p_company_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN

    IF NOT public.can_read_rent_reports(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Alacak raporlarını görüntüleme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(
        jsonb_agg(to_jsonb(r) ORDER BY r.currency),
        '[]'::jsonb
    )
    INTO v_result

    FROM (

        SELECT

            currency,

            count(*) AS open_accrual_count,

            coalesce(
                sum(remaining_amount), 0
            ) AS total_receivable,

            coalesce(
                sum(remaining_amount)
                FILTER (
                    WHERE is_overdue = false
                ), 0
            ) AS not_due,

            coalesce(
                sum(remaining_amount)
                FILTER (
                    WHERE overdue_days BETWEEN 1 AND 30
                ), 0
            ) AS overdue_1_30,

            coalesce(
                sum(remaining_amount)
                FILTER (
                    WHERE overdue_days BETWEEN 31 AND 60
                ), 0
            ) AS overdue_31_60,

            coalesce(
                sum(remaining_amount)
                FILTER (
                    WHERE overdue_days BETWEEN 61 AND 90
                ), 0
            ) AS overdue_61_90,

            coalesce(
                sum(remaining_amount)
                FILTER (
                    WHERE overdue_days > 90
                ), 0
            ) AS overdue_over_90,

            coalesce(
                sum(remaining_amount)
                FILTER (
                    WHERE is_overdue = true
                ), 0
            ) AS total_overdue,

            count(*) FILTER (
                WHERE is_overdue = true
            ) AS overdue_accrual_count

        FROM public.rent_accrual_balances

        WHERE company_id = p_company_id
          AND remaining_amount > 0

        GROUP BY currency

    ) r;

    RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_rent_report_summary(p_company_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_today date;
    v_month_start date;
    v_month_end date;
    v_result jsonb;

BEGIN

    IF NOT public.can_read_rent_reports(
        p_company_id
    ) THEN

        RAISE EXCEPTION
        'Kira raporlarını görüntüleme yetkiniz yok.'
        USING ERRCODE = '42501';

    END IF;

    v_today :=
        (now() AT TIME ZONE 'Europe/Istanbul')::date;

    v_month_start :=
        date_trunc('month', v_today::timestamp)::date;

    v_month_end :=
        (v_month_start + interval '1 month'
        - interval '1 day')::date;

    SELECT jsonb_build_object(

        'company_id', p_company_id,
        'report_date', v_today,
        'month_start', v_month_start,
        'month_end', v_month_end,

        -- Taşınmaz envanteri

        'properties', (
            SELECT jsonb_build_object(

                'total', count(*),

                'rented', count(*) FILTER (
                    WHERE status = 'rented'
                ),

                'vacant', count(*) FILTER (
                    WHERE status = 'vacant'
                ),

                'company_use', count(*) FILTER (
                    WHERE status = 'company_use'
                ),

                'under_construction', count(*) FILTER (
                    WHERE status = 'under_construction'
                ),

                'unknown', count(*) FILTER (
                    WHERE status = 'unknown'
                )

            )
            FROM public.properties
            WHERE company_id = p_company_id
              AND is_active = true
              AND status <> 'sold'
        ),

        -- Sözleşme durumu

        'contracts', (
            SELECT jsonb_build_object(

                'active', count(*) FILTER (
                    WHERE status = 'active'
                ),

                'draft', count(*) FILTER (
                    WHERE status = 'draft'
                ),

                'expired', count(*) FILTER (
                    WHERE status = 'expired'
                ),

                'terminated', count(*) FILTER (
                    WHERE status = 'terminated'
                ),

                'ending_30_days', count(*) FILTER (
                    WHERE status = 'active'
                      AND end_date BETWEEN
                          v_today AND v_today + 30
                ),

                'ending_60_days', count(*) FILTER (
                    WHERE status = 'active'
                      AND end_date BETWEEN
                          v_today AND v_today + 60
                ),

                'ending_90_days', count(*) FILTER (
                    WHERE status = 'active'
                      AND end_date BETWEEN
                          v_today AND v_today + 90
                ),

                'past_end_date', count(*) FILTER (
                    WHERE status = 'active'
                      AND end_date < v_today
                )

            )
            FROM public.lease_contracts
            WHERE company_id = p_company_id
        ),

        -- Kiracı sayısı

        'active_tenants', (
            SELECT count(*)
            FROM public.tenants
            WHERE company_id = p_company_id
              AND is_active = true
        ),

        -- Para birimi bazında mali rapor

        'financials', (

            SELECT coalesce(
                jsonb_agg(
                    jsonb_build_object(

                        'currency', cur.currency,

                        -- Sözleşmelerdeki aylık kira

                        'monthly_contract_rent', (
                            SELECT coalesce(
                                sum(monthly_rent), 0
                            )
                            FROM public.lease_contracts
                            WHERE company_id = p_company_id
                              AND status = 'active'
                              AND start_date <= v_today
                              AND (
                                  end_date IS NULL
                                  OR end_date >= v_today
                              )
                              AND currency = cur.currency
                        ),

                        -- Bu ay oluşturulan onaylı tahakkuk

                        'month_net_accrual', (
                            SELECT coalesce(
                                sum(net_amount), 0
                            )
                            FROM public.rent_accruals
                            WHERE company_id = p_company_id
                              AND status = 'posted'
                              AND accrual_date BETWEEN
                                  v_month_start AND v_month_end
                              AND currency = cur.currency
                        ),

                        'month_vat', (
                            SELECT coalesce(
                                sum(vat_amount), 0
                            )
                            FROM public.rent_accruals
                            WHERE company_id = p_company_id
                              AND status = 'posted'
                              AND accrual_date BETWEEN
                                  v_month_start AND v_month_end
                              AND currency = cur.currency
                        ),

                        'month_gross_accrual', (
                            SELECT coalesce(
                                sum(gross_amount), 0
                            )
                            FROM public.rent_accruals
                            WHERE company_id = p_company_id
                              AND status = 'posted'
                              AND accrual_date BETWEEN
                                  v_month_start AND v_month_end
                              AND currency = cur.currency
                        ),

                        -- Bu ay tahsil edilen

                        'month_collections', (
                            SELECT coalesce(sum(amount), 0)
                            FROM public.rent_collections
                            WHERE company_id = p_company_id
                              AND status = 'posted'
                              AND collection_date BETWEEN
                                  v_month_start AND v_month_end
                              AND currency = cur.currency
                        ),

                        -- Toplam açık alacak

                        'total_receivable', (
                            SELECT coalesce(
                                sum(remaining_amount), 0
                            )
                            FROM public.rent_accrual_balances
                            WHERE company_id = p_company_id
                              AND currency = cur.currency
                        ),

                        -- Gecikmiş alacak

                        'overdue_receivable', (
                            SELECT coalesce(
                                sum(remaining_amount), 0
                            )
                            FROM public.rent_accrual_balances
                            WHERE company_id = p_company_id
                              AND currency = cur.currency
                              AND is_overdue = true
                        ),

                        -- Dağıtılmamış ödemeler

                        'unallocated_collections', (
                            SELECT coalesce(
                                sum(available_amount), 0
                            )
                            FROM public.rent_collection_balances
                            WHERE company_id = p_company_id
                              AND currency = cur.currency
                        ),

                        -- Boş taşınmazların kira potansiyeli

                        'vacant_rent_potential', (
                            SELECT sum(expected_monthly_rent)
                            FROM public.properties
                            WHERE company_id = p_company_id
                              AND is_active = true
                              AND status = 'vacant'
                              AND currency = cur.currency
                        ),

                        'vacant_without_rent_estimate', (
                            SELECT count(*)
                            FROM public.properties
                            WHERE company_id = p_company_id
                              AND is_active = true
                              AND status = 'vacant'
                              AND currency = cur.currency
                              AND expected_monthly_rent IS NULL
                        ),

                        -- Onaylanan bekleyen kira artışları

                        'approved_monthly_increase', (
                            SELECT coalesce(
                                sum(new_rent - previous_rent), 0
                            )
                            FROM public.rent_increases
                            WHERE company_id = p_company_id
                              AND status = 'approved'
                              AND currency = cur.currency
                        )

                    )
                    ORDER BY cur.currency
                ),
                '[]'::jsonb
            )

            FROM (
                VALUES ('TRY'), ('USD'), ('EUR')
            ) AS cur(currency)

        )

    ) INTO v_result;

    RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_rent_tenant_risk_report(p_company_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN

    IF NOT public.can_read_rent_reports(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Kiracı risk raporunu görüntüleme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    WITH tenant_balances AS (

        SELECT

            t.id AS tenant_id,
            t.tenant_code,
            t.name AS tenant_name,

            a.currency,

            count(DISTINCT l.id)
                AS contract_count,

            count(*)
                AS accrual_count,

            coalesce(sum(a.gross_amount), 0)
                AS total_accrual,

            coalesce(sum(a.paid_amount), 0)
                AS total_paid,

            coalesce(sum(a.remaining_amount), 0)
                AS total_receivable,

            coalesce(
                sum(a.remaining_amount)
                FILTER (
                    WHERE a.is_overdue = true
                ), 0
            ) AS overdue_receivable,

            count(*) FILTER (
                WHERE a.remaining_amount > 0
            ) AS open_accrual_count,

            count(*) FILTER (
                WHERE a.is_overdue = true
                  AND a.remaining_amount > 0
            ) AS overdue_accrual_count,

            coalesce(
                max(a.overdue_days)
                FILTER (
                    WHERE a.remaining_amount > 0
                ), 0
            ) AS max_overdue_days,

            min(a.due_date)
                FILTER (
                    WHERE a.remaining_amount > 0
                ) AS oldest_open_due_date

        FROM public.rent_accrual_balances a

        JOIN public.lease_contracts l
          ON l.company_id = a.company_id
         AND l.id = a.lease_id

        JOIN public.tenants t
          ON t.company_id = l.company_id
         AND t.id = l.tenant_id

        WHERE a.company_id = p_company_id

        GROUP BY
            t.id,
            t.tenant_code,
            t.name,
            a.currency

    ),

    risk_analysis AS (

        SELECT

            b.*,

            CASE

                WHEN total_accrual > 0
                THEN round(
                    total_paid
                    / total_accrual * 100,
                    2
                )

                ELSE NULL

            END AS collection_rate,

            CASE

                WHEN max_overdue_days > 90
                    THEN 'critical'

                WHEN max_overdue_days > 60
                    THEN 'high'

                WHEN max_overdue_days > 30
                    THEN 'medium'

                WHEN max_overdue_days > 0
                    THEN 'low'

                ELSE 'no_overdue'

            END AS risk_level

        FROM tenant_balances b

    )

    SELECT coalesce(

        jsonb_agg(
            to_jsonb(r)
            ORDER BY
                r.currency,
                r.max_overdue_days DESC,
                r.overdue_receivable DESC,
                r.tenant_name
        ),

        '[]'::jsonb

    )
    INTO v_result

    FROM risk_analysis r;

    RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_tenant_details(p_company_id uuid, p_tenant_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    IF NOT public.can_read_tenant_details(p_company_id) THEN
        RAISE EXCEPTION 'Kiracı detaylarına erişim yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT to_jsonb(t)
    INTO v_result
    FROM public.tenants t
    WHERE t.id = p_tenant_id
      AND t.company_id = p_company_id;

    IF v_result IS NULL THEN
        RAISE EXCEPTION 'Kiracı bulunamadı.';
    END IF;

    RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.post_rent_accrual(p_company_id uuid, p_accrual_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

    v_accrual public.rent_accruals%ROWTYPE;
    v_lease public.lease_contracts%ROWTYPE;

BEGIN

    IF NOT public.can_post_rent_accruals(p_company_id) THEN
        RAISE EXCEPTION
        'Tahakkuk onaylama yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_accrual
    FROM public.rent_accruals
    WHERE id = p_accrual_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Tahakkuk bulunamadı.';
    END IF;

    IF v_accrual.status <> 'draft' THEN
        RAISE EXCEPTION
        'Yalnızca taslak tahakkuklar onaylanabilir.';
    END IF;

    SELECT *
    INTO v_lease
    FROM public.lease_contracts
    WHERE id = v_accrual.lease_id
      AND company_id = p_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kira sözleşmesi bulunamadı.';
    END IF;

    IF v_lease.status <> 'active' THEN
        RAISE EXCEPTION
        'Sözleşme aktif değil. Tahakkuk mali kontrolden geçirilmelidir.';
    END IF;

    IF v_accrual.period_start < v_lease.start_date
       OR (
           v_lease.end_date IS NOT NULL
           AND v_accrual.period_end > v_lease.end_date
       )
    THEN
        RAISE EXCEPTION
        'Tahakkuk dönemi sözleşme tarihleriyle uyumlu değil.';
    END IF;

    IF v_lease.next_increase_date IS NOT NULL
       AND v_lease.next_increase_date <= v_accrual.period_end
    THEN
        RAISE EXCEPTION
        'Kira artışı kontrol edilmeden tahakkuk onaylanamaz.';
    END IF;

    IF v_accrual.gross_amount <= 0 THEN
        RAISE EXCEPTION 'Tahakkuk tutarı geçersiz.';
    END IF;

    UPDATE public.rent_accruals
    SET status = 'posted',
        posted_at = now()
    WHERE id = p_accrual_id
      AND company_id = p_company_id;

    RETURN p_accrual_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.post_rent_collection(p_company_id uuid, p_collection_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_collection public.rent_collections%ROWTYPE;
BEGIN

    IF NOT public.can_post_rent_collections(
        p_company_id
    ) THEN
        RAISE EXCEPTION
        'Tahsilat onaylama yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_collection
    FROM public.rent_collections
    WHERE company_id = p_company_id
      AND id = p_collection_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION
        'Tahsilat kaydı bulunamadı.';
    END IF;

    IF v_collection.status <> 'draft' THEN
        RAISE EXCEPTION
        'Yalnızca taslak tahsilatlar onaylanabilir.';
    END IF;

    UPDATE public.rent_collections
    SET status = 'posted',
        posted_at = now()
    WHERE company_id = p_company_id
      AND id = p_collection_id;

    RETURN p_collection_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.protect_leased_property()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF (
        NEW.status <> 'rented'
        OR NEW.is_active = false
    ) AND EXISTS (
        SELECT 1
        FROM public.lease_contracts
        WHERE company_id = OLD.company_id
          AND property_id = OLD.id
          AND status = 'active'
    ) THEN
        RAISE EXCEPTION
        'Aktif kira sözleşmesi bulunan taşınmazın durumu değiştirilemez.';
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.protect_property_currency()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.currency IS DISTINCT FROM OLD.currency
       AND (
           OLD.acquisition_cost IS NOT NULL
           OR OLD.book_value IS NOT NULL
           OR OLD.market_value IS NOT NULL
           OR OLD.expected_monthly_rent IS NOT NULL
       )
    THEN
        RAISE EXCEPTION
            'Mali değerleri bulunan taşınmazın para birimi doğrudan değiştirilemez.'
            USING ERRCODE = '22023';
    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.protect_rent_accrual_increase_period()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

    IF NEW.status = 'cancelled' THEN
        RETURN NEW;
    END IF;

    -- Sözleşme bazında işlemleri sırala

    PERFORM 1
    FROM public.lease_contracts
    WHERE company_id = NEW.company_id
      AND id = NEW.lease_id
    FOR UPDATE;

    -- Bekleyen artış varsa eski bedelle
    -- tahakkuk oluşturulmasını engelle

    IF EXISTS (
        SELECT 1
        FROM public.rent_increases i
        WHERE i.company_id = NEW.company_id
          AND i.lease_id = NEW.lease_id
          AND i.status IN ('draft', 'approved')
          AND i.effective_date <= NEW.period_end
    ) THEN

        RAISE EXCEPTION
        'Bu dönemi etkileyen bekleyen kira artışı bulunuyor.';

    END IF;

    -- Uygulanmış artıştan önceki dönemlere
    -- yeni kira bedeliyle tahakkuk yapılmasını engelle

    IF EXISTS (
        SELECT 1
        FROM public.rent_increases i
        WHERE i.company_id = NEW.company_id
          AND i.lease_id = NEW.lease_id
          AND i.status = 'applied'
          AND i.effective_date > NEW.period_start
    ) THEN

        RAISE EXCEPTION
        'Geçmiş kira dönemine güncel bedelle tahakkuk oluşturulamaz.';

    END IF;

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.record_audit_log()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    previous_data jsonb;
    current_data jsonb;
    row_data jsonb;
BEGIN
    IF TG_OP = 'INSERT' THEN
        current_data := to_jsonb(NEW);
    ELSIF TG_OP = 'UPDATE' THEN
        previous_data := to_jsonb(OLD);
        current_data := to_jsonb(NEW);
    ELSIF TG_OP = 'DELETE' THEN
        previous_data := to_jsonb(OLD);
    END IF;

    row_data := COALESCE(current_data, previous_data);

    INSERT INTO public.audit_logs (
        company_id,
        user_id,
        action,
        table_name,
        record_id,
        old_data,
        new_data
    )
    VALUES (
        (row_data->>'company_id')::uuid,
        auth.uid(),
        TG_OP,
        TG_TABLE_NAME,
        row_data->>'id',
        previous_data,
        current_data
    );

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_lease_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_property_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_rent_accrual_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN

    NEW.updated_at := now();

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.set_rent_collection_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN

    NEW.updated_at := now();

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.set_rent_increase_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN

    NEW.updated_at := now();

    RETURN NEW;

END;
$function$;

CREATE OR REPLACE FUNCTION public.set_tenant_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_property_financials(p_company_id uuid, p_property_id uuid, p_acquisition_cost numeric, p_book_value numeric, p_market_value numeric, p_valuation_date date, p_expected_monthly_rent numeric, p_currency text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_property_id uuid;
BEGIN

    IF NOT public.can_manage_property_financials(
        p_company_id
    ) THEN
        RAISE EXCEPTION
            'Mali bilgileri düzenleme yetkiniz yok.'
            USING ERRCODE = '42501';
    END IF;

    IF p_acquisition_cost < 0
       OR p_book_value < 0
       OR p_market_value < 0
       OR p_expected_monthly_rent < 0
    THEN
        RAISE EXCEPTION
            'Mali değerler negatif olamaz.'
            USING ERRCODE = '22023';
    END IF;

    IF p_currency IS NULL
       OR p_currency NOT IN ('TRY', 'USD', 'EUR')
    THEN
        RAISE EXCEPTION
            'Geçersiz para birimi.'
            USING ERRCODE = '22023';
    END IF;

    IF p_market_value IS NOT NULL
       AND p_valuation_date IS NULL
    THEN
        RAISE EXCEPTION
            'Piyasa değeri için değerleme tarihi zorunludur.'
            USING ERRCODE = '22023';
    END IF;

    IF p_valuation_date > CURRENT_DATE THEN
        RAISE EXCEPTION
            'Değerleme tarihi gelecekte olamaz.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE public.properties
    SET
        acquisition_cost = p_acquisition_cost,
        book_value = p_book_value,
        market_value = p_market_value,
        valuation_date = p_valuation_date,
        expected_monthly_rent = p_expected_monthly_rent,
        currency = p_currency
    WHERE id = p_property_id
      AND company_id = p_company_id
      AND is_active = true
      AND status <> 'sold'
    RETURNING id INTO v_property_id;

    IF v_property_id IS NULL THEN
        RAISE EXCEPTION
            'Düzenlenebilir taşınmaz kaydı bulunamadı.';
    END IF;

    RETURN v_property_id;

END;
$function$;

CREATE OR REPLACE FUNCTION public.update_property_status(p_company_id uuid, p_property_id uuid, p_status text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_property_id uuid;
    v_current_status text;
    v_is_owner boolean;
BEGIN
    IF NOT public.can_manage_property_status(p_company_id) THEN
        RAISE EXCEPTION 'Durum değiştirme yetkiniz yok.'
        USING ERRCODE = '42501';
    END IF;

    IF p_status IS NULL OR p_status NOT IN (
        'unknown',
        'vacant',
        'rented',
        'company_use',
        'under_construction',
        'sold'
    ) THEN
        RAISE EXCEPTION 'Geçersiz taşınmaz durumu.';
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM public.company_memberships
        WHERE company_id = p_company_id
          AND user_id = auth.uid()
          AND role = 'owner'
          AND is_active = true
    ) INTO v_is_owner;

    SELECT status
    INTO v_current_status
    FROM public.properties
    WHERE id = p_property_id
      AND company_id = p_company_id
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Taşınmaz bulunamadı.';
    END IF;

    IF (
        p_status = 'sold'
        OR v_current_status = 'sold'
    ) AND NOT v_is_owner THEN
        RAISE EXCEPTION
        'Satış durumunu yalnızca şirket sahibi değiştirebilir.'
        USING ERRCODE = '42501';
    END IF;

    IF v_current_status = p_status THEN
        RETURN p_property_id;
    END IF;

    UPDATE public.properties
    SET status = p_status
    WHERE id = p_property_id
      AND company_id = p_company_id
    RETURNING id INTO v_property_id;

    RETURN v_property_id;
END;
$function$;

ALTER TABLE public."audit_logs" ADD CONSTRAINT "audit_logs_check" CHECK (((department_id IS NULL) OR (company_id IS NOT NULL)));

ALTER TABLE public."audit_logs" ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY (id);

ALTER TABLE public."companies" ADD CONSTRAINT "companies_code_key" UNIQUE (code);

ALTER TABLE public."companies" ADD CONSTRAINT "companies_pkey" PRIMARY KEY (id);

ALTER TABLE public."company_memberships" ADD CONSTRAINT "company_memberships_company_id_user_id_key" UNIQUE (company_id, user_id);

ALTER TABLE public."company_memberships" ADD CONSTRAINT "company_memberships_pkey" PRIMARY KEY (id);

ALTER TABLE public."company_memberships" ADD CONSTRAINT "company_memberships_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'manager'::text, 'staff'::text, 'viewer'::text])));

ALTER TABLE public."department_memberships" ADD CONSTRAINT "department_memberships_department_id_user_id_key" UNIQUE (department_id, user_id);

ALTER TABLE public."department_memberships" ADD CONSTRAINT "department_memberships_pkey" PRIMARY KEY (id);

ALTER TABLE public."department_memberships" ADD CONSTRAINT "department_memberships_role_check" CHECK ((role = ANY (ARRAY['manager'::text, 'staff'::text, 'viewer'::text])));

ALTER TABLE public."departments" ADD CONSTRAINT "departments_company_id_code_key" UNIQUE (company_id, code);

ALTER TABLE public."departments" ADD CONSTRAINT "departments_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."departments" ADD CONSTRAINT "departments_pkey" PRIMARY KEY (id);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check" CHECK (((end_date IS NULL) OR (end_date >= start_date)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check1" CHECK (((termination_date IS NULL) OR (termination_date >= start_date)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check2" CHECK (((status <> 'terminated'::text) OR (termination_date IS NOT NULL)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check3" CHECK (((next_increase_date IS NULL) OR (next_increase_date >= start_date)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check4" CHECK (((vat_type <> ALL (ARRAY['included'::text, 'excluded'::text])) OR (vat_rate IS NOT NULL)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check5" CHECK (((vat_type <> 'exempt'::text) OR (vat_rate IS NULL) OR (vat_rate = (0)::numeric)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check6" CHECK (((deposit_amount IS NULL) OR (deposit_currency IS NOT NULL)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check7" CHECK (((guarantee_amount IS NULL) OR (guarantee_currency IS NOT NULL)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check8" CHECK (((increase_type <> 'fixed'::text) OR (increase_rate IS NOT NULL)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_check9" CHECK (((monthly_rent < 'Infinity'::numeric) AND ((deposit_amount IS NULL) OR (deposit_amount < 'Infinity'::numeric)) AND ((guarantee_amount IS NULL) OR (guarantee_amount < 'Infinity'::numeric)) AND ((increase_rate IS NULL) OR (increase_rate < 'Infinity'::numeric))));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_company_id_contract_code_key" UNIQUE (company_id, contract_code);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_contract_code_check" CHECK ((length(TRIM(BOTH FROM contract_code)) > 0));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_currency_check" CHECK ((currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_deposit_amount_check" CHECK ((deposit_amount >= (0)::numeric));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_deposit_currency_check" CHECK ((deposit_currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_guarantee_amount_check" CHECK ((guarantee_amount >= (0)::numeric));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_guarantee_currency_check" CHECK ((guarantee_currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_increase_rate_check" CHECK ((increase_rate >= (0)::numeric));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_increase_type_check" CHECK ((increase_type = ANY (ARRAY['unknown'::text, 'cpi'::text, 'fixed'::text, 'manual'::text, 'none'::text])));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_monthly_rent_check" CHECK ((monthly_rent >= (0)::numeric));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_payment_day_check" CHECK (((payment_day >= 1) AND (payment_day <= 31)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_payment_frequency_check" CHECK ((payment_frequency = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'semiannual'::text, 'annual'::text])));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_pkey" PRIMARY KEY (id);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'active'::text, 'expired'::text, 'terminated'::text, 'cancelled'::text])));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_vat_rate_check" CHECK (((vat_rate >= (0)::numeric) AND (vat_rate <= (100)::numeric)));

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_vat_type_check" CHECK ((vat_type = ANY (ARRAY['unknown'::text, 'excluded'::text, 'included'::text, 'exempt'::text])));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_acquisition_cost_check" CHECK ((acquisition_cost >= (0)::numeric));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_book_value_check" CHECK ((book_value >= (0)::numeric));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_check" CHECK (((net_area IS NULL) OR (gross_area IS NULL) OR (net_area <= gross_area)));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."properties" ADD CONSTRAINT "properties_company_id_property_code_key" UNIQUE (company_id, property_code);

ALTER TABLE public."properties" ADD CONSTRAINT "properties_currency_check" CHECK ((currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_expected_monthly_rent_check" CHECK ((expected_monthly_rent >= (0)::numeric));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_financial_values_valid" CHECK ((((acquisition_cost IS NULL) OR ((acquisition_cost >= (0)::numeric) AND (acquisition_cost <= 9999999999999999.99))) AND ((book_value IS NULL) OR ((book_value >= (0)::numeric) AND (book_value <= 9999999999999999.99))) AND ((market_value IS NULL) OR ((market_value >= (0)::numeric) AND (market_value <= 9999999999999999.99))) AND ((expected_monthly_rent IS NULL) OR ((expected_monthly_rent >= (0)::numeric) AND (expected_monthly_rent <= 9999999999999999.99)))));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_gross_area_check" CHECK ((gross_area > (0)::numeric));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_market_value_check" CHECK ((market_value >= (0)::numeric));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_net_area_check" CHECK ((net_area > (0)::numeric));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_pkey" PRIMARY KEY (id);

ALTER TABLE public."properties" ADD CONSTRAINT "properties_property_type_check" CHECK ((property_type = ANY (ARRAY['residential'::text, 'commercial'::text, 'land'::text, 'office'::text, 'warehouse'::text, 'other'::text])));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_status_check" CHECK ((status = ANY (ARRAY['unknown'::text, 'vacant'::text, 'rented'::text, 'company_use'::text, 'under_construction'::text, 'sold'::text])));

ALTER TABLE public."properties" ADD CONSTRAINT "properties_valuation_date_required" CHECK (((market_value IS NULL) OR (valuation_date IS NOT NULL)));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_accrual_code_check" CHECK ((length(TRIM(BOTH FROM accrual_code)) > 0));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_allocation_key" UNIQUE (company_id, lease_id, id, currency);

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_check" CHECK ((period_end >= period_start));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_check1" CHECK (((net_amount < 'Infinity'::numeric) AND (vat_amount < 'Infinity'::numeric)));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_check2" CHECK ((vat_amount = round(((net_amount * vat_rate) / (100)::numeric), 2)));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_check3" CHECK (((status <> 'posted'::text) OR (posted_at IS NOT NULL)));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_check4" CHECK (((status <> 'cancelled'::text) OR ((cancelled_at IS NOT NULL) AND (cancellation_reason IS NOT NULL) AND (length(TRIM(BOTH FROM cancellation_reason)) >= 5))));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_company_id_accrual_code_key" UNIQUE (company_id, accrual_code);

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_currency_check" CHECK ((currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_generation_type_check" CHECK ((generation_type = ANY (ARRAY['manual'::text, 'automatic'::text])));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_net_amount_check" CHECK ((net_amount >= (0)::numeric));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_pkey" PRIMARY KEY (id);

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'posted'::text, 'cancelled'::text])));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_vat_amount_check" CHECK ((vat_amount >= (0)::numeric));

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_vat_rate_check" CHECK (((vat_rate >= (0)::numeric) AND (vat_rate <= (100)::numeric)));

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_amount_check" CHECK (((amount > (0)::numeric) AND (amount < 'Infinity'::numeric)));

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_company_id_collection_id_accrua_key" UNIQUE (company_id, collection_id, accrual_id);

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_currency_check" CHECK ((currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_pkey" PRIMARY KEY (id);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_amount_check" CHECK (((amount > (0)::numeric) AND (amount < 'Infinity'::numeric)));

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_check" CHECK (((status <> 'posted'::text) OR (posted_at IS NOT NULL)));

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_check1" CHECK (((status <> 'cancelled'::text) OR ((cancelled_at IS NOT NULL) AND (cancellation_reason IS NOT NULL) AND (length(TRIM(BOTH FROM cancellation_reason)) >= 5))));

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_collection_code_check" CHECK ((length(TRIM(BOTH FROM collection_code)) > 0));

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_company_id_collection_code_key" UNIQUE (company_id, collection_code);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_company_id_lease_id_id_currency_key" UNIQUE (company_id, lease_id, id, currency);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_currency_check" CHECK ((currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_payment_method_check" CHECK ((payment_method = ANY (ARRAY['bank_transfer'::text, 'cash'::text, 'credit_card'::text, 'other'::text])));

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_pkey" PRIMARY KEY (id);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'posted'::text, 'cancelled'::text])));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_check" CHECK ((new_rent > previous_rent));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_check1" CHECK (((next_increase_date IS NULL) OR (next_increase_date > effective_date)));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_check2" CHECK (((status <> ALL (ARRAY['approved'::text, 'applied'::text])) OR ((approved_at IS NOT NULL) AND (approved_by IS NOT NULL))));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_check3" CHECK (((status <> 'applied'::text) OR ((applied_at IS NOT NULL) AND (applied_by IS NOT NULL))));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_check4" CHECK (((status <> 'cancelled'::text) OR ((cancelled_at IS NOT NULL) AND (cancellation_reason IS NOT NULL) AND (length(TRIM(BOTH FROM cancellation_reason)) >= 5))));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_company_id_increase_code_key" UNIQUE (company_id, increase_code);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_currency_check" CHECK ((currency = ANY (ARRAY['TRY'::text, 'USD'::text, 'EUR'::text])));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_increase_code_check" CHECK ((length(TRIM(BOTH FROM increase_code)) > 0));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_increase_type_check" CHECK ((increase_type = ANY (ARRAY['cpi'::text, 'fixed'::text, 'manual'::text, 'court_decision'::text, 'mutual_agreement'::text])));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_new_rent_check" CHECK (((new_rent > (0)::numeric) AND (new_rent < 'Infinity'::numeric)));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_pkey" PRIMARY KEY (id);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_previous_rent_check" CHECK (((previous_rent > (0)::numeric) AND (previous_rent < 'Infinity'::numeric)));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_reference_rate_check" CHECK (((reference_rate >= (0)::numeric) AND (reference_rate < 'Infinity'::numeric)));

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'approved'::text, 'applied'::text, 'cancelled'::text])));

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_company_id_id_key" UNIQUE (company_id, id);

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_company_id_tenant_code_key" UNIQUE (company_id, tenant_code);

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_identity_number_check" CHECK (((identity_number IS NULL) OR (identity_number ~ '^[0-9]{11}$'::text)));

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_name_check" CHECK ((length(TRIM(BOTH FROM name)) > 0));

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_pkey" PRIMARY KEY (id);

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_tax_number_check" CHECK (((tax_number IS NULL) OR (tax_number ~ '^[0-9]{10}$'::text)));

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_tenant_code_check" CHECK ((length(TRIM(BOTH FROM tenant_code)) > 0));

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_tenant_type_check" CHECK ((tenant_type = ANY (ARRAY['individual'::text, 'corporate'::text])));

CREATE INDEX lease_contracts_company_idx ON public.lease_contracts USING btree (company_id);

CREATE INDEX lease_contracts_end_date_idx ON public.lease_contracts USING btree (company_id, end_date);

CREATE INDEX lease_contracts_increase_idx ON public.lease_contracts USING btree (company_id, next_increase_date);

CREATE INDEX lease_contracts_property_idx ON public.lease_contracts USING btree (company_id, property_id);

CREATE INDEX lease_contracts_status_idx ON public.lease_contracts USING btree (company_id, status);

CREATE INDEX lease_contracts_tenant_idx ON public.lease_contracts USING btree (company_id, tenant_id);

CREATE UNIQUE INDEX lease_one_active_per_property ON public.lease_contracts USING btree (company_id, property_id) WHERE (status = 'active'::text);

CREATE INDEX properties_company_id_idx ON public.properties USING btree (company_id);

CREATE INDEX properties_company_status_idx ON public.properties USING btree (company_id, status);

CREATE INDEX rent_accruals_company_idx ON public.rent_accruals USING btree (company_id);

CREATE INDEX rent_accruals_currency_idx ON public.rent_accruals USING btree (company_id, currency);

CREATE INDEX rent_accruals_due_date_idx ON public.rent_accruals USING btree (company_id, due_date);

CREATE INDEX rent_accruals_lease_idx ON public.rent_accruals USING btree (company_id, lease_id);

CREATE INDEX rent_accruals_period_idx ON public.rent_accruals USING btree (company_id, period_start);

CREATE INDEX rent_accruals_status_idx ON public.rent_accruals USING btree (company_id, status);

CREATE UNIQUE INDEX rent_accruals_unique_period ON public.rent_accruals USING btree (company_id, lease_id, period_start, period_end) WHERE (status <> 'cancelled'::text);

CREATE INDEX rent_allocations_accrual_idx ON public.rent_collection_allocations USING btree (company_id, accrual_id);

CREATE INDEX rent_allocations_collection_idx ON public.rent_collection_allocations USING btree (company_id, collection_id);

CREATE INDEX rent_collections_company_idx ON public.rent_collections USING btree (company_id);

CREATE INDEX rent_collections_date_idx ON public.rent_collections USING btree (company_id, collection_date);

CREATE INDEX rent_collections_lease_idx ON public.rent_collections USING btree (company_id, lease_id);

CREATE INDEX rent_collections_status_idx ON public.rent_collections USING btree (company_id, status);

CREATE INDEX rent_increases_company_idx ON public.rent_increases USING btree (company_id);

CREATE INDEX rent_increases_date_idx ON public.rent_increases USING btree (company_id, effective_date);

CREATE INDEX rent_increases_lease_idx ON public.rent_increases USING btree (company_id, lease_id);

CREATE UNIQUE INDEX rent_increases_pending_unique ON public.rent_increases USING btree (company_id, lease_id) WHERE (status = ANY (ARRAY['draft'::text, 'approved'::text]));

CREATE INDEX rent_increases_status_idx ON public.rent_increases USING btree (company_id, status);

CREATE UNIQUE INDEX rent_increases_unique_date ON public.rent_increases USING btree (company_id, lease_id, effective_date) WHERE (status <> 'cancelled'::text);

CREATE INDEX tenants_company_active_idx ON public.tenants USING btree (company_id, is_active);

CREATE INDEX tenants_company_id_idx ON public.tenants USING btree (company_id);

CREATE INDEX tenants_company_name_idx ON public.tenants USING btree (company_id, name);

ALTER TABLE public."audit_logs" ADD CONSTRAINT "audit_logs_company_id_department_id_fkey" FOREIGN KEY (company_id, department_id) REFERENCES departments(company_id, id);

ALTER TABLE public."audit_logs" ADD CONSTRAINT "audit_logs_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."company_memberships" ADD CONSTRAINT "company_memberships_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."company_memberships" ADD CONSTRAINT "company_memberships_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public."department_memberships" ADD CONSTRAINT "department_memberships_company_id_department_id_fkey" FOREIGN KEY (company_id, department_id) REFERENCES departments(company_id, id);

ALTER TABLE public."department_memberships" ADD CONSTRAINT "department_memberships_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id);

ALTER TABLE public."departments" ADD CONSTRAINT "departments_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_company_id_property_id_fkey" FOREIGN KEY (company_id, property_id) REFERENCES properties(company_id, id);

ALTER TABLE public."lease_contracts" ADD CONSTRAINT "lease_contracts_company_id_tenant_id_fkey" FOREIGN KEY (company_id, tenant_id) REFERENCES tenants(company_id, id);

ALTER TABLE public."properties" ADD CONSTRAINT "properties_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."rent_accruals" ADD CONSTRAINT "rent_accruals_company_id_lease_id_fkey" FOREIGN KEY (company_id, lease_id) REFERENCES lease_contracts(company_id, id);

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_company_id_lease_id_accrual_id_fkey" FOREIGN KEY (company_id, lease_id, accrual_id, currency) REFERENCES rent_accruals(company_id, lease_id, id, currency);

ALTER TABLE public."rent_collection_allocations" ADD CONSTRAINT "rent_collection_allocations_company_id_lease_id_collection_fkey" FOREIGN KEY (company_id, lease_id, collection_id, currency) REFERENCES rent_collections(company_id, lease_id, id, currency);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."rent_collections" ADD CONSTRAINT "rent_collections_company_id_lease_id_fkey" FOREIGN KEY (company_id, lease_id) REFERENCES lease_contracts(company_id, id);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_applied_by_fkey" FOREIGN KEY (applied_by) REFERENCES auth.users(id);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_approved_by_fkey" FOREIGN KEY (approved_by) REFERENCES auth.users(id);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

ALTER TABLE public."rent_increases" ADD CONSTRAINT "rent_increases_company_id_lease_id_fkey" FOREIGN KEY (company_id, lease_id) REFERENCES lease_contracts(company_id, id);

ALTER TABLE public."tenants" ADD CONSTRAINT "tenants_company_id_fkey" FOREIGN KEY (company_id) REFERENCES companies(id);

CREATE TRIGGER audit_companies_update AFTER UPDATE ON public.companies FOR EACH ROW EXECUTE FUNCTION audit_company_update();

CREATE TRIGGER audit_company_memberships AFTER INSERT OR DELETE OR UPDATE ON public.company_memberships FOR EACH ROW EXECUTE FUNCTION record_audit_log();

CREATE TRIGGER audit_department_memberships AFTER INSERT OR DELETE OR UPDATE ON public.department_memberships FOR EACH ROW EXECUTE FUNCTION record_audit_log();

CREATE TRIGGER audit_departments AFTER INSERT OR DELETE OR UPDATE ON public.departments FOR EACH ROW EXECUTE FUNCTION record_audit_log();

CREATE TRIGGER audit_lease_contracts AFTER INSERT OR DELETE OR UPDATE ON public.lease_contracts FOR EACH ROW EXECUTE FUNCTION audit_lease_changes();

CREATE TRIGGER set_lease_updated_at BEFORE UPDATE ON public.lease_contracts FOR EACH ROW EXECUTE FUNCTION set_lease_updated_at();

CREATE TRIGGER audit_properties AFTER INSERT OR DELETE OR UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION record_audit_log();

CREATE TRIGGER properties_updated_at BEFORE UPDATE ON public.properties FOR EACH ROW EXECUTE FUNCTION set_property_updated_at();

CREATE TRIGGER protect_leased_property BEFORE UPDATE OF status, is_active ON public.properties FOR EACH ROW EXECUTE FUNCTION protect_leased_property();

CREATE TRIGGER protect_property_currency BEFORE UPDATE OF currency ON public.properties FOR EACH ROW EXECUTE FUNCTION protect_property_currency();

CREATE TRIGGER audit_rent_accruals AFTER INSERT OR DELETE OR UPDATE ON public.rent_accruals FOR EACH ROW EXECUTE FUNCTION audit_rent_accrual_changes();

CREATE TRIGGER protect_rent_accrual_increase_period BEFORE INSERT OR UPDATE ON public.rent_accruals FOR EACH ROW EXECUTE FUNCTION protect_rent_accrual_increase_period();

CREATE TRIGGER set_rent_accrual_updated_at BEFORE UPDATE ON public.rent_accruals FOR EACH ROW EXECUTE FUNCTION set_rent_accrual_updated_at();

CREATE TRIGGER audit_rent_collection_allocations AFTER INSERT OR DELETE OR UPDATE ON public.rent_collection_allocations FOR EACH ROW EXECUTE FUNCTION audit_rent_collection_changes();

CREATE TRIGGER audit_rent_collections AFTER INSERT OR DELETE OR UPDATE ON public.rent_collections FOR EACH ROW EXECUTE FUNCTION audit_rent_collection_changes();

CREATE TRIGGER set_rent_collection_updated_at BEFORE UPDATE ON public.rent_collections FOR EACH ROW EXECUTE FUNCTION set_rent_collection_updated_at();

CREATE TRIGGER audit_rent_increases AFTER INSERT OR DELETE OR UPDATE ON public.rent_increases FOR EACH ROW EXECUTE FUNCTION audit_rent_increase_changes();

CREATE TRIGGER set_rent_increase_updated_at BEFORE UPDATE ON public.rent_increases FOR EACH ROW EXECUTE FUNCTION set_rent_increase_updated_at();

CREATE TRIGGER audit_tenants AFTER INSERT OR DELETE OR UPDATE ON public.tenants FOR EACH ROW EXECUTE FUNCTION audit_tenant_changes();

CREATE TRIGGER set_tenant_updated_at BEFORE UPDATE ON public.tenants FOR EACH ROW EXECUTE FUNCTION set_tenant_updated_at();

ALTER TABLE public."audit_logs" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."companies" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."company_memberships" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."department_memberships" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."departments" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."lease_contracts" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."properties" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."rent_accruals" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."rent_collection_allocations" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."rent_collections" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."rent_increases" ENABLE ROW LEVEL SECURITY;

ALTER TABLE public."tenants" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit_logs_read_owner" ON public."audit_logs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM company_memberships m
  WHERE ((m.company_id = audit_logs.company_id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = 'owner'::text) AND (m.is_active = true)))));

CREATE POLICY "company_read_authorized" ON public."companies" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((is_active = true) AND (EXISTS ( SELECT 1
   FROM company_memberships m
  WHERE ((m.company_id = companies.id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.is_active = true))))));

CREATE POLICY "company_update_owner" ON public."companies" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (((is_active = true) AND (EXISTS ( SELECT 1
   FROM company_memberships m
  WHERE ((m.company_id = companies.id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = 'owner'::text) AND (m.is_active = true)))))) WITH CHECK (((is_active = true) AND (EXISTS ( SELECT 1
   FROM company_memberships m
  WHERE ((m.company_id = companies.id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.role = 'owner'::text) AND (m.is_active = true))))));

CREATE POLICY "membership_read_own" ON public."company_memberships" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((user_id = ( SELECT auth.uid() AS uid)) AND (is_active = true)));

CREATE POLICY "department_membership_read_own" ON public."department_memberships" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((user_id = ( SELECT auth.uid() AS uid)) AND (is_active = true) AND (EXISTS ( SELECT 1
   FROM company_memberships m
  WHERE ((m.company_id = department_memberships.company_id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.is_active = true))))));

CREATE POLICY "department_read_authorized" ON public."departments" AS PERMISSIVE FOR SELECT TO "authenticated" USING (((is_active = true) AND (EXISTS ( SELECT 1
   FROM company_memberships m
  WHERE ((m.company_id = departments.company_id) AND (m.user_id = ( SELECT auth.uid() AS uid)) AND (m.is_active = true) AND ((m.role = ANY (ARRAY['owner'::text, 'admin'::text])) OR (EXISTS ( SELECT 1
           FROM department_memberships dm
          WHERE ((dm.department_id = departments.id) AND (dm.company_id = departments.company_id) AND (dm.user_id = ( SELECT auth.uid() AS uid)) AND (dm.is_active = true))))))))));

CREATE POLICY "leases_insert_authorized" ON public."lease_contracts" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((can_manage_leases(company_id) AND (status = 'draft'::text)));

CREATE POLICY "leases_read_authorized" ON public."lease_contracts" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_leases(company_id));

CREATE POLICY "leases_update_authorized" ON public."lease_contracts" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((can_manage_leases(company_id) AND (status = 'draft'::text))) WITH CHECK ((can_manage_leases(company_id) AND (status = 'draft'::text)));

CREATE POLICY "properties_insert_authorized" ON public."properties" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (can_manage_properties(company_id));

CREATE POLICY "properties_read_authorized" ON public."properties" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_properties(company_id));

CREATE POLICY "properties_update_authorized" ON public."properties" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (can_manage_properties(company_id)) WITH CHECK (can_manage_properties(company_id));

CREATE POLICY "rent_accruals_read_authorized" ON public."rent_accruals" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_rent_accruals(company_id));

CREATE POLICY "rent_allocations_read_authorized" ON public."rent_collection_allocations" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_rent_collections(company_id));

CREATE POLICY "rent_collections_read_authorized" ON public."rent_collections" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_rent_collections(company_id));

CREATE POLICY "rent_increases_read_authorized" ON public."rent_increases" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_rent_increases(company_id));

CREATE POLICY "tenants_insert_authorized" ON public."tenants" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (can_manage_tenants(company_id));

CREATE POLICY "tenants_read_authorized" ON public."tenants" AS PERMISSIVE FOR SELECT TO "authenticated" USING (can_read_tenants(company_id));

CREATE POLICY "tenants_update_authorized" ON public."tenants" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (can_manage_tenants(company_id)) WITH CHECK (can_manage_tenants(company_id));

REVOKE ALL ON FUNCTION public.activate_lease(p_company_id uuid, p_lease_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.activate_lease(p_company_id uuid, p_lease_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.allocate_rent_collection(p_company_id uuid, p_collection_id uuid, p_accrual_id uuid, p_amount numeric) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.allocate_rent_collection(p_company_id uuid, p_collection_id uuid, p_accrual_id uuid, p_amount numeric) TO "authenticated";

REVOKE ALL ON FUNCTION public.apply_rent_increase(p_company_id uuid, p_increase_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.apply_rent_increase(p_company_id uuid, p_increase_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.approve_rent_increase(p_company_id uuid, p_increase_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.approve_rent_increase(p_company_id uuid, p_increase_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.audit_company_update() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.audit_lease_changes() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.audit_rent_accrual_changes() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.audit_rent_collection_changes() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.audit_rent_increase_changes() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.audit_tenant_changes() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_approve_rent_increases(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_approve_rent_increases(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_leases(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_leases(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_properties(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_properties(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_property_financials(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_property_financials(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_property_status(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_property_status(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_rent_accruals(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_rent_accruals(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_rent_collections(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_rent_collections(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_rent_increases(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_rent_increases(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_manage_tenants(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_manage_tenants(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_post_rent_accruals(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_post_rent_accruals(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_post_rent_collections(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_post_rent_collections(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_company_profile(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_company_profile(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_leases(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_leases(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_properties(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_properties(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_rent_accruals(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_rent_accruals(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_rent_balances(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_rent_balances(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_rent_collections(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_rent_collections(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_rent_increases(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_rent_increases(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_rent_reports(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_rent_reports(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_tenant_details(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_tenant_details(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.can_read_tenants(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.can_read_tenants(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.cancel_rent_accrual(p_company_id uuid, p_accrual_id uuid, p_reason text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.cancel_rent_accrual(p_company_id uuid, p_accrual_id uuid, p_reason text) TO "authenticated";

REVOKE ALL ON FUNCTION public.cancel_rent_collection(p_company_id uuid, p_collection_id uuid, p_reason text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.cancel_rent_collection(p_company_id uuid, p_collection_id uuid, p_reason text) TO "authenticated";

REVOKE ALL ON FUNCTION public.cancel_rent_increase(p_company_id uuid, p_increase_id uuid, p_reason text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.cancel_rent_increase(p_company_id uuid, p_increase_id uuid, p_reason text) TO "authenticated";

REVOKE ALL ON FUNCTION public.close_lease(p_company_id uuid, p_lease_id uuid, p_action text, p_date date, p_reason text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.close_lease(p_company_id uuid, p_lease_id uuid, p_action text, p_date date, p_reason text) TO "authenticated";

REVOKE ALL ON FUNCTION public.create_rent_accrual(p_company_id uuid, p_lease_id uuid, p_period_start date) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.create_rent_accrual(p_company_id uuid, p_lease_id uuid, p_period_start date) TO "authenticated";

REVOKE ALL ON FUNCTION public.create_rent_collection(p_company_id uuid, p_lease_id uuid, p_collection_date date, p_amount numeric, p_currency text, p_payment_method text, p_bank_reference text, p_description text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.create_rent_collection(p_company_id uuid, p_lease_id uuid, p_collection_date date, p_amount numeric, p_currency text, p_payment_method text, p_bank_reference text, p_description text) TO "authenticated";

REVOKE ALL ON FUNCTION public.create_rent_increase(p_company_id uuid, p_lease_id uuid, p_effective_date date, p_new_rent numeric, p_increase_type text, p_reference_rate numeric, p_next_increase_date date, p_source_reference text, p_description text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.create_rent_increase(p_company_id uuid, p_lease_id uuid, p_effective_date date, p_new_rent numeric, p_increase_type text, p_reference_rate numeric, p_next_increase_date date, p_source_reference text, p_description text) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_company_audit_logs(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_company_audit_logs(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_company_permissions(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_company_permissions(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_company_profile(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_company_profile(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_company_users(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_company_users(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_lease_details(p_company_id uuid, p_lease_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_lease_details(p_company_id uuid, p_lease_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_rent_accrual_balances(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_rent_accrual_balances(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_rent_collection_balances(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_rent_collection_balances(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_rent_open_receivables(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_rent_open_receivables(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_rent_receivable_aging(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_rent_receivable_aging(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_rent_report_summary(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_rent_report_summary(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_rent_tenant_risk_report(p_company_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_rent_tenant_risk_report(p_company_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.get_tenant_details(p_company_id uuid, p_tenant_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.get_tenant_details(p_company_id uuid, p_tenant_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.post_rent_accrual(p_company_id uuid, p_accrual_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.post_rent_accrual(p_company_id uuid, p_accrual_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.post_rent_collection(p_company_id uuid, p_collection_id uuid) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.post_rent_collection(p_company_id uuid, p_collection_id uuid) TO "authenticated";

REVOKE ALL ON FUNCTION public.protect_leased_property() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.protect_property_currency() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.protect_rent_accrual_increase_period() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_audit_log() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC;

REVOKE ALL ON FUNCTION public.set_lease_updated_at() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_property_updated_at() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_rent_accrual_updated_at() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_rent_collection_updated_at() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_rent_increase_updated_at() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_tenant_updated_at() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.update_property_financials(p_company_id uuid, p_property_id uuid, p_acquisition_cost numeric, p_book_value numeric, p_market_value numeric, p_valuation_date date, p_expected_monthly_rent numeric, p_currency text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.update_property_financials(p_company_id uuid, p_property_id uuid, p_acquisition_cost numeric, p_book_value numeric, p_market_value numeric, p_valuation_date date, p_expected_monthly_rent numeric, p_currency text) TO "authenticated";

REVOKE ALL ON FUNCTION public.update_property_status(p_company_id uuid, p_property_id uuid, p_status text) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.update_property_status(p_company_id uuid, p_property_id uuid, p_status text) TO "authenticated";

REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.audit_logs TO "service_role";

GRANT REFERENCES ON TABLE public.audit_logs TO "service_role";

GRANT TRIGGER ON TABLE public.audit_logs TO "service_role";

GRANT MAINTAIN ON TABLE public.audit_logs TO "service_role";

GRANT SELECT ON TABLE public.audit_logs TO "authenticated";

REVOKE ALL ON TABLE public.companies FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.companies TO "service_role";

GRANT REFERENCES ON TABLE public.companies TO "service_role";

GRANT TRIGGER ON TABLE public.companies TO "service_role";

GRANT MAINTAIN ON TABLE public.companies TO "service_role";

REVOKE ALL ON TABLE public.company_memberships FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.company_memberships TO "service_role";

GRANT REFERENCES ON TABLE public.company_memberships TO "service_role";

GRANT TRIGGER ON TABLE public.company_memberships TO "service_role";

GRANT MAINTAIN ON TABLE public.company_memberships TO "service_role";

GRANT SELECT ON TABLE public.company_memberships TO "authenticated";

REVOKE ALL ON TABLE public.department_memberships FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.department_memberships TO "service_role";

GRANT REFERENCES ON TABLE public.department_memberships TO "service_role";

GRANT TRIGGER ON TABLE public.department_memberships TO "service_role";

GRANT MAINTAIN ON TABLE public.department_memberships TO "service_role";

GRANT SELECT ON TABLE public.department_memberships TO "authenticated";

REVOKE ALL ON TABLE public.departments FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.departments TO "service_role";

GRANT REFERENCES ON TABLE public.departments TO "service_role";

GRANT TRIGGER ON TABLE public.departments TO "service_role";

GRANT MAINTAIN ON TABLE public.departments TO "service_role";

GRANT SELECT ON TABLE public.departments TO "authenticated";

REVOKE ALL ON TABLE public.lease_contracts FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.lease_contracts TO "service_role";

GRANT REFERENCES ON TABLE public.lease_contracts TO "service_role";

GRANT TRIGGER ON TABLE public.lease_contracts TO "service_role";

GRANT MAINTAIN ON TABLE public.lease_contracts TO "service_role";

REVOKE ALL ON TABLE public.properties FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.properties TO "service_role";

GRANT REFERENCES ON TABLE public.properties TO "service_role";

GRANT TRIGGER ON TABLE public.properties TO "service_role";

GRANT MAINTAIN ON TABLE public.properties TO "service_role";

GRANT SELECT ON TABLE public.properties TO "authenticated";

REVOKE ALL ON TABLE public.rent_accrual_balances FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.rent_accrual_balances TO "service_role";

GRANT REFERENCES ON TABLE public.rent_accrual_balances TO "service_role";

GRANT TRIGGER ON TABLE public.rent_accrual_balances TO "service_role";

GRANT MAINTAIN ON TABLE public.rent_accrual_balances TO "service_role";

REVOKE ALL ON TABLE public.rent_accruals FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.rent_accruals TO "service_role";

GRANT REFERENCES ON TABLE public.rent_accruals TO "service_role";

GRANT TRIGGER ON TABLE public.rent_accruals TO "service_role";

GRANT MAINTAIN ON TABLE public.rent_accruals TO "service_role";

REVOKE ALL ON TABLE public.rent_collection_allocations FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.rent_collection_allocations TO "service_role";

GRANT REFERENCES ON TABLE public.rent_collection_allocations TO "service_role";

GRANT TRIGGER ON TABLE public.rent_collection_allocations TO "service_role";

GRANT MAINTAIN ON TABLE public.rent_collection_allocations TO "service_role";

REVOKE ALL ON TABLE public.rent_collection_balances FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.rent_collection_balances TO "service_role";

GRANT REFERENCES ON TABLE public.rent_collection_balances TO "service_role";

GRANT TRIGGER ON TABLE public.rent_collection_balances TO "service_role";

GRANT MAINTAIN ON TABLE public.rent_collection_balances TO "service_role";

REVOKE ALL ON TABLE public.rent_collections FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.rent_collections TO "service_role";

GRANT REFERENCES ON TABLE public.rent_collections TO "service_role";

GRANT TRIGGER ON TABLE public.rent_collections TO "service_role";

GRANT MAINTAIN ON TABLE public.rent_collections TO "service_role";

REVOKE ALL ON TABLE public.rent_increases FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.rent_increases TO "service_role";

GRANT REFERENCES ON TABLE public.rent_increases TO "service_role";

GRANT TRIGGER ON TABLE public.rent_increases TO "service_role";

GRANT MAINTAIN ON TABLE public.rent_increases TO "service_role";

REVOKE ALL ON TABLE public.tenants FROM PUBLIC, anon, authenticated, service_role;

GRANT TRUNCATE ON TABLE public.tenants TO "service_role";

GRANT REFERENCES ON TABLE public.tenants TO "service_role";

GRANT TRIGGER ON TABLE public.tenants TO "service_role";

GRANT MAINTAIN ON TABLE public.tenants TO "service_role";

GRANT UPDATE ("address") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("capital") ON TABLE public."companies" TO "authenticated";

GRANT SELECT ("code") ON TABLE public."companies" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("email") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("establishment_date") ON TABLE public."companies" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."companies" TO "authenticated";

GRANT SELECT ("is_active") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("legal_name") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("logo_url") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("mersis_number") ON TABLE public."companies" TO "authenticated";

GRANT SELECT ("name") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("phone") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("tax_number") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("tax_office") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("trade_registry_number") ON TABLE public."companies" TO "authenticated";

GRANT SELECT ("updated_at") ON TABLE public."companies" TO "authenticated";

GRANT UPDATE ("website") ON TABLE public."companies" TO "authenticated";

GRANT INSERT ("company_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("company_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("contract_code") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("contract_code") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("contract_code") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("deposit_amount") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("deposit_amount") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("deposit_amount") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("deposit_currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("deposit_currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("deposit_currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("end_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("end_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("end_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("guarantee_amount") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("guarantee_amount") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("guarantee_amount") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("guarantee_currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("guarantee_currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("guarantee_currency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("guarantee_description") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("guarantee_description") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("increase_rate") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("increase_rate") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("increase_rate") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("increase_type") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("increase_type") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("increase_type") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("monthly_rent") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("monthly_rent") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("monthly_rent") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("next_increase_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("next_increase_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("next_increase_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("notes") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("notes") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("payment_day") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("payment_day") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("payment_day") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("payment_frequency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("payment_frequency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("payment_frequency") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("property_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("property_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("property_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("signature_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("signature_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("signature_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("source_reference") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("source_reference") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("start_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("start_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("start_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("status") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("tenant_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("tenant_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("tenant_id") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("termination_date") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("updated_at") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("vat_rate") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("vat_rate") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("vat_rate") ON TABLE public."lease_contracts" TO "authenticated";

GRANT UPDATE ("vat_type") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("vat_type") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("vat_type") ON TABLE public."lease_contracts" TO "authenticated";

GRANT SELECT ("verified_at") ON TABLE public."lease_contracts" TO "authenticated";

GRANT INSERT ("acquisition_date") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("acquisition_date") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("address") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("address") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("block_number") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("block_number") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("building_block") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("building_block") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("company_id") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("district") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("district") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("floor_number") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("floor_number") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("gross_area") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("gross_area") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("independent_unit_number") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("independent_unit_number") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("name") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("name") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("neighborhood") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("neighborhood") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("net_area") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("net_area") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("notes") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("notes") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("parcel_number") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("parcel_number") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("project_name") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("project_name") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("property_code") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("property_code") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("property_type") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("property_type") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("province") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("province") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("room_count") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("room_count") ON TABLE public."properties" TO "authenticated";

GRANT UPDATE ("source_reference") ON TABLE public."properties" TO "authenticated";

GRANT INSERT ("source_reference") ON TABLE public."properties" TO "authenticated";

GRANT SELECT ("accrual_code") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("accrual_date") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("cancelled_at") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("company_id") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("currency") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("due_date") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("generation_type") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("gross_amount") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("lease_id") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("net_amount") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("period_end") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("period_start") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("posted_at") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("status") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("updated_at") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("vat_amount") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("vat_rate") ON TABLE public."rent_accruals" TO "authenticated";

GRANT SELECT ("accrual_id") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("amount") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("collection_id") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("company_id") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("currency") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("lease_id") ON TABLE public."rent_collection_allocations" TO "authenticated";

GRANT SELECT ("amount") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("cancelled_at") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("collection_code") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("collection_date") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("company_id") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("currency") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("lease_id") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("payment_method") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("posted_at") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("status") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("updated_at") ON TABLE public."rent_collections" TO "authenticated";

GRANT SELECT ("applied_at") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("applied_by") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("approved_at") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("approved_by") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("cancelled_at") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("company_id") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("currency") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("effective_date") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("increase_code") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("increase_rate") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("increase_type") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("lease_id") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("new_rent") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("next_increase_date") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("previous_rent") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("reference_rate") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("status") ON TABLE public."rent_increases" TO "authenticated";

GRANT SELECT ("updated_at") ON TABLE public."rent_increases" TO "authenticated";

GRANT UPDATE ("address") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("address") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("authorized_person") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("authorized_person") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("company_id") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("company_id") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("created_at") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("email") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("email") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("id") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("identity_number") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("identity_number") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("is_active") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("name") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("name") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("name") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("notes") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("notes") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("phone") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("phone") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("source_reference") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("source_reference") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("tax_number") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("tax_number") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("tax_office") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("tax_office") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("tenant_code") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("tenant_code") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("tenant_code") ON TABLE public."tenants" TO "authenticated";

GRANT UPDATE ("tenant_type") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("tenant_type") ON TABLE public."tenants" TO "authenticated";

GRANT INSERT ("tenant_type") ON TABLE public."tenants" TO "authenticated";

GRANT SELECT ("updated_at") ON TABLE public."tenants" TO "authenticated";
