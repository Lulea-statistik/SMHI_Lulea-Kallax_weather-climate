"""Append new complete-support Copernicus weekly observations; dry run only."""
import copy
import hashlib
import json
from datetime import date,timedelta
from pathlib import Path
import numpy as np
import xarray as xr
import copernicusmarine
from analyze_copernicus_seaice import verify_grid
from audit_harmonized_copernicus_thickness import indices
from preserve_copernicus_mask import EXPECTED,fingerprint

DATASET="cmems_obs-si_bal_seaice-conc_my_1km"
BASELINE=date(2026,5,10)
OUT=Path("audit-output/copernicus-incremental")
SOURCE=Path("docs/harmonized-seaice-profile.json")
MASK=Path("data/copernicus/fixed-mask.json")
MODES=("all_values","exclude_suspect")

def monday(d):
    return d-timedelta(days=d.weekday())

def season(d):
    return d.year if d.month>=8 else d.year-1

def extend(original,observations):
    result=copy.deepcopy(original)
    rows=result["rows"]
    lookup={(r["mode"],r["date"]):r for r in rows}
    if len(lookup)!=len(rows):
        raise ValueError("Duplicate published week")
    old_last=max(r["y"] for r in rows)
    last=max([old_last]+[season(d) for d,v in observations])
    for y in range(old_last+1,last+1):
        for mode in MODES:
            d=date(y,8,1)
            d+=timedelta(days=(-d.weekday())%7)
            while d<date(y+1,8,1):
                r=dict(y=y,mode=mode,week=d.isocalendar().week,month=d.month,date=str(d),value=None,observed=None,source=None)
                rows.append(r);lookup[(mode,str(d))]=r
                d+=timedelta(days=7)
    added=0
    for d,v in sorted(observations):
        if not np.isfinite(v) or not 0<=v<=100:
            raise ValueError("Invalid new value")
        w=monday(d)
        # Match historical builder: only weeks with Monday inside season.
        if season(w)!=season(d):
            continue
        for mode in MODES:
            r=lookup[(mode,str(w))]
            if r["value"] is not None:
                continue
            r.update(value=float(v),observed=str(d),source="Copernicus")
            if mode=="all_values":added+=1
    # Existing populated rows must be exactly unchanged, including BASIS.
    for r in original["rows"]:
        if r["value"] is not None and lookup[(r["mode"],r["date"])]!=r:
            raise ValueError("Historical row changed")
    result["meta"]["copernicus_seasons"]=len({r["y"] for r in rows if r["source"]=="Copernicus" and r["value"] is not None})
    return result,added

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    raw=SOURCE.read_bytes()
    original=json.loads(raw)
    payload=json.loads(MASK.read_text())
    fixed=np.asarray(payload["fixed"])
    w=np.asarray(payload["weights_m2"],float)
    lat=np.asarray(payload["latitude"],float)
    lon=np.asarray(payload["longitude"],float)
    for k,a in zip(EXPECTED,(fixed,w,lat,lon)):
        if fingerprint(a)!=EXPECTED[k]:raise ValueError("Mask fingerprint mismatch: "+k)
    if fixed.dtype!=np.bool_ or fixed.shape!=w.shape or fixed.shape!=(len(lat),len(lon)):
        raise ValueError("Mask shape mismatch")
    weights=w[fixed]
    if not np.isclose(weights.sum()/1e6,original["meta"]["copernicus_area_km2"],rtol=0,atol=1e-8):
        raise ValueError("Fixed area mismatch")
    with copernicusmarine.open_dataset(dataset_id=DATASET) as ds:
        dates=np.asarray(ds.time.values).astype("datetime64[D]")
        if len(dates)==0 or np.isnat(dates).any():raise ValueError("Invalid source dates")
        latest=date.fromisoformat(str(dates.max()))
    if latest<BASELINE:raise ValueError("Source coverage regressed")
    # Replay an existing week even when no new source data exists.
    published=[r for r in original["rows"] if r["mode"]=="all_values" and r["source"]=="Copernicus" and r["value"] is not None]
    anchor=max(published,key=lambda r:r["observed"])
    anchor_date=date.fromisoformat(anchor["observed"])
    start=max(BASELINE+timedelta(days=1),monday(anchor_date)+timedelta(days=7))
    available=sorted({date.fromisoformat(str(d)) for d in dates if str(d)>=str(start)})
    requested=[anchor_date]+available
    observations=[]
    rejected=[]
    # Separate blocks to avoid downloading years of already published history.
    blocks=[(anchor_date,anchor_date)]
    if available:
        for y in sorted({d.year for d in available}):
            dd=[d for d in available if d.year==y]
            blocks.append((min(dd),max(dd)))
    for i,(lo,hi) in enumerate(blocks):
        p=OUT/f"sample-{i}.nc"
        copernicusmarine.subset(dataset_id=DATASET,minimum_longitude=float(lon.min())-.03,
            maximum_longitude=float(lon.max())+.03,minimum_latitude=float(lat.min())-.03,
            maximum_latitude=float(lat.max())+.03,start_datetime=str(lo)+"T00:00:00",
            end_datetime=str(hi)+"T23:59:59",output_directory=OUT,output_filename=p.name,overwrite=True)
        seen=set()
        with xr.open_dataset(p,decode_coords="all") as ds:
            x,y,_,_=verify_grid(ds)
            if ds.ice_concentration.attrs.get("units")!="%":raise ValueError("Wrong concentration unit")
            arr=ds.ice_concentration.isel(latitude=indices(y,lat),longitude=indices(x,lon)).transpose("time","latitude","longitude").values
            for stamp,a in zip(ds.time.values,arr):
                d=date.fromisoformat(str(stamp)[:10])
                if d in seen or not lo<=d<=hi:raise ValueError("Unexpected/duplicate subset date")
                seen.add(d)
                local=np.asarray(a[fixed],float)
                good=np.isfinite(local)&(local>=0)&(local<=100)
                if not good.all():
                    rejected.append(str(d));continue
                v=float(np.dot(weights,local)/weights.sum())
                if d==anchor_date:
                    if not np.isclose(v,anchor["value"],rtol=0,atol=1e-6):raise ValueError("Historical replay mismatch")
                else:observations.append((d,v))
        if seen!={d for d in requested if lo<=d<=hi}:raise ValueError("Missing or unexpected dates in subset")
        p.unlink()
    if rejected:raise ValueError("Incomplete fixed support; no publication: "+",".join(rejected))
    candidate,added=extend(original,observations)
    # Do not silently change the original daily observation inventory; record new weekly counts separately.
    if added:
        candidate["meta"]["incremental_weekly_observations"]=original["meta"].get("incremental_weekly_observations",0)+added
    report=dict(source_latest_date=str(latest),published_anchor=str(anchor_date),anchor_replay="passed",
        new_daily_dates=len(available),new_weekly_observations=added,source_sha256=hashlib.sha256(raw).hexdigest(),
        fixed_area_km2=float(weights.sum()/1e6),publication_changed=False)
    (OUT/"candidate.json").write_text(json.dumps(candidate,separators=(",",":"),allow_nan=False))
    (OUT/"report.json").write_text(json.dumps(report,indent=2))
    print("INCREMENTAL_UPDATE",json.dumps(report),flush=True)

if __name__=="__main__":main()
