"""Stage 1: harmonized concentration on fixed municipal support.
BASIS coarse values assumed representative within their geographic footprint.
Copernicus uses original local fine-grid values, not extrapolated full coarse cells.
No claim of measurement-method equivalence. Thickness deliberately deferred.
"""
import csv,json
from pathlib import Path
from datetime import date,timedelta
import numpy as np
from shapely.geometry import shape,box
from shapely.ops import transform
from pyproj import Transformer
from audit_copernicus_anomalies import fingerprint
ROOT=Path("docs/basis-data")
OUT=Path("audit-output/harmonized-ice")
def one(name):
    p=list(Path("fixed-input").rglob(name))
    if len(p)!=1:raise ValueError(f"Expected one {name}")
    return p[0]
def edges(x):
    return np.r_[x[0]-(x[1]-x[0])/2,(x[1:]+x[:-1])/2,x[-1]+(x[-1]-x[-2])/2]
def main():
    OUT.mkdir(parents=True,exist_ok=True)
    rep=json.loads((ROOT/"overlap.json").read_text())
    obs=json.loads((ROOT/"observations.json").read_text())["observations"]
    if rep["status"]!="provisional_timeseries_complete" or len(obs)!=1042:raise ValueError("Invalid BASIS inventory")
    ids={c["id"] for c in rep["cells"] if c["coverage"]["CONC"]["valid"]==len(obs)}
    if not ids:raise ValueError("No constant historical support")
    geo=json.loads((ROOT/"cells.geojson").read_text())
    local={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="overlap" and f["properties"]["id"] in ids}
    if set(local)!=ids:raise ValueError("Missing overlaps")
    with np.load(one("fixed-mask.npz"),allow_pickle=False) as m:
        lat,lon,w,fixed=(m[k].copy() for k in ("latitude","longitude","weights_m2","fixed"))
    if fingerprint(fixed)!="f9bad03a9b8432dea0e89be461e8611fde72d7dbf6f88d7e1f22dc32418d7886":raise ValueError("Wrong fixed mask")
    # Use the same EPSG:3006 area definition as the existing fixed-daily numerator.
    # Check that all fixed fine-grid sea weights are partitioned by valid BASIS footprints.
    # Clip using the original fine-grid geographic cell bounds.
    xe,ye=edges(lon),edges(lat)
    project=Transformer.from_crs(4326,3006,always_xy=True).transform
    weights={k:0. for k in ids}
    max_error=0.;uncovered=0.
    for i,j in zip(*np.where(fixed)):
        g=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2]))
        parts={k:transform(project,g.intersection(p)).area for k,p in local.items() if g.intersects(p)}
        total=sum(parts.values())
        uncovered+=max(0.,w[i,j]-total)
        max_error=max(max_error,abs(total-w[i,j]))
        # Require near-complete partition, otherwise cannot reuse the aggregate modern series.
        for k,v in parts.items():weights[k]+=v
    total=float(w[fixed].sum())
    if abs(sum(weights.values())/total-1)>0.001 or uncovered/total>0.001:
        raise ValueError(f"Common support differs: BASIS={sum(weights.values())} Copernicus={total}; uncovered={uncovered}. Recompute modern fine grid on exact intersection before publication.")
    # Small partition-area differences are retained explicitly. Same intended geographic
    # footprint; exact equality not asserted. No artificial redistribution of uncovered area.
    basis_area=sum(weights.values())
    rows=[]
    for r in obs:
        vals={k:r["cells"][k]["CONC"] for k in ids}
        if any(v is None or not 0<=v<=100 for v in vals.values()):raise ValueError("Invalid BASIS concentration")
        rows.append(dict(y=r["season"],date=r["date"],source="BASIS",value=sum(weights[k]*vals[k] for k in ids)/basis_area))
    with one("fixed-daily.csv").open() as f:
        modern=list(csv.DictReader(f))
    for r in modern:
        if r["observed"]!="True":continue
        v=100*float(r["concentration_weighted_area_km2"])/(total/1e6)
        if not -1e-8<=v<=100+1e-8:raise ValueError("Invalid concentration")
        rows.append(dict(y=int(r["season_start"]),date=r["date"],source="Copernicus",value=min(100,max(0,v))))
    if len(rows)!=5194:raise ValueError("Unexpected observation count")
    years=sorted({r["y"] for r in rows})
    if years!=list(range(1960,1979))+list(range(1980,2026)):raise ValueError("Wrong seasons")
    suspect={"1981-01-05","2016-03-21","2016-03-27","2017-12-21","2018-04-11","2019-03-31","2020-04-08"}
    weekly=[]
    for mode in ("all_values","exclude_suspect"):
        for y in range(1960,2026):
            byweek={}
            for r in sorted(rows,key=lambda x:x["date"]):
                if r["y"]!=y or (mode=="exclude_suspect" and r["date"] in suspect):continue
                d=date.fromisoformat(r["date"]);m=d-timedelta(days=d.weekday())
                byweek.setdefault(m,r)
            d=date(y,8,1);d+=timedelta(days=(-d.weekday())%7)
            while d<date(y+1,8,1):
                r=byweek.get(d)
                weekly.append(dict(y=y,mode=mode,week=d.isocalendar().week,month=d.month,date=str(d),value=r["value"] if r else None,observed=r["date"] if r else None,source=r["source"] if r else None))
                d+=timedelta(days=7)
    result=dict(meta=dict(basis_seasons=19,copernicus_seasons=46,gap=1979,basis_observations=1042,copernicus_observations=4152,basis_area_km2=basis_area/1e6,copernicus_area_km2=total/1e6,uncovered_km2=uncovered/1e6,max_cell_area_difference_m2=max_error,basis_weights_km2={k:v/1e6 for k,v in weights.items()},area_crs="EPSG:3006",basis_crs="EPSG:4326 provisional",source_run=46628197436),rows=weekly)
    (OUT/"harmonized-seaice-profile.json").write_text(json.dumps(result,separators=(",",":"),allow_nan=False))
    print("HARMONIZED_SUPPORT",json.dumps(result["meta"],allow_nan=False),flush=True)
if __name__=="__main__":main()
