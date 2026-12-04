BEGIN;
CREATE POLICY tanimtrack_app_feature_activity_read ON public.farm_activities FOR SELECT TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_activity_insert ON public.farm_activities FOR INSERT TO tanimtrack_app
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_activity_update ON public.farm_activities FOR UPDATE TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true))
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
COMMIT;
