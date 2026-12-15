-- Company DASK policies: separate from family ownership, no property ledger mutation.
CREATE TABLE public.company_property_dask_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 company_id uuid NOT NULL,
 property_id uuid NOT NULL,
 insurer_name text NOT NULL CHECK(length(btrim(insurer_name)) BETWEEN 2 AND 150),
 policy_number text NOT NULL CHECK(length(btrim(policy_number)) BETWEEN 2 AND 120),
 start_date date NOT NULL,
 end_date date NOT NULL CHECK(end_date>=start_date),
 premium numeric(18,2) CHECK(premium IS NULL OR premium>=0),
 currency text NOT NULL DEFAULT 'TRY' CHECK(currency IN ('TRY','USD','EUR')),
 recorded_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(company_id,property_id,policy_number),
 FOREIGN KEY(company_id,property_id) REFERENCES public.properties(company_id,id)
);
CREATE INDEX company_dask_due_idx ON public.company_property_dask_policies(company_id,end_date);
ALTER TABLE public.company_property_dask_policies ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_dask_read ON public.company_property_dask_policies
 FOR SELECT TO authenticated USING(public.can_read_properties(company_id));
CREATE POLICY company_dask_insert ON public.company_property_dask_policies
 FOR INSERT TO authenticated WITH CHECK(
  public.can_manage_properties(company_id) AND recorded_by=auth.uid());
CREATE POLICY company_dask_update ON public.company_property_dask_policies
 FOR UPDATE TO authenticated USING(public.can_manage_properties(company_id))
 WITH CHECK(public.can_manage_properties(company_id));
REVOKE ALL ON public.company_property_dask_policies FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.company_property_dask_policies TO authenticated;
GRANT UPDATE(insurer_name,policy_number,start_date,end_date,premium,currency,updated_at)
 ON public.company_property_dask_policies TO authenticated;
