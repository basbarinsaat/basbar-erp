-- Family allocations reference existing ERP leases/collections without copying money.
-- Company use/tenant occupancy remains company-scoped. Personal beneficiaries are private.
CREATE TABLE public.property_occupancies (
  company_id uuid NOT NULL,
  property_id uuid NOT NULL,
  occupancy_type text NOT NULL CHECK (occupancy_type IN ('tenant','owner','family','other','vacant')),
  tenant_id uuid,
  occupant_name text NOT NULL DEFAULT '' CHECK (length(occupant_name)<=160),
  notes text NOT NULL DEFAULT '' CHECK (length(notes)<=300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(company_id,property_id),
  FOREIGN KEY(company_id,property_id) REFERENCES public.properties(company_id,id),
  FOREIGN KEY(company_id,tenant_id) REFERENCES public.tenants(company_id,id),
  CHECK (
    (occupancy_type='tenant' AND tenant_id IS NOT NULL)
    OR (occupancy_type<>'tenant' AND tenant_id IS NULL)
  ),
  CHECK (occupancy_type IN ('tenant','vacant') OR length(btrim(occupant_name))>=2)
);
ALTER TABLE public.property_occupancies ENABLE ROW LEVEL SECURITY;
CREATE POLICY property_occupancies_read ON public.property_occupancies
  FOR SELECT TO authenticated USING (public.can_read_properties(company_id));
CREATE POLICY property_occupancies_insert ON public.property_occupancies
  FOR INSERT TO authenticated WITH CHECK (
    public.can_manage_properties(company_id)
    AND (tenant_id IS NULL OR public.can_read_tenants(company_id))
  );
CREATE POLICY property_occupancies_update ON public.property_occupancies
  FOR UPDATE TO authenticated USING (public.can_manage_properties(company_id))
  WITH CHECK (public.can_manage_properties(company_id)
    AND (tenant_id IS NULL OR public.can_read_tenants(company_id)));
REVOKE ALL ON public.property_occupancies FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.property_occupancies TO authenticated;
GRANT UPDATE(occupancy_type,tenant_id,occupant_name,notes,updated_at)
 ON public.property_occupancies TO authenticated;

CREATE TABLE public.family_rent_entitlements (
  property_id uuid PRIMARY KEY,
  company_id uuid NOT NULL,
  household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
  person_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,property_id) REFERENCES public.properties(company_id,id),
  FOREIGN KEY(household_id,person_id) REFERENCES public.family_people(household_id,id)
);
ALTER TABLE public.family_rent_entitlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_rent_entitlements_read ON public.family_rent_entitlements
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
CREATE POLICY family_rent_entitlements_insert ON public.family_rent_entitlements
 FOR INSERT TO authenticated WITH CHECK(
  public.family_can_access(household_id,true)
  AND public.can_manage_properties(company_id)
  AND public.can_read_leases(company_id));
CREATE POLICY family_rent_entitlements_update ON public.family_rent_entitlements
 FOR UPDATE TO authenticated USING(
  public.family_can_access(household_id,true)
  AND public.can_manage_properties(company_id))
 WITH CHECK (
  public.family_can_access(household_id,true)
  AND public.can_manage_properties(company_id)
  AND public.can_read_leases(company_id));
REVOKE ALL ON public.family_rent_entitlements FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.family_rent_entitlements TO authenticated;
GRANT UPDATE(person_id) ON public.family_rent_entitlements TO authenticated;

-- Private family-facing projection. Posted collections (not expected rent)
-- are income; draft collections are excluded; no personal ledger duplicates.
CREATE FUNCTION public.get_family_erp_rent_income(
 p_household uuid,
 p_month date
) RETURNS TABLE(
 property_id uuid,property_name text,beneficiary_name text,
 tenant_name text,monthly_rent numeric,currency text,
 posted_collections numeric,contract_status text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 IF auth.uid() IS NULL OR
  public.family_can_access(p_household,false) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Family income access denied' USING ERRCODE='42501'; END IF;
 IF p_month IS NULL THEN RAISE EXCEPTION 'Month required' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 SELECT p.id,p.name,fp.display_name,tn.name,
   l.monthly_rent,l.currency,
   COALESCE((SELECT SUM(c.amount)
     FROM public.rent_collections c
     JOIN public.lease_contracts lc ON lc.id=c.lease_id AND lc.company_id=c.company_id
     WHERE lc.property_id=p.id AND lc.company_id=p.company_id AND c.status='posted'
       AND c.collection_date>=date_trunc('month',p_month)::date
       AND c.collection_date<(date_trunc('month',p_month)+interval '1 month')::date
       AND c.currency=l.currency
   ),0)::numeric,
   l.status
 FROM public.family_rent_entitlements e
 JOIN public.family_people fp ON fp.id=e.person_id AND fp.household_id=e.household_id
 JOIN public.properties p ON p.id=e.property_id AND p.company_id=e.company_id
 LEFT JOIN LATERAL(
   SELECT lease.* FROM public.lease_contracts lease
   WHERE lease.property_id=p.id AND lease.company_id=p.company_id
     AND lease.status IN ('active','draft')
   ORDER BY (lease.status='active') DESC,lease.start_date DESC,lease.id
   LIMIT 1
 ) l ON true
 LEFT JOIN public.tenants tn ON tn.id=l.tenant_id AND tn.company_id=p.company_id
 WHERE e.household_id=p_household AND l.id IS NOT NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.get_family_erp_rent_income(uuid,date)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_family_erp_rent_income(uuid,date)
 TO authenticated;
