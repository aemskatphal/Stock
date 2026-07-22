CREATE TYPE public.app_role AS ENUM ('admin', 'user');
CREATE TYPE public.org_dept AS ENUM ('sanstha', 'pharmacy', 'school');

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  assigned_org public.org_dept,
  module_permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth users read profiles" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "users update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;

CREATE OR REPLACE FUNCTION public.my_org() RETURNS public.org_dept
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT assigned_org FROM public.profiles WHERE id = auth.uid()
$$;

CREATE POLICY "auth users read roles" ON public.user_roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins manage roles" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, assigned_org)
  VALUES (NEW.id, NEW.email,
          COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)),
          NULLIF(NEW.raw_user_meta_data->>'assigned_org','')::public.org_dept)
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'user') ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE TABLE public.items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  name TEXT NOT NULL,
  category TEXT,
  unit TEXT,
  supplier TEXT,
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  min_quantity INTEGER NOT NULL DEFAULT 0 CHECK (min_quantity >= 0),
  description TEXT,
  created_by uuid,
  updated_by uuid,
  bill_url text,
  bill_name text,
  manual_date DATE,
  bill_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX items_org_idx ON public.items (org);
CREATE INDEX items_name_idx ON public.items (name);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.items TO authenticated;
GRANT ALL ON public.items TO service_role;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read items" ON public.items FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org insert items" ON public.items FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org update items" ON public.items FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "admins delete items" ON public.items FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER items_touch BEFORE UPDATE ON public.items FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.items_set_entry_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := COALESCE(NEW.created_by, auth.uid());
    NEW.updated_by := COALESCE(NEW.updated_by, auth.uid());
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_items_set_entry_user
BEFORE INSERT OR UPDATE ON public.items
FOR EACH ROW EXECUTE FUNCTION public.items_set_entry_user();

CREATE SEQUENCE public.txn_seq START 1;

CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  txn_number TEXT UNIQUE NOT NULL,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  person_name TEXT NOT NULL,
  department TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  purpose TEXT,
  description TEXT,
  indent_number TEXT,
  issued_by UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX transactions_org_idx ON public.transactions (org);
CREATE INDEX transactions_created_idx ON public.transactions (created_at DESC);
CREATE INDEX transactions_item_idx ON public.transactions (item_id);
CREATE INDEX transactions_indent_idx ON public.transactions (indent_number);
GRANT SELECT, INSERT ON public.transactions TO authenticated;
GRANT ALL ON public.transactions TO service_role;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read tx" ON public.transactions FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org insert tx" ON public.transactions FOR INSERT TO authenticated
  WITH CHECK (issued_by = auth.uid() AND (public.has_role(auth.uid(),'admin') OR org = public.my_org()));
CREATE POLICY "admins delete tx" ON public.transactions FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.before_transaction_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE current_stock INTEGER; item_org public.org_dept; seq_val BIGINT;
BEGIN
  IF NEW.txn_number IS NULL OR NEW.txn_number = '' THEN
    seq_val := nextval('public.txn_seq');
    NEW.txn_number := 'TXN-' || to_char(now(),'YYYY') || '-' || lpad(seq_val::text, 4, '0');
  END IF;
  SELECT quantity, org INTO current_stock, item_org FROM public.items WHERE id = NEW.item_id FOR UPDATE;
  IF current_stock IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF item_org <> NEW.org THEN RAISE EXCEPTION 'Item belongs to a different department'; END IF;
  IF current_stock < NEW.quantity THEN RAISE EXCEPTION 'Insufficient stock: only % available', current_stock; END IF;
  UPDATE public.items SET quantity = quantity - NEW.quantity, updated_at = now() WHERE id = NEW.item_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_before_transaction_insert BEFORE INSERT ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.before_transaction_insert();

CREATE TABLE public.purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT,
  supplier TEXT,
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  purchase_price NUMERIC(12,2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  bill_number TEXT,
  bill_url TEXT,
  bill_name TEXT,
  remarks TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX purchases_org_idx ON public.purchases (org);
CREATE INDEX purchases_created_idx ON public.purchases (created_at DESC);
CREATE INDEX purchases_item_idx ON public.purchases (item_id);
GRANT SELECT, INSERT ON public.purchases TO authenticated;
GRANT ALL ON public.purchases TO service_role;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read purchases" ON public.purchases FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org insert purchases" ON public.purchases FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND (public.has_role(auth.uid(),'admin') OR org = public.my_org()));
CREATE POLICY "admins delete purchases" ON public.purchases FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.before_purchase_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE item_org public.org_dept;
BEGIN
  NEW.created_by := COALESCE(NEW.created_by, auth.uid());
  SELECT org INTO item_org FROM public.items WHERE id = NEW.item_id;
  IF item_org IS NULL THEN RAISE EXCEPTION 'Item not found'; END IF;
  IF item_org <> NEW.org THEN RAISE EXCEPTION 'Item belongs to a different department'; END IF;
  UPDATE public.items
     SET quantity = quantity + NEW.quantity,
         supplier = COALESCE(NEW.supplier, supplier),
         unit = COALESCE(NEW.unit, unit),
         updated_at = now()
   WHERE id = NEW.item_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_before_purchase_insert BEFORE INSERT ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.before_purchase_insert();

CREATE TABLE public.material_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  person_name TEXT NOT NULL,
  department TEXT,
  item_id UUID REFERENCES public.items(id) ON DELETE SET NULL,
  item_name_freeform TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  purpose TEXT,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','fulfilled','rejected')),
  fulfilled_txn_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX mr_org_idx ON public.material_requests (org);
CREATE INDEX mr_created_idx ON public.material_requests (created_at DESC);
CREATE INDEX mr_status_idx ON public.material_requests (status);
GRANT SELECT, INSERT, UPDATE ON public.material_requests TO authenticated;
GRANT INSERT ON public.material_requests TO anon;
GRANT ALL ON public.material_requests TO service_role;
ALTER TABLE public.material_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone can submit request" ON public.material_requests FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending');
CREATE POLICY "org read requests" ON public.material_requests FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org update requests" ON public.material_requests FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org())
  WITH CHECK (public.has_role(auth.uid(),'admin') OR org = public.my_org());

CREATE TABLE public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email TEXT,
  action TEXT NOT NULL,
  target TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_org_idx ON public.audit_log (org);
CREATE INDEX audit_created_idx ON public.audit_log (created_at DESC);
GRANT SELECT, INSERT ON public.audit_log TO authenticated;
GRANT ALL ON public.audit_log TO service_role;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read audit" ON public.audit_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR (org IS NOT NULL AND org = public.my_org()));
CREATE POLICY "auth insert audit" ON public.audit_log FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE TABLE public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT ALL ON public.categories TO service_role;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read cats" ON public.categories FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org insert cats" ON public.categories FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org update cats" ON public.categories FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org delete cats" ON public.categories FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());

CREATE OR REPLACE FUNCTION public.dashboard_stats(_org public.org_dept)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'total_items', (SELECT count(*) FROM public.items WHERE org = _org),
    'total_units', (SELECT COALESCE(sum(quantity),0) FROM public.items WHERE org = _org),
    'total_categories', (SELECT count(*) FROM public.categories WHERE org = _org),
    'today_units', (SELECT COALESCE(sum(quantity),0) FROM public.transactions WHERE org = _org AND created_at >= date_trunc('day', now())),
    'low_stock', (SELECT count(*) FROM public.items WHERE org = _org AND quantity <= min_quantity),
    'pending_requests', (SELECT count(*) FROM public.material_requests WHERE org = _org AND status = 'pending'),
    'recent_added', (SELECT count(*) FROM public.items WHERE org = _org AND created_at >= now() - interval '7 days')
  )
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.before_transaction_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.before_purchase_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.items_set_entry_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.my_org() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.dashboard_stats(public.org_dept) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_org() TO authenticated;
GRANT EXECUTE ON FUNCTION public.dashboard_stats(public.org_dept) TO authenticated;

CREATE TABLE public.units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org public.org_dept NOT NULL,
  name TEXT NOT NULL,
  allow_decimal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX units_org_name_idx ON public.units (org, lower(name));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.units TO authenticated;
GRANT ALL ON public.units TO service_role;
ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read units" ON public.units FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org insert units" ON public.units FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR org = my_org());

INSERT INTO public.units (org, name, allow_decimal)
SELECT o.org, u.name, u.allow_decimal
FROM (SELECT unnest(enum_range(NULL::public.org_dept)) AS org) o
CROSS JOIN (VALUES
  ('Piece', false),('Box', false),('Packet', false),('Bottle', false),
  ('Liter', true),('ml', true),('Kg', true),('Gram', true),
  ('Meter', true),('Roll', false),('Bundle', false),('Pair', false),('Set', false)
) AS u(name, allow_decimal)
ON CONFLICT DO NOTHING;

CREATE SEQUENCE public.return_seq;

CREATE TABLE public.returns (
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
CREATE INDEX returns_org_idx ON public.returns (org);
CREATE INDEX returns_txn_idx ON public.returns (txn_id);
CREATE INDEX returns_item_idx ON public.returns (item_id);
CREATE INDEX returns_created_idx ON public.returns (created_at DESC);
GRANT SELECT, INSERT ON public.returns TO authenticated;
GRANT ALL ON public.returns TO service_role;
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "org read returns" ON public.returns FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR org = public.my_org());
CREATE POLICY "org insert returns" ON public.returns FOR INSERT TO authenticated
  WITH CHECK (returned_by = auth.uid() AND (public.has_role(auth.uid(),'admin') OR org = public.my_org()));
CREATE POLICY "admins delete returns" ON public.returns FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.before_return_insert()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE seq_val BIGINT; txn_row public.transactions%ROWTYPE; already_returned INTEGER;
BEGIN
  IF NEW.return_number IS NULL OR NEW.return_number = '' THEN
    seq_val := nextval('public.return_seq');
    NEW.return_number := 'RET-' || to_char(now(),'YYYY') || '-' || lpad(seq_val::text, 4, '0');
  END IF;
  SELECT * INTO txn_row FROM public.transactions WHERE id = NEW.txn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Issued transaction not found'; END IF;
  NEW.item_id := txn_row.item_id;
  NEW.org := txn_row.org;
  SELECT COALESCE(SUM(quantity), 0) INTO already_returned FROM public.returns WHERE txn_id = NEW.txn_id;
  IF NEW.quantity + already_returned > txn_row.quantity THEN
    RAISE EXCEPTION 'Return quantity exceeds issued quantity (issued: %, already returned: %)', txn_row.quantity, already_returned;
  END IF;
  UPDATE public.items SET quantity = quantity + NEW.quantity, updated_at = now() WHERE id = txn_row.item_id;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_before_return_insert BEFORE INSERT ON public.returns
  FOR EACH ROW EXECUTE FUNCTION public.before_return_insert();

CREATE POLICY "bills read auth" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'bills');
CREATE POLICY "bills insert auth" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'bills');
CREATE POLICY "bills update auth" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'bills') WITH CHECK (bucket_id = 'bills');
CREATE POLICY "bills delete auth" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'bills');

CREATE TABLE public.orders (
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
CREATE POLICY "orders select same org" ON public.orders FOR SELECT TO authenticated
  USING (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "orders insert same org" ON public.orders FOR INSERT TO authenticated
  WITH CHECK (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "orders update same org" ON public.orders FOR UPDATE TO authenticated
  USING (org = public.my_org() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "orders delete same org" ON public.orders FOR DELETE TO authenticated
  USING (org = public.my_org() OR public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER trg_orders_touch_updated_at BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.delete_transaction(_txn_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.transactions%ROWTYPE; ret_total integer; net_restore integer;
BEGIN
  SELECT * INTO t FROM public.transactions WHERE id = _txn_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction not found'; END IF;
  IF NOT (t.org = public.my_org() OR public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Not authorized to delete this transaction';
  END IF;
  SELECT COALESCE(SUM(quantity),0) INTO ret_total FROM public.returns WHERE txn_id = _txn_id;
  net_restore := t.quantity - ret_total;
  IF net_restore <> 0 THEN
    UPDATE public.items SET quantity = quantity + net_restore, updated_at = now() WHERE id = t.item_id;
  END IF;
  DELETE FROM public.returns WHERE txn_id = _txn_id;
  DELETE FROM public.transactions WHERE id = _txn_id;
END $$;
GRANT EXECUTE ON FUNCTION public.delete_transaction(uuid) TO authenticated;

COMMENT ON COLUMN public.profiles.module_permissions IS 'Per-org allowed module keys. Empty {} means unrestricted. Managed by admins.';