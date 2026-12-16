-- Operational stock ledger (single pool per company, not a valuation ledger).
-- Does not mutate finance, property, vehicle or family resources.
CREATE TABLE public.company_stock_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id),
  sku text NOT NULL CHECK (sku ~ '^[A-Z0-9_-]{2,32}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  unit text NOT NULL CHECK (unit IN ('adet','kg','m','m2','m3','lt','paket')),
  quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  minimum_quantity numeric(18,3) NOT NULL DEFAULT 0 CHECK (minimum_quantity >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(company_id,id), UNIQUE(company_id,sku)
);
CREATE TABLE public.company_stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  item_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('receipt','issue')),
  quantity numeric(18,3) NOT NULL CHECK (quantity > 0),
  posted_on date NOT NULL,
  reference text NOT NULL CHECK (char_length(btrim(reference)) BETWEEN 1 AND 100),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(company_id,item_id) REFERENCES public.company_stock_items(company_id,id),
  UNIQUE(company_id,item_id,reference)
);
CREATE INDEX company_stock_items_company_idx
  ON public.company_stock_items(company_id,is_active,sku);
CREATE INDEX company_stock_movements_company_idx
  ON public.company_stock_movements(company_id,item_id,posted_on DESC,id);
ALTER TABLE public.company_stock_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_stock_movements ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.can_access_company_stock(p_company_id uuid,p_write boolean DEFAULT false)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=''
AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(
  SELECT 1 FROM public.company_memberships cm
  JOIN public.companies c ON c.id=cm.company_id
  WHERE cm.company_id=p_company_id AND cm.user_id=auth.uid()
    AND cm.is_active AND c.is_active AND (
      cm.role IN ('owner','admin')
      OR EXISTS(
        SELECT 1 FROM public.department_memberships dm
        JOIN public.departments d ON d.id=dm.department_id AND d.company_id=dm.company_id
        WHERE dm.company_id=cm.company_id AND dm.user_id=cm.user_id
          AND dm.is_active AND d.is_active AND d.code='STK'
          AND (p_write IS FALSE OR dm.role='manager')
      )
    )
 );
$$;
CREATE POLICY company_stock_items_read ON public.company_stock_items
 FOR SELECT TO authenticated USING (public.can_access_company_stock(company_id,false));
CREATE POLICY company_stock_movements_read ON public.company_stock_movements
 FOR SELECT TO authenticated USING (public.can_access_company_stock(company_id,false));
REVOKE ALL ON TABLE public.company_stock_items,public.company_stock_movements FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.company_stock_items,public.company_stock_movements TO authenticated;
REVOKE ALL ON FUNCTION public.can_access_company_stock(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_access_company_stock(uuid,boolean) TO authenticated;

CREATE FUNCTION public.create_company_stock_item(
 p_company_id uuid,p_sku text,p_name text,p_unit text,p_minimum text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 v_sku text := upper(btrim(p_sku));
 v_name text := btrim(p_name);
 v_min numeric(18,3);
 v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_company_stock(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Stok kartı yetkisi yok' USING ERRCODE='42501'; END IF;
 IF coalesce(v_sku,'') !~ '^[A-Z0-9_-]{2,32}$'
   OR char_length(coalesce(v_name,'')) NOT BETWEEN 2 AND 160
   OR p_unit IS NULL OR p_unit NOT IN ('adet','kg','m','m2','m3','lt','paket')
   OR coalesce(p_minimum,'') !~ '^(0|[1-9][0-9]{0,14})(\.[0-9]{1,3})?$'
 THEN RAISE EXCEPTION 'Stok kartı alanları geçersiz' USING ERRCODE='22023'; END IF;
 v_min:=p_minimum::numeric;
 INSERT INTO public.company_stock_items(company_id,sku,name,unit,minimum_quantity,created_by)
 VALUES(p_company_id,v_sku,v_name,p_unit,v_min,auth.uid()) RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'stock_item_created','company_stock_items',v_id::text,
   jsonb_build_object('sku',v_sku,'unit',p_unit,'minimum_quantity',v_min));
 RETURN v_id;
END
$$;

CREATE FUNCTION public.post_company_stock_movement(
 p_company_id uuid,p_item_id uuid,p_kind text,p_quantity text,
 p_reference text,p_posted_on date,p_note text DEFAULT ''
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
 v_item public.company_stock_items%ROWTYPE;
 v_ref text := btrim(p_reference);
 v_note text := btrim(coalesce(p_note,''));
 v_quantity numeric(18,3);
 v_existing public.company_stock_movements%ROWTYPE;
 v_id uuid;
BEGIN
 IF auth.uid() IS NULL OR public.can_access_company_stock(p_company_id,true) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Stok hareketi yetkisi yok' USING ERRCODE='42501'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('receipt','issue')
    OR coalesce(p_quantity,'') !~ '^(0|[1-9][0-9]{0,14})(\.[0-9]{1,3})?$'
    OR p_posted_on IS NULL OR p_posted_on>(now() AT TIME ZONE 'Europe/Istanbul')::date
    OR char_length(coalesce(v_ref,'')) NOT BETWEEN 1 AND 100
    OR char_length(v_note)>500
 THEN RAISE EXCEPTION 'Stok hareketi geçersiz' USING ERRCODE='22023'; END IF;
 v_quantity:=p_quantity::numeric;
 IF v_quantity<=0 THEN RAISE EXCEPTION 'Stok miktarı sıfır olamaz' USING ERRCODE='22023'; END IF;
 SELECT * INTO v_item FROM public.company_stock_items
 WHERE id=p_item_id AND company_id=p_company_id AND is_active FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Şirkette aktif stok kartı bulunamadı' USING ERRCODE='22023'; END IF;
 SELECT * INTO v_existing FROM public.company_stock_movements
 WHERE company_id=p_company_id AND item_id=p_item_id AND reference=v_ref;
 IF FOUND THEN
   IF v_existing.kind=p_kind AND v_existing.quantity=v_quantity
      AND v_existing.posted_on=p_posted_on AND v_existing.note=v_note
   THEN RETURN v_existing.id; END IF;
   RAISE EXCEPTION 'Stok referansı başka hareketle kullanılıyor' USING ERRCODE='23505';
 END IF;
 IF p_kind='issue' AND v_item.quantity<v_quantity
 THEN RAISE EXCEPTION 'Stok çıkışı mevcut miktarı aşamaz' USING ERRCODE='22023'; END IF;
 UPDATE public.company_stock_items SET
   quantity=quantity+CASE WHEN p_kind='receipt' THEN v_quantity ELSE -v_quantity END,
   updated_at=now()
 WHERE id=v_item.id AND company_id=p_company_id;
 INSERT INTO public.company_stock_movements(
   company_id,item_id,kind,quantity,reference,posted_on,note,created_by
 ) VALUES(p_company_id,p_item_id,p_kind,v_quantity,v_ref,p_posted_on,v_note,auth.uid())
 RETURNING id INTO v_id;
 INSERT INTO public.audit_logs(company_id,user_id,action,table_name,record_id,new_data)
 VALUES(p_company_id,auth.uid(),'stock_movement_posted','company_stock_movements',v_id::text,
   jsonb_build_object('item_id',p_item_id,'sku',v_item.sku,'kind',p_kind,
     'quantity',v_quantity,'reference',v_ref));
 RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.create_company_stock_item(uuid,text,text,text,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_company_stock_item(uuid,text,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.post_company_stock_movement(uuid,uuid,text,text,text,date,text)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.post_company_stock_movement(uuid,uuid,text,text,text,date,text) TO authenticated;
