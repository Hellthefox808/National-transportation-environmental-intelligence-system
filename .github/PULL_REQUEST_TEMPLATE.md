## Summary
<!-- Describe the change, affected NTEIS subsystem, and linked issue. -->

## Verification Checklist
- [ ] **Prototype Boundary**: Preserves `SYNTHETIC_DATA_ONLY=true` and `LIVE_GOV_DB_ACCESS=false` (no fabricated government integration).
- [ ] **Security & Secrets**: Zero secrets, `.env` files, tokens, or connection strings committed; RBAC and RLS policies verified.
- [ ] **Tests & Checks**: Backend `pytest` / `test_smoke.py`, frontend `typecheck` / `lint` / `build`, and SQL/IaC validation pass locally or in CI.
- [ ] **Migrations & Contracts**: Alembic and `supabase/migrations/` remain additive, indexed, and RLS-protected.
