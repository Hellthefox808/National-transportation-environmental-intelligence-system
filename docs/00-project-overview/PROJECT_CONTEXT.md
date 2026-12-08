# NTEIS — Project Context & Academic Overview

**Project Title:** National Transportation Environmental Intelligence System (NTEIS): A Unified Environmental Intelligence and Decision-Support Platform for Road, Aviation and Maritime Transportation  
**Prototype Version:** `0.2.0-prototype`

---

## 1. Academic Submission Metadata

| Field | Verified Record |
| :--- | :--- |
| **Institution** | Sarala Birla University, Ranchi |
| **Department** | Department of Computer Science and Applications |
| **Programme** | B.Tech. Computer Science and Engineering (Specialisation: Data Science and Cloud Computing) |
| **Academic Session / Batch** | 2026–2027 (Batch 2023–2027, Semester VII) |
| **Project Duration** | 20 August 2026 – 5 December 2026 |
| **Team Size** | 3 Members |
| **Project Lead / Architecture & Documentation** | Ravi Ranjan Singh |
| **Team Member 2** | `[To be verified from university records]` |
| **Team Member 3** | `[To be verified from university records]` |
| **Faculty Guide** | `[To be verified from university records]` |

---

## 2. Core Purpose & System Identity

NTEIS is an academic prototype decision-support platform designed to organize, compute deterministically, visualize geospatially, and audit synthetic transportation environmental indicators across **Road**, **Aviation**, and **Maritime** domains within a single analytical architecture.

### Non-Negotiable Scope & Truth Boundaries
- **Academic Prototype Status:** NTEIS is an academic research and engineering prototype, **not** an official Government of India platform and **not** connected to national transport or pollution telemetry feeds (`LIVE_GOV_DB_ACCESS=false`).
- **Synthetic & Reference Data Only (`SYNTHETIC_DATA_ONLY=true`):** All calculations, geospatial extrusions, threshold evaluations, and CSV/JSON exports are labeled `ESTIMATED` and accept only synthetic prototype inputs (`source_dataset` in `{"synthetic", "synthetic_prototype_v0.1"}`).
- **Separation of Indicators:** Greenhouse gas (`CO2`, `CH4`, `N2O`) figures and local air pollutants (`NOx`, `PM`, `SOx`, `HC`, `CO`) are reported separately and never combined into a single composite index. Electric vehicle tailpipe `CO2` is strictly `0`, while upstream charging electricity `CO2` is tracked separately via `POST /api/v1/emissions/calculate/ev-grid`.
- **Evidence-Based Claim Control:** Every module uses explicit engineering lifecycle statuses (`IDEA`, `RESEARCHED`, `SPECIFIED`, `PROPOSED`, `DESIGNED`, `IN DEVELOPMENT`, `IMPLEMENTED`, `INTEGRATED`, `TESTED`, `VALIDATED`, `DEPLOYED`, `PRODUCTION-READY`).

---

## 3. Repository Layout Summary

| Directory | Role | Status |
| :--- | :--- | :--- |
| [`nteis-app/backend/`](../../nteis-app/backend/) | Primary FastAPI modular monolith API, deterministic `EmissionEngine`, indicator registry, alerts, audit, reports, Stata inspection, India 3D geospatial services, and Alembic migrations | `TESTED` (SQLite API suite); `IMPLEMENTED` (PostgreSQL/Alembic Linux CI) |
| [`nteis-app/frontend/`](../../nteis-app/frontend/) | Next.js 16.5.0 + MapLibre GL 5.24.1 spatial UI (`/dashboard`, `/calculator`, `/india-map`, `/domains`, `/reports`, `/audit`, `/stata`, `/settings`, `/login`) | `TESTED` (`npm test`, `typecheck`, `lint`, `build`) |
| [`nteis-app/infra/terraform/`](../../nteis-app/infra/terraform/) | Reference AWS modular IaC (VPC, KMS/Secrets/WAFv2, ECS Fargate, ALB, RDS PostgreSQL, optional ElastiCache Redis, S3, FinOps alarms) | `IMPLEMENTED` (pending `terraform fmt/validate` in Linux CI) |
| [`supabase/`](../../supabase/) | Supabase PostgreSQL 15 + PostGIS `3.3.7` SQL migrations, RLS policies, seed data, and RLS SQL verification script | `IMPLEMENTED` (live Supabase v0.1 schema applied; v0.2 migration verified statically, pending `psql` Linux CI run) |
| [`ntesis-app/`](../../ntesis-app/) | Scientific domain contracts (`data/emission-factors/*.csv`, `data/schemas/*.json`), Python batch ingestion/validation pipelines, RAG/safety modules, and platform test suites | `TESTED` (149 pytest checks + contract validation) |
| [`ntesis-app/apps/`](../../ntesis-app/apps/) | Early US-centric UI exploration mockups superseded by `nteis-app/frontend/` | `DEPRECATED PROTOTYPE MOCKUPS` |
