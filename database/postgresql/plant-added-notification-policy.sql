-- Apply as the Supabase project owner/postgres role.
-- This gives the authenticated app role permission to create an alert only for
-- the same account scoped by the transaction's tanimtrack.feature_user_id.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'notifications'
      AND policyname = 'tanimtrack_app_notification_insert'
  ) THEN
    CREATE POLICY tanimtrack_app_notification_insert ON public.notifications
      FOR INSERT TO tanimtrack_app
      WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
  END IF;
END
$$;
