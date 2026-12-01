"""Pack verified action artifacts; fail closed on missing or inconsistent data."""
import csv,json,math
from pathlib import Path
def load(root,name,strings):
    paths=list(Path(root).rglob(name+".csv"))
    if len(paths)!=1: raise ValueError(f"Expected one {name}")
    with paths[0].open(encoding="utf-8",newline="") as f: rows=list(csv.DictReader(f))
    out=[]
    for row in rows:
        r={}
        for k,v in row.items():
            if v=="":r[k]=None
            elif k in strings:r[k]=v
            elif v in ("True","False"):r[k]=v=="True"
            else:
                x=float(v)
                if not math.isfinite(x):raise ValueError(f"Nonfinite {k}")
                r[k]=int(x) if x.is_integer() else x
        out.append(r)
    return out
def main():
    a=load("trend-input","annual-series",{"mode","window","metric"})
    t=load("trend-input","trends",{"mode","window","metric","period"})
    b=load("trend-input","missing-bounds",{"mode","window","metric"})
    w=load("indicator-input","weekly",{"mode","week_start","observation_date","quality_flags"})
    h=load("indicator-input","thresholds",{"mode","first_observed_above","last_observed_above","preceding_observed_below","following_observed_below"})
    f=load("frequency-input","season-statistics",{"mode","selection","first","last"})
    for rows in (a,w,h,f):
        if {r["season_start"] for r in rows}!=set(range(1980,2026)):raise ValueError("Incomplete seasons")
    if len(h)!=644 or len(f)!=828 or len(b)!=64:raise ValueError("Unexpected inventory")
    data=dict(meta=dict(seasons=46,observations=4152,mask_area_km2=2332.427640364645,source_runs=[46639083325,46637243221,46630084410]),annual=a,trends=t,bounds=b,weekly=w,thresholds=h,frequency=f)
    Path("docs/historical-seaice-data.json").write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(",",":")),encoding="utf-8")
if __name__=="__main__":main()
