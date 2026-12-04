# NTEIS v0.1 Known Limitations & Scope Boundaries

1. **No Live Government Database Connections (`LIVE_GOV_DB_ACCESS=false`)**:
   - No live integration with VAHAN, SARATHI, PUCC, AIS-140, DGCA, DG Shipping, Sagar Setu, CPCB, or state transport databases exists in v0.1.
2. **Synthetic & Reference Datasets Only (`SYNTHETIC_DATA_ONLY=true`)**:
   - API routes (`/api/v1/emissions/calculate`, `/api/v1/emissions/records`, `/api/v1/emissions/synthetic/generate`, `/api/v1/geospatial/india/*`) accept and return exclusively synthetic estimates tagged `ESTIMATED` and `synthetic: true`.
3. **Production Authentication Readiness**:
   - In-memory prototype accounts (`USERS_DB`) automatically fail closed when `ENVIRONMENT=production` or `PROTOTYPE_MODE=false`. Production deployments require configuring external JWT validation (`SUPABASE_JWT_SECRET` or `AUTH_JWKS_URL`) or a dedicated identity provider.
4. **Pending Cloud Account Activations**:
   - Live Supabase schema push/RLS execution and live MongoDB Atlas cluster checks require authenticated cloud credentials (`supabase` login / `MONGODB_URI` allowlisting).
   - Live AWS ECS/RDS/ALB deployment (`AWS_DEPLOY_ROLE_ARN`, `ECR_REGISTRY`) is provisioned via Terraform on explicit approval; Vercel `BACKEND_INTERNAL_URL` must point to the deployed FastAPI origin once live.
5. **Local Toolchain Absences vs CI**:
   - `terraform`, `trivy`, `psql`, `supabase`, and `mongosh` binaries are absent in the local Windows workstation environment and execute cleanly inside `.github/workflows/ci.yml` and `.github/workflows/security-scan.yml` Linux runners.
