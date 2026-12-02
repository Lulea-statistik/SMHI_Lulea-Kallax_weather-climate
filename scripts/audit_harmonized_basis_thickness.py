"""Historical thickness coverage audit on the published PR122 support.
No imputation. Partial volume is a lower bound for the encoded thickness proxy,
not an estimate of total physical volume. Open top class has no finite upper bound.
"""
import csv
import json
from pathlib import Path
from collections import defaultdict
from math import isfinite, isclose

ROOT = Path("docs")
OUT = Path("audit-output/harmonized-thickness")
THRESHOLDS = (90, 95, 99, 100)

def main():
    meta = json.loads((ROOT / "harmonized-seaice-profile.json").read_text())["meta"]
    weights = meta["basis_weights_km2"]
    sea = sum(weights.values())
    if not isclose(sea, meta["basis_area_km2"], rel_tol=1e-10):
        raise ValueError("Area mismatch")
    obs = json.loads((ROOT / "basis-data/observations.json").read_text())["observations"]
    if len(obs) != meta["basis_observations"]:
        raise ValueError("Observation count mismatch")
    rows = []
    for r in obs:
        ice = valid = partial = corrected = square_proxy = top = 0.0
        for key, area in weights.items():
            c = r["cells"][key]
            f, h = c["CONC"], c["THICK"]
            if f is None or not isfinite(f) or not 0 <= f <= 100:
                raise ValueError("Invalid concentration on fixed support")
            a = area * f / 100
            ice += a
            if a == 0:
                continue
            if h is None or not isfinite(h) or h <= 0:
                continue
            valid += a
            partial += a * h
            corrected += a * (49.5 if h == 48.5 else h)
            square_proxy += a * (81 if h == 73 else 49.5 if h == 48.5 else h)
            if h == 73:
                top += a
        complete = isclose(valid, ice, abs_tol=1e-8, rel_tol=1e-12)
        coverage = 100 * valid / ice if ice else None
        rows.append(dict(season=r["season"], date=r["date"], sea_km2=sea,
            ice_km2=ice, valid_ice_km2=valid, missing_ice_km2=max(0, ice-valid),
            coverage_pct=coverage, complete=complete, top_class_ice_km2=top,
            observed_ice_mean_cm=partial/valid if valid else None,
            corrected_ice_mean_cm=corrected/valid if valid else None,
            top81_ice_mean_cm=square_proxy/valid if valid else None,
            partial_equivalent_cm=corrected/sea,
            complete_equivalent_cm=corrected/sea if complete else None,
            complete_volume_million_m3=corrected/sea*sea/100 if complete else None,
            top81_complete_equivalent_cm=square_proxy/sea if complete else None))
    groups = defaultdict(list)
    for r in rows:
        groups["all"].append(r)
        groups[r["date"][5:7]].append(r)
        groups["season_"+str(r["season"])].append(r)
    summary = {}
    for key, rs in groups.items():
        icy = [r for r in rs if r["ice_km2"] > 0]
        a = sum(r["ice_km2"] for r in icy)
        v = sum(r["valid_ice_km2"] for r in icy)
        summary[key] = dict(observations=len(rs), ice_observations=len(icy),
            ice_area_observation_coverage_pct=100*v/a if a else None,
            top_class_fraction_of_valid_ice_pct=100*sum(r["top_class_ice_km2"] for r in icy)/v if v else None,
            counts={str(t):sum(r["coverage_pct"] >= t-1e-9 for r in icy) for t in THRESHOLDS})
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT/"basis-daily.csv").open("w", newline="") as f:
        writer=csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    report = dict(area_crs=meta["area_crs"], basis_crs=meta["basis_crs"],
        sea_km2=sea, source="Published harmonized concentration support PR122",
        method="Positive concentration and positive finite thickness; ice-free volume zero; missing ice thickness never zero. 48.5 and 49.5 cm variants; 73 and 81 cm top-class proxy sensitivity, neither is an upper bound.",
        groups=summary)
    (OUT/"basis-summary.json").write_text(json.dumps(report,indent=2,allow_nan=False))
    print(json.dumps(report,indent=2,allow_nan=False))

if __name__ == "__main__":
    main()
