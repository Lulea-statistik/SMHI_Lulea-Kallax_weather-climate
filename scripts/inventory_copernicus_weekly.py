"""Inventory delivered timestamps and local valid values; not independent chart dates."""
import csv,json,statistics
from pathlib import Path
from datetime import date
from collections import Counter
import numpy as np
import xarray as xr
import copernicusmarine
from analyze_copernicus_seaice import verify_grid
OUT=Path("audit-output/copernicus-weekly")
OUT.mkdir(parents=True,exist_ok=True)
# Small offshore test window near Lulea; no municipal area inference.
datasets={"concentration":("cmems_obs-si_bal_seaice-conc_my_1km","ice_concentration","%"),
          "thickness":("cmems_obs-si_bal_phy-sit_my_l4-1km_P1D-m","ice_thickness","cm")}
rows=[];summary=[]
for name,(dataset,var,units) in datasets.items():
    for y in range(1980,2025):
        path=OUT/f"{name}-{y}.nc"
        copernicusmarine.subset(dataset_id=dataset,minimum_longitude=22.40,maximum_longitude=22.60,
            minimum_latitude=65.20,maximum_latitude=65.30,start_datetime=f"{y}-10-01T00:00:00",
            end_datetime=f"{y+1}-06-06T23:59:59",output_directory=OUT,output_filename=path.name,overwrite=True)
        with xr.open_dataset(path,decode_coords="all") as ds:
            verify_grid(ds)
            if ds[var].attrs.get("units")!=units:raise ValueError("Unexpected units")
            dates=[date.fromisoformat(str(t)[:10]) for t in ds.time.values]
            if dates!=sorted(set(dates)):raise ValueError("Duplicate or unordered dates")
            a=np.asarray(ds[var].transpose("time","latitude","longitude").values,dtype=float)
            valid=np.isfinite(a)&(a>=0)
            if name=="concentration":valid &= a<=100
            has=valid.any(axis=(1,2))
            # Repeated identical local arrays are diagnostic only, never proof of duplicated source charts.
            repeated=[False]+[bool(np.array_equal(a[i],a[i-1],equal_nan=True)) for i in range(1,len(a))]
            for i,d in enumerate(dates):
                rows.append(dict(product=name,season=y,date=d.isoformat(),weekday=d.weekday(),
                    valid_local_pixels=int(valid[i].sum()),identical_to_previous_local_array=repeated[i]))
            good=[d for d,v in zip(dates,has) if v]
            def gaps(dd):
                return dict(sorted(Counter((b-a).days for a,b in zip(dd,dd[1:])).items()))
            summary.append(dict(product=name,season=y,delivered_dates=len(dates),local_valid_dates=len(good),
                first_date=dates[0].isoformat() if dates else None,last_date=dates[-1].isoformat() if dates else None,
                delivered_gap_counts=gaps(dates),valid_gap_counts=gaps(good),
                valid_weekdays=dict(sorted(Counter(d.weekday() for d in good).items())),
                identical_local_pairs=sum(repeated)))
        path.unlink()
        print(json.dumps(summary[-1]),flush=True)
with (OUT/"inventory.csv").open("w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
(OUT/"inventory-summary.json").write_text(json.dumps({"method":"Delivered dates and valid local pixels in a small test window. Repeated arrays do not establish original chart dates. Weekday 0=Monday.","seasons":summary},indent=2))
