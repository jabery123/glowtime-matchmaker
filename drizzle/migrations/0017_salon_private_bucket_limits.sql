-- The salon-private bucket (0009) had no size or type limit, so a direct Storage API call
-- could skip the form's checks (registration-rules.ts: 5 MB; JPEG, PNG, WebP, PDF).
-- Found on the real Supabase staging project (2026-12-19). Storage now enforces the same rule.
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
       SET file_size_limit = 5242880,
           allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
     WHERE id = 'salon-private';
  END IF;
END $$;
