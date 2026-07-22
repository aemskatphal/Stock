-- ============================================================
-- Returns module: reverse an issued transaction and add stock back.
-- Apply this migration by running it against your Supabase database.
-- ============================================================

CREATE SEQUENCE IF NOT EXISTS public.return_seq;

CREATE TABLE IF NOT EXISTS public.returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  return_number TEXT UNIQUE NOT NULL,
  txn_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  note TEXT,
  returned_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS returns_org_idx ON public.returns (org);
CREATE INDEX IF NOT EXISTS returns_txn_idx ON public.returns (txn_id);
CREATE INDEX IF NOT EXISTS returns_item_idx ON public.returns (item_id);
CREATE INDEX IF NOT EXISTS returns_created_idx ON public.returns (created_at DESC);

GRANT SELECT, INSERT ON public.returns TO authenticated;
GRANT ALL ON public.returns TO service_role;

ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "org read returns" ON public.returns;
CREATE POLICY "org read returns" ON public.returns FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());

DROP POLICY IF EXISTS "org insert returns" ON public.returns;
CREATE POLICY "org insert returns" ON public.returns FOR INSERT TO authenticated
  WITH CHECK (returned_by = auth.uid() AND (public.has_role(auth.uid(),'admin') OR org = public.my_org()));

DROP POLICY IF EXISTS "admins delete returns" ON public.returns;
CREATE POLICY "admins delete returns" ON public.returns FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.before_return_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  seq_val BIGINT;
  txn_row public.transactions%ROWTYPE;
  already_returned INTEGER;
BEGIN
  IF NEW.return_number IS NULL OR NEW.return_number = '' THEN
    seq_val := nextval('public.return_seq');
    NEW.return_number := 'RET-' || to_char(now(),'YYYY') || '-' || lpad(seq_val::text, 4, '0');
  END IF;

  SELECT * INTO txn_row FROM public.transactions WHERE id = NEW.txn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issued transaction not found'; END IF;

  NEW.item_id := txn_row.item_id;
  NEW.org := txn_row.org;

  SELECT COALESCE(SUM(quantity), 0) INTO already_returned
    FROM public.returns WHERE txn_id = NEW.txn_id;

  IF NEW.quantity + already_returned > txn_row.quantity THEN
    RAISE EXCEPTION 'Return quantity exceeds issued quantity (issued: %, already returned: %)',
      txn_row.quantity, already_returned;
  END IF;

  UPDATE public.items
    SET quantity = quantity + NEW.quantity, updated_at = now()
    WHERE id = txn_row.item_id;

  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_before_return_insert ON public.returns;
CREATE TRIGGER trg_before_return_insert BEFORE INSERT ON public.returns
  FOR EACH ROW EXECUTE FUNCTION public.before_return_insert();
