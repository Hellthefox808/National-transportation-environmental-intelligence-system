# NTEIS — Security Policy

## Supported Versions

| Version | Status | Scope |
| :--- | :--- | :--- |
| `0.1.x` (Prototype) | Active | Synthetic data only (`PROTOTYPE_MODE=true`) |

## Reporting a Vulnerability

Please do **not** open public issues for security vulnerabilities, exposed credentials, or access-control bypasses.

Report privately via [GitHub Security Advisories](https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system/security/advisories/new) with:
- Affected component (`nteis-app/backend`, `nteis-app/frontend`, `supabase/`, `nteis-app/infra/terraform/`)
- Reproduction steps and impact assessment
- Suggested remediation (if available)

## Security Architecture Highlights
- Strict non-default `SECRET_KEY` (`>= 32` chars) and HTTPS/TLS enforcement in staging & production
- Deny-by-default PostgreSQL Row Level Security (`FORCE ROW LEVEL SECURITY`) across Supabase tables
- Bounded server-only MongoDB metadata persistence (`MONGODB_URI` never exposed to `NEXT_PUBLIC_*`)
- Automated CodeQL, Gitleaks, Trivy (FS/IaC/container), Bandit SAST, and Dependency Review workflows
