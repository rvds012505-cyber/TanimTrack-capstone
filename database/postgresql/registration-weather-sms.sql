BEGIN;
-- Store each registrant's disclosed choice with the verified OTP. Existing accounts keep their preferences.
ALTER TABLE public.registration_otps ADD COLUMN IF NOT EXISTS daily_weather_sms smallint NOT NULL DEFAULT 0 CHECK (daily_weather_sms IN (0,1));
COMMIT;
