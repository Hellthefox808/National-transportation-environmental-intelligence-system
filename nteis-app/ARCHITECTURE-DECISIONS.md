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
