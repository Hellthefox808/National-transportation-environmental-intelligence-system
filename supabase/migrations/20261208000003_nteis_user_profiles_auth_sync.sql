-- NTEIS User Profiles & Local Auth Credentials Migration
-- Pairs with Supabase Auth (auth.users -> public.user_profiles) and enforces strict RLS.

CREATE TABLE IF NOT EXISTS public.user_profiles (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email varchar(255) NOT NULL UNIQUE,
    username varchar(100) UNIQUE,
    full_name varchar(150),
    role varchar(32) NOT NULL DEFAULT 'viewer'
        CHECK (role IN ('viewer', 'analyst', 'auditor', 'administrator')),
    auth_provider varchar(32) NOT NULL DEFAULT 'supabase',
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_user_profiles_email
    ON public.user_profiles (email);

CREATE TABLE IF NOT EXISTS public.local_auth_users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username varchar(100) NOT NULL UNIQUE,
    email varchar(255) NOT NULL UNIQUE,
    full_name varchar(150),
    hashed_password text NOT NULL,
    role varchar(32) NOT NULL DEFAULT 'viewer'
        CHECK (role IN ('viewer', 'analyst', 'auditor', 'administrator')),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_local_auth_users_username
    ON public.local_auth_users (username);
CREATE INDEX IF NOT EXISTS ix_local_auth_users_email
    ON public.local_auth_users (email);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.local_auth_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.local_auth_users FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'auth') THEN
        DROP POLICY IF EXISTS user_profiles_self_select ON public.user_profiles;
        CREATE POLICY user_profiles_self_select
            ON public.user_profiles
            FOR SELECT
            USING (
                (SELECT auth.role()) = 'service_role'
                OR (
                    (SELECT auth.role()) = 'authenticated'
                    AND id = (SELECT auth.uid())
                )
            );

        DROP POLICY IF EXISTS user_profiles_service_insert ON public.user_profiles;
        CREATE POLICY user_profiles_service_insert
            ON public.user_profiles
            FOR INSERT
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS user_profiles_service_update ON public.user_profiles;
        CREATE POLICY user_profiles_service_update
            ON public.user_profiles
            FOR UPDATE
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS user_profiles_service_delete ON public.user_profiles;
        CREATE POLICY user_profiles_service_delete
            ON public.user_profiles
            FOR DELETE
            USING ((SELECT auth.role()) = 'service_role');

        DROP POLICY IF EXISTS local_auth_users_service_only ON public.local_auth_users;
        CREATE POLICY local_auth_users_service_only
            ON public.local_auth_users
            FOR ALL
            USING ((SELECT auth.role()) = 'service_role')
            WITH CHECK ((SELECT auth.role()) = 'service_role');
    END IF;
END
$$;

-- Synchronize Supabase Auth signups into public.user_profiles (least-privilege role default)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'auth' AND table_name = 'users'
    ) THEN
        EXECUTE $fn$
            CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
            RETURNS trigger
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = ''
            AS $body$
            DECLARE
                assigned_role text;
                resolved_name text;
            BEGIN
                assigned_role := COALESCE(NEW.raw_app_meta_data->>'role', 'viewer');
                IF assigned_role NOT IN ('viewer', 'analyst', 'auditor', 'administrator') THEN
                    assigned_role := 'viewer';
                END IF;
                resolved_name := COALESCE(
                    NEW.raw_user_meta_data->>'full_name',
                    NEW.raw_user_meta_data->>'name'
                );
                INSERT INTO public.user_profiles (
                    id, email, full_name, role, auth_provider, is_active, created_at, updated_at
                )
                VALUES (
                    NEW.id,
                    COALESCE(NEW.email, NEW.id::text || '@unknown.local'),
                    resolved_name,
                    assigned_role,
                    'supabase',
                    true,
                    now(),
                    now()
                )
                ON CONFLICT (id) DO UPDATE SET
                    email = EXCLUDED.email,
                    full_name = COALESCE(EXCLUDED.full_name, public.user_profiles.full_name),
                    role = EXCLUDED.role,
                    updated_at = now();
                RETURN NEW;
            END;
            $body$;
        $fn$;

        DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
        CREATE TRIGGER on_auth_user_created
            AFTER INSERT OR UPDATE OF email, raw_app_meta_data, raw_user_meta_data
            ON auth.users
            FOR EACH ROW
            EXECUTE FUNCTION public.handle_new_auth_user();

        REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;
    END IF;
END
$$;
