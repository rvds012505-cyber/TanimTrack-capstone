BEGIN;
-- Feature routes set the authenticated user ID for the duration of their transaction.
CREATE POLICY tanimtrack_app_notification_read ON public.notifications FOR SELECT TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_notification_update ON public.notifications FOR UPDATE TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true))
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_notification_insert ON public.notifications FOR INSERT TO tanimtrack_app
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_plants_read ON public.plants FOR SELECT TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_scans_read ON public.plant_analysis_history FOR SELECT TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_scans_insert ON public.plant_analysis_history FOR INSERT TO tanimtrack_app
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_feature_scans_update ON public.plant_analysis_history FOR UPDATE TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true))
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_chat_conversations ON public.ai_conversations TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true))
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_chat_message_read ON public.ai_chat_messages FOR SELECT TO tanimtrack_app
  USING (user_id::text = current_setting('tanimtrack.feature_user_id', true));
CREATE POLICY tanimtrack_app_chat_message_insert ON public.ai_chat_messages FOR INSERT TO tanimtrack_app
  WITH CHECK (user_id::text = current_setting('tanimtrack.feature_user_id', true));

-- Forecasts are shared public-provider data. Only the backend role can refresh them.
CREATE POLICY tanimtrack_app_weather_current_read ON public.weather_current FOR SELECT TO tanimtrack_app USING (true);
CREATE POLICY tanimtrack_app_weather_current_insert ON public.weather_current FOR INSERT TO tanimtrack_app WITH CHECK (true);
CREATE POLICY tanimtrack_app_weather_current_update ON public.weather_current FOR UPDATE TO tanimtrack_app USING (true) WITH CHECK (true);
CREATE POLICY tanimtrack_app_weather_forecast_read ON public.weather_forecasts FOR SELECT TO tanimtrack_app USING (true);
CREATE POLICY tanimtrack_app_weather_forecast_insert ON public.weather_forecasts FOR INSERT TO tanimtrack_app WITH CHECK (true);
CREATE POLICY tanimtrack_app_weather_forecast_update ON public.weather_forecasts FOR UPDATE TO tanimtrack_app USING (true) WITH CHECK (true);
CREATE POLICY tanimtrack_app_weather_history_insert ON public.weather_history FOR INSERT TO tanimtrack_app WITH CHECK (true);
CREATE POLICY tanimtrack_app_weather_history_read ON public.weather_history FOR SELECT TO tanimtrack_app USING (true);
CREATE POLICY tanimtrack_app_climate_alert_read ON public.climate_alerts FOR SELECT TO tanimtrack_app USING (true);

-- The authenticated reminder worker scopes these capabilities to its database connection.
CREATE POLICY tanimtrack_app_worker_plants ON public.plants FOR SELECT TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_watering ON public.watering_tasks FOR SELECT TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_fertilizer ON public.fertilizer_tasks FOR SELECT TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_checklist_read ON public.plant_care_checklist_items FOR SELECT TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_checklist_update ON public.plant_care_checklist_items FOR UPDATE TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on')
  WITH CHECK (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_notification_read ON public.notifications FOR SELECT TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_notification_insert ON public.notifications FOR INSERT TO tanimtrack_app
  WITH CHECK (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_sms_read ON public.weather_sms_dispatches FOR SELECT TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_sms_insert ON public.weather_sms_dispatches FOR INSERT TO tanimtrack_app
  WITH CHECK (current_setting('tanimtrack.reminder_worker', true) = 'on');
CREATE POLICY tanimtrack_app_worker_sms_update ON public.weather_sms_dispatches FOR UPDATE TO tanimtrack_app
  USING (current_setting('tanimtrack.reminder_worker', true) = 'on')
  WITH CHECK (current_setting('tanimtrack.reminder_worker', true) = 'on');
COMMIT;
