"""Join audited daily thickness to exactly the selected concentration dates."""
import csv,json,math
from pathlib import Path
from audit_harmonized_basis_thickness import main as basis_audit
def read(p):
    with p.open() as f:return list(csv.DictReader(f))
def num(r,k):
    v=r[k];return float(v) if v else None
def main():
    basis_audit()
    base=json.loads(Path("docs/harmonized-seaice-profile.json").read_text())
    b=read(Path("audit-output/harmonized-thickness/basis-daily.csv"))
    files=list(Path("modern-input").rglob("daily.csv"))
    if len(files)!=1:raise ValueError("Missing modern audit")
    c=[r for r in read(files[0]) if r["threshold_pct"]=="0"]
    if len(b)!=1042 or len(c)!=4152:raise ValueError("Unexpected inventory")
    lookup={}
    for source,rs in (("BASIS",b),("Copernicus",c)):
        for r in rs:
            key=(source,r["date"])
            if key in lookup:raise ValueError("Duplicate date")
            sea=num(r,"sea_km2");ice=num(r,"ice_km2")
            expected=base["meta"]["basis_area_km2" if source=="BASIS" else "copernicus_area_km2"]
            if not math.isclose(sea,expected,rel_tol=1e-8):raise ValueError("Area mismatch")
            eq=num(r,"complete_equivalent_cm")
            cls=eq if source=="BASIS" else num(r,"classified_complete_equivalent_cm")
            lookup[key]=dict(coverage=num(r,"coverage_pct"),ice=ice,sea=sea,
                mean=num(r,"observed_ice_mean_cm"),
                classified=num(r,"corrected_ice_mean_cm" if source=="BASIS" else "classified_ice_mean_cm"),
                equivalent=eq,classified_equivalent=cls)
    rows=[]
    for r in base["rows"]:
        d=lookup[(r["source"],r["observed"])] if r["observed"] else None
        if d and not math.isclose(100*d["ice"]/d["sea"],r["value"],abs_tol=1e-5):raise ValueError("Concentration mismatch")
        rows.append(dict(r,thickness=d))
    out=Path("audit-output/thickness-profile");out.mkdir(parents=True,exist_ok=True)
    (out/"harmonized-thickness-profile.json").write_text(json.dumps(dict(meta=base["meta"],rows=rows),allow_nan=False,separators=(",",":")))
if __name__=="__main__":main()
