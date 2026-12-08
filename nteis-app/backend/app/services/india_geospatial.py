"""India 3D Geospatial Intelligence Service (Synthetic Prototype v0.1).

Provides 36 Indian States/UTs GeoJSON polygons enriched with deterministic
synthetic emission estimates, multimodal transport hubs, and corridor arcs.

CRITICAL BOUNDARY:
All data is SYNTHETIC and ESTIMATED for prototype demonstration only.
No live government database access (VAHAN, DGCA, DG Shipping, CPCB).
"""

from __future__ import annotations

import hashlib
import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

GEOJSON_PATH = Path(__file__).resolve().parents[1] / "data" / "india_states.geojson"

BOUNDARY_NOTICE = (
    "PROTOTYPE v0.1 — Synthetic Geospatial Estimates Only. "
    "Not an approved Government of India system or official boundary survey."
)
GEOJSON_BOUNDARY_NOTE = (
    "Uses a simplified pre-2020 36-feature boundary file (Daman & Diu and Dadra & Nagar "
    "Haveli separate; Ladakh combined in Jammu & Kashmir); illustrative prototype only."
)

# Regional grouping for the 36 States & Union Territories
STATE_REGIONS: Dict[str, str] = {
    "Jammu & Kashmir": "North",
    "Himachal Pradesh": "North",
    "Punjab": "North",
    "Chandigarh": "North",
    "Uttarakhand": "North",
    "Haryana": "North",
    "Delhi (NCT)": "North",
    "Rajasthan": "North",
    "Uttar Pradesh": "North",
    "Bihar": "East",
    "Jharkhand": "East",
    "West Bengal": "East",
    "Odisha": "East",
    "Sikkim": "Northeast",
    "Arunachal Pradesh": "Northeast",
    "Nagaland": "Northeast",
    "Manipur": "Northeast",
    "Mizoram": "Northeast",
    "Tripura": "Northeast",
    "Meghalaya": "Northeast",
    "Assam": "Northeast",
    "Madhya Pradesh": "Central",
    "Chhattisgarh": "Central",
    "Gujarat": "West",
    "Maharashtra": "West",
    "Goa": "West",
    "Daman & Diu": "West",
    "Dadra & Nagar Haveli": "West",
    "Andhra Pradesh": "South",
    "Telangana": "South",
    "Karnataka": "South",
    "Kerala": "South",
    "Tamil Nadu": "South",
    "Puducherry": "South",
    "Andaman & Nicobar Island": "Islands",
    "Lakshadweep": "Islands",
}

# Representative synthetic modal baselines (kt CO2e/year — prototype simulation only)
STATE_BASELINES: Dict[str, Dict[str, float]] = {
    "Maharashtra": {"road": 42800.0, "aviation": 8450.0, "maritime": 6120.0, "ev_share": 6.4},
    "Uttar Pradesh": {"road": 39400.0, "aviation": 2840.0, "maritime": 0.0, "ev_share": 5.8},
    "Tamil Nadu": {"road": 31200.0, "aviation": 4120.0, "maritime": 4890.0, "ev_share": 6.1},
    "Gujarat": {"road": 29600.0, "aviation": 2650.0, "maritime": 7420.0, "ev_share": 5.2},
    "Karnataka": {"road": 27900.0, "aviation": 5320.0, "maritime": 1450.0, "ev_share": 7.5},
    "Delhi (NCT)": {"road": 18600.0, "aviation": 9850.0, "maritime": 0.0, "ev_share": 11.2},
    "Rajasthan": {"road": 24100.0, "aviation": 1950.0, "maritime": 0.0, "ev_share": 4.1},
    "West Bengal": {"road": 21500.0, "aviation": 3410.0, "maritime": 3120.0, "ev_share": 4.4},
    "Andhra Pradesh": {"road": 19800.0, "aviation": 1720.0, "maritime": 3950.0, "ev_share": 4.6},
    "Telangana": {"road": 18400.0, "aviation": 3890.0, "maritime": 0.0, "ev_share": 6.2},
    "Madhya Pradesh": {"road": 20300.0, "aviation": 1240.0, "maritime": 0.0, "ev_share": 3.8},
    "Kerala": {"road": 15200.0, "aviation": 2980.0, "maritime": 2340.0, "ev_share": 7.1},
    "Haryana": {"road": 16900.0, "aviation": 420.0, "maritime": 0.0, "ev_share": 5.4},
    "Punjab": {"road": 14800.0, "aviation": 980.0, "maritime": 0.0, "ev_share": 4.3},
    "Bihar": {"road": 15600.0, "aviation": 890.0, "maritime": 0.0, "ev_share": 3.5},
    "Odisha": {"road": 12900.0, "aviation": 910.0, "maritime": 2980.0, "ev_share": 3.9},
    "Assam": {"road": 8400.0, "aviation": 1420.0, "maritime": 0.0, "ev_share": 3.2},
    "Jharkhand": {"road": 10200.0, "aviation": 640.0, "maritime": 0.0, "ev_share": 3.4},
    "Chhattisgarh": {"road": 9800.0, "aviation": 520.0, "maritime": 0.0, "ev_share": 3.1},
    "Uttarakhand": {"road": 5900.0, "aviation": 480.0, "maritime": 0.0, "ev_share": 4.5},
    "Himachal Pradesh": {"road": 4300.0, "aviation": 240.0, "maritime": 0.0, "ev_share": 4.2},
    "Jammu & Kashmir": {"road": 5100.0, "aviation": 1120.0, "maritime": 0.0, "ev_share": 3.6},
    "Goa": {"road": 2150.0, "aviation": 1480.0, "maritime": 1180.0, "ev_share": 6.9},
}


def _hub(
    hub_id: str,
    name: str,
    state: str,
    mode: str,
    lon: float,
    lat: float,
    intensity_kt: float,
) -> Dict[str, Any]:
    return {
        "id": hub_id,
        "name": name,
        "state": state,
        "mode": mode,
        "lon": lon,
        "lat": lat,
        "intensity_kt": intensity_kt,
    }


TRANSPORT_HUBS: List[Dict[str, Any]] = [
    _hub(
        "HUB-RD-DEL",
        "Delhi NCR Freight & Transit Hub",
        "Delhi (NCT)",
        "road",
        77.209,
        28.614,
        18600.0,
    ),
    _hub(
        "HUB-RD-MUM", "Mumbai Metropolitan Corridor", "Maharashtra", "road", 72.878, 19.076, 16400.0
    ),
    _hub(
        "HUB-RD-BLR", "Bengaluru Ring & IT Corridor", "Karnataka", "road", 77.595, 12.972, 12800.0
    ),
    _hub(
        "HUB-RD-HYD", "Hyderabad ORR Logistics Node", "Telangana", "road", 78.487, 17.385, 10500.0
    ),
    _hub(
        "HUB-RD-AMD", "Ahmedabad-Vadodara Expressway", "Gujarat", "road", 72.571, 23.023, 11200.0
    ),
    _hub(
        "HUB-RD-JAI",
        "Jaipur NH-48 Freight Spine",
        "Rajasthan",
        "road",
        75.787,
        26.912,
        8900.0,
    ),
    _hub(
        "HUB-RD-LKO", "Lucknow-Kanpur Express Node", "Uttar Pradesh", "road", 80.946, 26.847, 9700.0
    ),
    _hub(
        "HUB-RD-NGP",
        "Nagpur Zero-Mile Multimodal Hub",
        "Maharashtra",
        "road",
        79.088,
        21.146,
        8200.0,
    ),
    _hub("HUB-RD-GAU", "Guwahati Northeast Gateway", "Assam", "road", 91.736, 26.144, 4600.0),
    _hub(
        "HUB-AV-DEL", "Indira Gandhi Intl (DEL)", "Delhi (NCT)", "aviation", 77.100, 28.556, 9850.0
    ),
    _hub(
        "HUB-AV-BOM",
        "Chhatrapati Shivaji Intl (BOM)",
        "Maharashtra",
        "aviation",
        72.868,
        19.089,
        8150.0,
    ),
    _hub("HUB-AV-BLR", "Kempegowda Intl (BLR)", "Karnataka", "aviation", 77.706, 13.199, 5320.0),
    _hub("HUB-AV-MAA", "Chennai Intl (MAA)", "Tamil Nadu", "aviation", 80.171, 12.994, 4120.0),
    _hub("HUB-AV-HYD", "Rajiv Gandhi Intl (HYD)", "Telangana", "aviation", 78.429, 17.240, 3890.0),
    _hub(
        "HUB-AV-CCU",
        "Netaji Subhas Chandra Bose (CCU)",
        "West Bengal",
        "aviation",
        88.447,
        22.655,
        3410.0,
    ),
    _hub("HUB-AV-COK", "Cochin Intl (COK)", "Kerala", "aviation", 76.402, 10.152, 2480.0),
    _hub(
        "HUB-MA-JNPT",
        "JNPT / Nhava Sheva Port",
        "Maharashtra",
        "maritime",
        72.949,
        18.950,
        5400.0,
    ),
    _hub("HUB-MA-MUN", "Mundra Deepwater Port", "Gujarat", "maritime", 69.721, 22.742, 5120.0),
    _hub(
        "HUB-MA-MAA",
        "Chennai & Ennore Port Complex",
        "Tamil Nadu",
        "maritime",
        80.299,
        13.098,
        3980.0,
    ),
    _hub(
        "HUB-MA-VTZ",
        "Visakhapatnam Port",
        "Andhra Pradesh",
        "maritime",
        83.285,
        17.686,
        3950.0,
    ),
    _hub("HUB-MA-PAR", "Paradip Maritime Terminal", "Odisha", "maritime", 86.670, 20.265, 2980.0),
    _hub(
        "HUB-MA-COK", "Cochin Vallarpadam Terminal", "Kerala", "maritime", 76.245, 9.967, 2340.0
    ),
    _hub(
        "HUB-MA-HAL",
        "Kolkata-Haldia Dock System",
        "West Bengal",
        "maritime",
        88.060,
        22.025,
        3120.0,
    ),
]

CORRIDOR_DEFS: List[Dict[str, Any]] = [
    {
        "id": "COR-RD-GQ-W",
        "name": "Golden Quadrilateral West (DEL-JAI-AMD-MUM)",
        "mode": "road",
        "points": [[77.209, 28.614], [75.787, 26.912], [72.571, 23.023], [72.878, 19.076]],
    },
    {
        "id": "COR-RD-GQ-S",
        "name": "Golden Quadrilateral South (MUM-BLR-MAA)",
        "mode": "road",
        "points": [[72.878, 19.076], [77.595, 12.972], [80.271, 13.083]],
    },
    {
        "id": "COR-RD-NS",
        "name": "North-South Freight Spine (DEL-NGP-HYD-BLR)",
        "mode": "road",
        "points": [[77.209, 28.614], [79.088, 21.146], [78.487, 17.385], [77.595, 12.972]],
    },
    {
        "id": "COR-RD-EAST",
        "name": "Eastern Express Spine (DEL-LKO-CCU-GAU)",
        "mode": "road",
        "points": [[77.209, 28.614], [80.946, 26.847], [88.364, 22.573], [91.736, 26.144]],
    },
    {
        "id": "COR-AV-DEL-BOM",
        "name": "DEL <-> BOM Air Trunk",
        "mode": "aviation",
        "points": [[77.100, 28.556], [72.868, 19.089]],
    },
    {
        "id": "COR-AV-DEL-BLR",
        "name": "DEL <-> BLR Air Trunk",
        "mode": "aviation",
        "points": [[77.100, 28.556], [77.706, 13.199]],
    },
    {
        "id": "COR-AV-DEL-CCU",
        "name": "DEL <-> CCU Air Trunk",
        "mode": "aviation",
        "points": [[77.100, 28.556], [88.447, 22.655]],
    },
    {
        "id": "COR-AV-BOM-BLR",
        "name": "BOM <-> BLR Air Trunk",
        "mode": "aviation",
        "points": [[72.868, 19.089], [77.706, 13.199]],
    },
    {
        "id": "COR-AV-BOM-MAA",
        "name": "BOM <-> MAA Air Trunk",
        "mode": "aviation",
        "points": [[72.868, 19.089], [80.171, 12.994]],
    },
    {
        "id": "COR-AV-HYD-CCU",
        "name": "HYD <-> CCU Air Trunk",
        "mode": "aviation",
        "points": [[78.429, 17.240], [88.447, 22.655]],
    },
    {
        "id": "COR-MA-WEST",
        "name": "West Coast Shipping Lane (MUN-JNPT-COK)",
        "mode": "maritime",
        "points": [
            [69.721, 22.742],
            [71.2, 20.1],
            [72.949, 18.950],
            [74.1, 14.5],
            [76.245, 9.967],
        ],
    },
    {
        "id": "COR-MA-CAPE",
        "name": "Peninsular Coastal Connector (COK-MAA)",
        "mode": "maritime",
        "points": [[76.245, 9.967], [77.55, 7.8], [80.4, 10.6], [80.299, 13.098]],
    },
    {
        "id": "COR-MA-EAST",
        "name": "East Coast Shipping Lane (MAA-VTZ-PAR-HAL)",
        "mode": "maritime",
        "points": [
            [80.299, 13.098],
            [83.285, 17.686],
            [86.670, 20.265],
            [88.060, 22.025],
        ],
    },
]

_ISLAND_MARITIME_STATES = {
    "Puducherry",
    "Daman & Diu",
    "Andaman & Nicobar Island",
    "Lakshadweep",
}


def _deterministic_state_metrics(state_name: str) -> Dict[str, Any]:
    if state_name in STATE_BASELINES:
        base = STATE_BASELINES[state_name]
        road = base["road"]
        aviation = base["aviation"]
        maritime = base["maritime"]
        ev_share = base["ev_share"]
        data_basis = "synthetic_baseline"
    else:
        digest = int(hashlib.sha256(state_name.encode("utf-8")).hexdigest()[:8], 16)
        road = round(900.0 + (digest % 3400), 1)
        aviation = round(120.0 + ((digest >> 4) % 620), 1)
        maritime = (
            round(float((digest >> 8) % 850), 1)
            if state_name in _ISLAND_MARITIME_STATES
            else 0.0
        )
        ev_share = round(2.5 + ((digest >> 12) % 45) / 10.0, 1)
        data_basis = "synthetic_deterministic_hash"

    total = round(road + aviation + maritime, 1)
    return {
        "state_name": state_name,
        "region": STATE_REGIONS.get(state_name, "India"),
        "road_emissions_kt": road,
        "aviation_emissions_kt": aviation,
        "maritime_emissions_kt": maritime,
        "total_emissions_kt": total,
        "ev_share_pct": ev_share,
        "data_basis": data_basis,
        "provenance_class": "ESTIMATED",
        "methodology_version": "v1.0-2026",
        "synthetic": True,
    }


def _arc_points(start: List[float], end: List[float], steps: int = 18) -> List[List[float]]:
    coords: List[List[float]] = []
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    dist = math.hypot(dx, dy)
    nx = -dy / dist if dist > 0 else 0.0
    ny = dx / dist if dist > 0 else 0.0
    arc_amp = min(2.2, dist * 0.14)
    for i in range(steps + 1):
        t = i / steps
        lift = math.sin(t * math.pi) * arc_amp
        lon = round(start[0] + dx * t + nx * lift, 3)
        lat = round(start[1] + dy * t + ny * lift, 3)
        coords.append([lon, lat])
    return coords


@lru_cache(maxsize=1)
def _load_base_geojson() -> Dict[str, Any]:
    if not GEOJSON_PATH.exists():
        raise FileNotFoundError(f"India states GeoJSON missing at {GEOJSON_PATH}")
    return json.loads(GEOJSON_PATH.read_text(encoding="utf-8"))


class IndiaGeospatialService:
    """Service providing 3D GeoJSON features and hub/corridor telemetry for India."""

    VALID_MODES = {"all", "road", "aviation", "maritime"}

    @classmethod
    def get_states_geojson(
        cls,
        mode: str = "all",
        region: Optional[str] = None,
    ) -> Dict[str, Any]:
        mode_norm = mode.lower()
        if mode_norm not in cls.VALID_MODES:
            raise ValueError(
                f"Unsupported mode '{mode}'. Choose from: {sorted(cls.VALID_MODES)}"
            )

        base = _load_base_geojson()
        features: List[Dict[str, Any]] = []
        totals = {"road_kt": 0.0, "aviation_kt": 0.0, "maritime_kt": 0.0, "total_kt": 0.0}

        for feat in base.get("features", []):
            state_name = feat["properties"]["state_name"]
            metrics = _deterministic_state_metrics(state_name)
            if (
                region
                and region.lower() != "all"
                and metrics["region"].lower() != region.lower()
            ):
                continue

            if mode_norm == "road":
                active_value = metrics["road_emissions_kt"]
            elif mode_norm == "aviation":
                active_value = metrics["aviation_emissions_kt"]
            elif mode_norm == "maritime":
                active_value = metrics["maritime_emissions_kt"]
            else:
                active_value = metrics["total_emissions_kt"]

            extrusion_height_m = (
                int(round(12000 + (active_value * 4.2))) if active_value > 0 else 4000
            )

            totals["road_kt"] += metrics["road_emissions_kt"]
            totals["aviation_kt"] += metrics["aviation_emissions_kt"]
            totals["maritime_kt"] += metrics["maritime_emissions_kt"]
            totals["total_kt"] += metrics["total_emissions_kt"]

            features.append(
                {
                    "type": "Feature",
                    "id": state_name,
                    "properties": {
                        **metrics,
                        "active_mode": mode_norm,
                        "active_emissions_kt": active_value,
                        "extrusion_height_m": extrusion_height_m,
                    },
                    "geometry": feat["geometry"],
                }
            )

        return {
            "type": "FeatureCollection",
            "features": features,
            "summary": {
                "state_count": len(features),
                "mode": mode_norm,
                "region": region or "all",
                "road_kt": round(totals["road_kt"], 1),
                "aviation_kt": round(totals["aviation_kt"], 1),
                "maritime_kt": round(totals["maritime_kt"], 1),
                "total_kt": round(totals["total_kt"], 1),
                "provenance_class": "ESTIMATED",
                "synthetic": True,
            },
            "geojson_boundary_note": GEOJSON_BOUNDARY_NOTE,
            "boundary_notice": BOUNDARY_NOTICE,
        }

    @classmethod
    def get_network_geojson(cls, mode: str = "all") -> Dict[str, Any]:
        mode_norm = mode.lower()
        if mode_norm not in cls.VALID_MODES:
            raise ValueError(
                f"Unsupported mode '{mode}'. Choose from: {sorted(cls.VALID_MODES)}"
            )

        hub_features: List[Dict[str, Any]] = []
        corridor_features: List[Dict[str, Any]] = []

        for hub in TRANSPORT_HUBS:
            if mode_norm != "all" and hub["mode"] != mode_norm:
                continue
            hub_features.append(
                {
                    "type": "Feature",
                    "id": hub["id"],
                    "properties": {
                        **hub,
                        "provenance_class": "ESTIMATED",
                        "synthetic": True,
                    },
                    "geometry": {
                        "type": "Point",
                        "coordinates": [hub["lon"], hub["lat"]],
                    },
                }
            )

        for cor in CORRIDOR_DEFS:
            if mode_norm != "all" and cor["mode"] != mode_norm:
                continue
            coords = (
                _arc_points(cor["points"][0], cor["points"][1])
                if cor["mode"] == "aviation" and len(cor["points"]) == 2
                else cor["points"]
            )
            corridor_features.append(
                {
                    "type": "Feature",
                    "id": cor["id"],
                    "properties": {
                        "id": cor["id"],
                        "name": cor["name"],
                        "mode": cor["mode"],
                        "provenance_class": "ESTIMATED",
                        "synthetic": True,
                    },
                    "geometry": {
                        "type": "LineString",
                        "coordinates": coords,
                    },
                }
            )

        return {
            "hubs": {"type": "FeatureCollection", "features": hub_features},
            "corridors": {"type": "FeatureCollection", "features": corridor_features},
            "mode": mode_norm,
            "boundary_notice": BOUNDARY_NOTICE,
        }

    @classmethod
    def get_state_detail(cls, state_name: str) -> Dict[str, Any]:
        base = _load_base_geojson()
        known = {
            f["properties"]["state_name"].lower(): f["properties"]["state_name"]
            for f in base.get("features", [])
        }
        canonical = known.get(state_name.strip().lower())
        if not canonical:
            raise KeyError(f"State or UT not found: {state_name}")

        metrics = _deterministic_state_metrics(canonical)
        hubs = [h for h in TRANSPORT_HUBS if h["state"].lower() == canonical.lower()]

        return {
            **metrics,
            "hubs": hubs,
            "geojson_boundary_note": GEOJSON_BOUNDARY_NOTE,
            "boundary_notice": BOUNDARY_NOTICE,
        }
