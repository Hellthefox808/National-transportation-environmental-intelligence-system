# NTEIS Supabase Database, Auth & Storage Governance

Supabase provides managed PostgreSQL 15 + PostGIS, authentication compatibility, private `.dta` file storage, and strict deny-by-default Row Level Security (RLS).

## Directory Structure

```text
supabase/
├── config.toml                                         # Local Supabase project settings (Auth, Storage, PG15)
├── migrations/
│   └── 20261204000001_nteis_core_postgis_rls.sql       # Schema + PostGIS + FORCE RLS + Storage bucket policies
├── seed.sql                                            # Idempotent synthetic prototype factors & spatial anchors
├── tests/
│   └── rls_policy_test.sql                             # Transactional PostGIS & RLS verification test
└── README.md                                           # Database rules and operational instructions
```

## Core Rules

1. **One Authoritative Relational Database per Environment:** Never run uncontrolled bidirectional writes between Supabase PostgreSQL and AWS RDS PostgreSQL.
2. **Deny-by-Default RLS:** Every table under `public` enforces `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`. Anonymous unauthenticated writes are disabled.
3. **Server-Only Service Role Keys:** `SUPABASE_SECRET_KEY` must never appear in `NEXT_PUBLIC_*` frontend variables or browser bundles.
4. **Migration Discipline:** All schema changes must live in versioned SQL files under `supabase/migrations/` and mirror Alembic revisions in `nteis-app/backend/alembic/versions/`.

## Applying Locally & Verifying

```bash
supabase link --project-ref <project-ref>
supabase db push
psql "$DATABASE_URL" -f supabase/seed.sql
psql "$DATABASE_URL" -f supabase/tests/rls_policy_test.sql
```
