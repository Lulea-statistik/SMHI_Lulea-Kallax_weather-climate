"""Recalculate historical observations on the intersection of valid native masks.
Only reads verified historical audit artifacts; no downloads from Copernicus.
"""
import json
import csv
from pathlib import Path
from collections import Counter
import numpy as np
import xarray as xr
from analyze_copernicus_seaice import verify_grid
from audit_copernicus_anomalies import fingerprint

ROOT=Path("history-input")
OUT=Path("audit-output/copernicus-fixed-mask")
YEARS=range(1980,2026)

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    folders={}
    for p in ROOT.rglob("masks.npz"):
        year=int(p.parent.name)
        if year in folders: raise ValueError(f"Duplicate season {year}")
        folders[year]=p.parent
    if set(folders)!=set(YEARS): raise ValueError(f"Unexpected season inventory {sorted(folders)}")
    fixed=None;ever=None;ref=None
    for year in YEARS:
        folder=folders[year]
        with np.load(folder/"masks.npz",allow_pickle=False) as m:
            axes=(m["latitude"],m["longitude"],m["weights_m2"])
            always=m["always"];some=m["ever"]
            if ref is None: ref=tuple(a.copy() for a in axes)
            if not all(np.array_equal(a,b) for a,b in zip(ref,axes)):
                raise ValueError(f"Grid or weights differ: {year}")
            if always.shape!=ref[2].shape or some.shape!=always.shape or np.any(always&~some):
                raise ValueError(f"Invalid masks {year}")
            if np.any(some & (ref[2]<=0)): raise ValueError("Mask outside sea")
            summary=json.loads((folder/"summary.json").read_text())
            if fingerprint(always)!=summary["always_mask_hash"] or fingerprint(some)!=summary["ever_mask_hash"]:
                raise ValueError(f"Mask hash mismatch {year}")
            fixed=always.copy() if fixed is None else fixed&always
            ever=some.copy() if ever is None else ever|some
    lat,lon,w=ref
    total=float(w[fixed].sum())
    if not total>0: raise ValueError("Empty common mask")
    np.savez_compressed(OUT/"fixed-mask.npz",latitude=lat,longitude=lon,weights_m2=w,fixed=fixed,ever=ever)
    report=dict(seasons=46,mask_cells=int(fixed.sum()),mask_area_km2=total/1e6,
                excluded_intermittent_km2=float(w[ever&~fixed].sum()/1e6),
                mask_hash=fingerprint(fixed),source_crs="EPSG:4326",area_crs="EPSG:3006")
    rows=[];seasons=[]
    for year in YEARS:
        folder=folders[year]
        original=json.loads((folder/"daily.json").read_text())
        bydate={r["date"]:r for r in original}
        if len(bydate)!=len(original): raise ValueError(f"Duplicate audit dates {year}")
        local=w>0
        season=[]
        with xr.open_dataset(folder/"concentration.nc",decode_coords="all") as c, xr.open_dataset(folder/"thickness.nc",decode_coords="all") as t:
            verify_grid(c);verify_grid(t)
            for ds in (c,t):
                if not np.array_equal(ds.latitude.values,lat) or not np.array_equal(ds.longitude.values,lon):
                    raise ValueError(f"Source axes mismatch {year}")
            if not np.array_equal(c.time.values,t.time.values): raise ValueError("Time axes mismatch")
            if c.ice_concentration.attrs.get("units")!="%" or t.ice_thickness.attrs.get("units")!="cm":
                raise ValueError("Unexpected units")
            dates=[str(x)[:10] for x in c.time.values]
            if dates!=sorted(set(dates)) or set(dates)!=set(bydate): raise ValueError("Date inventory mismatch")
            for i,key in enumerate(dates):
                a=c.ice_concentration.isel(time=i).transpose("latitude","longitude").values
                b=t.ice_thickness.isel(time=i).transpose("latitude","longitude").values
                old=bydate[key]
                if fingerprint(a[local])!=old["concentration_hash"] or fingerprint(b[local])!=old["thickness_hash"]:
                    raise ValueError(f"Source fingerprint mismatch {key}")
                valid=fixed&np.isfinite(a)&(a>=0)&(a<=100)
                va=float(w[valid].sum())
                observed=old["presence_pct"] is not None
                if observed and not np.array_equal(valid,fixed): raise ValueError(f"Fixed mask incomplete {key}")
                if not observed and va: raise ValueError(f"Unexpected observation {key}")
                ice=valid&(a>=10)
                thick=ice&np.isfinite(b)&(b>=0)
                ia=float(w[ice].sum());ta=float(w[thick].sum())
                # Mask changes in the previous audit include transitions from missing dates.
                flags=[f for f in old["flags"] if f!="changed_valid_mask"]
                r=dict(date=key,season_start=year,observed=observed,valid_area_km2=va/1e6,
                    presence_pct=100*ia/total if observed else None,
                    ice_area_km2=ia/1e6 if observed else None,
                    concentration_weighted_area_km2=float(np.sum(w[valid]*a[valid]/100))/1e6 if observed else None,
                    thickness_area_km2=ta/1e6 if observed else None,
                    thickness_coverage_pct=100*ta/ia if ia else None,
                    mean_thickness_cm=float(np.sum(w[thick]*b[thick])/ta) if ta else None,
                    max_cell_thickness_cm=float(b[thick].max()) if ta else None,
                    original_presence_pct=old["presence_pct"],
                    original_mean_thickness_cm=old["mean_thickness_cm"],
                    quality_flags=";".join(flags))
                rows.append(r);season.append(r)
        obs=[r for r in season if r["observed"]]
        diff=[r["presence_pct"]-r["original_presence_pct"] for r in obs]
        sm=dict(year=year,valid_dates=len(obs),first=obs[0]["date"],last=obs[-1]["date"],
                max_absolute_presence_difference_pp=max(map(abs,diff)),
                mean_absolute_presence_difference_pp=float(np.mean(np.abs(diff))),
                dates_with_thickness=sum(r["mean_thickness_cm"] is not None for r in obs),
                dates_with_partial_thickness=sum(r["thickness_coverage_pct"] is not None and r["thickness_coverage_pct"]<99.999999 for r in obs))
        seasons.append(sm)
        print("FIXED_SEASON",json.dumps(sm,allow_nan=False),flush=True)
    report["valid_dates"]=sum(r["observed"] for r in rows)
    if report["valid_dates"]!=4152: raise ValueError("Unexpected observation count vs verified run #2")
    report["calendar_dates"]=len(rows)
    report["max_absolute_presence_difference_pp"]=max(r["max_absolute_presence_difference_pp"] for r in seasons)
    report["quality_flags"]=dict(Counter(f for r in rows for f in r["quality_flags"].split(";") if f))
    report["seasons_summary"]=seasons
    with (OUT/"fixed-daily.csv").open("w",encoding="utf-8",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
    (OUT/"fixed-summary.json").write_text(json.dumps(report,indent=2,allow_nan=False))
    print("FIXED_SUMMARY",json.dumps(report,allow_nan=False),flush=True)

if __name__=="__main__":
    main()
