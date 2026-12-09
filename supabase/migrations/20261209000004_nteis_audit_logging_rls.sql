-- NTEIS Audit Trail Actor Scoping, Alert Event RLS Write Policy & Security Hardening
-- Idempotent additive migration paired with Alembic 0004_audit_logging_rls.

ALTER TABLE public.audit_logs
    ADD COLUMN IF NOT EXISTS actor_user_id uuid;

CREATE INDEX IF NOT EXISTS ix_audit_logs_actor_user_id
    ON public.audit_logs (actor_user_id);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
        DROP POLICY IF EXISTS audit_logs_authenticated_read ON public.audit_logs;
        CREATE POLICY audit_logs_authenticated_read
            ON public.audit_logs
            FOR SELECT
            USING (
                (SELECT auth.role()) = 'authenticated'
                AND (
                    actor_user_id = (SELECT auth.uid())
                    OR ((SELECT auth.jwt())->'app_metadata'->>'role') IN ('auditor', 'administrator')
                    OR EXISTS (
                        SELECT 1
                        FROM public.user_profiles up
                        WHERE up.id = (SELECT auth.uid())
                          AND up.role IN ('auditor', 'administrator')
                          AND up.is_active = true
                    )
                )
            );

        DROP POLICY IF EXISTS audit_logs_authenticated_insert ON public.audit_logs;
        CREATE POLICY audit_logs_authenticated_insert
            ON public.audit_logs
            FOR INSERT
            WITH CHECK (
                (SELECT auth.role()) = 'authenticated'
                AND actor_user_id = (SELECT auth.uid())
                AND action IN (
                    'auth.supabase_login',
                    'auth.supabase_signup',
                    'auth.supabase_verify',
                    'auth.password_updated',
                    'auth.token_refreshed',
                    'auth.logout',
                    'emission_record.create',
                    'alert_event.triggered',
                    'report.exported'
                )
            );

        DROP POLICY IF EXISTS alert_events_analyst_insert ON public.alert_events;
        CREATE POLICY alert_events_analyst_insert
            ON public.alert_events
            FOR INSERT
            WITH CHECK (
                (SELECT auth.role()) = 'authenticated'
                AND synthetic = true
                AND (
                    ((SELECT auth.jwt())->'app_metadata'->>'role') IN ('analyst', 'administrator')
                    OR EXISTS (
                        SELECT 1
                        FROM public.user_profiles up
                        WHERE up.id = (SELECT auth.uid())
                          AND up.role IN ('analyst', 'administrator')
                          AND up.is_active = true
                    )
                )
            );
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = 'rls_auto_enable'
    ) THEN
        REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
            REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM anon;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
            REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM authenticated;
        END IF;
    END IF;
END
$$;
