BEGIN;
CREATE POLICY tanimtrack_app_reset_read ON public.password_reset_otps FOR SELECT TO tanimtrack_app
 USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id=user_id AND u.mobile_number=current_setting('tanimtrack.reset_mobile',true)));
CREATE POLICY tanimtrack_app_reset_insert ON public.password_reset_otps FOR INSERT TO tanimtrack_app
 WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id=user_id AND u.mobile_number=current_setting('tanimtrack.reset_mobile',true)));
CREATE POLICY tanimtrack_app_reset_update ON public.password_reset_otps FOR UPDATE TO tanimtrack_app
 USING (EXISTS (SELECT 1 FROM public.users u WHERE u.id=user_id AND u.mobile_number=current_setting('tanimtrack.reset_mobile',true)))
 WITH CHECK (EXISTS (SELECT 1 FROM public.users u WHERE u.id=user_id AND u.mobile_number=current_setting('tanimtrack.reset_mobile',true)));
CREATE POLICY tanimtrack_app_reset_password ON public.users FOR UPDATE TO tanimtrack_app
 USING (mobile_number=current_setting('tanimtrack.reset_mobile',true) AND EXISTS (SELECT 1 FROM public.password_reset_otps r WHERE r.user_id=users.id AND r.verified_token_hash=current_setting('tanimtrack.reset_token',true) AND r.verified_until>CURRENT_TIMESTAMP))
 WITH CHECK (mobile_number=current_setting('tanimtrack.reset_mobile',true) AND EXISTS (SELECT 1 FROM public.password_reset_otps r WHERE r.user_id=users.id AND r.verified_token_hash=current_setting('tanimtrack.reset_token',true) AND r.verified_until>CURRENT_TIMESTAMP));
COMMIT;
