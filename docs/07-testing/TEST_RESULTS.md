# NTEIS — Verification & Test Results (`v0.2.0-prototype`)

All results below reflect commands executed directly against the current repository working tree on Windows (`Python 3.14.10`, `Node.js`, `npm`), paired with transparent disclosure of checks requiring Linux GitHub Actions runners.

---

## 1. Locally Executed Verification Summary

| Component | Command Executed | Observed Result | Scope & Conditions |
| :--- | :--- | :--- | :--- |
| **`nteis-app/backend` Smoke** | `python -m tests.test_smoke` (`DATABASE_URL=sqlite:///./test_ci_nteis.db`) | **PASSED** (`exit 0`) | Verified FastAPI app load, routes, `EmissionEngine`, and synthetic dataset helper |
| **`nteis-app/backend` Verification** | `python -m tests.test_verification` (`DATABASE_URL=sqlite:///./test_ci_nteis.db`) | **PASSED** (`exit 0`) | Verified deterministic emission engine and synthetic prototype generator |
| **`nteis-app/backend` OpenAPI Check** | Inline Python assertion checking `/api/v1/health/ready` and `/api/v1/geospatial/india/states` | **PASSED** (`exit 0`) | Verified OpenAPI route registration |
| **`nteis-app/backend` API & Security Suite** | `python -m pytest tests/ -v -p no:cacheprovider` (`DATABASE_URL=sqlite:///./test_ci_nteis.db`) | **27 passed, 0 failed** (`7.51s`) | Tested against SQLite + TestClient (`test_api.py`, `test_integrations.py`, `test_verification.py`), including E20, EV grid, JWKS 300s rotation, local signup/login + Supabase ES256 JWKS auth, owner isolation, indicators, alerts, CSV/JSON reports, audit RBAC, and SQL RLS assertions |
| **`nteis-app/backend` Live SQLite + Supabase Config Probe** | `with TestClient(app)` against local `nteis_local.db` & `.env` | **PASSED** (`exit 0`) | Verified `/api/v1/health/ready` (`database=connected`, `supabase=configured`), `/api/v1/auth/providers`, prototype logins (`admin`, `analyst`), seeded counts (`91` factors, `23` anchors, `3` alert rules, `2` prototype accounts), and Supabase project `dtkanriuvhnoxpqlvzem` RLS + seed query |
| **`ntesis-app/backend` Suite** | `python -m pytest backend/tests/ -q -o addopts="" -p no:cacheprovider -W default --tb=short` | **61 passed, 0 failed** (`0.08s`) | Core domain emission engines, schemas, and backend unit checks |
| **`ntesis-app` Platform Suite** | `python -m pytest tests/ -q -o addopts="" -p no:cacheprovider -W default --tb=short` | **88 passed, 0 failed** (`0.13s`) | Scientific validation, data-quality checks, RAG read-only boundary, and safety filters |
| **CSV & JSON Data Contracts** | Python validation across `road`, `aviation`, `maritime` factor CSVs & schemas | **PASSED** (`exit 0`) | Verified JSON validity and non-empty factor tables |
| **`nteis-app/frontend` Security Config Tests** | `npm test` (`node --test tests/*.test.mjs`) | **3 passed, 0 failed** | Verified `vercel.json` headers/CSP, `next.config.js` local proxy & `VERCEL=1` non-private fallback (`[]`), and zero server secrets / dev password leaks / imperative nav in `src/` |
| **`nteis-app/frontend` TypeScript** | `npm run typecheck` (`tsc --noEmit`) | **PASSED** (`exit 0`) | Strict TypeScript verification |
| **`nteis-app/frontend` ESLint** | `npm run lint` (`eslint . --max-warnings=0`) | **PASSED** (`exit 0`) | Zero errors, zero warnings |
| **`nteis-app/frontend` Production & Vercel Build** | `npm run build` & `VERCEL=1 node .next/standalone/server.js` probe | **PASSED** (`exit 0`) | Built all `14` routes including dynamic `/api/v1/[...path]`; local standalone Vercel probe verified `200 OK` on `/api/v1/health`, `/api/v1/auth/providers`, and `/api/v1/health/ready` (`supabase: "healthy"`) |

---

## 2. Checks Delegated to Linux CI Runners (`.github/workflows/`)

The following checks could **not** be executed directly on the local Windows workstation and must pass in GitHub Actions (`ci.yml` / `security-scan.yml`):
1. `flake8 app/ tests/ --max-line-length=100 --extend-ignore=E203,W503` and `mypy app/ --ignore-missing-imports` (`flake8`/`mypy` not installed locally; manual line-length verification confirmed `0` lines `> 100` chars across `nteis-app/backend/`).
2. `database-validation`: `alembic upgrade head && alembic downgrade base && alembic upgrade head` and `psql` execution of `supabase/migrations/*.sql`, `seed.sql`, and `rls_policy_test.sql` against `postgis/postgis:15-3.3` (Docker Linux daemon offline locally).
3. `iac-validation`: `terraform fmt -check -recursive` and `terraform validate` (`terraform` CLI not installed locally).
4. `trivy-fs-iac`, `secret-scan` (`Gitleaks`), `codeql`, and binary `.dta` parsing via `pandas`/`pyreadstat` (blocked on Windows by Windows Application Control policy on unsigned native binaries/C extensions).
