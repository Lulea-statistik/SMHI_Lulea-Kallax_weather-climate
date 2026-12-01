"""Use verified modern artifacts; weekly samples at all seven weekday offsets."""
import csv,json,statistics
from pathlib import Path
from datetime import date
from collections import defaultdict
OUT=Path("audit-output/copernicus-weekly");OUT.mkdir(parents=True,exist_ok=True)
sources=[("concentration",Path("inputs/concentration/fixed-area-daily.csv"),"native_pct"),
         ("ice_thickness",Path("inputs/thickness/daily.csv"),"native_ice_mean_cm"),
         ("equivalent_thickness",Path("inputs/thickness/daily.csv"),"native_equivalent_cm")]
rows=[]
def metrics(series,thresholds):
    v=list(series.values())
    result={"mean":statistics.mean(v) if v else None,"peak":max(v) if v else None}
    for t in thresholds:
        hits=sorted(d for d,x in series.items() if x>=t)
        result.update({f"first_{t}":hits[0].toordinal() if hits else None,
                       f"last_{t}":hits[-1].toordinal() if hits else None,
                       f"span_{t}":(hits[-1]-hits[0]).days+1 if hits else None})
    return result
for name,path,key in sources:
    seasons=defaultdict(dict)
    with path.open() as f:
        for r in csv.DictReader(f):
            if r[key] == "":continue
            # Exclude incomplete thickness on ice; equivalent zero on known ice-free days is retained.
            if name!="concentration" and r.get("ice_km2") and float(r["ice_km2"])>0:
                if not r.get("ice_thickness_coverage_pct") or float(r["ice_thickness_coverage_pct"])<99.999999:continue
            y=int(r["season"]);d=date.fromisoformat(r["date"])
            if d in seasons[y]:raise ValueError("Duplicate date")
            seasons[y][d]=float(r[key])
    if set(seasons)!=set(range(2017,2025)):raise ValueError("Missing modern seasons")
    for y,series in sorted(seasons.items()):
        A=metrics(series,(10,50,90) if name=="concentration" else ())
        for weekday in range(7):
            sampled={d:v for d,v in series.items() if d.weekday()==weekday}
            B=metrics(sampled,(10,50,90) if name=="concentration" else ())
            for k,a in A.items():
                b=B[k]
                rows.append(dict(product=name,season=y,weekday=weekday,metric=k,daily_n=len(series),
                    weekly_n=len(sampled),daily=a,weekly=b,difference=b-a if a is not None and b is not None else None))
with (OUT/"weekly-scenarios.csv").open("w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
summary={"source_runs":[46619185090,46625021443],"method":"Seven fixed weekday offsets per winter, 56 comparisons per metric. Native resolution; exact dates, no interpolation; excludes incomplete thickness. Reference is available daily observations only. Dates in CSV are Python ordinals; differences in days. Concentration in percentage points; thickness in cm. Reused winters not independent.","metrics":{}}
for name,_,_ in sources:
    summary["metrics"][name]={}
    for k in sorted({r["metric"] for r in rows if r["product"]==name}):
        rr=[r for r in rows if r["product"]==name and r["metric"]==k]
        v=[r["difference"] for r in rr if r["difference"] is not None]
        summary["metrics"][name][k]={"n":len(v),"undefined":len(rr)-len(v),"bias":statistics.mean(v) if v else None,
            "mae":statistics.mean(map(abs,v)) if v else None,"max_abs":max(map(abs,v)) if v else None}
(OUT/"weekly-summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2,allow_nan=False))
