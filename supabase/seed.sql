-- Idempotent Synthetic Prototype Seed Data for Supabase PostgreSQL
-- Boundary: Strictly synthetic prototype estimates (v0.1). Not measured government data.

INSERT INTO public.emission_factors (
    id,
    transport_mode,
    vehicle_category,
    fuel_category,
    pollutant,
    value,
    unit,
    methodology_version,
    source,
    effective_from,
    is_active
)
VALUES
    ('10000000-0000-4000-8000-000000000001', 'road', 'passenger car', 'petrol', 'CO2', 120.0, 'g/km', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000002', 'road', 'passenger car', 'diesel', 'CO2', 115.0, 'g/km', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000003', 'road', 'passenger car', 'electric', 'CO2', 0.0, 'g/km', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000004', 'aviation', NULL, 'jet_fuel', 'CO2', 90.0, 'g/pkm', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000005', 'maritime', NULL, 'bunker_fuel', 'CO2', 12.0, 'g/tkm', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.spatial_corridor_anchors (
    id,
    anchor_code,
    state_name,
    region,
    transport_mode,
    location,
    provenance_class,
    synthetic
)
VALUES
    ('20000000-0000-4000-8000-000000000001', 'DEL-ROAD-01', 'Delhi', 'North', 'road', ST_GeogFromText('SRID=4326;POINT(77.2090 28.6139)'), 'ESTIMATED', true),
    ('20000000-0000-4000-8000-000000000002', 'BOM-AVI-01', 'Maharashtra', 'West', 'aviation', ST_GeogFromText('SRID=4326;POINT(72.8679 19.0896)'), 'ESTIMATED', true),
    ('20000000-0000-4000-8000-000000000003', 'MAA-MAR-01', 'Tamil Nadu', 'South', 'maritime', ST_GeogFromText('SRID=4326;POINT(80.2920 13.0844)'), 'ESTIMATED', true)
ON CONFLICT (anchor_code) DO NOTHING;
