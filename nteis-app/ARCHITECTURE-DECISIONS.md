# NTEIS Architecture Decision Records (ADRs)

## ADR-001: Modular Monolith Over Early Microservices
- **Context:** NTEIS v0.1 covers Road, Aviation, Maritime calculations, India 3D geospatial extrusion, Stata `.dta` dataset inspection, and audit logging.
- **Decision:** Run a single layered FastAPI service (`nteis-app/backend`) backed by clean domain services (`EmissionEngine`, `IndiaGeospatial`, `StataReader`) rather than splitting 10+ independent microservices at v0.1.
- **Trade-offs & Rollback:** Minimizes network serialization overhead, IAM complexity, and deployment cost while keeping module interfaces clean enough to extract CPU/ETL workers asynchronously if national ingestion scale requires it later.

## ADR-002: One Authoritative Relational Database per Environment
- **Context:** Cloud prototype uses Supabase (PostgreSQL 15 + PostGIS), while AWS reference IaC provisions RDS PostgreSQL 15.
- **Decision:** Enforce strictly one authoritative relational database per environment (Supabase in prototype, RDS PostgreSQL in institutional AWS deployment), never writing dual authoritative copies bidirectionally.
- **Verification:** Portability is preserved via identical relational schema (`emission_factors`, `emission_records`, `audit_logs`) in Alembic (`0001_initial_schema.py`) and `supabase/migrations/`.

## ADR-003: Bounded Optional MongoDB Atlas Document Scope
- **Context:** Flexible Stata variable manifests and methodology notes have semi-structured attributes, whereas emission calculations and audit records demand ACID relational integrity.
- **Decision:** Limit MongoDB Atlas exclusively to `ingestion_manifests` and `methodology_documents` via `ALLOWED_COLLECTIONS` in `app/db/mongo.py`, keyed idempotently by `sha256_checksum` and disabled safely unless `MONGODB_URI` is set server-side.

## ADR-004: Vercel Edge Frontend + Backend-Isolated Python Compute
- **Context:** Frontend hosts interactive 3D MapLibre canvases; backend runs deterministic Python calculations and Stata `.dta` binary parsing (`pyreadstat`).
- **Decision:** Deploy `nteis-app/frontend` on Vercel (`Root Directory: nteis-app/frontend`) proxying `/api/v1/:path*` server-side via `BACKEND_INTERNAL_URL` to FastAPI/ECS, keeping all DB/JWT/Mongo secrets off the browser bundle.

## ADR-005: Deterministic Emissions Engine Isolation
- **Context:** Policy intelligence requires reproducible calculations and strict legal boundaries.
- **Decision:** All emission values originate deterministically from versioned `EmissionEngine` factors labelled `ESTIMATED` (`source_dataset == "synthetic"`). Generative/RAG helpers (`ntesis-app/services/rag`) remain strictly read-only and never compute or alter authoritative figures.


## ADR-006: Versioned Scientific Indicator Registry & Domain Boundary Separation
- **Context:** Road, aviation, maritime, and EV upstream electricity analyses follow distinct methodological rules (TTW vs. upstream grid allocation, domestic vs. international aviation/maritime scope, and separation of CO2 GHGs from NOx/PM/SOx/HC/CO local pollutants).
- **Decision:** Centralize formal indicator definitions and informational alert benchmarks in `nteis-app/backend/app/services/indicator_registry.py` (`INDICATOR_REGISTRY`, `DEFAULT_ALERT_RULES`), keep `E20` road factors and aviation/maritime pollutants synchronized across `EmissionEngine` and `ntesis-app/data/emission-factors/*.csv`, and separate GHG from local air pollutants in `/api/v1/emissions/records/summary`.
- **Boundary:** Alert evaluations (`/api/v1/alerts/evaluate`) strictly generate informational `ESTIMATED` flags (`synthetic: true`) and never represent statutory enforcement or ambient air compliance.

## ADR-007: Owner-Scoped Multi-Tenant API Records, Bounded JWKS Caching & Lazy Stata Driver Loading
- **Context:** Prototype `EmissionRecord` queries needed owner isolation (`owner_user_id`) alongside PostgreSQL/Supabase RLS, JWKS lookup previously cached forever via `@lru_cache`, and Windows Application Control policies block compiled C extensions (`pandas`/`pyreadstat`) on module import.
- **Decision:** Add `owner_user_id` scoping (`administrator`/`auditor` read-all, `analyst`/`viewer` own UUID scope), replace unbounded `@lru_cache` on `_fetch_jwks` with a thread-safe 300s TTL cache (`_JWKS_TTL_SECONDS = 300.0`) supporting forced `kid`-miss rotation refresh, and lazy-import `pandas` inside `StataReader.read_dta` / `preview_dta` with SHA-256 checksum computation (`compute_sha256`).
- **Trade-offs:** App boots and passes full API unit tests cleanly on Windows while delegating binary `.dta` parsing to Linux/container runtimes.

## ADR-008: Fail-Closed Client Auth UX & Default-Disabled Decorative Canvas Particles
- **Context:** Hardcoded prototype credentials in frontend source risk client bundle secret leakage, unprivileged login sessions triggered `403` calls on dashboard load, and automatic 3D canvas particle animations can strain low-power devices.
- **Decision:** Remove hardcoded dev password literals from `nteis-app/frontend/src/` (enforced in `tests/security-config.test.mjs`), default `particleQuality` in `experience-context.tsx` to `"off"`, and use read-safe summary/factor queries on `/dashboard` while gating mutations (`Simulate Sample`, `Save to Ledger`, `.dta` upload, alert evaluation) to `analyst`/`administrator` roles.

## ADR-009: Prototype-Safe Terraform Dev Fallback & Optional Redis Gating
- **Context:** The v0.1 ALB Terraform module redirected HTTP:80 unconditionally to HTTPS:443 even when `acm_certificate_arn == ""`, provisioned unused ElastiCache Redis clusters by default, and left ECS `frontend` `BACKEND_INTERNAL_URL` unset.
- **Decision:** Add `http_dev_fallback` (`count = var.acm_certificate_arn == "" ? 1 : 0` with scoped `#trivy:ignore:AVD-AWS-0054`) alongside unconditional HTTPS redirect when ACM is supplied, wire `BACKEND_INTERNAL_URL` in ECS `frontend` task definition to the ALB DNS, and gate ElastiCache Redis behind `enable_redis_cache` (`default = false`).
