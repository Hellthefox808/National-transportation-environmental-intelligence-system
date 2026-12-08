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
    emission_factor_version,
    source,
    effective_from,
    is_active
)
VALUES
    ('10000000-0000-4000-8000-000000000001', 'road', 'passenger car', 'petrol', 'CO2', 120.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000002', 'road', 'passenger car', 'diesel', 'CO2', 115.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000003', 'road', 'passenger car', 'electric', 'CO2', 0.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000004', 'aviation', 'domestic', 'jet_fuel', 'CO2', 90.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000005', 'maritime', 'coastal', 'marine_fuel', 'CO2', 12.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000006', 'road', 'passenger car', 'E20', 'CO2', 108.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true),
    ('10000000-0000-4000-8000-000000000007', 'road', 'passenger car', 'CBG', 'CO2', 100.0, 'g/km', 'v1.0-2026', 'v1.0-2026', 'PROTOTYPE SYNTHETIC', '2026-01-01T00:00:00Z', true)
ON CONFLICT (id) DO UPDATE SET
    unit = EXCLUDED.unit,
    vehicle_category = EXCLUDED.vehicle_category,
    fuel_category = EXCLUDED.fuel_category,
    emission_factor_version = EXCLUDED.emission_factor_version;

INSERT INTO public.spatial_corridor_anchors (
    id,
    anchor_code,
    state_name,
    region,
    transport_mode,
    latitude,
    longitude,
    intensity_kt,
    location,
    provenance_class,
    synthetic
)
VALUES
    ('20000000-0000-4000-8000-000000000001', 'DEL-ROAD-01', 'Delhi (NCT)', 'North', 'road', 28.6139, 77.2090, 18600.0, ST_GeogFromText('SRID=4326;POINT(77.2090 28.6139)'), 'ESTIMATED', true),
    ('20000000-0000-4000-8000-000000000002', 'BOM-AVI-01', 'Maharashtra', 'West', 'aviation', 19.0896, 72.8679, 8150.0, ST_GeogFromText('SRID=4326;POINT(72.8679 19.0896)'), 'ESTIMATED', true),
    ('20000000-0000-4000-8000-000000000003', 'MAA-MAR-01', 'Tamil Nadu', 'South', 'maritime', 13.0844, 80.2920, 3980.0, ST_GeogFromText('SRID=4326;POINT(80.2920 13.0844)'), 'ESTIMATED', true)
ON CONFLICT (anchor_code) DO UPDATE SET
    state_name = EXCLUDED.state_name,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    intensity_kt = EXCLUDED.intensity_kt;

INSERT INTO public.alert_rules (
    id,
    rule_code,
    indicator_id,
    transport_mode,
    pollutant,
    threshold_value,
    unit,
    averaging_period,
    governing_reference,
    geographic_scope,
    rule_version,
    severity,
    explanation,
    is_active
)
VALUES
    (
        '30000000-0000-4000-8000-000000000001',
        'PROTO-ROAD-CO2-TRIP',
        'IND-RD-CO2-TTW',
        'road',
        'CO2',
        250000.0,
        'g',
        'per_trip_record',
        'NTEIS v0.1 Informational Prototype Benchmark (non-regulatory)',
        'All India Synthetic Corridors',
        'v1.0-2026',
        'warning',
        'Flags synthetic single-trip road CO2 estimates exceeding 250 kg for analyst review. Informational only; not a regulatory limit.',
        true
    ),
    (
        '30000000-0000-4000-8000-000000000002',
        'PROTO-MAR-SOX-VOYAGE',
        'IND-MA-SOX-VOY',
        'maritime',
        'SOx',
        150.0,
        'g',
        'per_voyage_record',
        'NTEIS v0.1 Informational Prototype Reference (MARPOL Annex VI context, non-regulatory)',
        'Coastal & International Prototype Lanes',
        'v1.0-2026',
        'advisory',
        'Flags synthetic maritime SOx voyage estimates exceeding 150 g for analyst inspection. Not an IMO/MARPOL enforcement determination.',
        true
    )
ON CONFLICT (rule_code) DO NOTHING;
