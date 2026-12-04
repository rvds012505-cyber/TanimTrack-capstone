-- Applied to production after approval: allow only authenticated account writes.
BEGIN;
CREATE POLICY tanimtrack_app_feature_plants_insert ON public.plants FOR INSERT TO tanimtrack_app
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_plants_update ON public.plants FOR UPDATE TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true))
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
COMMIT;
