"""Publish only a validated incremental candidate, never overwrite populated history."""
import hashlib
import json
from pathlib import Path

SOURCE=Path("docs/harmonized-seaice-profile.json")
OUT=Path("audit-output/copernicus-incremental")

def main():
    raw=SOURCE.read_bytes()
    report=json.loads((OUT/"report.json").read_text())
    if hashlib.sha256(raw).hexdigest()!=report["source_sha256"]:
        raise ValueError("Source changed during update")
    if report["anchor_replay"]!="passed":
        raise ValueError("Anchor replay not verified")
    old=json.loads(raw)
    candidate=(OUT/"candidate.json").read_bytes()
    new=json.loads(candidate)
    oldrows={(r["mode"],r["date"]):r for r in old["rows"]}
    rows={(r["mode"],r["date"]):r for r in new["rows"]}
    if len(rows)!=len(new["rows"]) or not oldrows.keys()<=rows.keys():
        raise ValueError("Missing or duplicate historical rows")
    for k,r in oldrows.items():
        if r["value"] is not None and rows[k]!=r:
            raise ValueError("Historical observation changed")
    for k in ("basis_area_km2","copernicus_area_km2","basis_observations","basis_seasons"):
        if old["meta"][k]!=new["meta"][k]:
            raise ValueError("Historical metadata changed")
    added=sum(r["mode"]=="all_values" and r["value"] is not None and
        (k not in oldrows or oldrows[k]["value"] is None) for k,r in rows.items())
    if added!=report["new_weekly_observations"]:
        raise ValueError("Candidate count mismatch")
    if not added:
        print("No new weekly observations; published file untouched")
        return
    SOURCE.write_bytes(candidate)
    print(f"Validated {added} new weekly observations for publication")

if __name__=="__main__":
    main()
