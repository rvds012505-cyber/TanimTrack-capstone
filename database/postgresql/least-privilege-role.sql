-- Run as the Supabase project owner/postgres role.
-- Replace the password placeholder in your SQL editor or secret manager.
-- Never commit the real password.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tanimtrack_app') THEN
    CREATE ROLE tanimtrack_app LOGIN;
  END IF;
END
$$;

ALTER ROLE tanimtrack_app PASSWORD 'REPLACE_WITH_A_RANDOM_SECRET';
REVOKE ALL ON DATABASE postgres FROM tanimtrack_app;
REVOKE ALL ON SCHEMA public FROM tanimtrack_app;
GRANT CONNECT ON DATABASE postgres TO tanimtrack_app;
GRANT USAGE ON SCHEMA public TO tanimtrack_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tanimtrack_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tanimtrack_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tanimtrack_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO tanimtrack_app;
REVOKE CREATE ON SCHEMA public FROM tanimtrack_app;

-- Verify after applying:
-- SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname = 'tanimtrack_app';
-- SELECT has_schema_privilege('tanimtrack_app','public','USAGE');
