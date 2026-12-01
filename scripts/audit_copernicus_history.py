"""Historical native-grid audit. No interpolation, corrections or publication."""
import csv
import json
import os
from collections import Counter
from datetime import date, timedelta
from pathlib import Path
import numpy as np
import xarray as xr
import copernicusmarine
from shapely.ops import transform
from fetch_seaice import load_lulea_sea_3006
from pilot_copernicus_seaice import DATASETS
from compare_copernicus_smhi import TO_NATIVE
from analyze_copernicus_seaice import weights, verify_grid
from audit_copernicus_anomalies import fingerprint, flags

OUT=Path("audit-output/copernicus-history")

def main():
    first=int(os.environ["FIRST_YEAR"]);last=int(os.environ["LAST_YEAR"])
    if not 1980<=first<=last<=2025:
        raise ValueError("Invalid season range")
    OUT.mkdir(parents=True,exist_ok=True)
    sea=load_lulea_sea_3006()
    west,south,east,north=transform(TO_NATIVE,sea).bounds
    bounds=dict(minimum_longitude=west-.1,maximum_longitude=east+.1,minimum_latitude=south-.1,maximum_latitude=north+.1)
    reference=None
    for year in range(first,last+1):
        start=max(date(year,8,1),date(1980,11,3))
        end=min(date(year+1,7,31),date(2026,5,10))
        folder=OUT/str(year);folder.mkdir(exist_ok=True)
        for name,dataset in DATASETS.items():
            copernicusmarine.subset(dataset_id=dataset,**bounds,start_datetime=str(start)+"T00:00:00",end_datetime=str(end)+"T23:59:59",output_directory=folder,output_filename=name+".nc",overwrite=True)
        rows=[];masks=[];thick_masks=[];grid_report={}
        with xr.open_dataset(folder/"concentration.nc",decode_coords="all") as c, xr.open_dataset(folder/"thickness.nc",decode_coords="all") as t:
            verify_grid(t)
            for k in ("longitude","latitude","time"):
                if not np.array_equal(c[k].values,t[k].values):
                    raise ValueError(f"Different {k} axes {year}")
            if c.ice_concentration.attrs.get("units")!="%" or t.ice_thickness.attrs.get("units")!="cm":
                raise ValueError("Unexpected units")
            axes=(c.latitude.values.copy(),c.longitude.values.copy())
            if reference is None:
                reference=axes
            elif not all(np.array_equal(a,b) for a,b in zip(reference,axes)):
                raise ValueError(f"Grid changed within batch {year}")
            w,grid_report=weights(c,sea)
            grid_report["grid_hash"]=fingerprint(axes[0])+":"+fingerprint(axes[1])
            grid_report["weight_hash"]=fingerprint(w)
            local=w>0
            dates=[str(x)[:10] for x in c.time.values]
            if dates!=sorted(set(dates)):
                raise ValueError("Duplicate or unordered dates")
            for i,key in enumerate(dates):
                a=c.ice_concentration.isel(time=i).transpose("latitude","longitude").values
                b=t.ice_thickness.isel(time=i).transpose("latitude","longitude").values
                valid=local&np.isfinite(a)&(a>=0)&(a<=100)
                ice=valid&(a>=10)
                thick=ice&np.isfinite(b)&(b>=0)
                va=float(w[valid].sum());ia=float(w[ice].sum());ta=float(w[thick].sum())
                if va:
                    masks.append(valid.copy())
                if ta:
                    thick_masks.append((local&np.isfinite(b)&(b>=0)).copy())
                rows.append(dict(date=key,season_start=year,valid_cells=int(valid.sum()),
                    zero_cells=int((valid&(a==0)).sum()),valid_area_km2=va/1e6,
                    presence_pct=100*ia/va if va else None,
                    ice_area_km2=ia/1e6 if va else None,
                    concentration_weighted_area_km2=float(np.sum(w[valid]*a[valid]/100))/1e6 if va else None,
                    thickness_area_km2=ta/1e6,
                    mean_thickness_cm=float(np.sum(w[thick]*b[thick])/ta) if ta else None,
                    max_cell_thickness_cm=float(b[thick].max()) if ta else None,
                    concentration_hash=fingerprint(a[local]),thickness_hash=fingerprint(b[local]),
                    valid_mask_hash=fingerprint(valid),flags=[]))
            if not masks:
                raise ValueError(f"No valid concentration dates in {year}")
            always=np.logical_and.reduce(masks);ever=np.logical_or.reduce(masks)
            np.savez_compressed(folder/"masks.npz",latitude=axes[0],longitude=axes[1],weights_m2=w,always=always,ever=ever)
            observed=[r for r in rows if r["presence_pct"] is not None]
            flags(rows)
            # Older archives can be weekly: separately flag repetition and isolated zero
            # between actual observations, with the elapsed time explicitly retained.
            for i,r in enumerate(observed):
                p=observed[i-1] if i else None;q=observed[i+1] if i+1<len(observed) else None
                gap=(date.fromisoformat(r["date"])-date.fromisoformat(p["date"])).days if p else None
                r["days_since_valid_observation"]=gap
                if p and gap<=8 and r["concentration_hash"]==p["concentration_hash"]:
                    r["flags"].append("repeated_observation_grid")
                if p and q and gap<=8 and (date.fromisoformat(q["date"])-date.fromisoformat(r["date"])).days<=8 and r["presence_pct"]==0 and min(p["presence_pct"],q["presence_pct"])>10:
                    r["flags"].append("isolated_zero_observation")
            all_days={(start+timedelta(days=i)).isoformat() for i in range((end-start).days+1)}
            summary=dict(year=year,window=[str(start),str(end)],calendar_days=len(all_days),
                timestamps=len(rows),missing_timestamps=sorted(all_days-set(dates)),
                timestamps_without_valid_values=len(rows)-len(observed),
                valid_dates=len(observed),first_valid=observed[0]["date"],last_valid=observed[-1]["date"],
                observation_gap_days=dict(Counter(r["days_since_valid_observation"] for r in observed[1:])),
                flags=dict(Counter(f for r in rows for f in r["flags"])),
                always_valid_km2=float(w[always].sum()/1e6),ever_valid_km2=float(w[ever].sum()/1e6),
                never_valid_km2=float(w[local&~ever].sum()/1e6),
                intermittent_km2=float(w[ever&~always].sum()/1e6),
                always_mask_hash=fingerprint(always),ever_mask_hash=fingerprint(ever),grid=grid_report)
            (folder/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
            (folder/"daily.json").write_text(json.dumps(rows,allow_nan=False))
            print("HISTORY_SUMMARY",json.dumps(summary,allow_nan=False),flush=True)
            for r in rows:
                if r["flags"] and ("isolated_zero" in r["flags"] or "isolated_zero_observation" in r["flags"]):
                    print("ZERO_CANDIDATE",json.dumps(r,allow_nan=False),flush=True)
        # Keep raw downloads in artifact for provenance.
    print("Historical audit finished; no publication or corrections.")

if __name__=="__main__":
    main()
