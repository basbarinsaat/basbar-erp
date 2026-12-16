-- Run only in an isolated database where the department operations migration is installed.
-- All users, companies, work items and audit events below are synthetic and rolled back.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
    ('e1000000-0000-4000-8000-000000000001', 'operations-owner@example.test'),
    ('e1000000-0000-4000-8000-000000000002', 'operations-manager@example.test'),
    ('e1000000-0000-4000-8000-000000000003', 'operations-viewer@example.test'),
    ('e1000000-0000-4000-8000-000000000004', 'operations-admin-b@example.test'),
    ('e1000000-0000-4000-8000-000000000005', 'operations-inactive-member@example.test'),
    ('e1000000-0000-4000-8000-000000000006', 'operations-inactive-department@example.test');

INSERT INTO public.companies (id, code, name) VALUES
    ('e2000000-0000-4000-8000-000000000001', 'OPS-FIX-A', 'Sentetik operasyon şirketi A'),
    ('e2000000-0000-4000-8000-000000000002', 'OPS-FIX-B', 'Sentetik operasyon şirketi B');

INSERT INTO public.company_memberships (company_id, user_id, role) VALUES
    ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'owner'),
    ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002', 'viewer'),
    ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000003', 'viewer'),
    ('e2000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000004', 'admin'),
    ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000005', 'viewer'),
    ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000006', 'viewer');

INSERT INTO public.departments (id, company_id, code, name, is_active) VALUES
    ('e3000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'STE', 'Sentetik site yönetimi', true),
    ('e3000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000001', 'IK', 'Sentetik insan kaynakları', true),
    ('e3000000-0000-4000-8000-000000000003', 'e2000000-0000-4000-8000-000000000001', 'HUK', 'Sentetik hukuk', true),
    ('e3000000-0000-4000-8000-000000000004', 'e2000000-0000-4000-8000-000000000001', 'BT', 'Sentetik bilgi teknolojileri', false),
    ('e3000000-0000-4000-8000-000000000005', 'e2000000-0000-4000-8000-000000000002', 'STE', 'Sentetik diğer site birimi', true);

INSERT INTO public.department_memberships (company_id, department_id, user_id, role, is_active) VALUES
    ('e2000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002', 'manager', true),
    ('e2000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000003', 'viewer', true),
    ('e2000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000005', 'manager', false),
    ('e2000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000006', 'manager', true);

SET LOCAL ROLE authenticated;

DO $checks$
DECLARE
    company_a constant uuid := 'e2000000-0000-4000-8000-000000000001';
    company_b constant uuid := 'e2000000-0000-4000-8000-000000000002';
    owner_a constant uuid := 'e1000000-0000-4000-8000-000000000001';
    manager_a constant uuid := 'e1000000-0000-4000-8000-000000000002';
    viewer_a constant uuid := 'e1000000-0000-4000-8000-000000000003';
    admin_b constant uuid := 'e1000000-0000-4000-8000-000000000004';
    fixture_due constant date := (now() AT TIME ZONE 'Europe/Istanbul')::date + 7;
    fixture record;
    ste_item uuid;
    legal_item uuid;
    other_item uuid;
    item uuid;
BEGIN
    PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
    FOR fixture IN SELECT * FROM (VALUES
        ('STE', 'maintenance', 'Sentetik bakım'),
        ('IK', 'onboarding', 'Sentetik işe giriş'),
        ('HUK', 'contract', 'Sentetik sözleşme'),
        ('BT', 'incident', 'Sentetik olay')
    ) AS seeds(department, kind, title) LOOP
        item := public.create_operations_work_item(company_a, fixture.department, fixture.kind,
            fixture.title, 'OPS-' || fixture.department, 'Sentetik açıklama', fixture_due);
        IF item IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.operations_work_items w
            WHERE w.id = item AND w.company_id = company_a AND w.department_code = fixture.department
              AND w.kind = fixture.kind AND w.title = fixture.title AND w.reference = 'OPS-' || fixture.department
              AND w.status = 'open' AND w.version = 1 AND w.due_date = fixture_due AND w.created_by = owner_a
        ) THEN
            RAISE EXCEPTION 'Unexpected initial record for %', fixture.department;
        END IF;
        IF fixture.department = 'STE' THEN ste_item := item; END IF;
        IF fixture.department = 'HUK' THEN legal_item := item; END IF;
    END LOOP;

    IF public.create_operations_work_item(company_a, 'STE', 'maintenance', 'Sentetik bakım',
        'OPS-STE', 'Sentetik açıklama', fixture_due) IS DISTINCT FROM ste_item THEN
        RAISE EXCEPTION 'An exact creation retry must reuse the work item';
    END IF;
    BEGIN
        PERFORM public.create_operations_work_item(company_a, 'STE', 'inspection', 'Çakışan kayıt',
            'OPS-STE', 'Farklı açıklama', fixture_due);
        RAISE EXCEPTION 'Expected changed-reference conflict';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
    BEGIN
        PERFORM public.create_operations_work_item(company_a, 'STE', 'litigation', 'Uyumsuz iş türü',
            'OPS-WRONG-KIND', NULL, NULL);
        RAISE EXCEPTION 'Expected invalid department/kind pair to fail';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    FOR fixture IN SELECT * FROM (VALUES
        (E' \t\n ', 'OPS-BLANK-TITLE', NULL::date),
        ('Sentetik başlık', E' \t\n ', NULL::date),
        ('Sentetik başlık', 'OPS-DUE-BC', DATE '0001-01-01 BC'),
        ('Sentetik başlık', 'OPS-DUE-FIVE-DIGITS', DATE '10000-01-01')
    ) AS invalid_inputs(title, reference, due_date) LOOP
        BEGIN
            PERFORM public.create_operations_work_item(company_a, 'STE', 'inspection',
                fixture.title, fixture.reference, NULL, fixture.due_date);
            RAISE EXCEPTION 'Expected blank text or an out-of-range due date to fail';
        EXCEPTION WHEN invalid_parameter_value THEN NULL;
        END;
    END LOOP;
    BEGIN
        PERFORM public.create_operations_work_item(company_a, 'FIN', 'maintenance', 'Kapsam dışı iş',
            'OPS-WRONG-DEP', NULL, NULL);
        RAISE EXCEPTION 'Expected unsupported department to fail';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    item := public.transition_operations_work_item(company_a, 'HUK', legal_item, 1,
        'cancelled', 'Sentetik iptal gerekçesi');
    IF item IS DISTINCT FROM legal_item
       OR NOT EXISTS (SELECT 1 FROM public.operations_work_items WHERE id = legal_item
                      AND status = 'cancelled' AND version = 2) THEN
        RAISE EXCEPTION 'Expected an audited cancel with version increment';
    END IF;

    PERFORM set_config('request.jwt.claim.sub', admin_b::text, true);
    other_item := public.create_operations_work_item(company_b, 'STE', 'maintenance',
        'İkinci şirketin sentetik kaydı', 'OPS-STE', NULL, NULL);
    IF other_item IS NULL OR other_item = ste_item OR EXISTS (
        SELECT 1 FROM public.operations_work_items WHERE company_id = company_a
    ) THEN
        RAISE EXCEPTION 'Company admin creation or cross-company RLS failed';
    END IF;

    PERFORM set_config('request.jwt.claim.sub', viewer_a::text, true);
    IF public.can_access_operations_work_items(company_a, 'STE', false) IS DISTINCT FROM true
       OR public.can_access_operations_work_items(company_a, 'STE', true) IS DISTINCT FROM false
       OR (SELECT count(*) FROM public.operations_work_items WHERE company_id IN (company_a, company_b)) <> 1
       OR NOT EXISTS (SELECT 1 FROM public.operations_work_items WHERE id = ste_item) THEN
        RAISE EXCEPTION 'Department viewer must see only company A site work';
    END IF;
    BEGIN
        PERFORM public.create_operations_work_item(company_a, 'STE', 'inspection', 'Yetkisiz kayıt',
            'OPS-VIEWER-CREATE', NULL, NULL);
        RAISE EXCEPTION 'Expected viewer create denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'STE', ste_item, 1,
            'in_progress', 'Yetkisiz durum değişikliği');
        RAISE EXCEPTION 'Expected viewer transition denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub', manager_a::text, true);
    IF public.can_access_operations_work_items(company_a, 'STE', true) IS DISTINCT FROM true
       OR public.can_access_operations_work_items(company_a, 'HUK', false) IS DISTINCT FROM false
       OR public.can_access_operations_work_items(company_b, 'STE', false) IS DISTINCT FROM false THEN
        RAISE EXCEPTION 'Manager scope must be limited to the active company and department';
    END IF;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'HUK', legal_item, 2,
            'closed', 'Başka birimin durumu');
        RAISE EXCEPTION 'Expected other-department denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.transition_operations_work_item(company_b, 'STE', other_item, 1,
            'closed', 'Başka şirketin durumu');
        RAISE EXCEPTION 'Expected other-company denial';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'STE', other_item, 1,
            'closed', 'Kapsam dışı kayıt kimliği');
        RAISE EXCEPTION 'Expected out-of-scope item not to be found';
    EXCEPTION WHEN no_data_found THEN NULL;
    END;

    item := public.transition_operations_work_item(company_a, 'STE', ste_item, 1,
        'in_progress', 'Sentetik iş başladı');
    IF item IS DISTINCT FROM ste_item
       OR NOT EXISTS (SELECT 1 FROM public.operations_work_items WHERE id = ste_item
                      AND status = 'in_progress' AND version = 2 AND updated_at >= created_at) THEN
        RAISE EXCEPTION 'Manager transition must advance the work item version';
    END IF;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'STE', ste_item, 1,
            'closed', 'Eski sürümle kapatma');
        RAISE EXCEPTION 'Expected stale version conflict';
    EXCEPTION WHEN serialization_failure THEN NULL;
    END;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'STE', ste_item, 2,
            'open', 'Geçersiz adım');
        RAISE EXCEPTION 'Expected invalid backward transition';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'STE', ste_item, 2,
            'closed', E' \t\n ');
        RAISE EXCEPTION 'Expected a nonblank transition reason';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    PERFORM public.transition_operations_work_item(company_a, 'STE', ste_item, 2,
        'closed', 'Sentetik iş tamamlandı');
    IF NOT EXISTS (SELECT 1 FROM public.operations_work_items WHERE id = ste_item
                   AND status = 'closed' AND version = 3) THEN
        RAISE EXCEPTION 'Expected a closed record at version 3';
    END IF;
    BEGIN
        PERFORM public.transition_operations_work_item(company_a, 'STE', ste_item, 3,
            'cancelled', 'Kapanan kaydı değiştirmeyi dene');
        RAISE EXCEPTION 'Expected terminal record to remain immutable';
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
    BEGIN
        UPDATE public.operations_work_items SET title = 'Yetkisiz doğrudan düzenleme' WHERE id = ste_item;
        RAISE EXCEPTION 'Expected direct DML denial even for the department manager';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;

    PERFORM set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000005', true);
    IF public.can_access_operations_work_items(company_a, 'STE', false) IS DISTINCT FROM false
       OR EXISTS (SELECT 1 FROM public.operations_work_items WHERE id = ste_item) THEN
        RAISE EXCEPTION 'Inactive membership must not grant visibility';
    END IF;
    PERFORM set_config('request.jwt.claim.sub', 'e1000000-0000-4000-8000-000000000006', true);
    IF public.can_access_operations_work_items(company_a, 'BT', false) IS DISTINCT FROM false
       OR EXISTS (SELECT 1 FROM public.operations_work_items WHERE company_id = company_a) THEN
        RAISE EXCEPTION 'Inactive department must not grant visibility';
    END IF;

    PERFORM set_config('request.jwt.claim.sub', owner_a::text, true);
    IF (SELECT count(*) FROM public.audit_logs WHERE company_id = company_a
        AND table_name = 'operations_work_items' AND action = 'operations_work_item_created') <> 4
       OR (SELECT count(*) FROM public.audit_logs WHERE company_id = company_a
           AND table_name = 'operations_work_items' AND action = 'operations_work_item_transitioned') <> 3
       OR (SELECT count(*) FROM public.audit_logs WHERE company_id = company_a
           AND action = 'operations_work_item_transitioned' AND record_id = ste_item::text
           AND user_id = manager_a) <> 2 THEN
        RAISE EXCEPTION 'Expected exactly one actor-attributed audit event per successful change';
    END IF;

    IF has_table_privilege('authenticated', 'public.operations_work_items', 'INSERT')
       OR has_table_privilege('authenticated', 'public.operations_work_items', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.operations_work_items', 'DELETE') THEN
        RAISE EXCEPTION 'Authenticated applications must write through guarded functions';
    END IF;
END
$checks$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $anon$
BEGIN
    IF has_table_privilege('anon', 'public.operations_work_items', 'SELECT')
       OR has_function_privilege('anon', 'public.create_operations_work_item(uuid,text,text,text,text,text,date)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.transition_operations_work_item(uuid,text,uuid,integer,text,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'Anonymous applications must not have operations privileges';
    END IF;
END
$anon$;

ROLLBACK;
SELECT 'Department types, roles, isolation, concurrency and audit verified' AS result;
