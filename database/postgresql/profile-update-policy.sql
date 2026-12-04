-- Run as the database owner. The API sets this value after authenticating the session.
CREATE POLICY tanimtrack_app_own_profile_update ON public.users
  FOR UPDATE TO tanimtrack_app
  USING (id::text = current_setting('tanimtrack.profile_user_id', true))
  WITH CHECK (id::text = current_setting('tanimtrack.profile_user_id', true));
