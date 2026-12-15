-- Invoice to vehicle allocation, keyed by the original invoice line.
-- Each supplier line is costed at most once; no financial payment is created.
ALTER TABLE public.company_vehicle_expenses
 DROP CONSTRAINT IF EXISTS company_vehicle_expenses_source_check;
ALTER TABLE public.company_vehicle_expenses
 ADD CONSTRAINT company_vehicle_expenses_source_check
 CHECK (source IN ('manual','invoice_import'));

CREATE TABLE public.company_vehicle_invoice_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES public.companies(id),
 provider text NOT NULL DEFAULT 'parasut' CHECK(provider='parasut'),
 invoice_external_id text NOT NULL CHECK(length(btrim(invoice_external_id)) BETWEEN 1 AND 120),
 line_external_id text NOT NULL CHECK(length(btrim(line_external_id)) BETWEEN 1 AND 120),
 invoice_date date NOT NULL,
 supplier_name text NOT NULL DEFAULT '' CHECK(length(supplier_name)<=160),
 item_code text NOT NULL DEFAULT '' CHECK(length(item_code)<=100),
 item_name text NOT NULL CHECK(length(btrim(item_name)) BETWEEN 2 AND 180),
 line_description text NOT NULL DEFAULT '' CHECK(length(line_description)<=800),
 invoice_plate_raw text NOT NULL DEFAULT '' CHECK(length(invoice_plate_raw)<=32),
 resolved_plate text,
 amount numeric(18,2) NOT NULL CHECK(amount>0),
 currency text NOT NULL CHECK(currency IN ('TRY','USD','EUR')),
 quantity numeric(12,3) CHECK(quantity>0),
 status text NOT NULL CHECK(status IN ('matched','unmatched','ambiguous','unclassified')),
 vehicle_id uuid,
 vehicle_expense_id uuid UNIQUE REFERENCES public.company_vehicle_expenses(id),
 recorded_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,provider,invoice_external_id,line_external_id),
 FOREIGN KEY(company_id,vehicle_id) REFERENCES public.company_vehicles(company_id,id),
 CHECK ((status='matched' AND vehicle_id IS NOT NULL AND vehicle_expense_id IS NOT NULL)
   OR (status<>'matched' AND vehicle_id IS NULL AND vehicle_expense_id IS NULL))
);
CREATE INDEX company_vehicle_invoice_review_idx
 ON public.company_vehicle_invoice_lines(company_id,status,invoice_date DESC);
ALTER TABLE public.company_vehicle_invoice_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY vehicle_invoice_lines_read ON public.company_vehicle_invoice_lines
 FOR SELECT TO authenticated USING(public.can_read_properties(company_id));
REVOKE ALL ON public.company_vehicle_invoice_lines FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.company_vehicle_invoice_lines TO authenticated;

-- Configurable mapping from the Paraşüt product/service stock code (if supplied)
-- to the vehicle cost classification. Users cannot change the original invoice.
CREATE TABLE public.company_vehicle_item_mappings (
 company_id uuid NOT NULL REFERENCES public.companies(id),
 product_code text NOT NULL CHECK(length(btrim(product_code)) BETWEEN 1 AND 100),
 cost_kind text NOT NULL CHECK(cost_kind IN ('charging','petrol','diesel','lpg')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(company_id,product_code)
);
ALTER TABLE public.company_vehicle_item_mappings ENABLE ROW LEVEL SECURITY;
CREATE POLICY vehicle_item_mappings_read ON public.company_vehicle_item_mappings
 FOR SELECT TO authenticated USING(public.can_read_properties(company_id));
CREATE POLICY vehicle_item_mappings_insert ON public.company_vehicle_item_mappings
 FOR INSERT TO authenticated WITH CHECK(public.can_manage_properties(company_id));
CREATE POLICY vehicle_item_mappings_update ON public.company_vehicle_item_mappings
 FOR UPDATE TO authenticated USING(public.can_manage_properties(company_id))
 WITH CHECK(public.can_manage_properties(company_id));
REVOKE ALL ON public.company_vehicle_item_mappings FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.company_vehicle_item_mappings TO authenticated;
GRANT UPDATE(cost_kind) ON public.company_vehicle_item_mappings TO authenticated;

CREATE FUNCTION public.normalized_vehicle_plate(p_plate text)
RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path=''
AS $fn$
 SELECT CASE WHEN regexp_replace(upper(p_plate),'[^0-9A-Z]','','g')
     ~ '^(0[1-9]|[1-7][0-9]|8[01])[A-Z]{1,3}[0-9]{2,5}$'
 THEN regexp_replace(upper(p_plate),'[^0-9A-Z]','','g')
 ELSE NULL END;
$fn$;
REVOKE ALL ON FUNCTION public.normalized_vehicle_plate(text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.normalized_vehicle_plate(text) TO authenticated;
-- Exact normalized plate can belong to only one company vehicle, even if
-- users entered spaces or punctuation differently in the registration.
CREATE UNIQUE INDEX company_vehicle_normalized_plate_unique
 ON public.company_vehicles(company_id,public.normalized_vehicle_plate(plate))
 WHERE public.normalized_vehicle_plate(plate) IS NOT NULL;

CREATE FUNCTION public.register_vehicle_invoice_line(
 p_company_id uuid,p_invoice_id text,p_line_id text,p_invoice_date date,
 p_supplier text,p_item_code text,p_item_name text,p_description text,
 p_invoice_plate text,p_amount numeric,p_currency text,p_quantity numeric DEFAULT NULL
) RETURNS TABLE(line_id uuid,result_status text,matched_vehicle_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE v_existing public.company_vehicle_invoice_lines%ROWTYPE;
 v_kind text;
 v_explicit text;
 v_desc_plate text;
 v_plate text;
 v_matches text[];
 v_vehicle uuid;
 v_expense uuid;
 v_line uuid;
 v_status text;
BEGIN
 IF auth.uid() IS NULL OR public.can_manage_properties(p_company_id) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Company vehicle invoice access denied' USING ERRCODE='42501'; END IF;
 IF p_invoice_id IS NULL OR length(btrim(p_invoice_id)) NOT BETWEEN 1 AND 120
  OR p_line_id IS NULL OR length(btrim(p_line_id)) NOT BETWEEN 1 AND 120
  OR p_invoice_date IS NULL OR p_invoice_date<date '2000-01-01'
  OR p_item_name IS NULL OR length(btrim(p_item_name)) NOT BETWEEN 2 AND 180
  OR length(coalesce(p_item_code,''))>100 OR length(coalesce(p_description,''))>800
  OR length(coalesce(p_supplier,''))>160 OR length(coalesce(p_invoice_plate,''))>32
  OR p_amount IS NULL OR p_amount<=0 OR p_amount>1000000000
  OR round(p_amount,2)<>p_amount OR p_currency NOT IN ('TRY','USD','EUR')
  OR (p_quantity IS NOT NULL AND (p_quantity<=0 OR p_quantity>10000000))
 THEN RAISE EXCEPTION 'Invalid invoice line data' USING ERRCODE='22023'; END IF;
 -- Lock serial imports, even if the company has no other vehicle yet.
 PERFORM pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended(p_company_id::text||':'||p_invoice_id||':'||p_line_id,0));
 SELECT * INTO v_existing FROM public.company_vehicle_invoice_lines
 WHERE company_id=p_company_id AND provider='parasut'
 AND invoice_external_id=p_invoice_id AND line_external_id=p_line_id;
 IF FOUND THEN
  -- Prevent silent replacement of invoice values on re-import.
  IF v_existing.amount<>p_amount OR v_existing.currency<>p_currency
   OR v_existing.invoice_date<>p_invoice_date
   OR v_existing.item_name<>p_item_name
   OR v_existing.item_code<>coalesce(p_item_code,'')
   OR v_existing.line_description<>coalesce(p_description,'')
   OR v_existing.quantity IS DISTINCT FROM p_quantity
   OR v_existing.invoice_plate_raw<>coalesce(p_invoice_plate,'')
  THEN RAISE EXCEPTION 'Invoice line reimport differs from original' USING ERRCODE='23505'; END IF;
  RETURN QUERY SELECT v_existing.id,v_existing.status,v_existing.vehicle_id;
  RETURN;
 END IF;
 SELECT m.cost_kind INTO v_kind FROM public.company_vehicle_item_mappings m
  WHERE m.company_id=p_company_id AND m.product_code=p_item_code;
 IF v_kind IS NULL AND lower(btrim(p_item_name)) IN
  ('araç şarj','arac sarj','araç şarj hizmeti','arac sarj hizmeti')
 THEN v_kind:='charging'; END IF;
 v_explicit:=public.normalized_vehicle_plate(coalesce(p_invoice_plate,''));
 SELECT array_agg(DISTINCT public.normalized_vehicle_plate(hit[1]))
 INTO v_matches
 FROM regexp_matches(upper(coalesce(p_description,'')),
   'PLAKA(?:[[:space:]]+NO)?[[:space:]]*[:#-]?[[:space:]]*([0-9]{2}[[:space:]]*[A-Z]{1,3}[[:space:]]*[0-9]{2,5})','g') AS hit;
 SELECT x INTO v_desc_plate FROM unnest(coalesce(v_matches,ARRAY[]::text[])) x
  WHERE x IS NOT NULL LIMIT 1;
 IF v_kind IS NULL THEN v_status:='unclassified';
 ELSIF cardinality(v_matches)>1 OR
    (v_explicit IS NOT NULL AND v_desc_plate IS NOT NULL AND v_explicit<>v_desc_plate)
 THEN v_status:='ambiguous';
 ELSE
  v_plate:=coalesce(v_explicit,v_desc_plate);
  IF v_plate IS NULL THEN v_status:='unmatched';
  ELSE
   SELECT v.id INTO v_vehicle FROM public.company_vehicles v
    WHERE v.company_id=p_company_id
      AND public.normalized_vehicle_plate(v.plate)=v_plate
      AND v.is_active=true;
   IF v_vehicle IS NULL THEN v_status:='unmatched';
   ELSE v_status:='matched'; END IF;
  END IF;
 END IF;
 IF v_status='matched' THEN
  INSERT INTO public.company_vehicle_expenses(company_id,vehicle_id,expense_date,
   expense_type,amount,currency,quantity,description,source,recorded_by)
  VALUES(p_company_id,v_vehicle,p_invoice_date,v_kind,p_amount,p_currency,p_quantity,
   left('Paraşüt fatura '||p_invoice_id||' satır '||p_line_id,400),
   'invoice_import',auth.uid()) RETURNING id INTO v_expense;
 END IF;
 INSERT INTO public.company_vehicle_invoice_lines(company_id,invoice_external_id,
  line_external_id,invoice_date,supplier_name,item_code,item_name,
  line_description,invoice_plate_raw,resolved_plate,amount,currency,quantity,
  status,vehicle_id,vehicle_expense_id,recorded_by)
 VALUES(p_company_id,p_invoice_id,p_line_id,p_invoice_date,coalesce(p_supplier,''),
  coalesce(p_item_code,''),p_item_name,coalesce(p_description,''),
  coalesce(p_invoice_plate,''),v_plate,p_amount,p_currency,p_quantity,
  v_status,v_vehicle,v_expense,auth.uid())
 RETURNING id INTO v_line;
 RETURN QUERY SELECT v_line,v_status,v_vehicle;
END $fn$;
REVOKE ALL ON FUNCTION public.register_vehicle_invoice_line(
 uuid,text,text,date,text,text,text,text,text,numeric,text,numeric)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.register_vehicle_invoice_line(
 uuid,text,text,date,text,text,text,text,text,numeric,text,numeric)
 TO authenticated;
