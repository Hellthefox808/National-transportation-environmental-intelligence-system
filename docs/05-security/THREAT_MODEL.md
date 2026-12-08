# NTEIS — Threat Model & Security Controls

## 1. Security Architecture & Trust Boundaries

| Boundary | Assets Protected | Implemented Control |
| :--- | :--- | :--- |
| **Client Browser -> Next.js (`vercel.json` / `next.config.js`)** | Session tokens, UI integrity, server secrets | `X-Powered-By` disabled; CSP allows `self` and MapLibre WebGL workers without exposing `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE`, `MONGODB_URI`, or dev passwords (`tests/security-config.test.mjs`). |
| **Authentication & Token Validation (`app/core/security.py`, `auth.py`)** | User identity, RBAC roles (`administrator`, `analyst`, `auditor`, `viewer`) | Passwords hashed with `bcrypt` + SHA-256 base64 pre-hash; HS256 JWTs signed via `PyJWT[crypto]` with `iss="nteis"`, `aud="nteis-api"`, mandatory `exp`/`sub`/`iat`; external Supabase/OIDC JWKS verified with `kid` matching, 300s thread-safe TTL cache (`_JWKS_TTL_SECONDS = 300.0`), automatic rotation refresh, and strict role sourcing from `app_metadata.role` (never `user_metadata`). |
| **Fail-Closed Production Guard (`app/core/config.py`)** | Environment integrity | Rejects weak/default `SECRET_KEY` and disables `USERS_DB` demo credentials automatically when `ENVIRONMENT` is `production`/`staging` or `PROTOTYPE_MODE=false`. |
| **Multi-Tenant Data Isolation (`emissions.py`, `supabase/migrations/`)** | Synthetic calculation ledgers, pipeline runs, audit logs | Application queries filter by `EmissionRecord.owner_user_id` unless role is `auditor` or `administrator`; PostgreSQL/Supabase enforces `FORCE ROW LEVEL SECURITY` across all 7 relational tables (`emission_factors`, `emission_records`, `spatial_corridor_anchors`, `pipeline_runs`, `alert_rules`, `alert_events`, `audit_logs`). |
| **Stata File Ingestion (`stata.py`, `stata_reader.py`)** | Server filesystem & storage buckets | Strict filename regex (`_SAFE_DTA_FILENAME_RE`), canonical path resolution (`resolve_safe_path`), `10 MiB` payload limit (`MAX_STATA_UPLOAD_BYTES`), SHA-256 content hashing, atomic temp-file parsing before commit, and traversal-safe Supabase object key validation. |
| **Abuse & Observability (`main.py`, `auth.py`, `security.py`)** | API availability & logs | Bounded in-memory login rate limiter (`_MAX_TRACKED_IPS = 10_000`), `X-Correlation-ID` propagation on validation/error responses, and regex secret/URI redaction (`redact_sensitive_text`). |
| **Cloud Infrastructure & Supply Chain (`.github/workflows/security-scan.yml`, Terraform)** | AWS VPC/ALB/RDS/S3/ECS | KMS encryption at rest, AWS WAFv2 (`AWSManagedRulesKnownBadInputsRuleSet`), RDS SSL (`rds.force_ssl=1`) & IAM auth, TLS ALB redirect when `acm_certificate_arn` is set (plus scoped `#trivy:ignore:AVD-AWS-0054` dev HTTP fallback), and automated CI `CodeQL`, `Gitleaks`, and `Trivy` scans. |

---

## 2. Residual Prototype Risks (Tracked in `KNOWN-LIMITATIONS.md`)
- Prototype logins intentionally rely on explicit `USERS_DB` accounts in non-production dev mode (`ENVIRONMENT=development` & `PROTOTYPE_MODE=true`); any public pilot requires external OIDC/Supabase Auth and HTTPS termination.
- In-memory rate limiting operates per container replica; multi-replica throttling at national scale would require centralized Redis or API Gateway throttling.
