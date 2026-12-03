# Supabase Edge Functions (Bounded Lightweight Helpers Only)

Per the NTEIS Vercel + AWS backend boundary architecture:
- Core deterministic emission calculations (`EmissionEngine`), Stata `.dta` dataset parsing, and analytical workloads remain in the Python FastAPI backend (`nteis-app/backend`) deployed on AWS ECS Fargate.
- Place only lightweight, stateless Supabase webhook or notification helpers under `supabase/functions/` if explicitly approved.
