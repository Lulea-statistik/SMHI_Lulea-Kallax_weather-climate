"""Exploratory historical trends; fixed mask, weekly sampling, explicit missingness."""
import csv
import json
from pathlib import Path
import numpy as np
from scipy.stats import theilslopes, linregress, kendalltau
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

OUT=Path("audit-output/copernicus-trends")
WINDOWS={"Feb":(2,), "Jan-Mar":(1,2,3), "Dec-Apr":(12,1,2,3,4), "Nov-Apr":(11,12,1,2,3,4)}
THRESHOLDS=(1,10,25,50,75,90,99)

def load(name):
    files=list(Path("indicator-input").rglob(name+".csv"))
    if len(files)!=1: raise ValueError(f"Expected one {name}")
    with files[0].open(encoding="utf-8",newline="") as f: return list(csv.DictReader(f))

def num(x): return float(x) if x not in ("",None) else None

def fit(points):
    if len(points)<10:return {"n":len(points),"slope_per_decade":None}
    x,y=np.array(points,dtype=float).T
    if len(set(x))!=len(x):raise ValueError("Duplicate season")
    s=theilslopes(y,x,alpha=.95)
    ols=linregress(x,y)
    tau=kendalltau(x,y)
    # Serial dependence and multiple testing are not adjusted for here.
    return dict(n=len(x),first=int(x[0]),last=int(x[-1]),slope_per_decade=float(10*s.slope),
        ci95_low=float(10*s.low_slope),ci95_high=float(10*s.high_slope),
        ols_per_decade=float(10*ols.slope),kendall_tau=float(tau.statistic) if np.isfinite(tau.statistic) else None,
        nominal_p=float(tau.pvalue) if np.isfinite(tau.pvalue) else None)

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    weekly=load("weekly");th=load("thresholds")
    years=range(1980,2026);modes=("all_values","exclude_suspect")
    records=[];series={}
    def add(mode,window,metric,y,v):
        records.append(dict(mode=mode,window=window,metric=metric,season_start=y,value=v))
        if v is not None:series.setdefault((mode,window,metric),[]).append((y,v))
    for mode in modes:
        for y in years:
            rows=[r for r in weekly if r["mode"]==mode and int(r["season_start"])==y]
            if not rows:raise ValueError(f"Missing season {y}")
            for window,months in WINDOWS.items():
                w=[r for r in rows if int(r["week_start"][5:7]) in months]
                known=[r for r in w if num(r["extent_pct"]) is not None]
                vals=[num(r["extent_pct"]) for r in known]
                n=len(w);k=len(vals)
                if not n:raise ValueError("Missing calendar window")
                missing=n-k
                add(mode,window,"coverage_pct",y,100*k/n)
                add(mode,window,"extent_observed_mean_pct",y,float(np.mean(vals)) if k else None)
                add(mode,window,"extent_complete_mean_pct",y,float(np.mean(vals)) if k==n else None)
                add(mode,window,"extent_lower_pct",y,sum(vals)/n)
                add(mode,window,"extent_upper_pct",y,(sum(vals)+100*missing)/n)
                ice=[r for r in known if num(r["extent_pct"])>0]
                thick=[num(r["thickness_cm"]) for r in ice if num(r["thickness_cm"]) is not None]
                add(mode,window,"thickness_observed_mean_cm",y,float(np.mean(thick)) if thick else None)
                add(mode,window,"thickness_complete_mean_cm",y,float(np.mean(thick)) if k==n and ice and len(thick)==len(ice) else None)
                add(mode,window,"thickness_temporal_coverage_pct",y,100*len(thick)/len(ice) if ice else None)
                for t in THRESHOLDS:
                    a=sum(v>=t for v in vals)
                    add(mode,window,f"above_{t}_lower_pct_weeks",y,100*a/n)
                    add(mode,window,f"above_{t}_upper_pct_weeks",y,100*(a+missing)/n)
                    add(mode,window,f"above_{t}_complete_pct_weeks",y,100*a/n if k==n else None)
            # Observed brackets only, date offsets relative to Aug 1; retain censoring.
            from datetime import date
            origin=date(y,8,1)
            for t in (50,75,90,99):
                r=next(r for r in th if r["mode"]==mode and int(r["season_start"])==y and int(r["threshold_pct"])==t)
                for key in ("first_observed_above","last_observed_above","preceding_observed_below","following_observed_below"):
                    v=r[key]
                    add(mode,"Full",f"{t}_{key}_day",y,(date.fromisoformat(v)-origin).days if v else None)
                add(mode,"Full",f"{t}_observed_span_days",y,num(r["observed_span_days"]))
    results=[]
    for (mode,window,metric),p in sorted(series.items()):
        for period,subset in [("1980-2025",p),("1980-2005",[q for q in p if q[0]<2006]),("2006-2025",[q for q in p if q[0]>=2006])]:
            result=dict(mode=mode,window=window,metric=metric,period=period,**fit(subset))
            results.append(result)
            if period=="1980-2025":print("TREND_RESULT",json.dumps(result,allow_nan=False),flush=True)
    # Worst-case slope bounds: pairwise slopes on the actual annual value intervals.
    # Median is monotonic in every pairwise slope; conservative bounds, not a CI.
    bounds=[]
    for mode in modes:
        for window in WINDOWS:
            for base in ["extent"]+[f"above_{t}" for t in THRESHOLDS]:
                suffix="pct" if base=="extent" else "pct_weeks"
                lo=dict(series[(mode,window,f"{base}_lower_{suffix}")])
                hi=dict(series[(mode,window,f"{base}_upper_{suffix}")])
                a=[];b=[]
                for i in years:
                    for j in range(i+1,2026):
                        a.append(10*(lo[j]-hi[i])/(j-i))
                        b.append(10*(hi[j]-lo[i])/(j-i))
                r=dict(mode=mode,window=window,metric=base,lower_slope_per_decade=float(np.median(a)),upper_slope_per_decade=float(np.median(b)))
                bounds.append(r);print("MISSING_BOUNDS",json.dumps(r),flush=True)
    for name,data in [("annual-series",records),("trends",results),("missing-bounds",bounds)]:
        keys=list(dict.fromkeys(k for r in data for k in r))
        with (OUT/(name+".csv")).open("w",encoding="utf-8",newline="") as f:
            w=csv.DictWriter(f,fieldnames=keys);w.writeheader();w.writerows(data)
    (OUT/"summary.json").write_text(json.dumps({"trends":results,"missing_bounds":bounds},indent=2,allow_nan=False))
    def plot(window,metric,label,name,base=None,suffix=None):
        fig,ax=plt.subplots(figsize=(11,4.5))
        for mode,style in [("all_values","o-"),("exclude_suspect","x--")]:
            p=dict(series.get((mode,window,metric),[]))
            ax.plot(list(years),[p.get(y,np.nan) for y in years],style,markersize=3,label=mode)
        if base:
            lo=dict(series[("all_values",window,f"{base}_lower_{suffix}")]);hi=dict(series[("all_values",window,f"{base}_upper_{suffix}")])
            ax.fill_between(list(years),[lo[y] for y in years],[hi[y] for y in years],alpha=.16,label="Missing-week bounds")
        ax.axvline(2006,linestyle=":",color="gray",label="Cadence change")
        ax.set(xlabel="Ice season start year",ylabel=label,title=f"{window}: {label}")
        ax.legend();ax.grid(alpha=.2);fig.tight_layout();fig.savefig(OUT/(name+".png"),dpi=150);plt.close(fig)
    for window in WINDOWS:
        plot(window,"extent_observed_mean_pct","Mean observed ice extent (%)",f"extent-{window}","extent","pct")
        plot(window,"above_90_complete_pct_weeks","Weeks with >=90% extent (%)",f"above90-{window}","above_90","pct_weeks")
        plot(window,"thickness_complete_mean_cm","Mean ice thickness (cm)",f"thickness-{window}")
    print("Trend analysis complete. No publication or source edits.")

if __name__=="__main__":main()
