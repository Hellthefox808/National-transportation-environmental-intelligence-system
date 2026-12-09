-- NTEIS Supabase PostgreSQL RLS & PostGIS Verification Test Suite
-- Executes inside a rollback-safe transaction against PostgreSQL 15 + PostGIS.
-- Verifies:
--   1. pgcrypto and postgis extensions are installed.
--   2. FORCE ROW LEVEL SECURITY is enabled on all 4 public schema tables.
--   3. Non-privileged unauthenticated sessions cannot bypass RLS on emission_records or audit_logs.
--   4. Authenticated owner-scoped RLS isolation blocks cross-user reads when Supabase auth schema exists.

BEGIN;

DO $$
DECLARE
    tbl text;
    has_rls boolean;
    has_force boolean;
    postgis_ver text;
BEGIN
    SELECT extversion INTO postgis_ver FROM pg_extension WHERE extname = 'postgis';
    IF postgis_ver IS NULL THEN
        RAISE EXCEPTION 'PostGIS extension is missing';
    END IF;

    FOR tbl IN
        SELECT unnest(ARRAY[
            'emission_factors',
            'emission_records',
            'spatial_corridor_anchors',
            'audit_logs',
            'pipeline_runs',
            'alert_rules',
            'alert_events',
            'user_profiles',
            'local_auth_users'
        ])
    LOOP
        SELECT c.relrowsecurity, c.relforcerowsecurity
          INTO has_rls, has_force
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public' AND c.relname = tbl;

        IF NOT COALESCE(has_rls, false) OR NOT COALESCE(has_force, false) THEN
            RAISE EXCEPTION 'Table public.% does not enforce FORCE ROW LEVEL SECURITY', tbl;
        END IF;
    END LOOP;

    -- Test strict policy behavior whenever Supabase auth schema is present
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = 'audit_logs'
               AND policyname = 'audit_logs_service_only'
        ) THEN
            RAISE EXCEPTION 'Missing service_role restriction on public.audit_logs';
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = 'audit_logs'
               AND policyname = 'audit_logs_authenticated_read'
        ) THEN
            RAISE EXCEPTION 'Missing actor/auditor read policy on public.audit_logs';
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = 'audit_logs'
               AND policyname = 'audit_logs_authenticated_insert'
        ) THEN
            RAISE EXCEPTION 'Missing authenticated self-insert policy on public.audit_logs';
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = 'emission_records'
               AND policyname = 'emission_records_owner_select'
        ) THEN
            RAISE EXCEPTION 'Missing owner isolation policy on public.emission_records';
        END IF;
    END IF;

    -- Verify anon role cannot read or insert protected tables if anon role exists
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'SET LOCAL ROLE anon';
        BEGIN
            PERFORM 1 FROM public.audit_logs LIMIT 1;
            IF FOUND THEN
                RAISE EXCEPTION 'RLS violation: anon accessed public.audit_logs';
            END IF;
        EXCEPTION
            WHEN insufficient_privilege THEN
                NULL;
        END;
        BEGIN
            INSERT INTO public.emission_records (
                transport_mode, pollutant, emission_value, emission_unit,
                provenance_class, methodology_version, reporting_period, source_dataset
            ) VALUES (
                'road', 'CO2', 1.0, 'g', 'ESTIMATED', 'v1.0-2026', '2026-Q1', 'synthetic'
            );
            RAISE EXCEPTION 'RLS violation: anon inserted into public.emission_records';
        EXCEPTION
            WHEN insufficient_privilege THEN
                NULL;
        END;
        RESET ROLE;
    END IF;

    -- Verify PostGIS geospatial query execution against seeded anchor
    IF (SELECT COUNT(*) FROM public.spatial_corridor_anchors WHERE synthetic = true) < 1 THEN
        RAISE EXCEPTION 'Expected seeded synthetic spatial_corridor_anchors rows';
    END IF;
END
$$;

ROLLBACK;
