-- Household finance management, budgets, member invitations and immutable audit.
-- Never joins BAŞBAR/BAŞBAR Yılmaz company financial tables.
CREATE TABLE public.family_budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 budget_month date NOT NULL CHECK (extract(day FROM budget_month)=1),
 category text NOT NULL CHECK(char_length(btrim(category)) BETWEEN 2 AND 100),
 currency text NOT NULL CHECK(currency IN ('TRY','USD','EUR')),
 monthly_limit numeric(18,2) NOT NULL CHECK(monthly_limit > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(household_id,id)
);
CREATE UNIQUE INDEX family_budgets_month_category_idx
 ON public.family_budgets(household_id,budget_month,lower(btrim(category)),currency);
CREATE TABLE public.family_change_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES auth.users(id),
 record_table text NOT NULL CHECK(char_length(record_table) BETWEEN 2 AND 100),
 record_id uuid NOT NULL,
 action text NOT NULL CHECK(action IN ('insert','update','invite','invite_accepted','invite_declined','member_revoked')),
 before_record jsonb,
 after_record jsonb,
 happened_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX family_audit_recent_idx ON public.family_change_audit(household_id,happened_at DESC);
ALTER TABLE public.family_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_change_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_budgets_read ON public.family_budgets
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
CREATE POLICY family_budgets_insert ON public.family_budgets
 FOR INSERT TO authenticated WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_budgets_update ON public.family_budgets
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_audit_read ON public.family_change_audit
 FOR SELECT TO authenticated USING(public.family_can_access(household_id,false));
REVOKE ALL ON TABLE public.family_budgets,public.family_change_audit
 FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.family_budgets,public.family_change_audit TO authenticated;
GRANT INSERT ON TABLE public.family_budgets TO authenticated;
GRANT UPDATE(monthly_limit) ON TABLE public.family_budgets TO authenticated;

CREATE POLICY family_people_update ON public.family_people
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_assets_update ON public.family_assets
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_accounts_update ON public.family_accounts
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
CREATE POLICY family_obligations_update ON public.family_obligations
 FOR UPDATE TO authenticated USING(public.family_can_access(household_id,true))
 WITH CHECK(public.family_can_access(household_id,true));
GRANT UPDATE(display_name,relationship) ON public.family_people TO authenticated;
GRANT UPDATE(label,detail,estimated_value,acquisition_date,owner_person_id,used_by_person_id)
 ON public.family_assets TO authenticated;
GRANT UPDATE(label,institution,credit_limit,statement_day,due_day,is_active,owner_person_id)
 ON public.family_accounts TO authenticated;
GRANT UPDATE(label,provider,reference_hint,expected_amount,frequency,
 next_due_date,is_active,payer_person_id,asset_id,account_id)
 ON public.family_obligations TO authenticated;

CREATE FUNCTION public.log_family_record_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
BEGIN
 INSERT INTO public.family_change_audit(
  household_id,actor_id,record_table,record_id,action,before_record,after_record
 ) VALUES (
  NEW.household_id,auth.uid(),TG_TABLE_NAME,NEW.id,
  lower(TG_OP),CASE WHEN TG_OP='UPDATE' THEN to_jsonb(OLD) ELSE NULL END,
  to_jsonb(NEW)
 );
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.log_family_record_change() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER family_people_audit AFTER INSERT OR UPDATE ON public.family_people
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
CREATE TRIGGER family_assets_audit AFTER INSERT OR UPDATE ON public.family_assets
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
CREATE TRIGGER family_accounts_audit AFTER INSERT OR UPDATE ON public.family_accounts
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
CREATE TRIGGER family_obligations_audit AFTER INSERT OR UPDATE ON public.family_obligations
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
CREATE TRIGGER family_transactions_audit AFTER INSERT ON public.family_transactions
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();
CREATE TRIGGER family_budgets_audit AFTER INSERT OR UPDATE ON public.family_budgets
 FOR EACH ROW EXECUTE FUNCTION public.log_family_record_change();

CREATE TABLE public.family_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 invited_user_id uuid NOT NULL REFERENCES auth.users(id),
 invited_by uuid NOT NULL REFERENCES auth.users(id),
 role text NOT NULL CHECK(role IN ('editor','viewer')),
 status text NOT NULL DEFAULT 'pending'
   CHECK(status IN ('pending','accepted','declined')),
 created_at timestamptz NOT NULL DEFAULT now(),
 responded_at timestamptz,
 CHECK((status='pending' AND responded_at IS NULL) OR
  (status<>'pending' AND responded_at IS NOT NULL))
);
CREATE UNIQUE INDEX family_pending_invitations_unique
 ON public.family_invitations(household_id,invited_user_id) WHERE status='pending';
ALTER TABLE public.family_invitations ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_invitations_read ON public.family_invitations
 FOR SELECT TO authenticated
 USING(invited_user_id=auth.uid()
   OR EXISTS(SELECT 1 FROM public.family_households h
     WHERE h.id=household_id AND h.owner_user_id=auth.uid()));
REVOKE ALL ON TABLE public.family_invitations FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON TABLE public.family_invitations TO authenticated;

CREATE FUNCTION public.invite_family_member(
 p_household_id uuid,p_user_id uuid,p_role text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid();invitation uuid;
BEGIN
 IF actor IS NULL OR NOT EXISTS(
  SELECT 1 FROM public.family_households h
  WHERE h.id=p_household_id AND h.owner_user_id=actor
 ) THEN RAISE EXCEPTION 'Yalnız aile sahibi davet gönderebilir' USING ERRCODE='42501'; END IF;
 IF p_user_id IS NULL OR p_user_id=actor
   OR p_role IS NULL OR p_role NOT IN ('viewer','editor')
   OR EXISTS(SELECT 1 FROM public.family_access a
     WHERE a.household_id=p_household_id AND a.user_id=p_user_id)
 THEN RAISE EXCEPTION 'Davet edilen kullanıcı veya rol geçersiz' USING ERRCODE='22023'; END IF;
 INSERT INTO public.family_invitations(household_id,invited_user_id,invited_by,role)
 VALUES(p_household_id,p_user_id,actor,p_role) RETURNING id INTO invitation;
 INSERT INTO public.family_change_audit(household_id,actor_id,record_table,record_id,action,after_record)
 VALUES(p_household_id,actor,'family_invitations',invitation,'invite',
  jsonb_build_object('invited_user_id',p_user_id,'role',p_role));
 RETURN invitation;
END $fn$;
CREATE FUNCTION public.respond_family_invitation(
 p_invitation_id uuid,p_accept boolean
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid();v public.family_invitations%ROWTYPE;
BEGIN
 IF actor IS NULL OR p_accept IS NULL
 THEN RAISE EXCEPTION 'Giriş veya davet kararı geçersiz' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM public.family_invitations
 WHERE id=p_invitation_id AND invited_user_id=actor AND status='pending' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Bekleyen davet bulunamadı' USING ERRCODE='42501'; END IF;
 IF p_accept THEN
  IF EXISTS(SELECT 1 FROM public.family_access a
    WHERE a.household_id=v.household_id AND a.user_id=actor)
  THEN RAISE EXCEPTION 'Aile erişimi zaten mevcut' USING ERRCODE='22023'; END IF;
  INSERT INTO public.family_access(household_id,user_id,role)
  VALUES(v.household_id,actor,v.role);
 END IF;
 UPDATE public.family_invitations SET
  status=CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
  responded_at=now() WHERE id=v.id;
 INSERT INTO public.family_change_audit(household_id,actor_id,record_table,record_id,action,after_record)
 VALUES(v.household_id,actor,'family_invitations',v.id,
  CASE WHEN p_accept THEN 'invite_accepted' ELSE 'invite_declined' END,
  jsonb_build_object('role',v.role));
 RETURN v.household_id;
END $fn$;
CREATE FUNCTION public.revoke_family_member(
 p_household_id uuid,p_user_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid();v_deleted integer;
BEGIN
 IF actor IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.family_households
   WHERE id=p_household_id AND owner_user_id=actor
 ) THEN RAISE EXCEPTION 'Yalnız aile sahibi erişimi kaldırabilir' USING ERRCODE='42501'; END IF;
 IF p_user_id IS NULL OR p_user_id=actor
 THEN RAISE EXCEPTION 'Aile sahibinin erişimi kaldırılamaz' USING ERRCODE='22023'; END IF;
 DELETE FROM public.family_access
 WHERE household_id=p_household_id AND user_id=p_user_id AND role<>'owner';
 GET DIAGNOSTICS v_deleted=ROW_COUNT;
 IF v_deleted<>1 THEN RAISE EXCEPTION 'Kaldırılacak üye bulunamadı' USING ERRCODE='22023'; END IF;
 INSERT INTO public.family_change_audit(household_id,actor_id,record_table,record_id,action,after_record)
 VALUES(p_household_id,actor,'family_access',p_user_id,'member_revoked',
   jsonb_build_object('revoked_user_id',p_user_id));
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.invite_family_member(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.respond_family_invitation(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.revoke_family_member(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.invite_family_member(uuid,uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_family_invitation(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_family_member(uuid,uuid) TO authenticated;

-- Financial corrections are append-only: the original transaction remains
-- visible and an exact offsetting record is written for independent audit.
CREATE FUNCTION public.reverse_family_transaction(
 p_household_id uuid,p_transaction_id uuid,p_reason text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE
 actor uuid:=auth.uid();
 original public.family_transactions%ROWTYPE;
 reverse_id uuid;
 reason text:=btrim(p_reason);
BEGIN
 IF actor IS NULL OR
  public.family_can_access(p_household_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Aile işlemi düzeltme yetkiniz yok' USING ERRCODE='42501'; END IF;
 IF p_transaction_id IS NULL OR
  char_length(coalesce(reason,'')) NOT BETWEEN 10 AND 500
 THEN RAISE EXCEPTION 'Düzeltme gerekçesi veya işlem kimliği geçersiz' USING ERRCODE='22023'; END IF;
 SELECT * INTO original FROM public.family_transactions
 WHERE household_id=p_household_id AND id=p_transaction_id FOR UPDATE;
 IF NOT FOUND OR original.reverses_transaction_id IS NOT NULL
 THEN RAISE EXCEPTION 'Düzeltilebilir asıl işlem bulunamadı' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM public.family_transactions
   WHERE household_id=p_household_id AND reverses_transaction_id=p_transaction_id)
 THEN RAISE EXCEPTION 'İşlem daha önce düzeltildi' USING ERRCODE='22023'; END IF;
 INSERT INTO public.family_transactions(
 household_id,person_id,account_id,obligation_id,asset_id,occurred_on,
 kind,category,description,amount,currency,recorded_by,reverses_transaction_id
 ) VALUES(
 p_household_id,original.person_id,original.account_id,original.obligation_id,
 original.asset_id,(now() AT TIME ZONE 'Europe/Istanbul')::date,
 original.kind,original.category,'Düzeltme: '||reason,original.amount,original.currency,
 actor,p_transaction_id
 ) RETURNING id INTO reverse_id;
 RETURN reverse_id;
END $fn$;
REVOKE ALL ON FUNCTION public.reverse_family_transaction(uuid,uuid,text)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reverse_family_transaction(uuid,uuid,text)
 TO authenticated;
