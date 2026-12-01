"""Compare exact historical calendars for both thickness aggregation modes.
Only paired finite dates per metric; report missingness, no interpolation.
"""
import csv,json,statistics
from pathlib import Path
from datetime import date
from collections import defaultdict
OUT=Path("audit-output/basis-thickness-eight")
obs=json.loads(Path("docs/basis-data/observations.json").read_text())["observations"]
hist=defaultdict(list)
for r in obs:
    d=date.fromisoformat(r["date"]);hist[d.year-(d.month<7)].append(d)
if len(hist)!=19 or sum(map(len,hist.values()))!=1042:raise ValueError("Unexpected historical calendars")
modern=defaultdict(dict)
with (OUT/"daily.csv").open() as f:
    for r in csv.DictReader(f):
        y=int(r["season"]);d=date.fromisoformat(r["date"])
        if d in modern[y]:raise ValueError("Duplicate modern date")
        modern[y][d]=r
if set(modern)!=set(range(2017,2025)):raise ValueError("Missing season")
def mapdate(d,hy,y):
    try:return d.replace(year=y+d.year-hy)
    except ValueError:return None
def val(r,key):
    return float(r[key]) if r[key] else None
def metric(v,kind):
    return (statistics.mean(v) if kind=="mean" else max(v)) if v else None
def diff(a,b):return a-b if a is not None and b is not None else None
rows=[]
for y,days in sorted(modern.items()):
    for hy,schedule in sorted(hist.items()):
        planned={mapdate(d,hy,y) for d in schedule};leap=int(None in planned);planned.discard(None)
        for mode in ("coarse","joint"):
            for key in ("ice_mean_cm","equivalent_cm"):
                paired={d:(val(r,"native_"+key),val(r,mode+"_"+key)) for d,r in days.items()
                        if val(r,"native_"+key) is not None and val(r,mode+"_"+key) is not None}
                match=sorted(planned&paired.keys())
                window=sorted(d for d in paired if min(planned)<=d<=max(planned))
                for kind in ("mean","peak"):
                    A=metric([v[0] for v in paired.values()],kind);B=metric([v[1] for v in paired.values()],kind)
                    C=metric([paired[d][0] for d in match],kind);D=metric([paired[d][1] for d in match],kind)
                    AW=metric([paired[d][0] for d in window],kind)
                    rows.append(dict(modern_season=y,historical_template=hy,mode=mode,metric=kind+"_"+key,
                        planned_dates=len(planned),matched_dates=len(match),daily_paired_dates=len(paired),leap_omitted=leap,
                        A=A,B=B,C=C,D=D,A_window=AW,spatial=diff(B,A),temporal=diff(C,A),
                        combined=diff(D,A),cadence=diff(C,AW),window=diff(AW,A)))
with (OUT/"temporal.csv").open("w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
summary={"experiments_per_mode_and_metric":152,"method":"Exact historical calendar dates; paired defined values only, observed means and maxima; no zero filling. Eight winters reused; not independent. Joint mean excludes dates without ice in either scenario.","metrics":{}}
for mode in ("coarse","joint"):
    for metric_name in sorted({r["metric"] for r in rows}):
        rr=[r for r in rows if r["mode"]==mode and r["metric"]==metric_name]
        result={}
        for key in ("spatial","temporal","combined","cadence","window"):
            v=[r[key] for r in rr if r[key] is not None]
            result[key]={"n":len(v),"undefined":len(rr)-len(v),"bias_cm":statistics.mean(v) if v else None,
                         "mae_cm":statistics.mean(map(abs,v)) if v else None,"max_abs_cm":max(map(abs,v)) if v else None}
        summary["metrics"][mode+"_"+metric_name]=result
(OUT/"temporal-summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2,allow_nan=False))
