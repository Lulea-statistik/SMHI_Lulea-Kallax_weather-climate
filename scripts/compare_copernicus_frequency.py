"""Sensitivity to observation cadence on the verified fixed geographic mask."""
import csv
import json
from collections import Counter
from datetime import date
from pathlib import Path
from statistics import mean, median

OUT=Path("audit-output/copernicus-frequency")
DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"]
SUSPECT={"2017-12-21","2018-04-11","2019-03-31","2020-04-08"}

def numeric(r,k):
    return float(r[k]) if r[k] not in ("",None) else None

def stats(rows):
    extent=[numeric(r,"presence_pct") for r in rows]
    ice=[r for r in rows if numeric(r,"presence_pct")>0]
    # Require at least 95% thickness coverage of the ice area; sensitivity
    # to this provisional rule is retained via the unrestricted series.
    thick=[r for r in ice if numeric(r,"mean_thickness_cm") is not None]
    good=[r for r in thick if numeric(r,"thickness_coverage_pct")>=95]
    def agg(rs,key,fn):
        vals=[numeric(r,key) for r in rs if numeric(r,key) is not None]
        return fn(vals) if vals else None
    return dict(n=len(rows),first=rows[0]["date"] if rows else None,last=rows[-1]["date"] if rows else None,
        max_extent_pct=max(extent) if extent else None,mean_extent_pct=mean(extent) if extent else None,
        ice_observations=len(ice),thickness_observations=len(thick),thickness_95_observations=len(good),
        thickness_95_fraction=len(good)/len(ice) if ice else None,
        mean_thickness_cm=agg(good,"mean_thickness_cm",mean),
        max_daily_mean_thickness_cm=agg(good,"mean_thickness_cm",max),
        max_cell_thickness_cm=agg(good,"max_cell_thickness_cm",max),
        mean_thickness_unrestricted_cm=agg(thick,"mean_thickness_cm",mean),
        max_cell_thickness_unrestricted_cm=agg(thick,"max_cell_thickness_cm",max))

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    files=list(Path("fixed-input").rglob("fixed-daily.csv"))
    if len(files)!=1: raise ValueError("Expected exactly one fixed daily CSV")
    with files[0].open(encoding="utf-8",newline="") as f: allrows=list(csv.DictReader(f))
    rows=sorted([r for r in allrows if r["observed"]=="True"],key=lambda r:r["date"])
    if len(rows)!=4152 or len({r["date"] for r in rows})!=4152: raise ValueError("Unexpected observations")
    for r in rows: r["weekday"]=date.fromisoformat(r["date"]).weekday()
    inventory={}
    for label,subset in [("1980-2005",[r for r in rows if int(r["season_start"])<2006]),("2006-2025",[r for r in rows if int(r["season_start"])>=2006])]:
        inventory[label]={d:sum(r["weekday"]==i for r in subset) for i,d in enumerate(DAYS)}
    dominant=max(DAYS,key=lambda d:inventory["1980-2005"][d])
    records=[];sensitivity=[];coverage=[]
    for y in range(1980,2026):
        season=[r for r in rows if int(r["season_start"])==y]
        for mode in ("all_values","exclude_suspect"):
            clean=[r for r in season if mode=="all_values" or (r["date"] not in SUSPECT and "isolated_zero_observation" not in r["quality_flags"].split(";"))]
            groups={"original":clean,**{d:[r for r in clean if r["weekday"]==i] for i,d in enumerate(DAYS)}}
            # Fixed calendar weeks, one observation nearest dominant weekday,
            # no borrowing across weeks, tie resolved toward earlier date.
            weeks={}
            for r in clean:
                dt=date.fromisoformat(r["date"]);iso=dt.isocalendar()
                weeks.setdefault((iso.year,iso.week),[]).append(r)
            target=DAYS.index(dominant)
            groups["weekly_nearest"]=[min(v,key=lambda r:(abs(r["weekday"]-target),r["date"])) for _,v in sorted(weeks.items())]
            for name,group in groups.items():
                records.append(dict(season_start=y,mode=mode,selection=name,**stats(group)))
            original=stats(clean);weekly=stats(groups["weekly_nearest"])
            def delta(k):
                a,b=original[k],weekly[k]
                return b-a if a is not None and b is not None else None
            sensitivity.append(dict(season_start=y,mode=mode,original_n=original["n"],weekly_n=weekly["n"],
                max_extent_delta_pp=delta("max_extent_pct"),mean_extent_delta_pp=delta("mean_extent_pct"),
                max_cell_thickness_delta_cm=delta("max_cell_thickness_cm"),mean_thickness_delta_cm=delta("mean_thickness_cm")))
        for r in season:
            if numeric(r,"presence_pct")>0 and (numeric(r,"thickness_coverage_pct") or 0)<95:
                coverage.append({k:r[k] for k in ("date","season_start","presence_pct","thickness_coverage_pct","mean_thickness_cm","quality_flags")})
    for name,data in [("season-statistics",records),("sampling-sensitivity",sensitivity),("thickness-low-coverage",coverage)]:
        with (OUT/(name+".csv")).open("w",encoding="utf-8",newline="") as f:
            writer=csv.DictWriter(f,fieldnames=list(data[0]));writer.writeheader();writer.writerows(data)
    report=dict(weekday_inventory=inventory,dominant_historical_weekday=dominant,
        observations=len(rows),seasons=46,thickness_coverage_threshold_pct=95,
        low_thickness_coverage_counts=dict(Counter(r["season_start"] for r in coverage)),
        sensitivity=sensitivity)
    (OUT/"summary.json").write_text(json.dumps(report,indent=2,allow_nan=False))
    print("FREQUENCY_SUMMARY",json.dumps(report,allow_nan=False),flush=True)
    for r in records:
        if r["selection"] in ("original","weekly_nearest",dominant): print("FREQUENCY_SEASON",json.dumps(r,allow_nan=False),flush=True)

if __name__=="__main__":
    main()
