# Changelog

All notable changes to **NTEIS** (`0.1.0-prototype`) are documented in this file.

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
