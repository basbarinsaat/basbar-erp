-- Vehicles are first-class ERP inventory, scoped to one company.
-- All amounts are user-entered/verified, NEVER claimed to come from a GIB API.
CREATE TABLE public.company_vehicles (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL REFERENCES public.companies(id),
 plate text NOT NULL CHECK(length(btrim(plate)) BETWEEN 4 AND 24),
 brand text NOT NULL CHECK(length(btrim(brand)) BETWEEN 2 AND 80),
 model text NOT NULL CHECK(length(btrim(model)) BETWEEN 1 AND 100),
 model_year integer NOT NULL CHECK(model_year BETWEEN 1950 AND 2027),
 license_holder text NOT NULL CHECK(length(btrim(license_holder)) BETWEEN 2 AND 160),
 used_by_name text NOT NULL DEFAULT '' CHECK(length(used_by_name)<=160),
 fuel_type text NOT NULL CHECK(fuel_type IN('petrol','diesel','lpg','hybrid','electric','other')),
 engine_cc integer CHECK(engine_cc BETWEEN 1 AND 20000),
 electric_kw numeric(8,2) CHECK(electric_kw>0 AND electric_kw<5000),
 first_registration date,
 tax_base_value numeric(18,2) CHECK(tax_base_value>=0),
 estimated_value numeric(18,2) CHECK(estimated_value>=0),
 insurance_company text CHECK(length(insurance_company)<=160),
 traffic_policy_number text CHECK(length(traffic_policy_number)<=120),
 traffic_policy_start date,
 traffic_policy_end date,
 casco_company text CHECK(length(casco_company)<=160),
 casco_policy_number text CHECK(length(casco_policy_number)<=120),
 casco_policy_start date,
 casco_policy_end date,
 notes text NOT NULL DEFAULT '' CHECK(length(notes)<=600),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,id),
 UNIQUE(company_id,plate),
 CHECK(traffic_policy_end IS NULL OR traffic_policy_start IS NULL OR traffic_policy_end>=traffic_policy_start),
 CHECK(casco_policy_end IS NULL OR casco_policy_start IS NULL OR casco_policy_end>=casco_policy_start)
);
ALTER TABLE public.company_vehicles ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_vehicles_read ON public.company_vehicles FOR SELECT TO authenticated
 USING(public.can_read_properties(company_id));
CREATE POLICY company_vehicles_insert ON public.company_vehicles FOR INSERT TO authenticated
 WITH CHECK(public.can_manage_properties(company_id));
CREATE POLICY company_vehicles_update ON public.company_vehicles FOR UPDATE TO authenticated
 USING(public.can_manage_properties(company_id))
 WITH CHECK(public.can_manage_properties(company_id));
REVOKE ALL ON public.company_vehicles FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.company_vehicles TO authenticated;
GRANT UPDATE(brand,model,model_year,plate,license_holder,used_by_name,fuel_type,
 engine_cc,electric_kw,first_registration,tax_base_value,estimated_value,
 insurance_company,traffic_policy_number,traffic_policy_start,traffic_policy_end,
 casco_company,casco_policy_number,casco_policy_start,casco_policy_end,notes,is_active)
 ON public.company_vehicles TO authenticated;

-- Family attribution is private, stored separately from the corporate inventory.
CREATE TABLE public.family_vehicle_beneficiaries (
 vehicle_id uuid PRIMARY KEY,
 company_id uuid NOT NULL,
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 person_id uuid NOT NULL,
 FOREIGN KEY(company_id,vehicle_id) REFERENCES public.company_vehicles(company_id,id),
 FOREIGN KEY(household_id,person_id) REFERENCES public.family_people(household_id,id)
);
ALTER TABLE public.family_vehicle_beneficiaries ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_vehicle_beneficiaries_read ON public.family_vehicle_beneficiaries
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
CREATE POLICY family_vehicle_beneficiaries_insert ON public.family_vehicle_beneficiaries
 FOR INSERT TO authenticated WITH CHECK(
 public.family_can_access(household_id,true) AND public.can_manage_properties(company_id));
CREATE POLICY family_vehicle_beneficiaries_update ON public.family_vehicle_beneficiaries
 FOR UPDATE TO authenticated
 USING(public.family_can_access(household_id,true) AND public.can_manage_properties(company_id))
 WITH CHECK(public.family_can_access(household_id,true) AND public.can_manage_properties(company_id));
REVOKE ALL ON public.family_vehicle_beneficiaries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.family_vehicle_beneficiaries TO authenticated;
GRANT UPDATE(person_id) ON public.family_vehicle_beneficiaries TO authenticated;

CREATE TABLE public.company_vehicle_expenses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 vehicle_id uuid NOT NULL,
 expense_date date NOT NULL,
 expense_type text NOT NULL CHECK(expense_type IN
  ('petrol','diesel','lpg','charging','maintenance','traffic_insurance','casco','other')),
 amount numeric(18,2) NOT NULL CHECK(amount>0),
 currency text NOT NULL DEFAULT 'TRY' CHECK(currency IN ('TRY','USD','EUR')),
 quantity numeric(12,3) CHECK(quantity>0),
 description text NOT NULL DEFAULT '' CHECK(length(description)<=400),
 source text NOT NULL DEFAULT 'manual' CHECK(source='manual'),
 recorded_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(company_id,vehicle_id) REFERENCES public.company_vehicles(company_id,id),
 CHECK (expense_date>=date '2000-01-01')
);
CREATE INDEX company_vehicle_expenses_idx ON public.company_vehicle_expenses(company_id,vehicle_id,expense_date DESC);
ALTER TABLE public.company_vehicle_expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_vehicle_expenses_read ON public.company_vehicle_expenses
 FOR SELECT TO authenticated USING(public.can_read_properties(company_id));
CREATE POLICY company_vehicle_expenses_insert ON public.company_vehicle_expenses
 FOR INSERT TO authenticated WITH CHECK(
  public.can_manage_properties(company_id) AND recorded_by=auth.uid()
  AND source='manual');
REVOKE ALL ON public.company_vehicle_expenses FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.company_vehicle_expenses TO authenticated;

CREATE TABLE public.company_vehicle_mtv (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 vehicle_id uuid NOT NULL,
 tax_year integer NOT NULL CHECK(tax_year BETWEEN 2020 AND 2100),
 installment smallint NOT NULL CHECK(installment IN(1,2)),
 due_date date NOT NULL,
 amount numeric(18,2) NOT NULL CHECK(amount>=0),
 verification_source text NOT NULL DEFAULT 'user_entered_gib'
  CHECK(verification_source='user_entered_gib'),
 status text NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','paid')),
 paid_on date,
 payment_reference text NOT NULL DEFAULT '' CHECK(length(payment_reference)<=120),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,vehicle_id,tax_year,installment),
 FOREIGN KEY(company_id,vehicle_id) REFERENCES public.company_vehicles(company_id,id),
 CHECK ((status='planned' AND paid_on IS NULL) OR (status='paid' AND paid_on IS NOT NULL))
);
ALTER TABLE public.company_vehicle_mtv ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_vehicle_mtv_read ON public.company_vehicle_mtv FOR SELECT TO authenticated
 USING(public.can_read_properties(company_id));
CREATE POLICY company_vehicle_mtv_insert ON public.company_vehicle_mtv FOR INSERT TO authenticated
 WITH CHECK(public.can_manage_properties(company_id));
CREATE POLICY company_vehicle_mtv_update ON public.company_vehicle_mtv FOR UPDATE TO authenticated
 USING(public.can_manage_properties(company_id)) WITH CHECK(public.can_manage_properties(company_id));
REVOKE ALL ON public.company_vehicle_mtv FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.company_vehicle_mtv TO authenticated;
GRANT UPDATE(status,paid_on,payment_reference) ON public.company_vehicle_mtv TO authenticated;

-- The annual GIB-verified amount is entered once; the two statutory
-- installment placeholders are generated atomically, not from model/year alone.
CREATE FUNCTION public.register_vehicle_mtv(
 p_company_id uuid,p_vehicle_id uuid,p_tax_year integer,p_annual_amount numeric
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE first_amount numeric;
BEGIN
 IF auth.uid() IS NULL OR public.can_manage_properties(p_company_id) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Vehicle tax access denied' USING ERRCODE='42501'; END IF;
 IF p_tax_year NOT BETWEEN 2020 AND 2100 OR p_annual_amount<=0
   OR p_annual_amount>1000000000 OR round(p_annual_amount,2)<>p_annual_amount
 THEN RAISE EXCEPTION 'Verified annual tax amount required' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.company_vehicles
  WHERE id=p_vehicle_id AND company_id=p_company_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle not found' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.company_vehicle_mtv WHERE company_id=p_company_id
   AND vehicle_id=p_vehicle_id AND tax_year=p_tax_year)
 THEN RAISE EXCEPTION 'Tax installments already registered' USING ERRCODE='23505'; END IF;
 first_amount:=round(p_annual_amount/2,2);
 INSERT INTO public.company_vehicle_mtv
 (company_id,vehicle_id,tax_year,installment,due_date,amount)
 VALUES
 (p_company_id,p_vehicle_id,p_tax_year,1,make_date(p_tax_year,1,31),first_amount),
 (p_company_id,p_vehicle_id,p_tax_year,2,make_date(p_tax_year,7,31),p_annual_amount-first_amount);
END $fn$;
REVOKE ALL ON FUNCTION public.register_vehicle_mtv(uuid,uuid,integer,numeric)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.register_vehicle_mtv(uuid,uuid,integer,numeric) TO authenticated;

-- Family view: vehicle expenses and actually paid MTV installments projected,
-- not inserted into family_transactions or company accounting.
CREATE FUNCTION public.get_family_erp_vehicle_costs(p_household uuid,p_start date,p_end date)
RETURNS TABLE(
 vehicle_id uuid,plate text,beneficiary_name text,expense_date date,
 expense_type text,amount numeric,currency text,source text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household,false) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family vehicle cost access denied' USING ERRCODE='42501'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_start>p_end OR
  p_end-p_start>366
 THEN RAISE EXCEPTION 'Invalid date range' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 SELECT v.id,v.plate,fp.display_name,e.expense_date,e.expense_type,
   e.amount,e.currency,'recorded_vehicle_expense'::text
 FROM public.family_vehicle_beneficiaries b
 JOIN public.company_vehicles v ON v.id=b.vehicle_id AND v.company_id=b.company_id
 JOIN public.family_people fp ON fp.id=b.person_id AND fp.household_id=b.household_id
 JOIN public.company_vehicle_expenses e ON e.vehicle_id=v.id AND e.company_id=v.company_id
 WHERE b.household_id=p_household AND e.expense_date BETWEEN p_start AND p_end
 UNION ALL
 SELECT v.id,v.plate,fp.display_name,m.paid_on,'mtv'::text,
   m.amount,'TRY'::text,'registered_paid_mtv'::text
 FROM public.family_vehicle_beneficiaries b
 JOIN public.company_vehicles v ON v.id=b.vehicle_id AND v.company_id=b.company_id
 JOIN public.family_people fp ON fp.id=b.person_id AND fp.household_id=b.household_id
 JOIN public.company_vehicle_mtv m ON m.vehicle_id=v.id AND m.company_id=v.company_id
 WHERE b.household_id=p_household AND m.status='paid'
   AND m.paid_on BETWEEN p_start AND p_end;
END $fn$;
REVOKE ALL ON FUNCTION public.get_family_erp_vehicle_costs(uuid,date,date)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_family_erp_vehicle_costs(uuid,date,date) TO authenticated;
