-- An explicitly confirmed action creates an authorized DRAFT in the existing ERP
-- lease module, never a duplicate family rent amount.
CREATE FUNCTION public.create_family_lease_draft(
 p_household_id uuid,p_asset_id uuid,p_tenant_id uuid,
 p_monthly_rent numeric,p_currency text,p_start_date date,p_payment_day integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE asset public.family_assets%ROWTYPE;
 company uuid;
 existing uuid;
 created_id uuid;
 code text;
BEGIN
 IF auth.uid() IS NULL OR public.family_can_access(p_household_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Household write access required' USING ERRCODE='42501'; END IF;
 SELECT * INTO asset FROM public.family_assets WHERE household_id=p_household_id
  AND id=p_asset_id AND category='property' FOR UPDATE;
 IF NOT FOUND OR asset.erp_property_id IS NULL
 THEN RAISE EXCEPTION 'Link property to an authorized ERP property first' USING ERRCODE='22023'; END IF;
 SELECT p.company_id INTO company FROM public.properties p WHERE p.id=asset.erp_property_id;
 IF company IS NULL OR public.can_manage_leases(company) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Company lease management permission required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.tenants t
   WHERE t.id=p_tenant_id AND t.company_id=company AND t.is_active)
 THEN RAISE EXCEPTION 'Tenant does not belong to this company' USING ERRCODE='22023'; END IF;
 IF p_monthly_rent IS NULL OR p_monthly_rent <= 0 OR p_monthly_rent > 1000000000
   OR p_currency NOT IN ('TRY','USD','EUR') OR
   p_start_date IS NULL OR p_payment_day NOT BETWEEN 1 AND 31
 THEN RAISE EXCEPTION 'Rent amount, date or currency invalid' USING ERRCODE='22023'; END IF;
 IF p_currency <> asset.currency THEN
  RAISE EXCEPTION 'Personal property and lease currencies differ' USING ERRCODE='22023'; END IF;
 -- Serialize simultaneous drafts for the same corporate property.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(asset.erp_property_id::text,0));
 SELECT id INTO existing FROM public.lease_contracts
 WHERE company_id=company AND property_id=asset.erp_property_id
   AND status IN ('active','draft') LIMIT 1 FOR UPDATE;
 IF existing IS NOT NULL THEN
  RAISE EXCEPTION 'Active or draft ERP lease already exists; select it instead' USING ERRCODE='23505'; END IF;
 code:='FAMILY-'||to_char(now(),'YYYYMMDDHH24MISS')||'-'||
  upper(substr(replace(gen_random_uuid()::text,'-',''),1,8));
 INSERT INTO public.lease_contracts(
  company_id,property_id,tenant_id,contract_code,
  monthly_rent,currency,start_date,payment_day,
  status,vat_type,source_reference,notes
 ) VALUES (
  company,asset.erp_property_id,p_tenant_id,code,
  p_monthly_rent,p_currency,p_start_date,p_payment_day,
  'draft','unknown','Aile Finans - yetkili kullanıcı oluşturdu',
  'Taslak. Şirket kira yönetiminde sözleşme kontrolü ve aktivasyonu gerekir.'
 ) RETURNING id INTO created_id;
 INSERT INTO public.family_change_audit(
  household_id,actor_id,record_table,record_id,action,after_record
 ) VALUES(p_household_id,auth.uid(),'lease_contracts',created_id,'insert',
  jsonb_build_object('company_id',company,'asset_id',asset.id,'property_id',asset.erp_property_id,
   'status','draft','source','family_lease_draft'));
 RETURN created_id;
END $fn$;
REVOKE ALL ON FUNCTION public.create_family_lease_draft(uuid,uuid,uuid,numeric,text,date,integer)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_lease_draft(uuid,uuid,uuid,numeric,text,date,integer)
 TO authenticated;
