-- Family finance is an independent personal domain, NOT company accounting.
-- Production migration intentionally gated behind isolated verification.
CREATE TABLE public.family_households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  owner_user_id uuid NOT NULL REFERENCES auth.users(id),
  base_currency text NOT NULL DEFAULT 'TRY' CHECK (base_currency IN ('TRY','USD','EUR')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id,owner_user_id)
);
CREATE TABLE public.family_access (
  household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id),
  role text NOT NULL CHECK (role IN ('owner','editor','viewer')),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (household_id,user_id)
);
CREATE FUNCTION public.family_can_access(p_household_id uuid,p_write boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $f$
 SELECT auth.uid() IS NOT NULL AND EXISTS (
   SELECT 1 FROM public.family_households h
   JOIN public.family_access a ON a.household_id=h.id
   WHERE h.id=p_household_id AND a.user_id=auth.uid()
    AND (p_write IS FALSE OR a.role IN ('owner','editor'))
 );
$f$;
REVOKE ALL ON FUNCTION public.family_can_access(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.family_can_access(uuid,boolean) TO authenticated;

CREATE TABLE public.family_people (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 display_name text NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 2 AND 120),
 relationship text NOT NULL CHECK (relationship IN ('self','spouse','child','parent','sibling','other')),
 user_id uuid REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,id)
);
CREATE TABLE public.family_assets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 owner_person_id uuid,
 used_by_person_id uuid,
 category text NOT NULL CHECK (category IN ('property','vehicle','other')),
 label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 160),
 detail text NOT NULL DEFAULT '' CHECK (char_length(detail)<=500),
 currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
 estimated_value numeric(18,2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
 acquisition_date date,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,id),
 FOREIGN KEY(household_id,owner_person_id) REFERENCES public.family_people(household_id,id),
 FOREIGN KEY(household_id,used_by_person_id) REFERENCES public.family_people(household_id,id)
);
CREATE TABLE public.family_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 owner_person_id uuid,
 kind text NOT NULL CHECK (kind IN ('cash','bank','credit_card','loan','other')),
 label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 2 AND 160),
 institution text NOT NULL DEFAULT '' CHECK (char_length(institution)<=160),
 currency text NOT NULL CHECK (currency IN ('TRY','USD','EUR')),
 opening_balance numeric(18,2) NOT NULL DEFAULT 0,
 credit_limit numeric(18,2) CHECK (credit_limit IS NULL OR credit_limit >= 0),
 statement_day integer CHECK (statement_day BETWEEN 1 AND 28),
 due_day integer CHECK (due_day BETWEEN 1 AND 28),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,id),
 UNIQUE(household_id,id,currency),
 FOREIGN KEY(household_id,owner_person_id) REFERENCES public.family_people(household_id,id)
);
CREATE TABLE public.family_obligations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 payer_person_id uuid,
 asset_id uuid,
 account_id uuid,
 category text NOT NULL CHECK(category IN ('electricity','water','gas','internet','telephone','dues','rent','insurance','tax','vehicle','education','subscription','loan','other')),
 label text NOT NULL CHECK(char_length(btrim(label)) BETWEEN 2 AND 180),
 provider text NOT NULL DEFAULT '' CHECK(char_length(provider)<=160),
 reference_hint text NOT NULL DEFAULT '' CHECK(char_length(reference_hint)<=120),
 currency text NOT NULL CHECK(currency IN ('TRY','USD','EUR')),
 expected_amount numeric(18,2) CHECK(expected_amount IS NULL OR expected_amount >= 0),
 frequency text NOT NULL CHECK(frequency IN ('once','monthly','quarterly','yearly')),
 next_due_date date NOT NULL,
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,id),
 UNIQUE(household_id,id,currency),
 FOREIGN KEY(household_id,payer_person_id) REFERENCES public.family_people(household_id,id),
 FOREIGN KEY(household_id,asset_id) REFERENCES public.family_assets(household_id,id),
 FOREIGN KEY(household_id,account_id,currency) REFERENCES public.family_accounts(household_id,id,currency)
);
CREATE TABLE public.family_transactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 person_id uuid,
 account_id uuid,
 obligation_id uuid,
 asset_id uuid,
 occurred_on date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('income','expense','transfer_in','transfer_out')),
 category text NOT NULL CHECK(char_length(btrim(category)) BETWEEN 2 AND 100),
 description text NOT NULL DEFAULT '' CHECK(char_length(description)<=500),
 amount numeric(18,2) NOT NULL CHECK(amount>0),
 currency text NOT NULL CHECK(currency IN ('TRY','USD','EUR')),
 external_ref text CHECK(external_ref IS NULL OR char_length(external_ref) BETWEEN 6 AND 120),
 created_at timestamptz NOT NULL DEFAULT now(),
 recorded_by uuid NOT NULL REFERENCES auth.users(id),
 reverses_transaction_id uuid,
 UNIQUE(household_id,id),
 UNIQUE(household_id,reverses_transaction_id),
 UNIQUE(household_id,external_ref),
 FOREIGN KEY(household_id,person_id) REFERENCES public.family_people(household_id,id),
 FOREIGN KEY(household_id,account_id,currency) REFERENCES public.family_accounts(household_id,id,currency),
 FOREIGN KEY(household_id,obligation_id,currency) REFERENCES public.family_obligations(household_id,id,currency),
 FOREIGN KEY(household_id,asset_id) REFERENCES public.family_assets(household_id,id),
 FOREIGN KEY(household_id,reverses_transaction_id) REFERENCES public.family_transactions(household_id,id),
 CHECK(reverses_transaction_id IS NULL OR reverses_transaction_id<>id)
);
CREATE INDEX family_transactions_date_idx ON public.family_transactions(household_id,occurred_on DESC);
CREATE INDEX family_obligations_due_idx ON public.family_obligations(household_id,next_due_date) WHERE is_active;
CREATE INDEX family_accounts_household_idx ON public.family_accounts(household_id);
CREATE INDEX family_assets_household_idx ON public.family_assets(household_id);

ALTER TABLE public.family_households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY family_households_select ON public.family_households
 FOR SELECT TO authenticated USING (public.family_can_access(id,false));
CREATE POLICY family_access_select ON public.family_access
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,false));
CREATE POLICY family_people_all_read ON public.family_people
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,false));
CREATE POLICY family_assets_read ON public.family_assets
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,false));
CREATE POLICY family_accounts_read ON public.family_accounts
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,false));
CREATE POLICY family_obligations_read ON public.family_obligations
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,false));
CREATE POLICY family_transactions_read ON public.family_transactions
 FOR SELECT TO authenticated USING (public.family_can_access(household_id,false));

CREATE POLICY family_people_write ON public.family_people
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_assets_write ON public.family_assets
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_accounts_write ON public.family_accounts
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_obligations_write ON public.family_obligations
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_transactions_write ON public.family_transactions
 FOR INSERT TO authenticated WITH CHECK(
  public.family_can_access(household_id,true) AND recorded_by=auth.uid()
 );

-- Corrections are made as new entries; do not permit silent deletion or
-- mutation of historical payments, balances, custody and ownership.
REVOKE ALL ON TABLE public.family_households,public.family_access,
 public.family_people,public.family_assets,public.family_accounts,
 public.family_obligations,public.family_transactions FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.family_households,public.family_access,
 public.family_people,public.family_assets,public.family_accounts,
 public.family_obligations,public.family_transactions TO authenticated;
GRANT INSERT ON TABLE public.family_people,public.family_assets,
 public.family_accounts,public.family_obligations TO authenticated;
-- The reversal reference is reserved for the audited RPC; client inserts cannot spoof it.
GRANT INSERT(household_id,person_id,account_id,obligation_id,asset_id,occurred_on,
 kind,category,description,amount,currency,external_ref,recorded_by)
 ON TABLE public.family_transactions TO authenticated;

CREATE FUNCTION public.create_family_household(p_name text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $f$
DECLARE v_actor uuid:=auth.uid();v_house uuid;
BEGIN
 IF v_actor IS NULL THEN RAISE EXCEPTION 'Giriş gerekiyor' USING ERRCODE='42501'; END IF;
 IF char_length(btrim(coalesce(p_name,''))) NOT BETWEEN 2 AND 120
 THEN RAISE EXCEPTION 'Aile adı geçersiz' USING ERRCODE='22023'; END IF;
 INSERT INTO public.family_households(name,owner_user_id)
 VALUES(btrim(p_name),v_actor) RETURNING id INTO v_house;
 INSERT INTO public.family_access(household_id,user_id,role) VALUES(v_house,v_actor,'owner');
 RETURN v_house;
END $f$;
REVOKE ALL ON FUNCTION public.create_family_household(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.create_family_household(text) TO authenticated;
