# NTEIS — National Transportation Environmental Intelligence System

> **Prototype v0.1 · Synthetic Data Only · Not an Approved Government of India System**  
> **Core Mission:** **Measure. Monitor. Reduce.**

[![Enterprise CI](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/ci.yml/badge.svg)](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/ci.yml)
[![DevSecOps Security Scan](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/security-scan.yml/badge.svg)](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/security-scan.yml)
[![Container Build & Publish](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/docker-publish.yml/badge.svg)](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/actions/workflows/docker-publish.yml)

---

## Table of Contents

- [1. Overview](#1-overview)
- [2. Mandatory Governance & Prototype Boundaries](#2-mandatory-governance--prototype-boundaries)
- [3. System Architecture & Data Ownership](#3-system-architecture--data-ownership)
- [4. Repository Structure](#4-repository-structure)
- [5. Key Implemented Capabilities](#5-key-implemented-capabilities)
- [6. Quick Start (Local Development & Docker)](#6-quick-start-local-development--docker)
- [7. Cloud, Database & IaC Setup](#7-cloud-database--iac-setup)
- [8. Testing & Verification Commands](#8-testing--verification-commands)
- [9. CI/CD & Security Governance](#9-cicd--security-governance)
- [10. Security & Contribution](#10-security--contribution)

---

## 1. Overview

**NTEIS** is a federated environmental intelligence engineering prototype designed to calculate, audit, and visualize multi-modal transportation emissions across **Road**, **Aviation**, and **Maritime** transport in India.

It pairs a deterministic Python FastAPI calculation engine and India 3D geospatial service with a responsive Next.js 16.5 spatial interface, PostgreSQL/PostGIS/Supabase schema & Row Level Security (RLS), optional bounded MongoDB Atlas metadata persistence, and AWS Terraform Infrastructure as Code.

---

## 2. Mandatory Governance & Prototype Boundaries

Every module enforces strict technical and policy guardrails:

| Guardrail | Enforcement Status |
| :--- | :--- |
| **Government Authorization** | **Not** an official Government of India system (`LIVE_GOV_DB_ACCESS=false`). Zero live integration with VAHAN, SARATHI, PUCC, AIS-140, DGCA, DG Shipping, Sagar Setu, or CPCB. |
| **Synthetic Data Only** | Enforced via config (`PROTOTYPE_MODE=true`, `SYNTHETIC_DATA_ONLY=true`) and API validation (`source_dataset == "synthetic"`). |
| **No Citizen Surveillance** | No universal private-vehicle tracking, no citizen PII storage, and no location tracking. |
| **No Automated Enforcement** | Outputs are strictly labelled **`ESTIMATED`** (or `MODELLED`), never `MEASURED`, and are not conclusive evidence of legal violations. |
| **Deterministic Calculations** | Emission estimates come from versioned deterministic factor tables (`EmissionEngine`), never from generative/LLM outputs. |

---

## 3. System Architecture & Data Ownership

```mermaid
flowchart LR
    User["Analyst / Reviewer Browser"] --> Vercel["Next.js 16.5 Frontend (Vercel / ECS)"]
    Vercel -->|"/api/v1/* proxy rewrite"| FastAPI["FastAPI Backend (ECS Fargate / Docker)"]
    FastAPI -->|"Authoritative relational & spatial store"| PG["PostgreSQL 15/17 + PostGIS (Supabase RLS / AWS RDS)"]
    FastAPI -.->|"Optional bounded document metadata"| Mongo["MongoDB Atlas (ingestion_manifests, methodology_documents)"]
    FastAPI -->|"Encrypted dataset artifacts"| S3["AWS S3 / Supabase Private Storage"]
```

| Layer | Technology | Owned Scope |
| :--- | :--- | :--- |
| **Frontend** | Next.js 16.5 (App Router), React 18, TypeScript, Tailwind CSS, MapLibre GL JS `5.24` | Spatial Glassmorphic UI, India 3D Map, Calculator, Stata `.dta` Upload UI, Settings telemetry |
| **Backend API** | Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic | `PyJWT` Auth + `bcrypt` pre-hash, RBAC, Deterministic `EmissionEngine`, India Geospatial API, Stata Inspector, `/metrics` |
| **Primary DB** | PostgreSQL + PostGIS (`Alembic` + `supabase/migrations/`) | `emission_factors`, `emission_records`, `spatial_corridor_anchors`, `audit_logs` with `FORCE ROW LEVEL SECURITY` |
| **Document DB (Optional)** | MongoDB Atlas ([`mongo.py`](nteis-app/backend/app/db/mongo.py)) | Strictly bounded to `ingestion_manifests` and `methodology_documents` (server-only `MONGODB_URI`) |
| **Infrastructure** | Terraform `1.7` (`nteis-app/infra/terraform/`), Docker, GitHub Actions | Multi-AZ VPC + Flow Logs, WAFv2 + logs, KMS CMK, ALB + ECS Fargate Autoscaling, S3 access logging, RDS SSL + IAM auth, FinOps alarms |

---

## 4. Repository Structure

```text
National-transportation-environmental-intelligence-system/
├── .github/
│   ├── workflows/                 # ci.yml, security-scan.yml, docker-publish.yml, cd-deploy.yml, dependency-review.yml
│   ├── ISSUE_TEMPLATE/            # Structured bug report & private security advisory routing
│   ├── PULL_REQUEST_TEMPLATE.md   # Governance, boundary, and test verification checklist
│   └── dependabot.yml             # Automated weekly dependency monitoring (pip, npm, docker, terraform, actions)
├── nteis-app/
│   ├── backend/
│   │   ├── alembic/               # Database migrations (0001_initial_schema.py)
│   │   ├── app/
│   │   │   ├── api/v1/            # auth, emissions, geospatial, health, stata endpoints
│   │   │   ├── core/              # Settings (TLS/secret validators) & JWT security helpers
│   │   │   ├── data/              # Simplified 36-State/UT India GeoJSON (`india_states.geojson`)
│   │   │   ├── db/                # SQLAlchemy session, Supabase client helper, bounded Mongo adapter
│   │   │   ├── models/            # ORM models (`emission_factors`, `emission_records`, `audit_logs`)
│   │   │   ├── schemas/           # Pydantic request/response schemas
│   │   │   └── services/          # EmissionEngine, IndiaGeospatial, StataReader, SyntheticData
│   │   ├── tests/                 # Smoke, verification, API security, and cloud integration tests
│   │   ├── Dockerfile             # Non-root production container
│   │   └── requirements.txt       # Pinned Python dependencies
│   ├── frontend/
│   │   ├── src/
│   │   │   ├── app/               # Routes: /, /login, /dashboard, /calculator, /india-map, /stata, /settings, /api/health
│   │   │   ├── components/        # AppShell, India3DMap (MapLibre GL), spatial motion & UI primitives
│   │   │   ├── contexts/          # AuthContext (JWT expiry guard) & ExperienceContext (motion/theme)
│   │   │   └── lib/               # Typed Axios API client & particle/motion engines
│   │   ├── Dockerfile             # Standalone Next.js multi-stage container
│   │   ├── next.config.js         # Standalone build + `/api/v1/*` proxy rewrite
│   │   └── vercel.json            # Vercel deployment region (`bom1`) and security headers
│   ├── infra/terraform/           # Modular AWS IaC: network, security, data, compute, finops, environments/
│   ├── docker-compose.yml         # Local full-stack orchestration
│   ├── .env.example               # Development-only env template (no real credentials)
│   ├── INTEGRATION_RUNBOOK.md     # Vercel + Supabase + MongoDB Atlas + AWS activation guide
│   └── README.md                  # Application quick overview
├── ntesis-app/                    # Scientific verification suites, synthetic reference factors, ETL & AI safety tests
├── supabase/
│   ├── migrations/                # 20261204000001_nteis_core_postgis_rls.sql (PostGIS + FORCE RLS + Storage)
│   ├── config.toml                # Supabase auth/storage/PostgreSQL 15 configuration
│   └── seed.sql                   # Idempotent synthetic seed factors and corridor anchors
├── CODEOWNERS                     # Repository review governance (@Hellthefox808)
├── SECURITY.md                    # Vulnerability disclosure policy
└── .gitignore                     # Excludes .env files, local tooling artifacts, state files, and build caches
```

---

## 5. Key Implemented Capabilities

- **Deterministic Multi-Modal Engine** ([`emission_engine.py`](nteis-app/backend/app/services/emission_engine.py)):
  - Road (Two/Three-Wheelers, Passenger Cars, LCV, HCV, Bus across Petrol, Diesel, CNG, CBG, Hybrid, Electric with zero tailpipe CO2 for EVs).
  - Aviation (Domestic & International CO2/NOx factors) & Maritime (Coastal & International CO2/SOx/NOx factors).
- **India 3D Geospatial Twin** ([`india_geospatial.py`](nteis-app/backend/app/services/india_geospatial.py) & [`india-3d-map.tsx`](nteis-app/frontend/src/components/map/india-3d-map.tsx)):
  - Interactive 3D MapLibre extrusion of all 36 Indian States & Union Territories filtered by transport mode and region, plus multimodal freight/air/maritime hubs and state drilldown metrics.
- **Hardened Stata `.dta` Dataset Reader** ([`stata_reader.py`](nteis-app/backend/app/services/stata_reader.py)):
  - Path-traversal defense, `.dta` extension validation, 10 MiB upload ceiling, atomic temp-file writes, metadata-only schema extraction, and JSON-safe NaN/Inf sanitization.
- **Enterprise Auth & Observability** ([`security.py`](nteis-app/backend/app/core/security.py), [`main.py`](nteis-app/backend/app/main.py)):
  - `PyJWT` validation (`exp`, `iat`, `jti`, `iss`, `aud`), native `bcrypt` SHA-256 pre-hashing, non-prod gating for prototype accounts, bounded per-IP login rate limits, explicit CORS header allowlist, structured JSON request logging with `X-Correlation-ID`, Prometheus `/metrics`, and strict security headers.

---

## 6. Quick Start (Local Development & Docker)

### Option A: Docker Compose (Full Stack)

```bash
cd nteis-app
cp .env.example .env
docker compose up --build
```

- **Frontend:** `http://localhost:3000`
- **Backend API:** `http://localhost:8000`
- **OpenAPI Docs (non-prod only):** `http://localhost:8000/docs`
- **Prometheus Metrics:** `http://localhost:8000/metrics`

### Option B: Direct Local Services

**1. Backend (FastAPI)**
```bash
cd nteis-app/backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate | Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
# Configure DATABASE_URL and SECRET_KEY in .env (see nteis-app/.env.example)
uvicorn app.main:app --reload --port 8000
```

**2. Frontend (Next.js 16.5 / Node 24)**
```bash
cd nteis-app/frontend
npm ci
npm run dev
```

---

## 7. Cloud, Database & IaC Setup

Full step-by-step cloud integration guidance lives in [nteis-app/INTEGRATION_RUNBOOK.md](nteis-app/INTEGRATION_RUNBOOK.md):

- **Vercel:** Set Project **Root Directory** to `nteis-app/frontend`, set server env var `BACKEND_INTERNAL_URL` (pointing to your backend ALB/gateway origin), and keep `NEXT_PUBLIC_API_URL=/api/v1`.
- **Supabase:** Live prototype project `dtkanriuvhnoxpqlvzem` provisioned with [20261204000001_nteis_core_postgis_rls.sql](supabase/migrations/20261204000001_nteis_core_postgis_rls.sql) + [seed.sql](supabase/seed.sql) (`PostGIS 3.3.7`, `FORCE ROW LEVEL SECURITY`, private `nteis-stata-uploads` bucket). Never expose `SUPABASE_SECRET_KEY` to `NEXT_PUBLIC_*`.
- **MongoDB Atlas (Optional):** Set `MONGODB_URI` (`mongodb+srv://...` or explicit `?tls=true` required in staging/prod) only if document-level `ingestion_manifests` or `methodology_documents` tracking is desired. Leaves cleanly disabled otherwise (`integrations.mongodb: "disabled"`).
- **AWS Terraform:** Deploy VPC, WAFv2, KMS CMK, RDS PostgreSQL 15 (`rds.force_ssl=1`), Redis, S3, ECS Fargate, and FinOps SNS alerts from `nteis-app/infra/terraform/environments/{dev,staging,prod}.tfvars` with a configured encrypted S3 remote backend.

---

## 8. Testing & Verification Commands

```bash
# 1. NTEIS Backend smoke, API, security, and cloud integration contracts
cd nteis-app/backend
python -m tests.test_smoke
python -m pytest tests/ -v -p no:cacheprovider

# 2. NTESIS scientific determinism, EV zero-tailpipe, and data quality suites
cd ../../ntesis-app
python -m pytest backend/tests/ -q -o addopts="" -p no:cacheprovider -W default
python -m pytest tests/ -q -o addopts="" -p no:cacheprovider -W default

# 3. Frontend static typecheck, ESLint, and production build
cd ../nteis-app/frontend
npm run typecheck
npm run lint
npm run build
```

---

## 9. CI/CD & Security Governance

All pushes and pull requests to `main` are verified through [GitHub Actions](.github/workflows/):
- [`ci.yml`](.github/workflows/ci.yml) — Python flake8/mypy/pytest, scientific dataset contract checks, PostgreSQL/PostGIS Alembic + Supabase SQL migration verification, Next.js build, and Terraform fmt/validate.
- [`security-scan.yml`](.github/workflows/security-scan.yml) — CodeQL `@v4` (`python` & `javascript-typescript`), Gitleaks full-history secret scanning, Trivy filesystem/IaC SARIF (`CRITICAL,HIGH`), and Bandit SAST.
- [`docker-publish.yml`](.github/workflows/docker-publish.yml) — Multi-stage image build, Trivy image scan, immutable `sha-<commit>` GHCR publish with SBOM & provenance, and optional OIDC AWS ECR push.
- [`dependency-review.yml`](.github/workflows/dependency-review.yml) — Pull-request license and CVE severity gate.
- [`cd-deploy.yml`](.github/workflows/cd-deploy.yml) — Manual `workflow_dispatch` release using AWS OIDC and immutable image digests.

---

## 10. Security, ADRs & Known Limitations

- Review [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) before opening pull requests or reporting vulnerabilities (use private GitHub Security Advisories rather than public issues).
- Review [CHANGELOG.md](CHANGELOG.md), [ARCHITECTURE-DECISIONS.md](nteis-app/ARCHITECTURE-DECISIONS.md), and [KNOWN-LIMITATIONS.md](nteis-app/KNOWN-LIMITATIONS.md) for v0.1 scope, ADRs, and live-government isolation boundaries.
- Review [CODEOWNERS](CODEOWNERS) and [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md) before opening pull requests.
- Never commit `.env` files, API tokens, database credentials, `*.tfstate`, or private keys.
