-- Ensure the "bills" storage bucket exists (used by Stock/Purchases for bill uploads).
-- Applied manually in the connected Supabase project.
INSERT INTO storage.buckets (id, name, public)
VALUES ('bills', 'bills', true)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;
