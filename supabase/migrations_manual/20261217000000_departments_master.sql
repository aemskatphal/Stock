-- Departments master, scoped by organisation.
-- Values are stored as names so existing transactions.department and
-- material_requests.department text columns keep working unchanged.

CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  org public.org_dept NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

-- Public request form needs to read the department list without signing in.
DROP POLICY IF EXISTS "departments public read" ON public.departments;
CREATE POLICY "departments public read"
  ON public.departments FOR SELECT
  TO anon
  USING (true);

DROP POLICY IF EXISTS "departments read same org" ON public.departments;
CREATE POLICY "departments read same org"
  ON public.departments FOR SELECT
  TO authenticated
  USING (public.can_access_org(org));

DROP POLICY IF EXISTS "departments insert same org" ON public.departments;
CREATE POLICY "departments insert same org"
  ON public.departments FOR INSERT
  TO authenticated
  WITH CHECK (public.can_access_org(org));

DROP POLICY IF EXISTS "departments delete same org" ON public.departments;
CREATE POLICY "departments delete same org"
  ON public.departments FOR DELETE
  TO authenticated
  USING (public.can_access_org(org));

CREATE UNIQUE INDEX IF NOT EXISTS departments_name_org_idx
  ON public.departments (lower(name), org);

-- Seed from existing free-text values so the picker is populated immediately.
INSERT INTO public.departments (name, org)
SELECT DISTINCT btrim(department) AS name, org
FROM public.transactions
WHERE department IS NOT NULL AND btrim(department) <> ''
ON CONFLICT (lower(name), org) DO NOTHING;

INSERT INTO public.departments (name, org)
SELECT DISTINCT btrim(department) AS name, org
FROM public.material_requests
WHERE department IS NOT NULL AND btrim(department) <> ''
ON CONFLICT (lower(name), org) DO NOTHING;
