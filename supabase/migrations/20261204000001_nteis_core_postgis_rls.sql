-- NTEIS Supabase PostgreSQL + PostGIS + Strict Row Level Security Migration
-- Target: Supabase managed PostgreSQL 15+ (and compatible with vanilla PostGIS 15 CI)
-- Governance: Primary source of truth for emission factors, emission records, geospatial nodes, and audit logs.
-- Boundary: Synthetic prototype telemetry only; strict deny-by-default RLS prevents anonymous leaks/writes.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

CREATE TABLE IF NOT EXISTS public.emission_factors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    transport_mode varchar(50) NOT NULL,
    vehicle_category varchar(50),
    fuel_category varchar(50) NOT NULL,
    pollutant varchar(20) NOT NULL,
    value double precision NOT NULL CHECK (value >= 0),
    unit varchar(20) NOT NULL,
    methodology_version varchar(20) NOT NULL,
    source text NOT NULL,
    effective_from timestamptz NOT NULL,
    effective_to timestamptz,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_emission_factors_transport_mode
    ON public.emission_factors (transport_mode);
CREATE INDEX IF NOT EXISTS ix_emission_factors_vehicle_category
    ON public.emission_factors (vehicle_category);
CREATE INDEX IF NOT EXISTS ix_emission_factors_fuel_category
    ON public.emission_factors (fuel_category);
CREATE INDEX IF NOT EXISTS ix_emission_factors_pollutant
    ON public.emission_factors (pollutant);

CREATE TABLE IF NOT EXISTS public.emission_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id uuid,
    transport_mode varchar(50) NOT NULL,
    vehicle_category varchar(50),
    fuel_category varchar(50),
    distance_km double precision CHECK (distance_km IS NULL OR distance_km >= 0),
    fuel_consumed_l double precision CHECK (fuel_consumed_l IS NULL OR fuel_consumed_l >= 0),
    pollutant varchar(20) NOT NULL,
    emission_value double precision NOT NULL CHECK (emission_value >= 0),
    emission_unit varchar(20) NOT NULL,
    provenance_class varchar(20) NOT NULL,
    methodology_version varchar(20) NOT NULL,
    emission_factor_id uuid REFERENCES public.emission_factors (id),
    reporting_period varchar(20) NOT NULL,
    calculation_timestamp timestamptz NOT NULL DEFAULT now(),
    source_dataset varchar(100) NOT NULL,
    source_record_id varchar(100),
    quality_validation_status varchar(20) NOT NULL DEFAULT 'pending',
    metadata jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.emission_factors
    ALTER COLUMN created_at SET DEFAULT now();

ALTER TABLE public.emission_records
    ADD COLUMN IF NOT EXISTS owner_user_id uuid,
    ALTER COLUMN calculation_timestamp SET DEFAULT now(),
    ALTER COLUMN quality_validation_status SET DEFAULT 'pending',
    ALTER COLUMN created_at SET DEFAULT now();

CREATE INDEX IF NOT EXISTS ix_emission_records_transport_mode
    ON public.emission_records (transport_mode);
CREATE INDEX IF NOT EXISTS ix_emission_records_vehicle_category
    ON public.emission_records (vehicle_category);
CREATE INDEX IF NOT EXISTS ix_emission_records_fuel_category
    ON public.emission_records (fuel_category);
CREATE INDEX IF NOT EXISTS ix_emission_records_pollutant
    ON public.emission_records (pollutant);
CREATE INDEX IF NOT EXISTS ix_emission_records_mode_period
    ON public.emission_records (transport_mode, reporting_period);
CREATE INDEX IF NOT EXISTS ix_emission_records_provenance
    ON public.emission_records (provenance_class);
CREATE INDEX IF NOT EXISTS ix_emission_records_owner_user_id
    ON public.emission_records (owner_user_id);

CREATE TABLE IF NOT EXISTS public.spatial_corridor_anchors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    anchor_code varchar(64) NOT NULL UNIQUE,
    state_name varchar(120) NOT NULL,
    region varchar(64) NOT NULL,
    transport_mode varchar(50) NOT NULL,
    location geography(Point, 4326) NOT NULL,
    provenance_class varchar(20) NOT NULL DEFAULT 'ESTIMATED',
    synthetic boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_spatial_corridor_anchors_geom
    ON public.spatial_corridor_anchors USING GIST (location);
CREATE INDEX IF NOT EXISTS ix_spatial_corridor_anchors_state
    ON public.spatial_corridor_anchors (state_name, transport_mode);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id varchar(100),
    action varchar(100) NOT NULL,
    resource_type varchar(50) NOT NULL,
    resource_id varchar(100),
    details jsonb,
    ip_address varchar(45),
    user_agent text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_audit_logs_created_at
    ON public.audit_logs (created_at DESC);

-- Enable strict Row Level Security (deny-by-default) on every public schema table
ALTER TABLE public.emission_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emission_factors FORCE ROW LEVEL SECURITY;

ALTER TABLE public.emission_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emission_records FORCE ROW LEVEL SECURITY;

ALTER TABLE public.spatial_corridor_anchors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spatial_corridor_anchors FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- Conditional Supabase Auth & Storage policies (safely skipped on vanilla PostGIS CI without Supabase schemas)
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
        DROP POLICY IF EXISTS emission_factors_auth_read ON public.emission_factors;
        CREATE POLICY emission_factors_auth_read
            ON public.emission_factors
            FOR SELECT
            USING ((SELECT auth.role()) IN ('authenticated', 'service_role'));

        DROP POLICY IF EXISTS emission_factors_service_write ON public.emission_factors;
        CREATE POLICY emission_factors_service_write
            ON public.emission_factors
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS emission_records_owner_select ON public.emission_records;
        CREATE POLICY emission_records_owner_select
            ON public.emission_records
            FOR SELECT
            USING (
                (SELECT auth.role()) = 'service_role'
                OR (
                    (SELECT auth.role()) = 'authenticated'
                    AND owner_user_id IS NOT NULL
                    AND owner_user_id = (SELECT auth.uid())
                )
            );

        DROP POLICY IF EXISTS emission_records_owner_insert ON public.emission_records;
        CREATE POLICY emission_records_owner_insert
            ON public.emission_records
            FOR INSERT
            WITH CHECK (
                (SELECT auth.role()) = 'service_role'
                OR (
                    (SELECT auth.role()) = 'authenticated'
                    AND owner_user_id = (SELECT auth.uid())
                    AND source_dataset = 'synthetic'
                )
            );

        DROP POLICY IF EXISTS emission_records_service_modify ON public.emission_records;
        CREATE POLICY emission_records_service_modify
            ON public.emission_records
            FOR UPDATE
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS spatial_anchors_auth_read ON public.spatial_corridor_anchors;
        CREATE POLICY spatial_anchors_auth_read
            ON public.spatial_corridor_anchors
            FOR SELECT
            USING ((SELECT auth.role()) IN ('authenticated', 'service_role'));

        DROP POLICY IF EXISTS spatial_anchors_service_write ON public.spatial_corridor_anchors;
        CREATE POLICY spatial_anchors_service_write
            ON public.spatial_corridor_anchors
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS audit_logs_service_only ON public.audit_logs;
        CREATE POLICY audit_logs_service_only
            ON public.audit_logs
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');
    END IF;

    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'storage') THEN
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
            'nteis-stata-uploads',
            'nteis-stata-uploads',
            false,
            10485760,
            ARRAY['application/octet-stream']
        )
        ON CONFLICT (id) DO NOTHING;

        DROP POLICY IF EXISTS nteis_stata_bucket_owner_read ON storage.objects;
        CREATE POLICY nteis_stata_bucket_owner_read
            ON storage.objects
            FOR SELECT
            USING (
                bucket_id = 'nteis-stata-uploads'
                AND (
                    (SELECT auth.role()) = 'service_role'
                    OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
                )
            );

        DROP POLICY IF EXISTS nteis_stata_bucket_owner_write ON storage.objects;
        CREATE POLICY nteis_stata_bucket_owner_write
            ON storage.objects
            FOR INSERT
            WITH CHECK (
                bucket_id = 'nteis-stata-uploads'
                AND (
                    (SELECT auth.role()) = 'service_role'
                    OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
                )
            );
    END IF;
END
$$;
