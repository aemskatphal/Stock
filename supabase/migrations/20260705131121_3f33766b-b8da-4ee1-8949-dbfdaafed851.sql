
-- ORDERS table (procurement needs)
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  item_name text NOT NULL,
  category text,
  quantity integer NOT NULL CHECK (quantity > 0),
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  supplier text,
  budget_price numeric(12,2),
  status text NOT NULL DEFAULT 'pending',
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT ALL ON public.orders TO service_role;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "orders select same org"
  ON public.orders FOR SELECT TO authenticated
  USING (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "orders insert same org"
  ON public.orders FOR INSERT TO authenticated
  WITH CHECK (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "orders update same org"
  ON public.orders FOR UPDATE TO authenticated
  USING (org = public.my_org() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));

CREATE POLICY "orders delete same org"
  ON public.orders FOR DELETE TO authenticated
  USING (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_orders_touch_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- delete_transaction: reverses issue (restores stock, cascades related returns)
CREATE OR REPLACE FUNCTION public.delete_transaction(_txn_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  t public.transactions%ROWTYPE;
  ret_total integer;
  net_restore integer;
BEGIN
  SELECT * INTO t FROM public.transactions WHERE id = _txn_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transaction not found';
  END IF;

  -- Auth check: same org OR admin
  IF NOT (t.org = public.my_org() OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Not authorized to delete this transaction';
  END IF;

  SELECT COALESCE(SUM(quantity),0) INTO ret_total
    FROM public.returns WHERE txn_id = _txn_id;

  -- Net qty to add back = issued - already returned (returns already added back on their own)
  net_restore := t.quantity - ret_total;
  IF net_restore <> 0 THEN
    UPDATE public.items
       SET quantity = quantity + net_restore, updated_at = now()
     WHERE id = t.item_id;
  END IF;

  DELETE FROM public.returns WHERE txn_id = _txn_id;
  DELETE FROM public.transactions WHERE id = _txn_id;
END $$;

GRANT EXECUTE ON FUNCTION public.delete_transaction(uuid) TO authenticated;
