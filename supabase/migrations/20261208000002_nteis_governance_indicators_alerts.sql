-- NTEIS Governance, Factor Versioning, Spatial Coordinates, Pipeline Lineage & Alert Schema
-- Idempotent additive migration paired with Alembic 0002_governance_alerts.

ALTER TABLE public.emission_factors
    ADD COLUMN IF NOT EXISTS emission_factor_version varchar(20) DEFAULT 'v1.0-2026';

ALTER TABLE public.emission_records
    ADD COLUMN IF NOT EXISTS emission_factor_version varchar(20) DEFAULT 'v1.0-2026',
    ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.spatial_corridor_anchors
    ADD COLUMN IF NOT EXISTS latitude double precision,
    ADD COLUMN IF NOT EXISTS longitude double precision,
    ADD COLUMN IF NOT EXISTS intensity_kt double precision;

ALTER TABLE public.spatial_corridor_anchors
    ALTER COLUMN location DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.pipeline_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pipeline_name varchar(100) NOT NULL,
    transport_mode varchar(50),
    status varchar(20) NOT NULL,
    records_read integer NOT NULL DEFAULT 0,
    records_valid integer NOT NULL DEFAULT 0,
    records_loaded integer NOT NULL DEFAULT 0,
    records_rejected integer NOT NULL DEFAULT 0,
    schema_version varchar(20) NOT NULL,
    methodology_version varchar(20) NOT NULL,
    emission_factor_version varchar(20) NOT NULL,
    source_dataset varchar(100) NOT NULL,
    reporting_period varchar(20) NOT NULL,
    started_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    error_message text,
    metadata jsonb
);

CREATE INDEX IF NOT EXISTS ix_pipeline_runs_pipeline_name
    ON public.pipeline_runs (pipeline_name);
CREATE INDEX IF NOT EXISTS ix_pipeline_runs_mode_status
    ON public.pipeline_runs (transport_mode, status);

CREATE TABLE IF NOT EXISTS public.alert_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_code varchar(64) NOT NULL UNIQUE,
    indicator_id varchar(64) NOT NULL,
    transport_mode varchar(50) NOT NULL,
    pollutant varchar(20) NOT NULL,
    threshold_value double precision NOT NULL,
    unit varchar(32) NOT NULL,
    averaging_period varchar(32) NOT NULL,
    governing_reference text NOT NULL,
    geographic_scope varchar(120) NOT NULL,
    rule_version varchar(20) NOT NULL,
    severity varchar(20) NOT NULL,
    explanation text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_alert_rules_indicator
    ON public.alert_rules (indicator_id);
CREATE INDEX IF NOT EXISTS ix_alert_rules_mode
    ON public.alert_rules (transport_mode);

CREATE TABLE IF NOT EXISTS public.alert_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_id uuid REFERENCES public.alert_rules (id),
    rule_code varchar(64) NOT NULL,
    transport_mode varchar(50) NOT NULL,
    pollutant varchar(20) NOT NULL,
    observed_value double precision NOT NULL,
    threshold_value double precision NOT NULL,
    unit varchar(32) NOT NULL,
    severity varchar(20) NOT NULL,
    provenance_class varchar(20) NOT NULL DEFAULT 'ESTIMATED',
    synthetic boolean NOT NULL DEFAULT true,
    message text NOT NULL,
    triggered_by varchar(100),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_alert_events_rule_id
    ON public.alert_events (rule_id);
CREATE INDEX IF NOT EXISTS ix_alert_events_rule_code
    ON public.alert_events (rule_code);
CREATE INDEX IF NOT EXISTS ix_alert_events_mode
    ON public.alert_events (transport_mode);

ALTER TABLE public.pipeline_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pipeline_runs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_rules FORCE ROW LEVEL SECURITY;

ALTER TABLE public.alert_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_events FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
        DROP POLICY IF EXISTS pipeline_runs_service_only ON public.pipeline_runs;
        CREATE POLICY pipeline_runs_service_only
            ON public.pipeline_runs
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS alert_rules_auth_read ON public.alert_rules;
        CREATE POLICY alert_rules_auth_read
            ON public.alert_rules
            FOR SELECT
            USING ((SELECT auth.role()) IN ('authenticated', 'service_role'));

        DROP POLICY IF EXISTS alert_rules_service_write ON public.alert_rules;
        CREATE POLICY alert_rules_service_write
            ON public.alert_rules
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS alert_events_auth_read ON public.alert_events;
        CREATE POLICY alert_events_auth_read
            ON public.alert_events
            FOR SELECT
            USING ((SELECT auth.role()) IN ('authenticated', 'service_role'));

        DROP POLICY IF EXISTS alert_events_service_write ON public.alert_events;
        CREATE POLICY alert_events_service_write
            ON public.alert_events
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');
    END IF;
END
$$;
