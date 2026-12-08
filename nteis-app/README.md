# NTEIS Application Stack (`nteis-app`)

**Prototype v0.2 — Synthetic Data Only — Not a Government System**

NTEIS is an academic engineering prototype for a unified national environmental intelligence and decision-support platform across **Road**, **Aviation**, and **Maritime** transportation (plus separate upstream **EV Grid** intensity accounting).

> See the root [`README.md`](../README.md) for the full 4D architecture overview, live CI/CD badges, academic metadata, and testing matrix.

## Core Mission

**Measure. Monitor. Reduce.**

## Critical Boundaries (Mandatory)

- NTEIS is **NOT** an approved Government of India system (`LIVE_GOV_DB_ACCESS=false`).
- NTEIS is **NOT** a mass citizen surveillance or private-vehicle tracking platform.
- NTEIS does **NOT** generate penalties, challans, compliance notices, or automated enforcement.
- NTEIS v0.2 operates strictly on synthetic records and documented factor tables (`SYNTHETIC_DATA_ONLY=true`).
- All outputs are labelled **`ESTIMATED`** (or `MODELLED`), never `MEASURED`, with GHGs (`CO2`, `CH4`, `N2O`) reported separately from local air pollutants (`NOx`, `PM`, `SOx`, `HC`, `CO`).

## Stack Overview

- **Frontend (`frontend/`):** Next.js `16.5.0`, React `18`, TypeScript, MapLibre GL `5.24.1`, plus Vercel serverless `/api/v1/[...path]` bridge (`WebCrypto ES256 JWKS` + Supabase PostgREST RLS).
- **Backend (`backend/`):** Python `3.11+`, FastAPI, `PyJWT[crypto] 2.15.1`, native `bcrypt 5.1.0`, SQLAlchemy `2.0`, Alembic (`0001`–`0003`), deterministic `EmissionEngine`, `IndiaGeospatialService`, and hardened `StataReader`.
- **Database (`../supabase/`):** PostgreSQL `15` + PostGIS `3.3.7` with `FORCE ROW LEVEL SECURITY` across all `9` domain/auth tables, paired with local SQLite auto-bootstrap for offline dev.
- **Infrastructure (`infra/terraform/` & Docker):** Multi-stage non-root containers (`docker-compose.yml`) and AWS modular Terraform `1.7` IaC.

## Quick Start

- **Live Vercel Portal:** [`https://nteis-frontend.vercel.app`](https://nteis-frontend.vercel.app) ([Login / Signup](https://nteis-frontend.vercel.app/login))
- **Cloud Integration Runbook:** [`INTEGRATION_RUNBOOK.md`](INTEGRATION_RUNBOOK.md)
- **Full-Stack Docker:**

```bash
cp .env.example .env
docker compose up --build
```

- **Backend API:** `http://localhost:8000` (`GET /api/v1/health/ready`, non-prod `/docs`, `/metrics`)
- **Frontend:** `http://localhost:3000`
