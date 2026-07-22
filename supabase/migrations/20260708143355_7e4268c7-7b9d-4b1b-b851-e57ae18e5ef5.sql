
-- ============================================================
-- 1. profiles.assigned_orgs — multi-org assignment
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS assigned_orgs public.org_dept[] NULL;

-- Backfill from existing single assignment
UPDATE public.profiles
   SET assigned_orgs = ARRAY[assigned_org]
 WHERE assigned_org IS NOT NULL
   AND (assigned_orgs IS NULL OR array_length(assigned_orgs,1) IS NULL);

-- ============================================================
-- 2. can_access_org helper
-- ============================================================
CREATE OR REPLACE FUNCTION public.can_access_org(_org public.org_dept)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
       WHERE p.id = auth.uid()
         AND ( p.assigned_org = _org
               OR (_org = ANY(COALESCE(p.assigned_orgs, ARRAY[]::public.org_dept[]))) )
    )
$$;

-- ============================================================
-- 3. Rewrite org-scoped policies to use can_access_org
-- ============================================================
-- items
DROP POLICY IF EXISTS "org read items"   ON public.items;
DROP POLICY IF EXISTS "org insert items" ON public.items;
DROP POLICY IF EXISTS "org update items" ON public.items;
CREATE POLICY "org read items"   ON public.items FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org insert items" ON public.items FOR INSERT TO authenticated WITH CHECK (public.can_access_org(org));
CREATE POLICY "org update items" ON public.items FOR UPDATE TO authenticated USING (public.can_access_org(org)) WITH CHECK (public.can_access_org(org));

-- transactions
DROP POLICY IF EXISTS "org read tx"   ON public.transactions;
DROP POLICY IF EXISTS "org insert tx" ON public.transactions;
CREATE POLICY "org read tx"   ON public.transactions FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org insert tx" ON public.transactions FOR INSERT TO authenticated WITH CHECK (issued_by = auth.uid() AND public.can_access_org(org));

-- purchases
DROP POLICY IF EXISTS "org read purchases"   ON public.purchases;
DROP POLICY IF EXISTS "org insert purchases" ON public.purchases;
CREATE POLICY "org read purchases"   ON public.purchases FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org insert purchases" ON public.purchases FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND public.can_access_org(org));

-- categories
DROP POLICY IF EXISTS "org read cats"   ON public.categories;
DROP POLICY IF EXISTS "org insert cats" ON public.categories;
DROP POLICY IF EXISTS "org update cats" ON public.categories;
DROP POLICY IF EXISTS "org delete cats" ON public.categories;
CREATE POLICY "org read cats"   ON public.categories FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org insert cats" ON public.categories FOR INSERT TO authenticated WITH CHECK (public.can_access_org(org));
CREATE POLICY "org update cats" ON public.categories FOR UPDATE TO authenticated USING (public.can_access_org(org)) WITH CHECK (public.can_access_org(org));
CREATE POLICY "org delete cats" ON public.categories FOR DELETE TO authenticated USING (public.can_access_org(org));

-- units
DROP POLICY IF EXISTS "org read units"   ON public.units;
DROP POLICY IF EXISTS "org insert units" ON public.units;
CREATE POLICY "org read units"   ON public.units FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org insert units" ON public.units FOR INSERT TO authenticated WITH CHECK (public.can_access_org(org));

-- material_requests
DROP POLICY IF EXISTS "org read requests"   ON public.material_requests;
DROP POLICY IF EXISTS "org update requests" ON public.material_requests;
CREATE POLICY "org read requests"   ON public.material_requests FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org update requests" ON public.material_requests FOR UPDATE TO authenticated USING (public.can_access_org(org)) WITH CHECK (public.can_access_org(org));

-- returns
DROP POLICY IF EXISTS "org read returns"   ON public.returns;
DROP POLICY IF EXISTS "org insert returns" ON public.returns;
CREATE POLICY "org read returns"   ON public.returns FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "org insert returns" ON public.returns FOR INSERT TO authenticated WITH CHECK (public.can_access_org(org));

-- orders
DROP POLICY IF EXISTS "orders select same org" ON public.orders;
DROP POLICY IF EXISTS "orders insert same org" ON public.orders;
DROP POLICY IF EXISTS "orders update same org" ON public.orders;
DROP POLICY IF EXISTS "orders delete same org" ON public.orders;
CREATE POLICY "orders select same org" ON public.orders FOR SELECT TO authenticated USING (public.can_access_org(org));
CREATE POLICY "orders insert same org" ON public.orders FOR INSERT TO authenticated WITH CHECK (public.can_access_org(org));
CREATE POLICY "orders update same org" ON public.orders FOR UPDATE TO authenticated USING (public.can_access_org(org)) WITH CHECK (public.can_access_org(org));
CREATE POLICY "orders delete same org" ON public.orders FOR DELETE TO authenticated USING (public.can_access_org(org) AND public.has_role(auth.uid(),'admin'));

-- audit_log SELECT (admin OR user with access to that org)
DROP POLICY IF EXISTS "admins read audit" ON public.audit_log;
CREATE POLICY "admins read audit" ON public.audit_log FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR (org IS NOT NULL AND public.can_access_org(org)));

-- ============================================================
-- 4. DSR number on purchases
-- ============================================================
CREATE SEQUENCE IF NOT EXISTS public.dsr_seq START 1;

ALTER TABLE public.purchases
  ADD COLUMN IF NOT EXISTS dsr_number text;

CREATE OR REPLACE FUNCTION public.before_purchase_dsr()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE seq_val bigint;
BEGIN
  IF NEW.dsr_number IS NULL OR NEW.dsr_number = '' THEN
    seq_val := nextval('public.dsr_seq');
    NEW.dsr_number := 'DSR-' || to_char(now(),'YYYY') || '-' || lpad(seq_val::text, 4, '0');
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_before_purchase_dsr ON public.purchases;
CREATE TRIGGER trg_before_purchase_dsr
  BEFORE INSERT ON public.purchases
  FOR EACH ROW EXECUTE FUNCTION public.before_purchase_dsr();

-- Backfill DSR numbers for existing rows without one, in chronological order.
WITH ordered AS (
  SELECT id, row_number() OVER (ORDER BY created_at) AS rn,
         to_char(created_at,'YYYY') AS yr
    FROM public.purchases
   WHERE dsr_number IS NULL OR dsr_number = ''
)
UPDATE public.purchases p
   SET dsr_number = 'DSR-' || o.yr || '-' || lpad(o.rn::text, 4, '0')
  FROM ordered o
 WHERE p.id = o.id;

-- Bump the sequence past the highest current DSR number so future inserts don't collide.
SELECT setval('public.dsr_seq',
  GREATEST(1, COALESCE((SELECT max(NULLIF(regexp_replace(dsr_number,'^DSR-\d{4}-',''),'')::bigint)
                          FROM public.purchases), 0) + 1),
  false);

CREATE INDEX IF NOT EXISTS purchases_dsr_number_idx ON public.purchases(dsr_number);
