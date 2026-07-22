-- Per-user, per-org module access control.
-- module_permissions shape:
--   { "school": ["dashboard","stock"], "pharmacy": [...], "sanstha": [...] }
-- Interpretation (client + server):
--   - Admins: always see all modules
--   - Users: if the entry for their org exists, only listed modules are allowed;
--            if the entry is missing/null, all modules are allowed (default open).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS module_permissions jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.profiles.module_permissions IS
  'Per-org allowed module keys. Empty {} means unrestricted. Managed by admins.';
