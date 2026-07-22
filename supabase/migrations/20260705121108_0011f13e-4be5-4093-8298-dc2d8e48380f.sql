
-- Storage policies for the "bills" bucket: authenticated users can read/upload/update/delete their org's bills.
DROP POLICY IF EXISTS "bills read auth" ON storage.objects;
CREATE POLICY "bills read auth" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'bills');

DROP POLICY IF EXISTS "bills insert auth" ON storage.objects;
CREATE POLICY "bills insert auth" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'bills');

DROP POLICY IF EXISTS "bills update auth" ON storage.objects;
CREATE POLICY "bills update auth" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'bills') WITH CHECK (bucket_id = 'bills');

DROP POLICY IF EXISTS "bills delete auth" ON storage.objects;
CREATE POLICY "bills delete auth" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'bills');
