CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  org org_dept NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Suppliers per org" ON suppliers
  FOR ALL USING (org = (current_setting('request.jwt.claims', true)::json->>'org')::org_dept OR (current_setting('request.jwt.claims', true)::json->>'role') = 'service_role');

CREATE UNIQUE INDEX IF NOT EXISTS suppliers_name_org_idx ON suppliers (lower(name), org);
