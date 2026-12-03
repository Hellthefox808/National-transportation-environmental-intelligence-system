# NTEIS Contributing Guide

Thank you for considering contributions to NTEIS. This is a proposed government-owned Digital Public Infrastructure project for transportation environmental intelligence in India.

## How to Contribute

### 1. Fork and Clone
Fork the repository and create a feature branch from `main` or `develop`.

### 2. Create a Branch
Use the branch naming convention:
- `feature/*` — new functionality
- `fix/*` — defect corrections
- `hotfix/*` — urgent release corrections
- `release/*` — controlled release preparation

### 3. Make Changes
- Follow the coding standards in each language's configuration
- Add tests for new functionality
- Update documentation as needed
- Ensure all CI checks pass

### 4. Submit a Pull Request
Every PR must include:
- Purpose and scope
- Related issue or requirement
- Technical approach
- Security and data implications
- Screenshots for meaningful UI changes
- Test evidence
- Migration impact
- Known limitations

## Code Standards

### Python
- Type hints required
- PEP 8 formatting
- Black formatter
- MyPy type checking
- Pytest for tests

### TypeScript/React
- TypeScript strict mode
- ESLint + Prettier
- Vitest/Jest for tests
- Accessible components (WCAG 2.2 AA)

### Docker
- Multi-stage builds
- Non-root users
- Version-pinned base images
- No secrets in images

## Review Process

All PRs require:
- At least one reviewer approval
- All CI checks passing
- Security review for sensitive changes
- Documentation update for user-facing changes

## Reporting Issues

Use the issue templates in `.github/ISSUE_TEMPLATE/`. For security vulnerabilities, see SECURITY.md.

## Prototype Boundary

The v0.1 release is a synthetic-data prototype. Do not:
- Add live government database integrations
- Claim government approval or compliance certification
- Implement automated enforcement or penalty generation
- Collect real citizen location data
