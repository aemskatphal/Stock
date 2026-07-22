
-- Allow org members (not only admins) to create units, and seed default units per org.
DROP POLICY IF EXISTS "org insert units" ON public.units;
CREATE POLICY "org insert units" ON public.units
  FOR INSERT TO authenticated
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR org = my_org());

-- Seed default units for every org (idempotent via unique index on (org, lower(name))).
INSERT INTO public.units (org, name, allow_decimal)
SELECT o.org, u.name, u.allow_decimal
FROM (
  SELECT unnest(enum_range(NULL::public.org_dept)) AS org
) o
CROSS JOIN (
  VALUES
    ('Piece', false),('Box', false),('Packet', false),('Bottle', false),
    ('Liter', true),('ml', true),('Kg', true),('Gram', true),
    ('Meter', true),('Roll', false),('Bundle', false),('Pair', false),('Set', false)
) AS u(name, allow_decimal)
ON CONFLICT DO NOTHING;
