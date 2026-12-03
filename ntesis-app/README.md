# NTEIS — National Transportation Environmental Intelligence System

**Enterprise-grade Digital Public Infrastructure for Transportation Emissions Intelligence**

## Mission

**Measure. Monitor. Reduce.**

NTEIS is a proposed government-owned, federated national environmental intelligence infrastructure to measure, monitor, and support evidence-based reduction of transportation emissions across Road Transportation, Aviation, and Maritime Transportation in India.

## Repository Structure

```text
nteis/
├── apps/                    # Frontend applications (Next.js)
├── services/                # Backend microservices (Python/FastAPI)
├── packages/                # Shared libraries and design system
├── data/                    # Synthetic and reference datasets
├── pipelines/               # ETL/ELT data pipelines
├── ai/                      # AI/ML and RAG components
├── infrastructure/          # Docker, CI/CD, monitoring, IaC
├── tests/                   # All test suites
└── documentation/           # Architecture and operations docs
```

## Critical Boundaries

- **Not an approved Government of India system** — independent proposal seeking evaluation
- **Synthetic data only in prototype** — no live government database access
- **No mass citizen surveillance** — no universal private-vehicle tracking
- **No enforcement** — no penalties, challans, or automated enforcement
- **No AI-generated measurements** — deterministic calculations only for emissions

## Architecture

- **Frontend:** Next.js 14, React, TypeScript, Tailwind CSS, MapLibre GL
- **Backend:** Python FastAPI, REST APIs, OpenAPI 3.x
- **Data:** PostgreSQL + PostGIS, TimescaleDB (where justified)
- **Infrastructure:** Docker, Docker Compose, GitHub Actions CI/CD
- **Observability:** OpenTelemetry, Prometheus, Grafana

## Legal References

DPDP Act 2023, CMVR Rule 125H, Seventh Schedule (Union/State/Concurrent lists), CORSIA/ICAO, IMO/MARPOL (EEXI, CII), UNFCCC BTR reporting.

## Quick Start

```bash
# Clone
git clone https://github.com/Hellthefox808/National-transportation-environmental-intelligence-system.git
cd National-transportation-environmental-intelligence-system/ntesis-app

# Start local development
docker compose up -d

# Backend API: http://localhost:8000
# API docs: http://localhost:8000/docs
# Frontend: http://localhost:3000
# Grafana: http://localhost:3001
# Prometheus: http://localhost:9090
```

## CI/CD

All pull requests run automated checks via GitHub Actions:
- Lint, type check, unit tests, integration tests
- Security scanning (SAST, dependency, container)
- API contract validation
- Data quality checks
- Docker build and security scan

## License

To be determined. See LICENSE once selected.

## Security

See SECURITY.md for vulnerability reporting and security policy.
