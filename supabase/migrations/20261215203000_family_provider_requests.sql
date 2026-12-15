-- Provider onboarding intent only. This is NOT a bank or utility connection.
-- Never store banking passwords, tokens, IBAN, account/card or subscriber IDs here.
CREATE TABLE public.family_provider_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 requested_by uuid NOT NULL REFERENCES auth.users(id),
 provider_code text NOT NULL CHECK (provider_code IN (
 'garanti','yapi_kredi','ziraat','enpara','igdas','iski','enerjisa','turkcell')),
 permission_scope text NOT NULL DEFAULT 'read_only'
   CHECK(permission_scope='read_only'),
 status text NOT NULL DEFAULT 'awaiting_licensed_integration'
   CHECK(status='awaiting_licensed_integration'),
 requested_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,requested_by,provider_code)
);
ALTER TABLE public.family_provider_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_provider_requests_read ON public.family_provider_requests
 FOR SELECT TO authenticated
 USING(requested_by=auth.uid() AND public.family_can_access(household_id,false));
CREATE POLICY family_provider_requests_insert ON public.family_provider_requests
 FOR INSERT TO authenticated
 WITH CHECK(requested_by=auth.uid() AND public.family_can_access(household_id,false)
 AND permission_scope='read_only' AND status='awaiting_licensed_integration');
REVOKE ALL ON public.family_provider_requests FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.family_provider_requests TO authenticated;
-- No UPDATE/DELETE privileges or bank-token handling. Users may record only their
-- own request; family members have to initiate requests from their own accounts.
