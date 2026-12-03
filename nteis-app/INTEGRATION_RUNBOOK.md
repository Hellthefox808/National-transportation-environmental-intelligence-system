# NTEIS Cloud Integration Runbook (Vercel + Supabase + MongoDB Atlas + AWS)

This document defines the exact service boundaries, data ownership, environment variable contracts, and activation sequence for NTEIS v0.1 (`PROTOTYPE_MODE=true`, `SYNTHETIC_DATA_ONLY=true`).

## 1. Architecture & Data Ownership Boundaries

| Service | Owned Responsibilities | Prohibited Responsibilities |
| :--- | :--- | :--- |
| **Vercel** | Hosts `nteis-app/frontend` (Next.js 14 App Router, Spatial UI, 3D India Map), previews on PRs, and `/api/v1/*` proxy rewrites to FastAPI via `BACKEND_INTERNAL_URL` / `BACKEND_API_ORIGIN`. | Must never host `SECRET_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, or `MONGODB_URI` in `NEXT_PUBLIC_*` client bundles. |
| **Supabase** | Authoritative managed PostgreSQL 15 + PostGIS database (`emission_factors`, `emission_records`, `spatial_corridor_anchors`, `audit_logs`), RLS policies, Auth, and private `.dta` Storage bucket (`nteis-stata-uploads`). | Never allow anonymous (`anon`) writes or unauthenticated table dumps; `SUPABASE_SECRET_KEY` remains backend-only. |
| **MongoDB Atlas** | Strictly optional document metadata persistence (`ingestion_manifests`, `methodology_documents`) enforced via `ALLOWED_COLLECTIONS` in `app/db/mongo.py`. | Must never duplicate PostgreSQL emission calculations, factor tables, or credentials. |
| **AWS (ECS/ALB/RDS)** | FastAPI backend compute, WAF/KMS/Secrets Manager, S3 archive, CloudWatch alerts, managed via Terraform in `nteis-app/infra/terraform/`. | Never inject production `.tfvars` or state files into Git. |

## 2. Vercel Monorepo Configuration

1. Set Vercel **Root Directory** to `nteis-app/frontend`.
2. Vercel security headers and Mumbai region (`bom1`) are declared in `nteis-app/frontend/vercel.json`.
3. Server-side API rewrites are declared in `nteis-app/frontend/next.config.js`:
   - `BACKEND_INTERNAL_URL` (or `BACKEND_API_ORIGIN`) routes `/api/v1/:path*` to the FastAPI backend.
   - `NEXT_PUBLIC_API_URL=/api/v1` keeps browser requests same-origin without leaking internal hostnames or secrets.
   - `/api/health` provides a stateless Next.js edge/lambda health probe.

## 3. Supabase Schema & RLS Activation

1. Migration SQL: `supabase/migrations/20261204000001_nteis_core_postgis_rls.sql`
2. Seed SQL: `supabase/seed.sql` (synthetic emission factors & 3 corridor anchor nodes).
3. Local configuration: `supabase/config.toml` (`enable_signup = false`, `file_size_limit = "10MiB"`).
4. Once Supabase CLI or MCP is authenticated:
   ```bash
   supabase link --project-ref <project-ref>
   supabase db push
   ```
   And set backend runtime variables via Secrets Manager / server env:
   - `DATABASE_URL` (Supabase pooler TLS URI with `sslmode=require`)
   - `SUPABASE_URL` (`https://<project-ref>.supabase.co`)
   - `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` (server-side only)

## 4. MongoDB Atlas Optional Bounded Setup

MongoDB stays disabled cleanly (`integrations.mongodb: "disabled"`) unless `MONGODB_URI` is set on the backend:
- Only collections in `ALLOWED_COLLECTIONS = {"ingestion_manifests", "methodology_documents"}` are accepted by `MongoMetadataClient`.
- Non-development environments (`staging` / `production`) reject `mongodb://` URIs without TLS (`mongodb+srv://` or `?tls=true` required).

## 5. GitHub Repository & Protected Branch Setup

Before pushing or enabling CD:
1. Confirm repository visibility (`private` vs `public`) on `Hellthefox808/National-transportation-environmental-intelligence-system`.
2. Resolve divergent initial commit (`f57d390` local vs remote `Initial commit`).
3. Configure GitHub branch protection on `main` requiring CI checks (`backend-ci`, `frontend-ci`, `database-validation`, `iac-validation`) and `@Hellthefox808` review via `CODEOWNERS`.
