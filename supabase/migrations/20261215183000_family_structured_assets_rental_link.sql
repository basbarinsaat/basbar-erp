-- Structured vehicle / property metadata and read-only company rental linking.
-- Never alters existing company lease, tenant, rent accrual or financial entries.
ALTER TABLE public.family_assets
 ADD COLUMN vehicle_make text,
 ADD COLUMN vehicle_model text,
 ADD COLUMN vehicle_year integer,
 ADD COLUMN traffic_insurer text,
 ADD COLUMN traffic_policy_number text,
 ADD COLUMN traffic_policy_start date,
 ADD COLUMN traffic_policy_end date,
 ADD COLUMN casco_insurer text,
 ADD COLUMN casco_policy_number text,
 ADD COLUMN casco_policy_start date,
 ADD COLUMN casco_policy_end date,
 ADD COLUMN province text,
 ADD COLUMN district text,
 ADD COLUMN neighborhood text,
 ADD COLUMN block_number text,
 ADD COLUMN parcel_number text,
 ADD COLUMN independent_unit_number text,
 ADD COLUMN occupancy_status text;
ALTER TABLE public.family_assets
 ADD CONSTRAINT family_vehicle_make_len CHECK(vehicle_make IS NULL OR char_length(btrim(vehicle_make)) BETWEEN 2 AND 100),
 ADD CONSTRAINT family_vehicle_model_len CHECK(vehicle_model IS NULL OR char_length(btrim(vehicle_model)) BETWEEN 1 AND 120),
 ADD CONSTRAINT family_vehicle_year_range CHECK(vehicle_year IS NULL OR vehicle_year BETWEEN 1981 AND 2028),
 ADD CONSTRAINT family_traffic_insurer_len CHECK(traffic_insurer IS NULL OR char_length(traffic_insurer)<=160),
 ADD CONSTRAINT family_traffic_policy_len CHECK(traffic_policy_number IS NULL OR char_length(traffic_policy_number)<=120),
 ADD CONSTRAINT family_casco_insurer_len CHECK(casco_insurer IS NULL OR char_length(casco_insurer)<=160),
 ADD CONSTRAINT family_casco_policy_len CHECK(casco_policy_number IS NULL OR char_length(casco_policy_number)<=120),
 ADD CONSTRAINT family_traffic_policy_date_range CHECK(traffic_policy_start IS NULL OR traffic_policy_end IS NULL OR traffic_policy_end >= traffic_policy_start),
 ADD CONSTRAINT family_casco_policy_date_range CHECK(casco_policy_start IS NULL OR casco_policy_end IS NULL OR casco_policy_end >= casco_policy_start),
 ADD CONSTRAINT family_province_len CHECK(province IS NULL OR char_length(province)<=100),
 ADD CONSTRAINT family_district_len CHECK(district IS NULL OR char_length(district)<=100),
 ADD CONSTRAINT family_neighborhood_len CHECK(neighborhood IS NULL OR char_length(neighborhood)<=140),
 ADD CONSTRAINT family_block_len CHECK(block_number IS NULL OR char_length(block_number)<=35),
 ADD CONSTRAINT family_parcel_len CHECK(parcel_number IS NULL OR char_length(parcel_number)<=35),
 ADD CONSTRAINT family_unit_len CHECK(independent_unit_number IS NULL OR char_length(independent_unit_number)<=35),
 ADD CONSTRAINT family_occupancy_status_check CHECK(occupancy_status IS NULL OR occupancy_status IN ('owner','vacant','tenant'));
GRANT UPDATE(vehicle_make,vehicle_model,vehicle_year,traffic_insurer,traffic_policy_number,
 traffic_policy_start,traffic_policy_end,casco_insurer,casco_policy_number,
 casco_policy_start,casco_policy_end,province,district,neighborhood,block_number,
 parcel_number,independent_unit_number,occupancy_status)
 ON public.family_assets TO authenticated;

-- New vehicle/property entries must come from structured controls;
-- legacy rows remain untouched, and legacy edits must fill the fields.
CREATE FUNCTION public.family_asset_structured_validate()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $fn$
BEGIN
 IF NEW.category='vehicle' AND (
  nullif(btrim(coalesce(NEW.vehicle_make,'')),'') IS NULL OR
  nullif(btrim(coalesce(NEW.vehicle_model,'')),'') IS NULL OR
  NEW.vehicle_year IS NULL
 ) THEN RAISE EXCEPTION 'Marka, model ve yıl seçilmelidir'
 USING ERRCODE='23514'; END IF;
 IF NEW.category='property' AND (
  nullif(btrim(coalesce(NEW.province,'')),'') IS NULL OR
  nullif(btrim(coalesce(NEW.district,'')),'') IS NULL OR
  nullif(btrim(coalesce(NEW.neighborhood,'')),'') IS NULL OR
  nullif(btrim(coalesce(NEW.block_number,'')),'') IS NULL OR
  nullif(btrim(coalesce(NEW.parcel_number,'')),'') IS NULL OR
  nullif(btrim(coalesce(NEW.independent_unit_number,'')),'') IS NULL
 ) THEN RAISE EXCEPTION 'İl, ilçe, mahalle, ada, parsel ve bağımsız bölüm zorunludur'
 USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.family_asset_structured_validate()
 FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER family_asset_structured_new
 BEFORE INSERT ON public.family_assets
 FOR EACH ROW EXECUTE FUNCTION public.family_asset_structured_validate();

-- No direct client write to link table; links are made only via audited,
-- company-authorization-checked RPC. Company rent is never copied into family.
CREATE TABLE public.family_erp_rental_links (
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 asset_id uuid PRIMARY KEY,
 company_id uuid NOT NULL REFERENCES public.companies(id),
 property_id uuid NOT NULL,
 lease_id uuid NOT NULL,
 linked_by uuid NOT NULL REFERENCES auth.users(id),
 linked_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,lease_id),
 FOREIGN KEY(household_id,asset_id) REFERENCES public.family_assets(household_id,id),
 FOREIGN KEY(company_id,property_id) REFERENCES public.properties(company_id,id),
 FOREIGN KEY(company_id,lease_id) REFERENCES public.lease_contracts(company_id,id)
);
ALTER TABLE public.family_erp_rental_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_erp_rental_links_read ON public.family_erp_rental_links
 FOR SELECT TO authenticated USING(
  public.family_can_access(household_id,false)
  AND public.can_read_leases(company_id)
  AND public.can_read_properties(company_id)
 );
REVOKE ALL ON public.family_erp_rental_links FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_erp_rental_links TO authenticated;

CREATE FUNCTION public.attach_family_erp_rental(
 p_household_id uuid,p_asset_id uuid,p_company_id uuid,p_lease_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE v_property uuid;
BEGIN
 IF auth.uid() IS NULL OR
    public.family_can_access(p_household_id,true) IS DISTINCT FROM true OR
    public.can_read_leases(p_company_id) IS DISTINCT FROM true OR
    public.can_read_properties(p_company_id) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Aile ve şirket kira kaydına ortak erişim gerekli'
 USING ERRCODE='42501'; END IF;
 SELECT l.property_id INTO v_property
 FROM public.lease_contracts l
 WHERE l.id=p_lease_id AND l.company_id=p_company_id
  AND l.status='active';
 IF v_property IS NULL OR NOT EXISTS(
 SELECT 1 FROM public.family_assets a WHERE a.id=p_asset_id
 AND a.household_id=p_household_id AND a.category='property'
 AND a.occupancy_status='tenant'
 ) THEN RAISE EXCEPTION 'Aktif kira ve kiracılı aile taşınmazı gerekli'
 USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.properties p WHERE p.id=v_property
  AND p.company_id=p_company_id AND p.is_active=true)
 THEN RAISE EXCEPTION 'Aktif şirket taşınmazı bulunamadı'
 USING ERRCODE='22023'; END IF;
 INSERT INTO public.family_erp_rental_links(
 household_id,asset_id,company_id,property_id,lease_id,linked_by)
 VALUES(p_household_id,p_asset_id,p_company_id,v_property,p_lease_id,auth.uid())
 ON CONFLICT(asset_id) DO UPDATE SET
  company_id=excluded.company_id,
  property_id=excluded.property_id,
  lease_id=excluded.lease_id,
  linked_by=excluded.linked_by,
  linked_at=now();
 INSERT INTO public.family_change_audit(
 household_id,actor_id,record_table,record_id,action,after_record)
 VALUES(p_household_id,auth.uid(),'family_erp_rental_links',p_asset_id,'update',
  jsonb_build_object('company_id',p_company_id,'property_id',v_property,
  'lease_id',p_lease_id,'mode','read_only'));
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.attach_family_erp_rental(uuid,uuid,uuid,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.attach_family_erp_rental(uuid,uuid,uuid,uuid)
 TO authenticated;
