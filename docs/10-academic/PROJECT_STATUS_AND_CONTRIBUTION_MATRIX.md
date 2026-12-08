# NTEIS — Academic Status & Contribution Matrix (Semester VII)

## 1. Team & Governance Attribution

| Member Role | Identity / Git Record | Attributed Modules Verified in Repository |
| :--- | :--- | :--- |
| **Project Lead / Architecture & Documentation Coordination** | `Ravi Ranjan Singh` (verified Git commit history) | Unified FastAPI backend architecture, `EmissionEngine`, `IndiaGeospatialService`, Indicator & Alert governance routes, Next.js 16 + MapLibre 3D frontend, AWS Terraform modular IaC, Supabase PostgreSQL/PostGIS RLS schema, CI/DevSecOps workflows, and academic documentation (`docs/`) |
| **Team Member 2** | `[To be verified from university records]` | `[Pending verified faculty/department allocation record]` |
| **Team Member 3** | `[To be verified from university records]` | `[Pending verified faculty/department allocation record]` |
| **Faculty Guide** | `[To be verified from university records]` | `[Sarala Birla University, Department of Computer Science and Applications]` |

---

## 2. Component Readiness Matrix (Semantic Truth Status)

| Subsystem | Current Status | Rationale / Evidence |
| :--- | :--- | :--- |
| **Deterministic Multi-Domain Calculation Engine** (`Road`, `Aviation`, `Maritime`, `EV Grid`) | `TESTED` | Verified via `nteis-app/backend` (`26` tests + `test_smoke` + `test_verification`) & `ntesis-app` (`149` tests) |
| **Unified Scientific Contracts & Python Pipelines** | `TESTED` | CSV emission factors, JSON schemas, and SQLite ingestion/seed verified |
| **RBAC, Owner Isolation, Alerts, Reports & Audit APIs** | `TESTED` | Tested end-to-end with SQLite dependency override (`TestClient`) and Supabase RLS SQL assertions |
| **Next.js 16 + MapLibre 3D Spatial Prototype UI** | `TESTED` | `npm test`, `typecheck`, `lint` (`0` warnings), and `next build` (`13` routes) passed |
| **Stata `.dta` Binary Reader (`pyreadstat` / `pandas`)** | `IMPLEMENTED` | Lazy import + SHA-256 + traversal security tested on Windows; binary `.dta` C-extension execution runs in Linux/Docker CI |
| **PostgreSQL 15 / PostGIS `0002` Alembic & Supabase Migrations** | `IMPLEMENTED` | Authored cleanly; awaits Linux CI `database-validation` (`postgis/postgis:15-3.3`) execution |
| **AWS Terraform Infrastructure (`nteis-app/infra/terraform/`)** | `IMPLEMENTED` | Modular IaC updated (`http_dev_fallback`, `BACKEND_INTERNAL_URL`, `enable_redis_cache`); no AWS resources provisioned locally |
| **Live Government Data Feeds (`VAHAN`, `DGCA`, `DG Shipping`, `CPCB`)** | `PROPOSED` (Disabled in v0.2) | Intentionally blocked via `LIVE_GOV_DB_ACCESS=false` per academic governance boundaries |
| **Real-Time National Telemetry & Predictive AI Forecasting** | `PROPOSED` | Out of v0.2 prototype scope; future institutional research track |

---

## 3. Semester VII Viva / Review Verification Checklist

- Confirm `Team Member 2`, `Team Member 3`, and `Faculty Guide` names against Sarala Birla University synopsis/register before final PDF binding.
- Trigger GitHub Actions `ci.yml` and `security-scan.yml` after approved push to verify Linux CI `flake8`, `mypy`, `terraform validate`, PostgreSQL `alembic` + `psql` RLS tests, and Trivy scans.
- Apply `supabase/migrations/20261208000002_nteis_governance_indicators_alerts.sql` to remote Supabase project `dtkanriuvhnoxpqlvzem` only with explicit team authorization.
