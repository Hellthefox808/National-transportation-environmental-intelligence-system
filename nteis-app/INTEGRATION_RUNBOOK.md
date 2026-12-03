# NTEIS Cloud Integration & Operations Runbook
**(Vercel + Supabase + MongoDB Atlas + AWS)**

This runbook defines service boundaries, environment isolation contracts, portability strategy, and step-by-step recovery procedures for NTEIS v0.1 (`PROTOTYPE_MODE=true`, `SYNTHETIC_DATA_ONLY=true`, `LIVE_GOV_DB_ACCESS=false`).

---

## 1. Architecture & Data Ownership Boundaries

| Service | Owned Responsibilities | Prohibited Responsibilities |
| :--- | :--- | :--- |
| **Vercel** | Hosts `nteis-app/frontend` (Next.js 14 App Router, Spatial UI, 3D India Map), PR preview deployments, edge security headers (`vercel.json`), and `/api/v1/*` proxy rewrites. | Must never embed `SECRET_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, or `MONGODB_URI` in `NEXT_PUBLIC_*` bundles or run long ETL workers. |
| **Supabase** | Authoritative managed PostgreSQL 15 + PostGIS database (`emission_factors`, `emission_records`, `spatial_corridor_anchors`, `audit_logs`), `FORCE RLS`, Auth, and private `.dta` storage (`nteis-stata-uploads`). | Never enable anonymous (`anon`) writes, public confidential buckets, or unencrypted non-TLS remote DB URLs in staging/prod. |
| **MongoDB Atlas** | Strictly optional document store limited by allowlist to `ingestion_manifests` and `methodology_documents` in [mongo.py](backend/app/db/mongo.py). | Must never duplicate PostgreSQL emission calculations, factor tables, or user auth tables, and never connect directly from the browser. |
| **AWS (ECS/ALB/RDS)** | FastAPI runtime, KMS CMK, WAFv2, Secrets Manager, S3 archive, CloudWatch alarms (`nteis-app/infra/terraform/`). | Never track `.tfstate`, `crash.log`, or production secrets in Git. |

---

## 2. Environment Separation & Variable Contract

Maintain strictly isolated credentials and endpoints across **Local**, **Preview**, **Staging**, and **Production**:
- **Vercel Preview deployments** must target an isolated preview Supabase branch/database — **never** production credentials.
- **Browser-visible vars (`NEXT_PUBLIC_*`)**: only `NEXT_PUBLIC_API_URL=/api/v1` (and optional public Supabase URL/publishable key when browser Supabase SDK features are enabled).
- **Server-only vars**: `BACKEND_INTERNAL_URL`, `DATABASE_URL`, `SECRET_KEY`, `SUPABASE_SECRET_KEY`, `MONGODB_URI`, `AWS_DEPLOY_ROLE_ARN`.

### Vercel Monorepo Setup
1. Set Vercel **Root Directory** to `nteis-app/frontend`.
2. Build Command: `npm run build` | Install Command: `npm ci` | Node.js: `20.x`.
3. Production branch: `main`. Enable automatic PR Preview deployments.

### Relational Portability Strategy (Supabase <-> AWS RDS PostgreSQL)
- Both Supabase and AWS RDS target **PostgreSQL 15 + PostGIS**.
- Choose **one authoritative database per environment**. Never dual-write or mirror bidirectionally.
- To migrate from Supabase prototype hosting to Government/AWS RDS: freeze writes cleanly, run `pg_dump --format=custom --no-owner`, restore via `pg_restore` into RDS PostgreSQL 15 (`rds.force_ssl=1`), switch Secrets Manager `DATABASE_URL`, and validate row checksums + Alembic `alembic current`.

---

## 3. Operational Recovery Playbooks

### A. Vercel Deployment Rollback
1. Open Vercel Dashboard -> Project (`nteis-frontend`) -> **Deployments** (or run `vercel rollback status`).
2. Promote the last verified `READY` production deployment:
   ```bash
   vercel promote <last-good-deployment-url-or-id>
   ```
3. Verify `GET /api/health` (`200 OK`) and `GET /api/v1/health` (`200 OK`) before investigating the failing commit.

### B. Supabase Migration Failure
1. Inspect the failing SQL step from CI logs or `supabase migration list`.
2. Never edit already-applied production tables ad hoc in the SQL Editor without checking a forward migration into `supabase/migrations/`.
3. Roll back uncommitted transactions automatically; if a partial object was created, write an idempotent corrective migration (`YYYYMMDDHHMMSS_fix_*.sql`), test it against PostgreSQL 15 + `supabase/tests/rls_policy_test.sql`, review via PR, and apply with `supabase db push`.

### C. PostgreSQL / Supabase Connection Failure
1. Check `GET /api/v1/health` (`integrations.database`) and CloudWatch `rds-cpu-high` / `alb-5xx-high` alarms.
2. Verify connection string SSL enforcement (`?sslmode=require`) and security group egress (`5432` in VPC / authorized IP allowlist).
3. Restart saturated FastAPI tasks (`aws ecs update-service --force-new-deployment`) and verify connection pool settings in `app/db/session.py`.

### D. MongoDB Atlas Network / Connection Failure
1. `MongoMetadataClient` isolates MongoDB from core FastAPI startup and emission calculations; check `/api/v1/health` (`integrations.mongodb` reports `degraded` or `disabled` cleanly without crashing core routes).
2. Verify Atlas Network Access IP allowlist (or AWS PrivateLink VPC peering) matches NAT Gateway EIPs — **never** add `0.0.0.0/0` as a workaround.
3. Verify `MONGODB_URI` uses `mongodb+srv://` or `?tls=true` and inspect JSON Schema/unique index conflicts via `MongoMetadataClient.ensure_collection_indexes()`.

### E. Credential & Secret Rotation
1. **JWT `SECRET_KEY`**: Generate a new `>= 32`-char CSPRNG key, update AWS Secrets Manager / Vercel env, and redeploy FastAPI cleanly (active user JWTs expire within `ACCESS_TOKEN_EXPIRE_MINUTES=30`).
2. **Supabase `SUPABASE_SECRET_KEY` / DB Password**: Rotate via Supabase Dashboard -> Project Settings -> API/Database, update `Secrets Manager` (`runtime-config`) and CI environment secrets, and force new ECS task rollout.
3. **MongoDB Atlas User**: Create replacement least-privilege DB user (`readWrite@nteis_metadata`), update `MONGODB_URI`, verify `/api/v1/health`, then revoke old user.

### F. Backup & Restore Validation
1. **AWS RDS**: Automated encrypted daily snapshots (`7` days non-prod, `30` days `prod`) + Point-in-Time Recovery (PITR). Restore into a staging clone and run `alembic check` + smoke queries monthly.
2. **Supabase**: Verify daily PITR backups in Supabase Dashboard before destructive schema migrations.
3. **MongoDB Atlas**: Verify continuous cloud backup snapshots on `M10+` clusters before index/validator changes.

### G. Preview Environment Cleanup
1. Vercel automatically cleans up/expires orphaned PR preview URLs upon PR close/merge.
2. Confirm any ephemeral Supabase preview branches created for closed PRs are deleted after merge and verify no preview secrets remain bound to production resources.
