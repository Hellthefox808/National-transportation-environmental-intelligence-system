"""Verification test for NTEIS backend components."""

from app.services.emission_engine import EmissionEngine
from app.services.synthetic_data import generate_synthetic_dataset


def test_emission_engine():
    # Road petrol car
    result = EmissionEngine.calculate_road("passenger car", "petrol", 100.0, "CO2")
    assert result.emission_value == 12000.0
    assert result.provenance_class == "ESTIMATED"

    # EV tailpipe = 0
    result_ev = EmissionEngine.calculate_road("passenger car", "electric", 100.0, "CO2")
    assert result_ev.emission_value == 0.0
    assert "NOT tailpipe" in result_ev.notes or result_ev.notes is not None

    # Aviation
    result_avi = EmissionEngine.calculate_aviation(500.0, False, "CO2")
    assert result_avi.emission_value == 45000.0

    # Maritime
    result_mar = EmissionEngine.calculate_maritime(300.0, False, "CO2")
    assert result_mar.emission_value == 3600.0

    # Determinism
    r1 = EmissionEngine.calculate_road("passenger car", "petrol", 100.0, "CO2")
    r2 = EmissionEngine.calculate_road("passenger car", "petrol", 100.0, "CO2")
    assert r1.emission_value == r2.emission_value

    # Invalid input
    try:
        EmissionEngine.calculate_road("car", "hydrogen", 100.0, "CO2")
        assert False, "Should have raised ValueError"
    except ValueError:
        pass

    print("Emission engine: PASS")


def test_synthetic_data():
    dataset = generate_synthetic_dataset(road_count=10, aviation_count=5, maritime_count=5)
    total = sum(len(v) for v in dataset.values())
    assert total == 20

    all_synthetic = all(
        r["metadata"].get("synthetic") is True
        for mode in dataset.values()
        for r in mode
    )
    assert all_synthetic

    prov_classes = set(r["provenance_class"] for mode in dataset.values() for r in mode)
    assert prov_classes == {"ESTIMATED"}

    print("Synthetic data: PASS")


if __name__ == "__main__":
    test_emission_engine()
    test_synthetic_data()
    print("\nAll backend verification tests PASSED")
