-- Correct SQL three-valued logic for required structured fields.
ALTER TABLE public.family_assets
 DROP CONSTRAINT IF EXISTS family_structured_vehicle_check,
 DROP CONSTRAINT IF EXISTS family_structured_property_check;
ALTER TABLE public.family_assets
 ADD CONSTRAINT family_structured_vehicle_check CHECK (
 structured_at IS NULL OR category <> 'vehicle' OR (
  nullif(btrim(vehicle_brand),'') IS NOT NULL
  AND nullif(btrim(vehicle_model),'') IS NOT NULL
  AND vehicle_year IS NOT NULL AND vehicle_year BETWEEN 1950 AND 2027
 )),
 ADD CONSTRAINT family_structured_property_check CHECK (
 structured_at IS NULL OR category <> 'property' OR (
  nullif(btrim(property_province),'') IS NOT NULL
  AND nullif(btrim(property_district),'') IS NOT NULL
  AND nullif(btrim(property_neighborhood),'') IS NOT NULL
  AND nullif(btrim(property_block),'') IS NOT NULL
  AND nullif(btrim(property_parcel),'') IS NOT NULL
  AND property_kind IS NOT NULL
  AND property_kind IN ('apartment','shop','land','office','other')
  AND (property_kind <> 'apartment' OR (
   nullif(btrim(property_unit),'') IS NOT NULL
   AND apartment_type IS NOT NULL
   AND apartment_type IN ('1+1','2+1','3+1','4+1','5+1')
  ))
 ));
