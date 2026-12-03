# NTEIS — National Transportation Environmental Intelligence System

**Prototype v0.1 — Synthetic Data Only — Not a Government System**

NTEIS is an independent proposal for a government-owned, federated national environmental intelligence infrastructure to measure, monitor, and support evidence-based reduction of transportation emissions across Road Transportation, Aviation, and Maritime Transportation in India.

## Core Mission

**Measure. Monitor. Reduce.**

## Critical Boundaries (Mandatory)

- NTEIS is NOT an approved Government of India system.
- NTEIS is NOT a mass citizen surveillance platform.
- NTEIS does NOT perform universal private-vehicle tracking.
- NTEIS does NOT generate penalties, challans, compliance notices, or automated enforcement.
- NTEIS v0.1 uses ONLY synthetic transportation records and documented emission factors.
- NTEIS v0.1 has NO integration with live Government of India databases (VAHAN, SARATHI, PUCC, AIS-140, DGCA, DG Shipping, Port Community Systems, Sagar Setu, National Logistics Portal, CPCB, state databases).
- All estimated/modelled values are explicitly labelled and are NOT conclusive evidence of legal violations.

## Architecture

- **Frontend:** Next.js, React, TypeScript, MapLibre
- **Backend:** Python FastAPI, REST APIs, OpenAPI 3.x
- **Data:** PostgreSQL + PostGIS, TimescaleDB (where justified)
- **Infrastructure:** Docker, Docker Compose
- **Scientific Computing:** Python, Pandas, SQL, versioned emission factor registry, deterministic calculation services

## Phases

- Phase 0: Context Discovery (current)
- Phase 1: Product Requirements and System Design
- Phase 2: Core Foundation and Data Engine
- Phase 3: Dashboards and Geospatial Intelligence
- Phase 4: Forecasting and Citizen Experience
- Phase 5: Security, Quality and December Prototype Release (target: 31 Dec 2026)
- Phase 6: Government Engagement
- Phase 7: Controlled Pilot (subject to approval)
- Phase 8: National Scale-up (subject to evidence and government ownership)

## Legal References

DPDP Act 2023, CMVR Rule 125H, Seventh Schedule (Union/State/Concurrent lists), CORSIA/ICAO, IMO/MARPOL (EEXI, CII), UNFCCC BTR reporting.

## Quick Start

```bash
docker compose up --build
```

Backend API: http://localhost:8000  
API docs: http://localhost:8000/docs  
Frontend: http://localhost:3000
