-- Straightforward household catalogs: no family-person FK required.
-- Existing asset/obligation rows and financial ledger stay untouched.
ALTER TABLE public.family_assets
 ADD COLUMN IF NOT EXISTS owner_name text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS used_by_name text NOT NULL DEFAULT '',
 ADD COLUMN IF NOT EXISTS location_or_plate text NOT NULL DEFAULT '';
ALTER TABLE public.family_assets
 ADD CONSTRAINT family_asset_owner_text_length CHECK(char_length(owner_name)<=160),
 ADD CONSTRAINT family_asset_user_text_length CHECK(char_length(used_by_name)<=160),
 ADD CONSTRAINT family_asset_location_text_length CHECK(char_length(location_or_plate)<=250);
GRANT UPDATE(owner_name,used_by_name,location_or_plate)
 ON public.family_assets TO authenticated;

CREATE TABLE public.family_service_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider IN
  ('turkcell','igdas','iski','enerjisa','turk_telekom','vodafone','other')),
 service_type text NOT NULL DEFAULT 'other'
  CHECK(service_type IN ('mobile','internet','electricity','water','natural_gas','other')),
 account_name text NOT NULL CHECK(char_length(btrim(account_name)) BETWEEN 2 AND 160),
 contact_number text NOT NULL DEFAULT '' CHECK(char_length(contact_number)<=32),
 subscriber_reference text NOT NULL DEFAULT '' CHECK(char_length(subscriber_reference)<=120),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=240),
 monthly_amount numeric(18,2) CHECK(monthly_amount IS NULL OR monthly_amount>=0),
 currency text NOT NULL DEFAULT 'TRY' CHECK(currency IN ('TRY','USD','EUR')),
 payment_day smallint CHECK(payment_day BETWEEN 1 AND 31),
 commitment_end_date date,
 next_due_date date,
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,id)
);
CREATE INDEX family_service_accounts_provider_idx ON
 public.family_service_accounts(household_id,provider,is_active);
ALTER TABLE public.family_service_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_service_accounts_read ON public.family_service_accounts
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
CREATE POLICY family_service_accounts_insert ON public.family_service_accounts
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_service_accounts_update ON public.family_service_accounts
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
REVOKE ALL ON public.family_service_accounts FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.family_service_accounts TO authenticated;
GRANT UPDATE(provider,service_type,account_name,contact_number,subscriber_reference,
 description,monthly_amount,currency,payment_day,commitment_end_date,
 next_due_date,is_active) ON public.family_service_accounts TO authenticated;
CREATE TRIGGER family_service_accounts_audit
 AFTER INSERT OR UPDATE ON public.family_service_accounts
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
