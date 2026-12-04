# Contributing to NTEIS

Thank you for contributing to the **National Transportation Environmental Intelligence System (NTEIS)** (`PROTOTYPE_MODE=true`, `SYNTHETIC_DATA_ONLY=true`).

## Branch & Pull Request Workflow

1. Branch from `main` using descriptive prefixes: `feature/*`, `fix/*`, `hotfix/*`, or `release/*`.
2. Fill out [.github/PULL_REQUEST_TEMPLATE.md](.github/PULL_REQUEST_TEMPLATE.md), including governance/boundary impact and verification evidence.
3. Obtain reviewer approval per [CODEOWNERS](CODEOWNERS) and ensure all CI workflows pass before merging.

## Engineering & Security Standards

- **Governance Boundaries**: Never add live Government of India database calls (`LIVE_GOV_DB_ACCESS=false`), unapproved surveillance tracking, or generative emission overrides (`EmissionEngine` remains deterministic).
- **Secrets Hygiene**: Never commit `.env` files, API tokens, database credentials, `*.tfstate`, or private keys.
- **Backend (`nteis-app/backend`)**: Maintain strict Python type hints (`mypy`), PEP 8 (`flake8` line length `<= 100`), redacted exception logging (`redact_sensitive_text`), and pytest coverage (`tests/`).
- **Frontend (`nteis-app/frontend`)**: Maintain strict TypeScript (`npm run typecheck`), zero-warning ESLint (`npm run lint`), zero high/critical npm advisories (`npm audit --audit-level=high`), and clean Next.js builds (`npm run build`).
- **Infrastructure (`nteis-app/infra/terraform`)**: Format with `terraform fmt -recursive`, validate with `terraform validate`, and pass Trivy IaC security scans.

See [ntesis-app/CONTRIBUTING.md](ntesis-app/CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) for additional domain and vulnerability-disclosure policies.
