
CREATE POLICY "bills read auth" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'bills');
CREATE POLICY "bills insert auth" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'bills');
CREATE POLICY "bills update auth" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'bills');
CREATE POLICY "bills delete auth" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'bills');
