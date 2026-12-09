CREATE TABLE public.finance_invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id uuid NOT NULL,
    account_code text NOT NULL,
    journal_entry_id uuid NOT NULL,
    number text NOT NULL CHECK (char_length(number) BETWEEN 1 AND 120),
    due_date date NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    FOREIGN KEY (company_id, account_code) REFERENCES public.finance_counterparties(company_id, account_code),
    FOREIGN KEY (company_id, journal_entry_id) REFERENCES public.finance_journal_entries(company_id, id),
    UNIQUE (company_id, id),
    UNIQUE (company_id, journal_entry_id),
    UNIQUE (company_id, account_code, number)
);

CREATE TABLE public.finance_invoice_allocations (
    id uuid PRIMARY KEY,
    company_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    payment_entry_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL CHECK (amount > 0),
    recorded_at timestamptz NOT NULL DEFAULT now(),
    recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    FOREIGN KEY (company_id, invoice_id) REFERENCES public.finance_invoices(company_id, id),
    FOREIGN KEY (company_id, payment_entry_id) REFERENCES public.finance_journal_entries(company_id, id)
);

CREATE INDEX finance_invoice_allocations_by_invoice
    ON public.finance_invoice_allocations (company_id, invoice_id);
CREATE INDEX finance_invoice_allocations_by_payment
    ON public.finance_invoice_allocations (company_id, payment_entry_id);

ALTER TABLE public.finance_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_invoice_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.finance_invoices, public.finance_invoice_allocations
    FROM PUBLIC, anon, authenticated, service_role;

-- Internal views used by the explicitly authorized public workflows below.
CREATE VIEW public.finance_invoice_journal_legs WITH (security_invoker = true) AS
SELECT j.id, j.company_id, c.account_code, c.name AS party_name,
       CASE a.kind WHEN 'asset' THEN 'customer' ELSE 'supplier' END AS kind,
       j.entry_date, j.source_reference, j.amount, j.currency,
       (a.kind = 'asset' AND j.debit_account = c.account_code
        OR a.kind = 'liability' AND j.credit_account = c.account_code) AS increases_balance,
       coalesce(other.cash_kind IN ('bank','cash'), false) AS cash_counterpart,
       opposing.account_code IS NOT NULL AS party_counterpart
FROM public.finance_journal_entries j
JOIN public.finance_counterparties c ON c.company_id = j.company_id
    AND c.account_code IN (j.debit_account, j.credit_account)
JOIN public.finance_accounts a ON a.company_id = c.company_id AND a.code = c.account_code
LEFT JOIN public.finance_accounts other ON other.company_id = j.company_id AND other.code =
    CASE WHEN c.account_code = j.debit_account THEN j.credit_account ELSE j.debit_account END
LEFT JOIN public.finance_counterparties opposing ON opposing.company_id = other.company_id
    AND opposing.account_code = other.code
WHERE j.reverses_entry_id IS NULL AND NOT EXISTS (
    SELECT 1 FROM public.finance_journal_entries r
    WHERE r.company_id = j.company_id AND r.reverses_entry_id = j.id
);

CREATE VIEW public.finance_effective_invoice_allocations WITH (security_invoker = true) AS
SELECT a.company_id, a.invoice_id, a.payment_entry_id, a.amount
FROM public.finance_invoice_allocations a
JOIN public.finance_invoices i ON i.company_id = a.company_id AND i.id = a.invoice_id
WHERE NOT EXISTS (
    SELECT 1 FROM public.finance_journal_entries r
    WHERE r.company_id = a.company_id AND r.reverses_entry_id IN (i.journal_entry_id, a.payment_entry_id)
);

REVOKE ALL ON TABLE public.finance_invoice_journal_legs, public.finance_effective_invoice_allocations
    FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.register_finance_invoice(
    p_company_id uuid, p_journal_entry_id uuid, p_account_code text, p_number text, p_due_date date
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    document_number text := btrim(p_number);
    source public.finance_invoice_journal_legs%ROWTYPE;
    existing public.finance_invoices%ROWTYPE;
    invoice_id uuid;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Fatura kaydetme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF coalesce(char_length(document_number), 0) NOT BETWEEN 1 AND 120 OR p_due_date IS NULL THEN
        RAISE EXCEPTION 'Fatura numarası ve vade gerekli.' USING ERRCODE = '22023';
    END IF;

    PERFORM 1 FROM public.finance_journal_entries j
    WHERE j.company_id = p_company_id AND j.id = p_journal_entry_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Uygun fatura fişi bulunamadı.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO existing FROM public.finance_invoices i
    WHERE i.company_id = p_company_id AND i.journal_entry_id = p_journal_entry_id;
    IF FOUND THEN
        IF (existing.account_code, existing.number, existing.due_date)
             IS DISTINCT FROM (p_account_code, document_number, p_due_date) THEN
            RAISE EXCEPTION 'Fiş başka bir faturaya bağlı.' USING ERRCODE = '23505';
        END IF;
        RETURN existing.id;
    END IF;
    SELECT * INTO source FROM public.finance_invoice_journal_legs j
    WHERE j.company_id = p_company_id AND j.id = p_journal_entry_id
      AND j.account_code = p_account_code AND j.increases_balance
      AND NOT j.cash_counterpart AND NOT j.party_counterpart;
    IF NOT FOUND OR p_due_date < source.entry_date THEN
        RAISE EXCEPTION 'Fatura fişi, cari hesap veya vade geçersiz.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.finance_invoices (company_id, account_code, journal_entry_id, number, due_date, recorded_by)
    VALUES (p_company_id,p_account_code,p_journal_entry_id,document_number,p_due_date,actor)
    RETURNING id INTO invoice_id;
    INSERT INTO public.audit_logs (company_id,user_id,action,table_name,record_id,new_data)
    VALUES (p_company_id,actor,'finance_invoice_registered','finance_invoices',invoice_id::text,
        jsonb_build_object('number',document_number,'journal_entry_id',p_journal_entry_id,
            'account_code',p_account_code,'due_date',p_due_date,'amount',source.amount,'currency',source.currency));
    RETURN invoice_id;
END
$function$;

CREATE FUNCTION public.allocate_finance_invoice_payment(
    p_company_id uuid, p_invoice_id uuid, p_payment_entry_id uuid, p_amount text, p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    invoice public.finance_invoices%ROWTYPE;
    payment public.finance_invoice_journal_legs%ROWTYPE;
    existing public.finance_invoice_allocations%ROWTYPE;
    entered_amount numeric(18,2);
    invoice_amount numeric;
    invoice_currency text;
    invoice_allocated numeric;
    payment_allocated numeric;
BEGIN
    IF actor IS NULL OR public.can_access_finance_journal(p_company_id, true) IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Faturaya mahsup yapma yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF coalesce(p_amount, '') !~ '^[0-9]{1,16}(\.[0-9]{1,2})?$' OR p_request_id IS NULL THEN
        RAISE EXCEPTION 'Mahsup tutarı geçersiz.' USING ERRCODE = '22023';
    END IF;
    entered_amount := p_amount::numeric;
    IF entered_amount <= 0 THEN
        RAISE EXCEPTION 'Mahsup tutarı sıfırdan büyük olmalı.' USING ERRCODE = '22023';
    END IF;

    SELECT * INTO invoice FROM public.finance_invoices i
    WHERE i.company_id = p_company_id AND i.id = p_invoice_id;
    IF NOT FOUND OR invoice.journal_entry_id = p_payment_entry_id THEN
        RAISE EXCEPTION 'Uygun fatura ve ödeme fişi seçin.' USING ERRCODE = '22023';
    END IF;

    -- Both allocations and reversals lock the original journal rows before reading remaining amounts.
    PERFORM 1 FROM public.finance_journal_entries j
    WHERE j.company_id = p_company_id AND j.id IN (invoice.journal_entry_id, p_payment_entry_id)
    ORDER BY j.id FOR UPDATE;

    SELECT * INTO existing FROM public.finance_invoice_allocations a
    WHERE a.company_id = p_company_id AND a.id = p_request_id;
    IF FOUND THEN
        IF (existing.invoice_id, existing.payment_entry_id, existing.amount)
             IS DISTINCT FROM (p_invoice_id, p_payment_entry_id, entered_amount) THEN
            RAISE EXCEPTION 'Mahsup isteği farklı bir işlemde kullanılmış.' USING ERRCODE = '23505';
        END IF;
        RETURN existing.id;
    END IF;
    SELECT j.amount, j.currency INTO invoice_amount, invoice_currency
    FROM public.finance_invoice_journal_legs j WHERE j.company_id = p_company_id
      AND j.id = invoice.journal_entry_id AND j.account_code = invoice.account_code;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ters kaydı olan faturaya mahsup yapılamaz.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO payment FROM public.finance_invoice_journal_legs j
    WHERE j.company_id = p_company_id AND j.id = p_payment_entry_id
      AND j.account_code = invoice.account_code AND j.currency = invoice_currency
      AND NOT j.increases_balance AND j.cash_counterpart;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Ödeme fişi aynı cari hesaba ve para birimine ait olmalı.' USING ERRCODE = '22023';
    END IF;

    SELECT coalesce(sum(a.amount) FILTER (WHERE a.invoice_id = p_invoice_id), 0),
           coalesce(sum(a.amount) FILTER (WHERE a.payment_entry_id = p_payment_entry_id), 0)
    INTO invoice_allocated, payment_allocated
    FROM public.finance_effective_invoice_allocations a
    WHERE a.company_id = p_company_id
      AND (a.invoice_id = p_invoice_id OR a.payment_entry_id = p_payment_entry_id);

    IF entered_amount > least(invoice_amount - invoice_allocated, payment.amount - payment_allocated) THEN
        RAISE EXCEPTION 'Mahsup tutarı faturanın açık bakiyesini veya ödeme tutarını aşıyor.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.finance_invoice_allocations (id,company_id,invoice_id,payment_entry_id,amount,recorded_by)
    VALUES (p_request_id,p_company_id,p_invoice_id,p_payment_entry_id,entered_amount,actor);
    INSERT INTO public.audit_logs (company_id,user_id,action,table_name,record_id,new_data)
    VALUES (p_company_id,actor,'finance_invoice_payment_allocated','finance_invoice_allocations',p_request_id::text,
        jsonb_build_object('invoice_id',p_invoice_id,'payment_entry_id',p_payment_entry_id,
            'amount',entered_amount,'currency',invoice_currency));
    RETURN p_request_id;
END
$function$;

CREATE FUNCTION public.get_finance_invoice_overview(p_company_id uuid, p_currency text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    actor uuid := auth.uid();
    can_edit boolean := public.can_access_finance_journal(p_company_id, true);
    today date := (now() AT TIME ZONE 'Europe/Istanbul')::date;
BEGIN
    IF actor IS NULL OR (
        public.can_access_finance_journal(p_company_id, false) IS DISTINCT FROM true
        AND NOT EXISTS (
            SELECT 1 FROM public.company_memberships m
            JOIN public.companies c ON c.id = m.company_id AND c.is_active
            JOIN public.department_memberships dm
              ON dm.company_id = m.company_id AND dm.user_id = m.user_id AND dm.is_active
            JOIN public.departments d
              ON d.id = dm.department_id AND d.company_id = dm.company_id AND d.is_active
            WHERE m.company_id = p_company_id AND m.user_id = actor AND m.is_active AND d.code = 'FAT'
        )
    ) THEN
        RAISE EXCEPTION 'Fatura bilgilerini görüntüleme yetkiniz yok.' USING ERRCODE = '42501';
    END IF;
    IF p_currency IS NULL OR p_currency NOT IN ('TRY','USD','EUR') THEN
        RAISE EXCEPTION 'Para birimi geçersiz.' USING ERRCODE = '22023';
    END IF;

    RETURN (
        WITH invoices AS (
            SELECT i.id, i.number, i.account_code, c.name AS party_name, i.recorded_at,
                CASE acc.kind WHEN 'asset' THEN 'customer' ELSE 'supplier' END AS kind,
                j.entry_date AS issue_date, i.due_date, j.amount, j.source_reference,
                EXISTS (SELECT 1 FROM public.finance_journal_entries r
                    WHERE r.company_id = p_company_id AND r.reverses_entry_id = j.id) AS reversed
            FROM public.finance_invoices i
            JOIN public.finance_journal_entries j ON j.company_id = i.company_id AND j.id = i.journal_entry_id
            JOIN public.finance_counterparties c ON c.company_id = i.company_id AND c.account_code = i.account_code
            JOIN public.finance_accounts acc ON acc.company_id = i.company_id AND acc.code = i.account_code
            WHERE i.company_id = p_company_id AND j.currency = p_currency
            ORDER BY j.entry_date DESC, i.recorded_at DESC, i.id
            LIMIT 100
        ), invoice_balances AS (
            SELECT i.*, x.allocated,
                CASE WHEN i.reversed THEN 0 ELSE i.amount - x.allocated END AS remaining
            FROM invoices i
            CROSS JOIN LATERAL (
                SELECT coalesce(sum(a.amount),0) AS allocated
                FROM public.finance_effective_invoice_allocations a
                WHERE a.company_id = p_company_id AND a.invoice_id = i.id
            ) x
        )
        SELECT jsonb_build_object(
            'can_edit', can_edit,
            'invoices', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                'id', i.id, 'number', i.number, 'account_code', i.account_code, 'party_name', i.party_name,
                'kind', i.kind, 'issue_date', i.issue_date, 'due_date', i.due_date,
                'amount', i.amount::text, 'allocated', i.allocated::text, 'remaining', i.remaining::text,
                'source_reference', i.source_reference,
                'status', CASE WHEN i.reversed THEN 'reversed' WHEN i.remaining = 0 THEN 'settled'
                               WHEN i.due_date < today THEN 'overdue' ELSE 'open' END
            ) ORDER BY i.issue_date DESC, i.recorded_at DESC, i.id),'[]'::jsonb) FROM invoice_balances i),
            'invoice_sources', CASE WHEN can_edit THEN (
                SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'id', j.id, 'account_code', j.account_code, 'party_name', j.party_name, 'kind', j.kind,
                    'entry_date', j.entry_date, 'source_reference', j.source_reference, 'amount', j.amount::text
                ) ORDER BY j.entry_date DESC, j.id, j.account_code),'[]'::jsonb)
                FROM (
                    SELECT * FROM public.finance_invoice_journal_legs l
                    WHERE l.company_id = p_company_id AND l.currency = p_currency AND l.increases_balance
                      AND NOT l.cash_counterpart AND NOT l.party_counterpart
                      AND NOT EXISTS (SELECT 1 FROM public.finance_invoices i
                          WHERE i.company_id = p_company_id AND i.journal_entry_id = l.id)
                    ORDER BY l.entry_date DESC, l.id, l.account_code LIMIT 100
                ) j
            ) ELSE '[]'::jsonb END,
            'payment_sources', CASE WHEN can_edit THEN (
                SELECT coalesce(jsonb_agg(jsonb_build_object(
                    'id', j.id, 'account_code', j.account_code, 'party_name', j.party_name, 'kind', j.kind,
                    'entry_date', j.entry_date, 'source_reference', j.source_reference, 'available', j.available::text
                ) ORDER BY j.entry_date DESC, j.id, j.account_code),'[]'::jsonb)
                FROM (
                    SELECT l.*, l.amount - x.used AS available
                    FROM public.finance_invoice_journal_legs l
                    CROSS JOIN LATERAL (
                        SELECT coalesce(sum(a.amount),0) AS used
                        FROM public.finance_effective_invoice_allocations a
                        WHERE a.company_id = p_company_id AND a.payment_entry_id = l.id
                    ) x
                    WHERE l.company_id = p_company_id AND l.currency = p_currency AND NOT l.increases_balance
                      AND l.cash_counterpart AND l.amount > x.used
                    ORDER BY l.entry_date DESC, l.id, l.account_code LIMIT 100
                ) j
            ) ELSE '[]'::jsonb END
        )
    );
END
$function$;

REVOKE ALL ON FUNCTION public.register_finance_invoice(uuid, uuid, text, text, date),
    public.allocate_finance_invoice_payment(uuid, uuid, uuid, text, uuid),
    public.get_finance_invoice_overview(uuid, text)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_finance_invoice(uuid, uuid, text, text, date),
    public.allocate_finance_invoice_payment(uuid, uuid, uuid, text, uuid),
    public.get_finance_invoice_overview(uuid, text)
    TO authenticated;
