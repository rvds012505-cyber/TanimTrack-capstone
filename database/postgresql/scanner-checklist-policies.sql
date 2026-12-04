BEGIN;
CREATE POLICY tanimtrack_app_feature_checklist_read ON public.plant_care_checklist_items FOR SELECT TO tanimtrack_app
 USING (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_checklist_insert ON public.plant_care_checklist_items FOR INSERT TO tanimtrack_app
 WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_checklist_update ON public.plant_care_checklist_items FOR UPDATE TO tanimtrack_app
 USING (user_id::text = current_setting('tanimtrack.feature_user_id', true))
 WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
COMMIT;
