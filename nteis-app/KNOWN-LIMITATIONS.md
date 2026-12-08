# NTEIS v0.1 Known Limitations & Scope Boundaries

1. **No Live Government Database Connections (`LIVE_GOV_DB_ACCESS=false`)**:
   - No live integration with VAHAN, SARATHI, PUCC, AIS-140, DGCA, DG Shipping, Sagar Setu, CPCB, or state transport databases exists in v0.1.
2. **Synthetic & Reference Datasets Only (`SYNTHETIC_DATA_ONLY=true`)**:
   - API routes (`/api/v1/emissions/calculate`, `/api/v1/emissions/records`, `/api/v1/emissions/synthetic/generate`, `/api/v1/geospatial/india/*`) accept and return exclusively synthetic estimates tagged `ESTIMATED` and `synthetic: true`.
3. **Production Authentication Readiness**:
   - In-memory prototype accounts (`USERS_DB`) automatically fail closed when `ENVIRONMENT=production` or `PROTOTYPE_MODE=false`. Production deployments require configuring external JWT validation (`SUPABASE_JWT_SECRET` or `AUTH_JWKS_URL`) or a dedicated identity provider.
4. **Cloud Environment Activation & Remaining External Gates**:
   - **Supabase (`dtkanriuvhnoxpqlvzem`)**: Live PostgreSQL + PostGIS `3.3.7` schema, `FORCE ROW LEVEL SECURITY` policies, seed data, and private `nteis-stata-uploads` storage bucket are provisioned and verified.
   - **MongoDB Atlas (Optional)**: Organization-level AI MCP access is currently disabled across the owner's Atlas organizations; set server-only `MONGODB_URI` (`mongodb+srv://...` or `?tls=true`) when activating bounded metadata persistence.
   - **AWS ECS/RDS/ALB (`cd-deploy.yml`)**: Reference Terraform IaC is validated (`1.7.5`); live provisioning requires configuring `AWS_DEPLOY_ROLE_ARN` and `ECR_REGISTRY` in GitHub Environments and pointing Vercel `BACKEND_INTERNAL_URL` to the deployed ALB origin.
5. **Local Windows Workstation Toolchain vs Linux CI**:
   - Full `mypy`, `trivy` FS/image scans, `gitleaks`, `codeql`, `bandit`, and PostgreSQL `psql` migration/RLS verification run inside `.github/workflows/` Ubuntu runners; Windows App Control restricts unsigned local binaries (`trivy`, `mypy` compiled extensions).

6. **Optional ElastiCache Redis Disabled in Default Infrastructure Profiles**:
   - Terraform variable `enable_redis_cache` defaults to `false` (`dev.tfvars` sets `enable_redis_cache = false`) because the current FastAPI backend does not yet connect to Redis.
7. **Schematic Geospatial State Geometry & Static Prototype Profiles**:
   - The 3D India map (`/api/v1/geospatial/india/states`) renders stylized state polygons paired with synthetic emissions and multimodal hubs; `data_basis` and `geojson_boundary_note` explicitly mark polygons as illustrative prototype geometry rather than Survey of India cadastral boundaries.
8. **Academic Team Records & Local CI Tooling Coverage**:
   - Only `Ravi Ranjan Singh` is recorded in repository history; Team Members 2 & 3 and Faculty Guide details remain `[To be verified from university records]`. Local `flake8`, `mypy`, `terraform`, PostgreSQL `alembic` round-trip, `psql` RLS verification, and Trivy scans require Linux CI runners (`.github/workflows/`).
