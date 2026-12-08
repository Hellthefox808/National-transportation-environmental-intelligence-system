<div align="center">

<a href="https://nteis-frontend.vercel.app">
  <img src="docs/assets/nteis-4d-hero.svg" alt="NTEIS — 4D Spatiotemporal Environmental Intelligence System" width="100%" />
</a>

<br />

<!-- CI/CD & Live Production Telemetry Badges -->
[![Enterprise CI](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/ci.yml/badge.svg)](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/ci.yml)
[![DevSecOps Security Scan](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/security-scan.yml/badge.svg)](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/security-scan.yml)
[![Container Build & Publish](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/docker-publish.yml/badge.svg)](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/docker-publish.yml)
[![Vercel Live](https://img.shields.io/website?url=https%3A%2F%2Fnteis-frontend.vercel.app%2Fapi%2Fv1%2Fhealth&label=Vercel%20Production&up_message=READY&up_color=0F766E)](https://nteis-frontend.vercel.app)

<!-- Architecture & Academic Governance Badges -->
![Status](https://img.shields.io/badge/Lifecycle-Prototype%20v0.2%20(Deployed)-0F766E?style=flat-square)
![Data Policy](https://img.shields.io/badge/Data-Synthetic%20Only%20(Not%20Gov%20System)-D97706?style=flat-square)
![Stack](https://img.shields.io/badge/Frontend-Next.js%2016.5%20%7C%20MapLibre%205.24-0284C7?style=flat-square)
![Backend](https://img.shields.io/badge/Backend-FastAPI%20%7C%20PyJWT%20ES256%20%7C%20PostGIS%203.3.7-1E293B?style=flat-square)
![Institution](https://img.shields.io/badge/SBU%20Ranchi-B.Tech.%20CSE%20(Sem%20VII)-475569?style=flat-square)

<br />

**[Live Web Portal](https://nteis-frontend.vercel.app)** · **[Supabase Auth Login](https://nteis-frontend.vercel.app/login)** · **[4D Engine](#2-4d-dynamic-intelligence-architecture)** · **[Interactive Capabilities](#3-interactive-4d-capability-explorer)** · **[Quick Start](#5-live-portal--quick-start)** · **[Testing & CI](#6-testing-security--cicd-matrix)** · **[Academic Dossier](#7-documentation-index-security--contribution)**

</div>

> **Mandatory Prototype Notice — Synthetic Data Only · Not an Approved Government of India System**  
> **Core Mission:** **Measure. Monitor. Reduce.**  
> `PROTOTYPE_MODE=true` · `SYNTHETIC_DATA_ONLY=true` · `LIVE_GOV_DB_ACCESS=false`

---

<details open>
<summary><strong>Quick Navigation Index</strong> (click to collapse/expand)</summary>

| Section | Focus Area | Key Artifacts |
| :--- | :--- | :--- |
| **[1. Identity & Boundaries](#1-project-identity-academic-context--truth-boundaries)** | SBU academic record & strict non-claim policy | [`PROJECT_CONTEXT.md`](docs/00-project-overview/PROJECT_CONTEXT.md) |
| **[2. 4D Architecture](#2-4d-dynamic-intelligence-architecture)** | `[X · Y · Z · T]` spatial-temporal twin & dual runtime | [`SYSTEM_ARCHITECTURE.md`](docs/03-architecture/SYSTEM_ARCHITECTURE.md) |
| **[3. 4D Capabilities](#3-interactive-4d-capability-explorer)** | Road (`E20`/`EV`), Aviation, Maritime, 3D Map, Alerts & Audit | [`nteis-app/backend/`](nteis-app/backend/) · [`nteis-app/frontend/`](nteis-app/frontend/) |
| **[4. Repository Map](#4-organized-repository-navigator)** | Verified directory structure across app, IaC, DB & dossier | [`00_Cover_and_Submission_Metadata.md`](00_Cover_and_Submission_Metadata.md) |
| **[5. Quick Start & Cloud](#5-live-portal--quick-start)** | Live Vercel, Docker Compose, Local SQLite/PG & Terraform | [`INTEGRATION_RUNBOOK.md`](nteis-app/INTEGRATION_RUNBOOK.md) |
| **[6. Verification & CI/CD](#6-testing-security--cicd-matrix)** | Local checks, GitHub Actions workflows & SecOps gates | [`.github/workflows/`](.github/workflows/) · [`Makefile`](Makefile) |
| **[7. Governance & Docs](#7-documentation-index-security--contribution)** | Traceability, threat model, ADRs & contribution rules | [`SECURITY.md`](SECURITY.md) · [`CHANGELOG.md`](CHANGELOG.md) |

</details>

---

## 1. Project Identity, Academic Context & Truth Boundaries

**NTEIS** (**National Transportation Environmental Intelligence System**) is a unified multi-domain environmental intelligence and decision-support software prototype spanning **Road**, **Aviation**, and **Maritime** transportation (plus separate upstream **EV Grid** accounting). It combines a deterministic Python calculation core, an interactive 3D India MapLibre spatial workbench, PostgreSQL/PostGIS Row Level Security (`FORCE RLS`), dual Supabase JWKS + Local DB authentication, and AWS Terraform IaC.

### Academic Submission Record (Verified)

| Field | Verified Project Record |
| :--- | :--- |
| **Institution** | Sarala Birla University, Ranchi (`Department of Computer Science and Applications`) |
| **Programme & Specialisation** | B.Tech. Computer Science and Engineering — *Data Science and Cloud Computing* |
| **Academic Session / Batch** | `2026–2027` · Batch `2023–2027` · Semester VII (`20 August 2026 – 5 December 2026`) |
| **Team Size** | `3` Members |
| **Project Lead / Architecture & Docs** | **Ravi Ranjan Singh** |
| **Team Member 2 / Team Member 3** | `[To be verified from university records]` |
| **Faculty Guide** | `[To be verified from university records]` |

### Mandatory Governance & Truth Controls

| Policy Control | Verified System Enforcement |
| :--- | :--- |
| **No Government Authority Claim** | NTEIS is **not** an official Government of India system (`LIVE_GOV_DB_ACCESS=false`). Zero live links to VAHAN, SARATHI, PUCC, AIS-140, DGCA, DG Shipping, Sagar Setu, or CPCB. |
| **Synthetic & Reference Data Only** | Enforced via config (`SYNTHETIC_DATA_ONLY=true`) and Pydantic validation (`source_dataset` restricted to `"synthetic"` / `"synthetic_prototype_v0.1"`). |
| **Provenance Labelling** | Every emission calculation, dashboard metric, and CSV/JSON export is tagged **`ESTIMATED`** (or `MODELLED`), never `MEASURED`. |
| **Strict Indicator Separation** | Greenhouse gases (`CO2`, `CH4`, `N2O`) and local air pollutants (`NOx`, `PM`, `SOx`, `HC`, `CO`) are stored and reported separately—never collapsed into a composite index. |
| **EV Accounting Integrity** | Electric vehicles record strictly **`0` tailpipe `CO2`**; upstream electricity charging emissions are evaluated separately via `POST /api/v1/emissions/calculate/ev-grid`. |
| **Zero Mass Surveillance** | No individual citizen identity tracking, no real-time private vehicle GPS ingestion, and zero automated challans/enforcement actions. |

---

## 2. 4D Dynamic Intelligence Architecture

<div align="center">
  <img src="docs/assets/nteis-4d-architecture.svg" alt="NTEIS 4D Architecture — Geospatial X-Y, 3D Domain Extrusion Z, and Temporal Audit T" width="100%" />
</div>

NTEIS structures transportation environmental intelligence across **four coordinated operational dimensions**:

| Axis | Dimension | Implemented Platform Realization |
| :---: | :--- | :--- |
| **X** | **Spatial Corridors** | Synthetic National Highway corridors, airport hubs, and maritime port anchors stored via `spatial_corridor_anchors` (`POST /api/v1/geospatial/india/anchors`). |
| **Y** | **Regional Polygons** | All **36 Indian States & Union Territories** modeled in GeoJSON / PostGIS `3.3.7` (`SRID 4326`) with mode and region filtering. |
| **Z** | **3D Extrusion & Mode Depth** | Interactive MapLibre GL `5.24.1` 3D state extrusions paired with multi-modal domain engines (`Road` incl. `E20`, `Aviation` `HC/CO`, `Maritime` `PM/SOx`, `EV Grid`). |
| **T** | **Temporal Ledger & Audit** | Timestamped emission records (`emission_records`), versioned factor provenance, rule-based `alert_events`, SHA-256 Stata dataset checksums, and immutable `audit_logs`. |

### Dual-Runtime Cloud & Local Topology

```mermaid
flowchart LR
    User["Analyst / Reviewer Browser"] --> Vercel["Next.js 16.5 Frontend (Vercel / ECS)"]
    Vercel -->|"/api/v1/* serverless bridge (Vercel)"| EdgeAuth["Next.js Serverless API + WebCrypto JWKS"]
    Vercel -->|"BACKEND_INTERNAL_URL rewrite (Docker/ALB)"| FastAPI["FastAPI Backend (Python 3.11+)"]
    EdgeAuth -->|"Supabase Auth ES256 + PostgREST RLS"| Supa[("Supabase PostgreSQL 15 + PostGIS 3.3.7")]
    FastAPI -->|"SQLAlchemy 2.0 + Alembic (0001-0003)"| Supa
    FastAPI -->|"Local Dev Mode"| SQLite[("Local SQLite / Local PG")]
    FastAPI -.->|"Optional Bounded Metadata Only"| Mongo[("MongoDB Atlas: manifests & docs")]
    FastAPI -->|"Private Dataset Bucket"| S3[("AWS S3 / Supabase Private Storage")]
```

<details>
<summary><strong>Expand Interactive Sequence Diagram: Dual Auth (Supabase ES256 JWKS vs. Local DB) &amp; Owner-Scoped RBAC</strong></summary>

```mermaid
sequenceDiagram
    autonumber
    actor User as Analyst / Admin Browser
    participant UI as Next.js /login
    participant AuthAPI as /api/v1/auth/* (Serverless or FastAPI)
    participant SupaAuth as Supabase Auth (/auth/v1)
    participant DB as PostgreSQL RLS / Local DB

    User->>UI: Open /login & query GET /api/v1/auth/providers
    AuthAPI-->>UI: { supabase_configured, local_signup_enabled, password_policy }

    alt Hosted Cloud Login / Signup (Supabase Auth)
        User->>UI: Submit Email + Password
        UI->>AuthAPI: POST /api/v1/auth/supabase/login (or /signup)
        AuthAPI->>SupaAuth: Authenticate via Publishable Key (HTTPS)
        SupaAuth-->>AuthAPI: Signed ES256 JWT (kid + app_metadata.role)
        AuthAPI->>SupaAuth: Fetch & TTL-cache JWKS (/.well-known/jwks.json)
        AuthAPI->>AuthAPI: Verify ES256 Signature + Extract app_metadata.role Only
        AuthAPI->>DB: Upsert user_profiles + Enforce FORCE RLS (auth.uid())
    else Local Prototype Auth (PROTOTYPE_MODE=true)
        User->>UI: Submit Username/Email + Password
        UI->>AuthAPI: POST /api/v1/auth/token (or /signup)
        AuthAPI->>DB: Verify bcrypt (SHA-256 pre-hash) + Mint HS256 JWT
    end
```

</details>

### 6-Layer Verified Technology Stack

| Layer | Technology & Version | Verified Responsibility |
| :--- | :--- | :--- |
| **Spatial UI** | Next.js `16.5.0`, React `18`, TypeScript, Tailwind CSS, MapLibre GL `5.24.1` | 12 App Router views, 3D India extrusion twin, SSR theme/auth guards, CSP headers |
| **Serverless API Bridge** | Next.js Route Handler ([`route.ts`](nteis-app/frontend/src/app/api/v1/[...path]/route.ts)), WebCrypto API | Automatic `/api/v1/*` Vercel runtime bridge + `ES256`/`RS256` JWKS verification when `BACKEND_INTERNAL_URL` is unset |
| **Core Backend** | Python `3.11+`, FastAPI, Pydantic v2, SQLAlchemy `2.0`, Alembic | Deterministic `EmissionEngine`, `StataReader`, RBAC, rate limits, `/metrics`, structured logs |
| **Security & Crypto** | `PyJWT[crypto] 2.15.1`, native `bcrypt 5.1.0` | Mandatory `exp`/`sub`/`kid` checks, SHA-256 bcrypt pre-hash, TTL JWKS cache with `kid`-miss refresh |
| **Authoritative Database** | PostgreSQL `15` + PostGIS `3.3.7`, SQLite (dev/CI), Supabase `dtkanriuvhnoxpqlvzem` | `9` RLS-enforced tables (`FORCE ROW LEVEL SECURITY`), Alembic `0001`–`0003` + paired SQL migrations |
| **IaC & DevSecOps** | Terraform `1.7`, Docker, GitHub Actions, CodeQL `v4`, Trivy, Gitleaks | AWS Multi-AZ VPC, KMS, WAFv2, ALB, ECS Fargate, RDS SSL, FinOps alarms, GHCR SBOM builds |

---

## 3. Interactive 4D Capability Explorer

### Component Lifecycle Readiness Matrix

| Subsystem | Truth Status | Supporting Verification Evidence |
| :--- | :---: | :--- |
| **Vercel Serverless Frontend + `/api/v1` Supabase Bridge** | `DEPLOYED` | Live `READY` deployment [`dpl_GaZuX32nYk7oYpa6yUy4vWyosdyU`](https://nteis-frontend.vercel.app) verified `200 OK` on `/`, `/login`, `/dashboard`, `/api/v1/health`, `/api/v1/health/ready`, `/api/v1/auth/providers` |
| **Supabase PostGIS Schema, 9-Table `FORCE RLS` & Seed** | `DEPLOYED` | Migrations `20261204000001`–`20261208000003` + `seed.sql` applied on project `dtkanriuvhnoxpqlvzem` (`0` security advisor warnings) |
| **Deterministic Multi-Modal Engine & Governance APIs** | `TESTED` | Passes `flake8`, `mypy`, `test_smoke`, `test_verification`, `27` FastAPI API/integration tests, and `149` `ntesis-app` pytest suites |
| **Next.js 16.5 + MapLibre 3D Spatial Prototype UI** | `TESTED` | Passes `npm test` (`3` security/config suites), `tsc --noEmit`, `eslint --max-warnings=0`, and `next build` (`13` routes) |
| **Stata `.dta` Binary Reader (`pyreadstat` / `pandas`)** | `IMPLEMENTED` | Traversal, `.dta` extension, `10 MiB` cap, and SHA-256 checksums tested locally + in Linux CI `backend-ci` |
| **AWS Terraform Multi-AZ Reference Infrastructure** | `IMPLEMENTED` | Validated via `terraform fmt -check` & `terraform validate` in `Enterprise CI` (`iac-validation`); not provisioned to live AWS account |
| **Live National Government Telemetry Feeds** | `PROPOSED` | Disabled by architecture (`LIVE_GOV_DB_ACCESS=false`) pending future institutional authorization |

<details>
<summary><strong>D1–D2 · India 3D Geospatial Twin &amp; Corridor Anchors</strong> — click to explore</summary>

- **Module:** [`india_geospatial.py`](nteis-app/backend/app/services/india_geospatial.py) & [`india-3d-map.tsx`](nteis-app/frontend/src/components/map/india-3d-map.tsx)
- **Capabilities:**
  - Models **36 Indian States & Union Territories** from [`india_states.geojson`](nteis-app/backend/app/data/india_states.geojson) (and synced [`india_states.json`](nteis-app/frontend/src/data/india_states.json) for serverless rendering).
  - Supports transport mode filtering (`all`, `road`, `aviation`, `maritime`), regional scoping, state drilldown summaries, and synthetic `spatial_corridor_anchors` via `GET /api/v1/geospatial/india/*`.
  - Surfaces explicit `data_basis` and `geojson_boundary_note` provenance banners in both API payloads and UI map overlays.

</details>

<details>
<summary><strong>D3 · Deterministic Multi-Modal Emission Engine (Road, Aviation, Maritime &amp; EV Grid)</strong> — click to explore</summary>

- **Module:** [`emission_engine.py`](nteis-app/backend/app/services/emission_engine.py) & harmonized contracts under [`ntesis-app/data/`](ntesis-app/data/)
- **Domain Coverage:**
  - **Road (`POST /api/v1/emissions/calculate/road`)**: Two/Three-Wheelers, Passenger Cars, LCV, HCV, and Bus across `petrol`, `diesel`, `cng`, `cbg`, `e20`, `hybrid`, and `electric` (zero tailpipe `CO2` for EVs).
  - **Upstream EV Grid (`POST /api/v1/emissions/calculate/ev-grid`)**: Independent grid intensity calculation without polluting zero tailpipe attribution.
  - **Aviation (`POST /api/v1/emissions/calculate/aviation`)**: Domestic and International `CO2`, `NOx`, `HC`, and `CO` modeling.
  - **Maritime (`POST /api/v1/emissions/calculate/maritime`)**: Coastal and International `CO2`, `SOx`, `NOx`, and `PM` modeling.
  - Rejects `NaN`, `Inf`, and negative quantities; writes owner-scoped `emission_records` linked to `audit_logs`.

</details>

<details>
<summary><strong>D4 · Temporal Governance, Threshold Alerts, Exports &amp; Hardened Stata Audit</strong> — click to explore</summary>

- **Indicator Registry (`GET /api/v1/indicators`)**: Separately queries normalized indicator series across time windows.
- **Alert Engine (`GET /api/v1/alerts/rules`, `POST /api/v1/alerts/evaluate`, `GET /api/v1/alerts/events`)**: Evaluates synthetic threshold rules over stored records and persists reviewable alert events.
- **Reports & Audit (`GET /api/v1/reports/summary`, `GET /api/v1/reports/export`, `GET /api/v1/audit/logs`)**: Generates `ESTIMATED`-labeled CSV/JSON summaries and RBAC-protected immutable audit trails (`admin`/`analyst`).
- **Stata `.dta` Upload Security ([`stata_reader.py`](nteis-app/backend/app/services/stata_reader.py))**: Blocks path traversal, enforces `.dta` extension and `10 MiB` upload limit, computes SHA-256 file checksums (`compute_sha256`), performs atomic temp writes, sanitizes `NaN`/`Inf`, and extracts schema metadata without executing untrusted payloads.

</details>

<details>
<summary><strong>Full Frontend Routes (12) &amp; Backend API Routers (9)</strong> — click to expand</summary>

| Surface | Verified Routes / Modules |
| :--- | :--- |
| **Next.js 16.5 Pages (`nteis-app/frontend/src/app/`)** | `/`, `/login`, `/dashboard`, `/calculator`, `/india-map`, `/domains`, `/reports`, `/audit`, `/stata`, `/settings` |
| **Next.js Route Handlers** | `/api/health`, `/api/v1/[...path]` (Vercel serverless bridge) |
| **FastAPI Routers (`nteis-app/backend/app/api/v1/`)** | [`health.py`](nteis-app/backend/app/api/v1/health.py), [`auth.py`](nteis-app/backend/app/api/v1/auth.py), [`emissions.py`](nteis-app/backend/app/api/v1/emissions.py), [`geospatial.py`](nteis-app/backend/app/api/v1/geospatial.py), [`indicators.py`](nteis-app/backend/app/api/v1/indicators.py), [`alerts.py`](nteis-app/backend/app/api/v1/alerts.py), [`reports.py`](nteis-app/backend/app/api/v1/reports.py), [`audit.py`](nteis-app/backend/app/api/v1/audit.py), [`stata.py`](nteis-app/backend/app/api/v1/stata.py) |

</details>

---

## 4. Organized Repository Navigator

```text
National-transportation-environmental-intelligence-system/
├── .github/
│   ├── workflows/                  # ci.yml, security-scan.yml, docker-publish.yml, cd-deploy.yml, dependency-review.yml
│   ├── ISSUE_TEMPLATE/             # Bug report & private security advisory routing
│   ├── PULL_REQUEST_TEMPLATE.md    # Governance, boundary, and verification checklist
│   └── dependabot.yml              # Weekly automated monitoring (pip, npm, docker, terraform, actions)
├── docs/
│   ├── assets/                     # Animated 4D SVG hero & architecture banners used by README
│   ├── 00-project-overview/        # Academic submission metadata & boundary overview (PROJECT_CONTEXT.md)
│   ├── 02-requirements/            # Requirement traceability matrix (REQUIREMENT_TRACEABILITY.md)
│   ├── 03-architecture/            # Unified system & data-flow specification (SYSTEM_ARCHITECTURE.md)
│   ├── 04-data/                    # Schema & emission-factor data dictionary (DATA_DICTIONARY.md)
│   ├── 05-security/                # STRIDE/RLS/JWKS threat model (THREAT_MODEL.md)
│   ├── 07-testing/                 # Verification logs & test ledger (TEST_RESULTS.md)
│   └── 10-academic/                # Contribution & viva readiness matrix (PROJECT_STATUS_AND_CONTRIBUTION_MATRIX.md)
├── nteis-app/
│   ├── backend/
│   │   ├── alembic/versions/       # 0001_initial_schema, 0002_governance_alerts, 0003_user_profiles_and_local_users
│   │   ├── app/                    # FastAPI routers (v1/), core config/security, DB bootstrap/Mongo/Supabase, models, services
│   │   ├── tests/                  # Smoke, verification, API RBAC/JWKS, and cloud integration tests (27 pytest)
│   │   ├── Dockerfile              # Hardened non-root Python container
│   │   └── requirements.txt        # Pinned backend dependencies
│   ├── frontend/
│   │   ├── src/                    # App Router pages (12), MapLibre 3D twin, Auth/Experience contexts, serverless bridge
│   │   ├── tests/                  # Node security & CSP config unit tests (`npm test`)
│   │   ├── Dockerfile              # Standalone Next.js 16.5 (node:24-alpine) container
│   │   ├── next.config.js          # Standalone build + safe /api/v1 rewrite when BACKEND_INTERNAL_URL is configured
│   │   └── vercel.json             # Region (`bom1`), CSP, HSTS, X-Frame-Options headers
│   ├── infra/terraform/            # AWS Modular IaC: VPC, KMS/Secrets/WAFv2, ECS Fargate, ALB, RDS SSL, FinOps alarms
│   ├── docker-compose.yml          # Full-stack local container orchestration
│   ├── .env.example                # Safe development-only environment template (no real secrets)
│   └── INTEGRATION_RUNBOOK.md      # Vercel + Supabase + MongoDB Atlas + AWS activation guide
├── ntesis-app/                     # Scientific contracts (`data/emission-factors/*.csv`, schemas), batch pipelines, 149 pytest checks
│   └── apps/                       # Legacy US-centric UI exploration mockups (explicitly deprecated in apps/README.md)
├── supabase/
│   ├── migrations/                 # 20261204000001 .. 20261208000003 (PostGIS 3.3.7 + FORCE RLS on all 9 tables)
│   ├── tests/rls_policy_test.sql   # PostgreSQL RLS policy assertion script run in CI
│   ├── config.toml                 # Supabase auth, storage & PostgreSQL 15 config
│   └── seed.sql                    # Idempotent synthetic factors, corridor anchors & alert rules
├── 00_Cover_and_Submission_Metadata.md .. 99_Annex_D_Enterprise_Engineering_Standard.md  # Formal Submission Dossier
├── CHANGELOG.md · CONTRIBUTING.md · SECURITY.md · CODEOWNERS · Makefile · .gitleaks.toml
└── README.md
```

---

## 5. Live Portal & Quick Start

### Option A: Live Cloud Prototype (Vercel + Supabase `dtkanriuvhnoxpqlvzem`)
- **Live App:** [`https://nteis-frontend.vercel.app`](https://nteis-frontend.vercel.app)
- **Authentication Portal:** [`https://nteis-frontend.vercel.app/login`](https://nteis-frontend.vercel.app/login)
  - Supports **Create Account** and **Sign In** via **Supabase Auth** (ES256 JWKS verified at `/api/v1/[...path]`).
  - Email confirmation is active (`mailer_autoconfirm: false`): confirm your verification email before signing in. New self-registered users default to `viewer` unless promoted via Supabase `app_metadata.role`.
  - Prototype local demo auth is intentionally **disabled** in Vercel production (`prototype_mode: false`, `local_signup_enabled: false`).

### Option B: Docker Compose (Full Local Stack)
```bash
cd nteis-app
cp .env.example .env
docker compose up --build
```
- **Frontend:** `http://localhost:3000` · **Backend API:** `http://localhost:8000` · **OpenAPI Docs (non-prod):** `http://localhost:8000/docs` · **Metrics:** `http://localhost:8000/metrics`

### Option C: Direct Local Development (Dual SQLite/PG + Supabase)
<details>
<summary><strong>Expand Local Python + Next.js Setup &amp; Cloud Runbook Commands</strong></summary>

1. **Backend (`FastAPI`)**
```bash
cd nteis-app/backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate | Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Configure DATABASE_URL (e.g., sqlite:///./nteis_local.db) and SECRET_KEY in .env
uvicorn app.main:app --reload --port 8000
```

2. **Frontend (`Next.js 16.5` / `Node 24`)**
```bash
cd nteis-app/frontend
npm ci
npm run dev
```

3. **Cloud, Database & AWS IaC**
See [`nteis-app/INTEGRATION_RUNBOOK.md`](nteis-app/INTEGRATION_RUNBOOK.md) for Vercel env configuration, Supabase [`migrations/`](supabase/migrations/) + [`seed.sql`](supabase/seed.sql), optional bounded `MONGODB_URI` (`?tls=true`), and AWS Terraform deployment across `dev`, `staging`, and `prod` environments.

</details>

---

## 6. Testing, Security & CI/CD Matrix

### Local Verification Commands (Verified Passing)

```bash
# 1. NTEIS Backend lint, static typing, smoke, verification & API/security suites
cd nteis-app/backend
python -m flake8 app/ tests/ --max-line-length=100 --extend-ignore=E203,W503
python -m mypy app/ --ignore-missing-imports
python -m tests.test_smoke
python -m tests.test_verification
python -m pytest tests/ -v -p no:cacheprovider            # 27 passed

# 2. Platform scientific determinism & data-contract suites (run directories separately)
cd ../../ntesis-app
python -m pytest backend/tests/ -q -o addopts="" -p no:cacheprovider -W default   # 61 passed
python -m pytest tests/ -q -o addopts="" -p no:cacheprovider -W default           # 88 passed

# 3. Frontend security config, TypeScript, ESLint & Next.js production build
cd ../nteis-app/frontend
npm test                  # 3 passed (Node test runner)
npm run typecheck         # tsc --noEmit
npm run lint              # eslint . --max-warnings=0
npm run build             # Next.js 16.5.0 production bundle
```

Root [`Makefile`](Makefile) shortcuts: `make lint` · `make backend-test` · `make frontend-test` · `make test` · `make tf-validate` · `make docker-up`.

### GitHub Actions & DevSecOps Workflows

| Workflow | Latest Verified Run on `main` | Enforced Gates |
| :--- | :---: | :--- |
| [**Enterprise CI**](.github/workflows/ci.yml) | [`completed \| success`](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/ci.yml) | `backend-ci` (`flake8`, `mypy`, OpenAPI contract, SQLite + `149` scientific tests), `frontend-ci` (`tsc`, `eslint`, `npm test`, `npm audit`, `next build`), `database-validation` (`postgis/postgis:15-3.3` Alembic round-trip + Supabase 9-table RLS SQL), `data-quality`, `iac-validation` (`terraform fmt/validate`) |
| [**DevSecOps Security Scan**](.github/workflows/security-scan.yml) | [`completed \| success`](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/security-scan.yml) | CodeQL `v4` (`python` & `javascript-typescript`), Gitleaks full-history secret scan ([`.gitleaks.toml`](.gitleaks.toml)), Trivy FS/IaC (`CRITICAL,HIGH`), Bandit SAST |
| [**Container Build & Publish**](.github/workflows/docker-publish.yml) | [`completed \| success`](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/docker-publish.yml) | Multi-stage backend & frontend image build, Trivy image scan, GHCR `sha-<commit>` publish with SBOM & provenance, optional AWS OIDC ECR push |
| [**Dependency Review**](.github/workflows/dependency-review.yml) | PR Gate | Pull-request CVE & license policy check *(requires GitHub **Dependency graph** enabled under [Repository Security Settings](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/settings/security_analysis))* |
| [**CD Deploy**](.github/workflows/cd-deploy.yml) | Manual Trigger | `workflow_dispatch` release using AWS OIDC and immutable image digests |

---

## 7. Documentation Index, Security & Contribution

<details>
<summary><strong>Academic &amp; Engineering Documentation Suite (docs/) + Ministerial Submission Dossier (00_–99_)</strong></summary>

- **Academic & Technical Blueprint (`docs/`):**
  - [`PROJECT_CONTEXT.md`](docs/00-project-overview/PROJECT_CONTEXT.md) · [`REQUIREMENT_TRACEABILITY.md`](docs/02-requirements/REQUIREMENT_TRACEABILITY.md) · [`SYSTEM_ARCHITECTURE.md`](docs/03-architecture/SYSTEM_ARCHITECTURE.md)
  - [`DATA_DICTIONARY.md`](docs/04-data/DATA_DICTIONARY.md) · [`THREAT_MODEL.md`](docs/05-security/THREAT_MODEL.md) · [`TEST_RESULTS.md`](docs/07-testing/TEST_RESULTS.md) · [`PROJECT_STATUS_AND_CONTRIBUTION_MATRIX.md`](docs/10-academic/PROJECT_STATUS_AND_CONTRIBUTION_MATRIX.md)
- **Standalone Proposal Dossier (Root):**
  - [`00_Cover_and_Submission_Metadata.md`](00_Cover_and_Submission_Metadata.md) · [`01_Executive_Summary.md`](01_Executive_Summary.md) · [`02_Part1_Strategic_Case_and_Policy_Urgency.md`](02_Part1_Strategic_Case_and_Policy_Urgency.md)
  - [`03_Part2_System_Design_and_Methodological_Standards.md`](03_Part2_System_Design_and_Methodological_Standards.md) · [`04_Part3_Governance_and_Compliance.md`](04_Part3_Governance_and_Compliance.md) · [`05_Part4_Implementation_Roadmap_and_Acceptance_Criteria.md`](05_Part4_Implementation_Roadmap_and_Acceptance_Criteria.md)
  - [`99_Annex_A_Risk_Register.md`](99_Annex_A_Risk_Register.md) · [`99_Annex_B_Technical_Stack.md`](99_Annex_B_Technical_Stack.md) · [`99_Annex_C_Requests_for_Action_and_Inquiry_Points.md`](99_Annex_C_Requests_for_Action_and_Inquiry_Points.md) · [`99_Annex_D_Enterprise_Engineering_Standard.md`](99_Annex_D_Enterprise_Engineering_Standard.md)

</details>

- **Security Policy:** Read [`SECURITY.md`](SECURITY.md) — report vulnerabilities privately via GitHub Security Advisories, never in public issues. Never commit `.env`, `.env.local`, `*.db`, `*.tfstate`, or private keys.
- **Change & Architecture Logs:** [`CHANGELOG.md`](CHANGELOG.md) · [`ARCHITECTURE-DECISIONS.md`](nteis-app/ARCHITECTURE-DECISIONS.md) · [`KNOWN-LIMITATIONS.md`](nteis-app/KNOWN-LIMITATIONS.md)
- **Contributing:** Review [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODEOWNERS`](CODEOWNERS), and [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md) before opening pull requests.
