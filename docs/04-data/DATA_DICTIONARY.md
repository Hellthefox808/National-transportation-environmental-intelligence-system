# NTEIS — Data Dictionary & Schema Contracts

## 1. Authoritative Relational Schema (SQLAlchemy + Alembic `0002`–`0003` + Supabase RLS)

| Table | Purpose | Key Columns | RLS / Isolation Model |
| :--- | :--- | :--- | :--- |
| `emission_factors` | Versioned synthetic emission factor registry | `id` (`UUID`), `transport_mode`, `vehicle_category`, `fuel_category`, `pollutant`, `value`, `unit`, `methodology_version`, `emission_factor_version`, `source`, `effective_from`, `effective_to`, `is_active` | Read by `authenticated`/`service_role`; write by `service_role` only (`FORCE ROW LEVEL SECURITY`) |
| `emission_records` | Computed transport emission ledger with provenance | `id` (`UUID`), `owner_user_id` (`UUID`), `transport_mode`, `vehicle_category`, `fuel_category`, `distance_km`, `fuel_consumed_l`, `pollutant`, `emission_value`, `emission_unit`, `provenance_class`, `methodology_version`, `emission_factor_id` (FK), `emission_factor_version`, `reporting_period`, `source_dataset`, `quality_validation_status`, `metadata` (`JSON`/`JSONB`), `notes` | API filters `owner_user_id` unless `auditor`/`administrator`; Supabase RLS restricts row access to owner or `service_role` |
| `spatial_corridor_anchors` | Geospatial corridor nodes (WGS84 / PostGIS) | `id` (`UUID`), `anchor_code` (unique), `state_name`, `region`, `transport_mode`, `latitude`, `longitude`, `intensity_kt`, `location` (`geography(Point,4326)` on PG), `provenance_class`, `synthetic` | Read by `authenticated`/`service_role`; write by `service_role` only |
| `pipeline_runs` | Immutable ingestion & seed batch execution ledger | `id` (`UUID`), `pipeline_name`, `transport_mode`, `status`, `records_read`, `records_valid`, `records_loaded`, `records_rejected`, `schema_version`, `methodology_version`, `emission_factor_version`, `source_dataset`, `reporting_period`, `started_at`, `completed_at`, `error_message`, `metadata` | `service_role` only under Supabase RLS (`FORCE ROW LEVEL SECURITY`) |
| `alert_rules` | Informational prototype threshold rules | `id` (`UUID`), `rule_code` (unique), `indicator_id`, `transport_mode`, `pollutant`, `threshold_value`, `unit`, `averaging_period`, `governing_reference`, `geographic_scope`, `rule_version`, `severity`, `explanation`, `is_active` | Read by `authenticated`/`service_role`; write by `service_role` only |
| `alert_events` | Logged synthetic alert threshold crossings | `id` (`UUID`), `rule_id` (FK), `rule_code`, `transport_mode`, `pollutant`, `observed_value`, `threshold_value`, `unit`, `severity`, `provenance_class`, `synthetic`, `message`, `triggered_by`, `created_at` | Read by `authenticated`/`service_role`; write by `service_role` only |
| `audit_logs` | Immutable governance audit trail | `id` (`UUID`), `actor_id`, `action`, `resource_type`, `resource_id`, `details` (`JSON`/`JSONB`), `ip_address`, `user_agent`, `created_at` | API restricted to `auditor`/`administrator`; Supabase RLS `service_role` only |
| `user_profiles` | Synchronized user profiles (`auth.users` trigger + local auth sync) | `id` (`UUID`), `email` (unique), `username` (unique nullable), `full_name`, `role`, `auth_provider`, `is_active`, `created_at`, `updated_at` | Supabase RLS: self-SELECT (`auth.uid() = id`) or `service_role`; writes restricted to `service_role` & `handle_new_auth_user()` |
| `local_auth_users` | Prototype/offline DB credential store | `id` (`UUID`), `username` (unique), `email` (unique), `full_name`, `hashed_password`, `role`, `is_active`, `created_at`, `updated_at` | Never exposed to clients; Supabase RLS `service_role` only (`FORCE ROW LEVEL SECURITY`) |

---

## 2. Synchronized Domain Factor & JSON Contracts (`ntesis-app/data/`)

- **Factor Tables:** [`road-factors.csv`](../../ntesis-app/data/emission-factors/road-factors.csv), [`aviation-factors.csv`](../../ntesis-app/data/emission-factors/aviation-factors.csv), [`maritime-factors.csv`](../../ntesis-app/data/emission-factors/maritime-factors.csv) — aligned in `g/km` across `CO2`, `NOx`, `PM`, `SOx`, `HC`, `CO`, including Road `E20` (`car`, `two_wheeler`, `three_wheeler`), `CBG`, and `ev` (`0` tailpipe `CO2`).
- **JSON Schemas:** [`road-schema.json`](../../ntesis-app/data/schemas/road-schema.json), [`aviation-schema.json`](../../ntesis-app/data/schemas/aviation-schema.json), [`maritime-schema.json`](../../ntesis-app/data/schemas/maritime-schema.json) — enforce `fuel_category` enums (including `"E20"` and `"CBG"`), non-negative activity quantities, `"synthetic"` provenance dataset tags, and nullable `notes` (`["string", "null"]`).

---

## 3. Optional Bounded Document Store (MongoDB Atlas)

When `MONGODB_URI` is configured server-side, `MongoMetadataClient` writes exclusively to `ALLOWED_COLLECTIONS` (`ingestion_manifests` and `methodology_documents`), keyed idempotently on `sha256_checksum` computed from uploaded `.dta` bytes (`StataReader.compute_sha256`). When disabled, uploads succeed cleanly without MongoDB persistence (`mongo_manifest_id: null`).
