-- Add detailed vehicle/property attributes without modifying earlier financial records.
ALTER TABLE public.family_assets
 ADD COLUMN vehicle_brand text,
 ADD COLUMN vehicle_model text,
 ADD COLUMN vehicle_year integer,
 ADD COLUMN property_province text,
 ADD COLUMN property_district text,
 ADD COLUMN property_neighborhood text,
 ADD COLUMN property_block text,
 ADD COLUMN property_parcel text,
 ADD COLUMN property_unit text,
 ADD COLUMN property_floor text,
 ADD COLUMN property_kind text,
 ADD COLUMN apartment_type text,
 ADD COLUMN erp_property_id uuid REFERENCES public.properties(id),
 ADD COLUMN structured_at timestamptz;
ALTER TABLE public.family_assets
 ADD CONSTRAINT family_structured_vehicle_check CHECK (
 structured_at IS NULL OR category <> 'vehicle' OR
 (nullif(btrim(vehicle_brand),'') IS NOT NULL
  AND nullif(btrim(vehicle_model),'') IS NOT NULL
  AND vehicle_year IS NOT NULL AND vehicle_year BETWEEN 1950 AND 2027)),
 ADD CONSTRAINT family_structured_property_check CHECK (
 structured_at IS NULL OR category <> 'property' OR
 (nullif(btrim(property_province),'') IS NOT NULL
  AND nullif(btrim(property_district),'') IS NOT NULL
  AND nullif(btrim(property_neighborhood),'') IS NOT NULL
  AND nullif(btrim(property_block),'') IS NOT NULL
  AND nullif(btrim(property_parcel),'') IS NOT NULL
  AND property_kind IS NOT NULL AND property_kind IN ('apartment','shop','land','office','other')
  AND (property_kind <> 'apartment' OR
   (nullif(btrim(property_unit),'') IS NOT NULL AND apartment_type IS NOT NULL AND apartment_type IN
   ('1+1','2+1','3+1','4+1','5+1'))))),
 ADD CONSTRAINT family_asset_detail_text_check CHECK (
 (vehicle_brand IS NULL OR char_length(vehicle_brand)<=80)
 AND (vehicle_model IS NULL OR char_length(vehicle_model)<=100)
 AND (property_province IS NULL OR char_length(property_province)<=80)
 AND (property_district IS NULL OR char_length(property_district)<=100)
 AND (property_neighborhood IS NULL OR char_length(property_neighborhood)<=150)
 AND (property_block IS NULL OR char_length(property_block)<=60)
 AND (property_parcel IS NULL OR char_length(property_parcel)<=60)
 AND (property_unit IS NULL OR char_length(property_unit)<=60)
 AND (property_floor IS NULL OR char_length(property_floor)<=40));

-- Existing sparse historical assets remain valid and editable; all new
-- property/vehicle inserts must use a fully structured form.
CREATE FUNCTION public.validate_family_asset_details()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE company_id uuid;
BEGIN
 IF TG_OP='INSERT' AND NEW.category IN ('property','vehicle') THEN
  IF NEW.structured_at IS NULL THEN
   RAISE EXCEPTION 'Structured property/vehicle record required' USING ERRCODE='23514';
  END IF;
 END IF;
 IF TG_OP='UPDATE' AND OLD.structured_at IS NOT NULL AND NEW.structured_at IS NULL
 THEN RAISE EXCEPTION 'Structured record cannot be downgraded' USING ERRCODE='23514'; END IF;
 IF NEW.erp_property_id IS NOT NULL AND
   (TG_OP='INSERT' OR NEW.erp_property_id IS DISTINCT FROM OLD.erp_property_id) THEN
  IF NEW.category<>'property' THEN RAISE EXCEPTION 'ERP property link only for real estate' USING ERRCODE='23514'; END IF;
  SELECT p.company_id INTO company_id FROM public.properties p WHERE p.id=NEW.erp_property_id;
  IF company_id IS NULL OR
   public.can_read_properties(company_id) IS DISTINCT FROM true OR
   public.can_read_leases(company_id) IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Not authorized for ERP company/property lease link' USING ERRCODE='42501'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.validate_family_asset_details() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER family_asset_structured_guard BEFORE INSERT OR UPDATE ON public.family_assets
 FOR EACH ROW EXECUTE FUNCTION public.validate_family_asset_details();

GRANT UPDATE(vehicle_brand,vehicle_model,vehicle_year,
 property_province,property_district,property_neighborhood,property_block,
 property_parcel,property_unit,property_floor,property_kind,apartment_type,
 erp_property_id,structured_at) ON public.family_assets TO authenticated;

CREATE TABLE public.family_asset_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 asset_id uuid NOT NULL,
 policy_kind text NOT NULL CHECK(policy_kind IN ('traffic','casco','dask')),
 insurer_name text NOT NULL CHECK(char_length(btrim(insurer_name)) BETWEEN 2 AND 150),
 policy_number text NOT NULL CHECK(char_length(btrim(policy_number)) BETWEEN 2 AND 100),
 start_date date NOT NULL,
 end_date date NOT NULL CHECK(end_date>=start_date),
 premium numeric(18,2) CHECK(premium IS NULL OR premium>=0),
 currency text NOT NULL DEFAULT 'TRY' CHECK(currency IN ('TRY','USD','EUR')),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,asset_id,policy_kind,policy_number),
 FOREIGN KEY(household_id,asset_id) REFERENCES public.family_assets(household_id,id)
);
CREATE INDEX family_asset_policies_due_idx ON public.family_asset_policies(household_id,end_date);
CREATE FUNCTION public.validate_family_asset_policy()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE asset_category text;
BEGIN
 SELECT category INTO asset_category FROM public.family_assets WHERE household_id=NEW.household_id AND id=NEW.asset_id;
 IF asset_category IS NULL OR
 (NEW.policy_kind='dask' AND asset_category<>'property') OR
 (NEW.policy_kind IN ('traffic','casco') AND asset_category<>'vehicle')
 THEN RAISE EXCEPTION 'Insurance type and asset category mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.validate_family_asset_policy() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER family_asset_policy_guard BEFORE INSERT OR UPDATE ON public.family_asset_policies
 FOR EACH ROW EXECUTE FUNCTION public.validate_family_asset_policy();
ALTER TABLE public.family_asset_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_asset_policies_read ON public.family_asset_policies
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
CREATE POLICY family_asset_policies_insert ON public.family_asset_policies
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_asset_policies_update ON public.family_asset_policies
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
REVOKE ALL ON public.family_asset_policies FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.family_asset_policies TO authenticated;
GRANT UPDATE(insurer_name,policy_number,start_date,end_date,premium,currency)
 ON public.family_asset_policies TO authenticated;
CREATE TRIGGER family_asset_policies_audit
 AFTER INSERT OR UPDATE ON public.family_asset_policies
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
