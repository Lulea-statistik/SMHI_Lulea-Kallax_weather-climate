"""Four-way paired experiment using actual historical calendar schedules.
No interpolation, no zero filling, no inference of continuous ice duration.
"""
import csv,json,statistics,math
from pathlib import Path
from datetime import date
from collections import defaultdict
OUT=Path("audit-output/basis-resolution-eight")
obs=json.loads(Path("docs/basis-data/observations.json").read_text())["observations"]
historical=defaultdict(list)
for r in obs:
    d=date.fromisoformat(r["date"])
    historical[d.year-(d.month<7)].append(d)
if len(historical)!=19 or sum(map(len,historical.values()))!=1042:
    raise ValueError("Unexpected historical calendar inventory")
modern=defaultdict(dict)
with (OUT/"fixed-area-daily.csv").open() as f:
    for r in csv.DictReader(f):
        y=int(r["season"]);d=date.fromisoformat(r["date"])
        if d in modern[y]: raise ValueError("Duplicate modern date")
        modern[y][d]=(float(r["native_pct"]),float(r["coarse_pct"]))
if set(modern)!=set(range(2017,2025)): raise ValueError("Missing modern seasons")
def metrics(series):
    if not series:return {}
    v=list(series.values())
    result={"mean_observed_pct":statistics.mean(v),"peak_observed_pct":max(v)}
    for t in (10,50,90):
        hits=sorted(d for d,x in series.items() if x>=t)
        result[f"first_{t}"]=hits[0] if hits else None
        result[f"last_{t}"]=hits[-1] if hits else None
        result[f"span_{t}_days"]=(hits[-1]-hits[0]).days+1 if hits else None
    return result
def difference(a,b):
    if a is None or b is None:return None
    return (a-b).days if isinstance(a,date) else a-b
def mapdate(d,hy,my):
    try:return d.replace(year=my+d.year-hy)
    except ValueError:return None  # Feb 29 in a nonleap target year
rows=[]; samples=[]
for y,days in sorted(modern.items()):
    daily_native={d:v[0] for d,v in days.items()}
    daily_coarse={d:v[1] for d,v in days.items()}
    A=metrics(daily_native);B=metrics(daily_coarse)
    for hy,schedule in sorted(historical.items()):
        planned={mapdate(d,hy,y) for d in schedule}
        leap_omitted=int(None in planned);planned.discard(None)
        # Compare exact calendar dates only; missing stays missing.
        matched=sorted(planned & days.keys())
        if not matched:raise ValueError("No exact calendar matches")
        # Full historic calendar includes start/end truncation; separate
        # cadence-only effect using the same calendar window for daily baseline.
        window={d:v for d,v in days.items() if min(planned)<=d<=max(planned)}
        sets={"A":daily_native,"B":daily_coarse,"C":{d:days[d][0] for d in matched},
              "D":{d:days[d][1] for d in matched},
              "A_window":{d:v[0] for d,v in window.items()},
              "B_window":{d:v[1] for d,v in window.items()}}
        mm={k:metrics(v) for k,v in sets.items()}
        for d in matched:
            samples.append({"modern_season":y,"historical_template":hy,"date":d.isoformat(),
                            "native_pct":days[d][0],"coarse_pct":days[d][1]})
        for metric in A:
            m={k:v.get(metric) for k,v in mm.items()}
            row={"modern_season":y,"historical_template":hy,"metric":metric,
                 "planned_dates":len(planned),"matched_dates":len(matched),
                 "missing_planned_dates":len(planned)-len(matched),"leap_dates_omitted":leap_omitted,
                 "daily_dates_in_window":len(window)}
            row.update({k:v.isoformat() if isinstance(v,date) else v for k,v in m.items()})
            for name,p,q in [("spatial_daily","B","A"),("temporal_full","C","A"),
                             ("combined_full","D","A"),("spatial_sampled","D","C"),
                             ("temporal_window","C","A_window"),("combined_window","D","A_window"),
                             ("window_only","A_window","A"),("temporal_coarse_window","D","B_window")]:
                row[name]=difference(m[p],m[q])
            rows.append(row)
def write(name,data):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(data[0]));w.writeheader();w.writerows(data)
write("temporal-scenarios.csv",rows);write("temporal-matched-dates.csv",samples)
summary={"modern_seasons":len(modern),"historical_schedules":len(historical),
         "paired_experiments":len(modern)*len(historical),
         "method":"Actual historic month/day schedules mapped to modern winters; exact dates only. Daily available observations, not complete daily coverage. Window-only vs sampling effects separated. Means are means of observations; threshold spans are first-to-last observed hit, not continuous duration. Experiments share winters and are not independent.",
         "metrics":{}}
for metric in sorted({r["metric"] for r in rows}):
    subset=[r for r in rows if r["metric"]==metric]
    summary["metrics"][metric]={}
    for key in ("spatial_daily","temporal_full","combined_full","spatial_sampled","temporal_window","combined_window","window_only","temporal_coarse_window"):
        v=[r[key] for r in subset if r[key] is not None]
        summary["metrics"][metric][key]={"n":len(v),"undefined":len(subset)-len(v),
            "bias":statistics.mean(v) if v else None,"mae":statistics.mean(map(abs,v)) if v else None,
            "max_abs":max(map(abs,v)) if v else None}
(OUT/"temporal-summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2,allow_nan=False))
