-- Family recurring-bill settlement evidence and in-app reminder preferences.
-- A bill may be marked paid only by linking an existing household expense.
-- A registered payment is NOT a bank-provider confirmation.
CREATE TABLE public.family_bill_settlements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 obligation_id uuid NOT NULL,
 due_date date NOT NULL,
 transaction_id uuid NOT NULL,
 registered_by uuid NOT NULL REFERENCES auth.users(id),
 registered_at timestamptz NOT NULL DEFAULT now(),
 voided_at timestamptz,
 void_reason text,
 UNIQUE(household_id,transaction_id),
 CHECK ((voided_at IS NULL AND void_reason IS NULL) OR
        (voided_at IS NOT NULL AND char_length(void_reason) BETWEEN 10 AND 200)),
 FOREIGN KEY(household_id,obligation_id) REFERENCES public.family_obligations(household_id,id),
 FOREIGN KEY(household_id,transaction_id) REFERENCES public.family_transactions(household_id,id)
);
CREATE UNIQUE INDEX family_bill_settlement_one_active_due
 ON public.family_bill_settlements(household_id,obligation_id,due_date)
 WHERE voided_at IS NULL;
CREATE INDEX family_bill_settlements_household_idx
 ON public.family_bill_settlements(household_id,due_date DESC);
ALTER TABLE public.family_bill_settlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_bill_settlements_read
 ON public.family_bill_settlements FOR SELECT TO authenticated
 USING(public.family_can_access(household_id,false));
REVOKE ALL ON public.family_bill_settlements FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.family_bill_settlements TO authenticated;

CREATE TABLE public.family_reminder_preferences (
 household_id uuid NOT NULL REFERENCES public.family_households(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES auth.users(id),
 days_before integer NOT NULL DEFAULT 7 CHECK(days_before BETWEEN 0 AND 60),
 enabled boolean NOT NULL DEFAULT true,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(household_id,user_id)
);
ALTER TABLE public.family_reminder_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY family_reminder_preference_read
 ON public.family_reminder_preferences FOR SELECT TO authenticated
 USING(user_id=auth.uid() AND public.family_can_access(household_id,false));
CREATE POLICY family_reminder_preference_insert
 ON public.family_reminder_preferences FOR INSERT TO authenticated
 WITH CHECK(user_id=auth.uid() AND public.family_can_access(household_id,false));
CREATE POLICY family_reminder_preference_update
 ON public.family_reminder_preferences FOR UPDATE TO authenticated
 USING(user_id=auth.uid() AND public.family_can_access(household_id,false))
 WITH CHECK(user_id=auth.uid() AND public.family_can_access(household_id,false));
REVOKE ALL ON public.family_reminder_preferences FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.family_reminder_preferences TO authenticated;
GRANT UPDATE(days_before,enabled,updated_at) ON public.family_reminder_preferences TO authenticated;

CREATE FUNCTION public.register_family_bill_settlement(
 p_household_id uuid,
 p_obligation_id uuid,
 p_due_date date,
 p_transaction_id uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE actor uuid:=auth.uid();
 bill public.family_obligations%ROWTYPE;
 payment public.family_transactions%ROWTYPE;
 result_id uuid;
 v_month_delta integer;
 v_last_day integer;
 v_expected_day date;
BEGIN
 IF actor IS NULL OR public.family_can_access(p_household_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Aile ödemesi işaretleme yetkiniz yok' USING ERRCODE='42501'; END IF;
 IF p_obligation_id IS NULL OR p_transaction_id IS NULL OR p_due_date IS NULL
 THEN RAISE EXCEPTION 'Eksik ödeme bilgisi' USING ERRCODE='22023'; END IF;
 SELECT * INTO bill FROM public.family_obligations
 WHERE household_id=p_household_id AND id=p_obligation_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Kurum ödemesi bulunamadı' USING ERRCODE='22023'; END IF;
 SELECT * INTO payment FROM public.family_transactions
 WHERE household_id=p_household_id AND id=p_transaction_id;
 IF NOT FOUND OR payment.kind<>'expense' OR payment.reverses_transaction_id IS NOT NULL
   OR payment.currency<>bill.currency OR payment.obligation_id IS DISTINCT FROM bill.id
   OR EXISTS(SELECT 1 FROM public.family_transactions t
             WHERE t.household_id=p_household_id AND t.reverses_transaction_id=payment.id)
 THEN RAISE EXCEPTION 'Doğrulanabilir gider kaydı bulunamadı' USING ERRCODE='22023'; END IF;
 IF p_due_date<bill.next_due_date
   OR (bill.frequency='once' AND p_due_date<>bill.next_due_date)
   OR p_due_date> ((now() AT TIME ZONE 'Europe/Istanbul')::date + 365)
 THEN RAISE EXCEPTION 'Ödeme vadelerinin dışına çıkılamaz' USING ERRCODE='22023'; END IF;
 v_month_delta:=(extract(year from p_due_date)::integer-extract(year from bill.next_due_date)::integer)*12
  +(extract(month from p_due_date)::integer-extract(month from bill.next_due_date)::integer);
 IF v_month_delta<0 OR
    (bill.frequency='monthly' AND v_month_delta<0) OR
    (bill.frequency='quarterly' AND mod(v_month_delta,3)<>0) OR
    (bill.frequency='yearly' AND mod(v_month_delta,12)<>0) OR
    bill.frequency NOT IN ('once','monthly','quarterly','yearly')
 THEN RAISE EXCEPTION 'Vade tekrar düzenine uymuyor' USING ERRCODE='22023'; END IF;
 v_last_day:=extract(day from (date_trunc('month',p_due_date)+interval '1 month - 1 day'))::integer;
 v_expected_day:=make_date(extract(year from p_due_date)::integer,
  extract(month from p_due_date)::integer,
  least(extract(day from bill.next_due_date)::integer,v_last_day));
 IF p_due_date<>v_expected_day THEN
  RAISE EXCEPTION 'Fatura dönemine ait olmayan tarih' USING ERRCODE='22023'; END IF;
 INSERT INTO public.family_bill_settlements(
 household_id,obligation_id,due_date,transaction_id,registered_by
 ) VALUES(p_household_id,p_obligation_id,p_due_date,p_transaction_id,actor)
 RETURNING id INTO result_id;
 INSERT INTO public.family_change_audit(
 household_id,actor_id,record_table,record_id,action,after_record
 ) VALUES(p_household_id,actor,'family_bill_settlements',result_id,'insert',
 jsonb_build_object('obligation_id',p_obligation_id,'due_date',p_due_date,
 'transaction_id',p_transaction_id,'status','user-recorded'));
 RETURN result_id;
END $fn$;

REVOKE ALL ON FUNCTION public.register_family_bill_settlement(uuid,uuid,date,uuid)
 FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.register_family_bill_settlement(uuid,uuid,date,uuid)
 TO authenticated;

-- If a paid expense is corrected later, the matching bill can no longer
-- truthfully be shown as settled. Preserve its historical settlement row.
CREATE FUNCTION public.invalidate_reversed_family_bill_settlement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE v_id uuid;
BEGIN
 IF NEW.reverses_transaction_id IS NULL THEN RETURN NEW; END IF;
 UPDATE public.family_bill_settlements
 SET voided_at=now(),void_reason='Gider ters kayıt ile düzeltildi'
 WHERE household_id=NEW.household_id AND transaction_id=NEW.reverses_transaction_id
   AND voided_at IS NULL
 RETURNING id INTO v_id;
 IF v_id IS NOT NULL THEN
  INSERT INTO public.family_change_audit(household_id,actor_id,record_table,record_id,
    action,after_record)
  VALUES(NEW.household_id,NEW.recorded_by,'family_bill_settlements',v_id,'update',
    jsonb_build_object('voided_at',now(),'reason','source transaction reversed'));
 END IF;
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.invalidate_reversed_family_bill_settlement()
 FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER family_bill_reverse_guard
 AFTER INSERT ON public.family_transactions
 FOR EACH ROW WHEN (NEW.reverses_transaction_id IS NOT NULL)
 EXECUTE FUNCTION public.invalidate_reversed_family_bill_settlement();
