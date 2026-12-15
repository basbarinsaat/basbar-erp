-- Additive structured fields. Existing family assets are preserved unchanged.
ALTER TABLE public.family_assets
 ADD COLUMN vehicle_brand text,
 ADD COLUMN vehicle_model text,
 ADD COLUMN vehicle_model_year integer,
 ADD COLUMN province_name text,
 ADD COLUMN district_name text,
 ADD COLUMN neighborhood_name text,
 ADD COLUMN cadastral_block text,
 ADD COLUMN cadastral_parcel text,
 ADD COLUMN independent_unit text;
ALTER TABLE public.family_assets
 ADD CONSTRAINT family_vehicle_structured_required
 CHECK(category<>'vehicle' OR (
  char_length(btrim(coalesce(vehicle_brand,''))) BETWEEN 1 AND 100
  AND char_length(btrim(coalesce(vehicle_model,''))) BETWEEN 1 AND 120
  AND vehicle_model_year IS NOT NULL AND vehicle_model_year BETWEEN 1900 AND 2100)) NOT VALID,
 ADD CONSTRAINT family_property_structured_required
 CHECK(category<>'property' OR (
  char_length(btrim(coalesce(province_name,''))) BETWEEN 2 AND 100
  AND char_length(btrim(coalesce(district_name,''))) BETWEEN 2 AND 120
  AND char_length(btrim(coalesce(neighborhood_name,''))) BETWEEN 2 AND 160
  AND char_length(btrim(coalesce(cadastral_block,''))) BETWEEN 1 AND 30
  AND char_length(btrim(coalesce(cadastral_parcel,''))) BETWEEN 1 AND 30
  AND char_length(btrim(coalesce(independent_unit,''))) BETWEEN 1 AND 30)) NOT VALID;
-- NOT VALID intentionally leaves preexisting legacy records readable.
-- Newly inserted or updated vehicle/property rows must satisfy the checks.
GRANT UPDATE(vehicle_brand,vehicle_model,vehicle_model_year,province_name,
 district_name,neighborhood_name,cadastral_block,cadastral_parcel,independent_unit)
 ON public.family_assets TO authenticated;
