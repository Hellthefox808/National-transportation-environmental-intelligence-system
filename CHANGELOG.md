# Changelog

All notable changes to **NTEIS** (`0.1.0-prototype`) are documented in this file.

## [0.2.0] — 2026-12-08

### Unified Domain Data, Backend Security & API Governance
- Harmonized `E20` road factors, aviation `HC`/`CO`, maritime `PM`, and nullable schema notes across `EmissionEngine`, `ntesis-app/data/emission-factors/*.csv`, `ntesis-app/data/schemas/*.json`, and `ntesis-app/pipelines/`.
- Added Alembic revisions `0002_governance_alerts` and `0003_user_profiles`, paired Supabase SQL migrations `20261208000002_nteis_governance_indicators_alerts.sql` and `20261208000003_nteis_user_profiles_auth_sync.sql` (applied live to Supabase project `dtkanriuvhnoxpqlvzem` alongside `seed.sql`), introducing `owner_user_id`, `emission_factor_version`, `notes`, `spatial_corridor_anchors` coordinates, `pipeline_runs`, `alert_rules`, `alert_events`, `user_profiles`, and `local_auth_users` with `FORCE ROW LEVEL SECURITY` and extended `supabase/tests/rls_policy_test.sql` across all 9 tables.
- Added `GET /api/v1/auth/providers`, `POST /api/v1/auth/signup`, `POST /api/v1/auth/supabase/login`, DB-backed `LocalAuthUser` support in `/api/v1/auth/token`, algorithm-aware ES256/RS256 JWKS vs HS256 dispatch in `decode_external_token`, and SQLite schema/seed bootstrap in `app/db/bootstrap.py`.
- Replaced hardcoded dev credentials and single-mode `/login` form with dual-mode Sign In / Create Account tabs supporting Supabase Auth (JWKS) and Local DB Auth.
- Implemented `POST /api/v1/emissions/calculate/ev-grid`, `POST /api/v1/emissions/records`, `GET /api/v1/emissions/records/summary`, `GET /api/v1/indicators`, `GET /api/v1/alerts/rules`, `POST /api/v1/alerts/evaluate`, `GET /api/v1/alerts/events`, `GET /api/v1/reports/summary`, `GET /api/v1/reports/export` (CSV/JSON), `GET /api/v1/audit/logs`, and `GET /api/v1/geospatial/india/anchors`.
- Replaced unbounded `@lru_cache` JWKS lookup with thread-safe 300s TTL caching and `kid`-miss rotation refresh; added `owner_user_id` scoping in emission queries, lazy `pandas` import with SHA-256 checksums (`compute_sha256`) in `StataReader`, and `data_basis` / `geojson_boundary_note` metadata in India geospatial responses.

### Frontend Hardening & New Analytical Views
- Removed hardcoded dev credential strings from `nteis-app/frontend/src/app/login/page.tsx` and enforced regression checks in `tests/security-config.test.mjs`.
- Updated `/dashboard` to load read-safe records/summaries for all roles, expanded `/calculator` with `E20`, `HC`/`CO`/`PM`, ledger saving, and upstream EV grid calculation, defaulted `particleQuality` to `"off"`, surfaced `data_basis` and `geojson_boundary_note` in `India3DMap`, and added `/domains`, `/reports`, and `/audit` pages.

### Infrastructure, CI/CD & Vercel Serverless Runtime
- Added root [`.gitleaks.toml`](.gitleaks.toml) extending default rules with narrow allowlists for documented non-secret synthetic test placeholders in git history, fixing daily scheduled `DevSecOps Security Scan` failures without weakening real secret scanning.
- Upgraded deprecated Node 20 GitHub Actions tags across `.github/workflows/*.yml` to `actions/checkout@v7`, `actions/setup-python@v7`, `actions/setup-node@v6`, `aws-actions/configure-aws-credentials@v5`, and `gitleaks/gitleaks-action@v3`; expanded `ci.yml` OpenAPI & PostgreSQL `database-validation` assertions across all 9 tables.
- Updated `nteis-app/frontend/next.config.js` to avoid falling back to `localhost:8000` inside Vercel (`DNS_HOSTNAME_RESOLVED_PRIVATE`) when `BACKEND_INTERNAL_URL` is unset, routing `/api/v1/*` instead through a Node.js serverless handler (`src/app/api/v1/[...path]/route.ts`, `src/lib/serverless/*`) wired to live Supabase Auth/JWKS and PostgREST RLS.
- Updated Terraform (`nteis-app/infra/terraform/`) with dev-only ALB HTTP forwarding when `acm_certificate_arn == ""`, ECS `BACKEND_INTERNAL_URL` wiring, and `enable_redis_cache` gating (`default = false`).
- Added deprecation notice in `ntesis-app/apps/README.md` and factual B.Tech Semester VII documentation under `docs/`.

## [0.1.0] — 2026-12-04

### Security & Hardening
- Migrated JWT verification from `python-jose`/`ecdsa` to `PyJWT[crypto]==2.15.1` (`kid` matching, mandatory `exp` & `sub`).
- Migrated password hashing from unmaintained `passlib[bcrypt]` to native `bcrypt==5.1.0` with SHA-256 base64 pre-hashing.
- Bounded per-IP auth rate-limiter storage (`_MAX_TRACKED_IPS = 10_000`) with stale bucket eviction.
- Restricted backend CORS `allow_headers`, added non-dev `Strict-Transport-Security`, added global validation/error handlers with `X-Correlation-ID`, added `/api/v1/health/ready` DB readiness probe, redacted exception logs, and enforced strict `.dta` upload filename validation.
- Stripped build-time Python packaging tools (`pip`, `setuptools`, `wheel`) and `alembic.ini` dev credentials from runtime backend images; upgraded frontend runtime base to `node:24-alpine`.
- Added MapLibre-compatible `Content-Security-Policy` & `X-DNS-Prefetch-Control: off` headers in `vercel.json` and zero-dependency Node security/config unit tests (`npm test`).

### Application, Geospatial & Data Platform
- Upgraded frontend stack to Next.js `16.5.0`, ESLint `9.39.5` (`--max-warnings=0`), and MapLibre GL `5.24.1` (`0` npm high/critical vulnerabilities).
- Replaced imperative `window.location.href` 401 redirect with Next.js `useRouter().replace("/login")` event handling in `AuthProvider`.
- Implemented transactional emission record persistence + `AuditLog` recording in SQLAlchemy and provisioned live Supabase PostgreSQL/PostGIS `3.3.7` schema (`FORCE ROW LEVEL SECURITY`, private `nteis-stata-uploads` bucket, seeded synthetic factors & corridor anchors).

### Infrastructure & CI/CD
- Upgraded `github/codeql-action/*` to `@v4`, added `limit-severities-for-sarif: true`, SARIF/pytest annotations, live container `/health` smoke tests in `docker-publish.yml`, Alembic upgrade/downgrade/upgrade round-trip & OpenAPI contract checks in `ci.yml`, and root `Makefile` automation (`172` Python + `3` frontend Node tests).
- Added KMS-encrypted VPC Flow Logs, KMS-encrypted S3 access-log bucket + `aws_s3_bucket_logging`, WAFv2 CloudWatch logging + `AWSManagedRulesKnownBadInputsRuleSet`, RDS IAM authentication, unconditional HTTP->HTTPS 301 ALB redirect, and ECS native container health checks in `nteis-app/infra/terraform/`.
