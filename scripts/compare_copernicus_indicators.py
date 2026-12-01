"""Calendar-aware indicators from the verified fixed-mask series."""
import csv
import json
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from statistics import mean

OUT=Path("audit-output/copernicus-indicators")
THRESHOLDS=(1,10,25,50,75,90,99)
SUSPECT={"1981-01-05","2016-03-21","2016-03-27","2017-12-21","2018-04-11","2019-03-31","2020-04-08"}

def val(r,k):
    return float(r[k]) if r[k] not in ("",None) else None

def monday(d):
    return d-timedelta(days=d.weekday())

def write(name,rows):
    with (OUT/(name+".csv")).open("w",encoding="utf-8",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]))
        writer.writeheader();writer.writerows(rows)

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    files=list(Path("fixed-input").rglob("fixed-daily.csv"))
    if len(files)!=1: raise ValueError("Expected one fixed daily CSV")
    with files[0].open(encoding="utf-8",newline="") as f:
        rows=list(csv.DictReader(f))
    if len(rows)!=16625 or sum(r["observed"]=="True" for r in rows)!=4152:
        raise ValueError("Unexpected source inventory")
    if len({r["date"] for r in rows})!=len(rows): raise ValueError("Duplicate dates")
    monthly=[];thresholds=[];weekly=[];inventory=[];seasonal=[]
    for y in range(1980,2026):
        calendar=sorted([r for r in rows if int(r["season_start"])==y],key=lambda r:r["date"])
        dates=[date.fromisoformat(r["date"]) for r in calendar]
        if (dates[-1]-dates[0]).days+1!=len(dates): raise ValueError("Incomplete calendar")
        # Fixed comparison window November-April, entirely inside all source windows.
        start=date(y,11,1);end=date(y+1,4,30)
        for mode in ("all_values","exclude_suspect"):
            obs=[r for r in calendar if r["observed"]=="True" and (mode=="all_values" or r["date"] not in SUSPECT)]
            # Choose nearest Monday within ISO week (never borrow from another week).
            # Anchor month and core membership to actual Monday, not observation date.
            groups={}
            for r in obs:
                d=date.fromisoformat(r["date"]);groups.setdefault(monday(d),[]).append(r)
            selected={d:min(rs,key=lambda r:r["date"]) for d,rs in groups.items()}
            weeks=[];d=monday(dates[0])
            while d<=dates[-1]:
                r=selected.get(d);extent=val(r,"presence_pct") if r else None
                coverage=val(r,"thickness_coverage_pct") if r else None
                thick=val(r,"mean_thickness_cm") if r and coverage is not None and coverage>=95 else None
                q=dict(season_start=y,mode=mode,week_start=str(d),observation_date=r["date"] if r else None,
                    extent_pct=extent,thickness_cm=thick,thickness_coverage_pct=coverage,
                    in_core=start<=d<=end,source_calendar_complete=d>=dates[0] and d+timedelta(days=6)<=dates[-1],
                    quality_flags=r["quality_flags"] if r else "")
                weeks.append(q);weekly.append(q);d+=timedelta(days=7)
            core=[q for q in weeks if q["in_core"]]
            core_valid=[q for q in core if q["extent_pct"] is not None]
            seasonal.append(dict(season_start=y,mode=mode,expected_core_weeks=len(core),valid_core_weeks=len(core_valid),
                core_coverage_pct=100*len(core_valid)/len(core),
                core_observed_mean_extent_pct=mean(q["extent_pct"] for q in core_valid) if core_valid else None,
                core_complete_mean_extent_pct=mean(q["extent_pct"] for q in core_valid) if len(core_valid)==len(core) else None))
            for month_index in range(12):
                m=(7+month_index)%12+1;cy=y if m>=8 else y+1
                ww=[q for q in weeks if q["week_start"][:7]==f"{cy}-{m:02}"]
                if not ww: continue
                # Partial source weeks remain visible but not eligible for complete means.
                known=[q for q in ww if q["extent_pct"] is not None]
                ice=[q for q in known if q["extent_pct"]>0]
                th=[q["thickness_cm"] for q in ice if q["thickness_cm"] is not None]
                oo=[r for r in obs if r["date"][:7]==f"{cy}-{m:02}"]
                full=len(known)==len(ww) and all(q["source_calendar_complete"] for q in ww)
                monthly.append(dict(season_start=y,mode=mode,month=f"{cy}-{m:02}",
                    expected_weeks=len(ww),observed_weeks=len(known),coverage_pct=100*len(known)/len(ww),
                    original_observations=len(oo),original_mean_extent_pct=mean(val(r,"presence_pct") for r in oo) if oo else None,
                    weekly_observed_mean_extent_pct=mean(q["extent_pct"] for q in known) if known else None,
                    weekly_complete_mean_extent_pct=mean(q["extent_pct"] for q in known) if full else None,
                    ice_weeks=len(ice),thickness_valid_weeks=len(th),
                    thickness_observed_mean_cm=mean(th) if th else None,
                    thickness_complete_mean_cm=mean(th) if full and ice and len(th)==len(ice) else None))
                if mode=="all_values":
                    inventory.append(dict(season_start=y,month=f"{cy}-{m:02}",original_observations=len(oo),
                        weekly_observations=len(known),expected_weeks=len(ww)))
            for threshold in THRESHOLDS:
                known=[q for q in weeks if q["extent_pct"] is not None]
                above=[q for q in known if q["extent_pct"]>=threshold]
                core_above=[q for q in core_valid if q["extent_pct"]>=threshold]
                first=above[0] if above else None;last=above[-1] if above else None
                before=[q for q in known if first and q["week_start"]<first["week_start"] and q["extent_pct"]<threshold]
                after=[q for q in known if last and q["week_start"]>last["week_start"] and q["extent_pct"]<threshold]
                # These are observed brackets, not continuous ice duration or exact event dates.
                lower=before[-1]["observation_date"] if before else None
                upper=after[0]["observation_date"] if after else None
                thresholds.append(dict(season_start=y,mode=mode,threshold_pct=threshold,
                    observed_weeks=len(known),observed_weeks_above=len(above),
                    observed_weeks_below=len(known)-len(above),
                    unobserved_calendar_weeks=len(weeks)-len(known),
                    core_expected_weeks=len(core),core_observed_weeks=len(core_valid),
                    core_weeks_above_lower=len(core_above),core_weeks_above_upper=len(core_above)+len(core)-len(core_valid),
                    first_observed_above=first["observation_date"] if first else None,
                    last_observed_above=last["observation_date"] if last else None,
                    preceding_observed_below=lower,following_observed_below=upper,
                    onset_bracket_days=(date.fromisoformat(first["observation_date"])-date.fromisoformat(lower)).days if lower else None,
                    end_bracket_days=(date.fromisoformat(upper)-date.fromisoformat(last["observation_date"])).days if upper else None,
                    observed_span_days=(date.fromisoformat(last["observation_date"])-date.fromisoformat(first["observation_date"])).days if first else None))
    for name,data in [("weekly",weekly),("monthly",monthly),("thresholds",thresholds),("monthly-observation-inventory",inventory),("core-season",seasonal)]:
        write(name,data)
    result={"seasons":46,"observations":4152,"thresholds_pct":THRESHOLDS,"core_window":"November 1 to April 30 (Monday anchors)",
        "suspect_dates":sorted(SUSPECT),"monthly_rows":len(monthly),"threshold_rows":len(thresholds)}
    (OUT/"summary.json").write_text(json.dumps(result,indent=2))
    print("INDICATOR_SUMMARY",json.dumps(result),flush=True)
    for r in seasonal: print("CORE_SEASON",json.dumps(r,allow_nan=False),flush=True)
    for r in thresholds: print("THRESHOLD_SEASON",json.dumps(r,allow_nan=False),flush=True)
    for r in inventory: print("MONTH_INVENTORY",json.dumps(r,allow_nan=False),flush=True)
    for r in monthly:
        if r["mode"]=="all_values": print("MONTH_INDICATOR",json.dumps(r,allow_nan=False),flush=True)

if __name__=="__main__":
    main()
