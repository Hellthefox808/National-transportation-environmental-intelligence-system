# NTEIS — System Architecture

NTEIS follows a **modular monolith** backend paired with an isolated interactive Next.js spatial frontend, a single authoritative PostgreSQL/PostGIS relational store per environment, bounded optional MongoDB document metadata storage, and offline Python ingestion pipelines.

---

## 1. High-Level Component Architecture

```mermaid
flowchart LR
    User["Authorized User Browser"] --> NextUI["nteis-app/frontend (Next.js 16.5.0 + MapLibre GL 5.24.1)"]
    NextUI -->|"/api/v1/* proxy via BACKEND_INTERNAL_URL"| FastAPI["nteis-app/backend (FastAPI Modular Monolith)"]

    subgraph CoreServices["Backend Domain & Governance Services"]
        Engine["EmissionEngine (Deterministic v1.0-2026)"]
        Registry["IndicatorRegistry & Alert Rules"]
        Geo["IndiaGeospatialService (36 States/UTs + Hubs)"]
        Stata["StataReader (Lazy pandas + SHA-256)"]
        Sec["Security (PyJWT + bcrypt + 300s JWKS Cache)"]
    end

    FastAPI --> CoreServices
    FastAPI -->|"SQLAlchemy / Alembic (Authoritative)"| PG["PostgreSQL 15 + PostGIS 3.3.7 (Supabase / RDS) or SQLite (Tests)"]
    FastAPI -.->|"Optional SHA-256 manifests only (MONGODB_URI)"| Mongo["MongoDB Atlas (ingestion_manifests, methodology_documents)"]
    FastAPI -.->|"Optional private storage validation"| S3Supa["Supabase Storage (nteis-stata-uploads) / S3 Artifacts"]

    Pipelines["ntesis-app/pipelines (Offline Batch ETL)"] -->|"Contracts & CSV Factors"| Contracts["ntesis-app/data (schemas/*.json & emission-factors/*.csv)"]
    Pipelines -->|"PipelineRun + Records"| PG
```

---

## 2. Backend API Surface (`/api/v1`)

| Router Module | Key Endpoints | Auth / Role Policy |
| :--- | :--- | :--- |
| `auth.py` | `GET /auth/providers`, `POST /auth/signup`, `POST /auth/supabase/login`, `POST /auth/token`, `GET /auth/me` | Dual Supabase Auth (ES256 JWKS) + local DB accounts (`LocalAuthUser`/`UserProfile`); rate-limited (`_MAX_TRACKED_IPS = 10_000`); prototype routes fail closed when `PROTOTYPE_MODE=false` |
| `health.py` | `GET /api/v1/health`, `GET /api/v1/health/ready` | Public liveness (`prototype_mode`, sanitized `integrations`) and SQL DB readiness check |
| `emissions.py` | `POST /emissions/calculate`, `POST /emissions/calculate/ev-grid`, `POST /emissions/records`, `GET /emissions/records`, `GET /emissions/records/summary`, `GET /emissions/factors`, `POST /emissions/synthetic/generate` | Read routes require authenticated user (`owner_user_id` scoped for `analyst`/`viewer`, global for `auditor`/`administrator`); mutations require `analyst`+ |
| `indicators.py` | `GET /api/v1/indicators` | Authenticated read (`all`, `road`, `aviation`, `maritime`) |
| `alerts.py` | `GET /api/v1/alerts/rules`, `POST /api/v1/alerts/evaluate`, `GET /api/v1/alerts/events` | Read requires authenticated user; `/alerts/evaluate` requires `analyst`+ and accepts only synthetic datasets |
| `reports.py` | `GET /api/v1/reports/summary`, `GET /api/v1/reports/export` (`csv` \| `json`) | Owner-scoped summary & downloadable evidence export with mandatory limitation statements |
| `audit.py` | `GET /api/v1/audit/logs` | Restricted to `auditor` and `administrator` (`403` for `viewer`/`analyst`) |
| `geospatial.py` | `GET /geospatial/india/states`, `GET /geospatial/india/network`, `GET /geospatial/india/anchors`, `GET /geospatial/india/states/{state_name}` | Authenticated read with `data_basis` and `geojson_boundary_note` provenance metadata |
| `stata.py` | `GET /stata/files`, `GET /stata/files/{filename}/info`, `GET /stata/files/{filename}/preview`, `POST /stata/upload` | Safe filename regex, 10 MiB limit; upload requires `analyst`+ |

---

## 3. Architecture Decision Records

Detailed trade-offs and rollback strategies are maintained in [`nteis-app/ARCHITECTURE-DECISIONS.md`](../../nteis-app/ARCHITECTURE-DECISIONS.md) (`ADR-001` through `ADR-009`).
