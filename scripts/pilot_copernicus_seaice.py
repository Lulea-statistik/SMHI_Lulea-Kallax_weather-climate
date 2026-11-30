"""Download limited Copernicus samples; no publication or CRS assumptions."""
import json
import os
from pathlib import Path
import numpy as np
import xarray as xr
import copernicusmarine
from pyproj import CRS
from fetch_seaice import load_lulea_sea_3006
from pyproj import Transformer
from shapely.ops import transform

OUT = Path("audit-output/copernicus")
DATASETS = {
    "concentration": "cmems_obs-si_bal_seaice-conc_my_1km",
    "thickness": "cmems_obs-si_bal_phy-sit_my_l4-1km_P1D-m",
}
WINDOWS = {"1981": ("1981-02-01","1981-03-01"),
           "2018": ("2018-02-01","2018-03-01"),
           "2024": ("2024-02-01","2024-03-01")}

# Optional single-season run keeps download and geometry work bounded.
SEASON = os.environ.get("COPERNICUS_SEASON", "").strip()
if SEASON:
    start_year = int(SEASON)
    if start_year not in range(2017, 2026):
        raise ValueError("Choose a season start year 2017-2025")
    WINDOWS = {SEASON: (f"{start_year}-10-01",
                         min(f"{start_year+1}-06-06", "2026-05-10"))}
    OUT = OUT / SEASON

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    if not all(os.environ.get("COPERNICUSMARINE_SERVICE_"+k) for k in ("USERNAME","PASSWORD")):
        raise SystemExit("Configure both Copernicus repository secrets before running.")
    sea = load_lulea_sea_3006()
    lonlat = transform(Transformer.from_crs(3006,4326,always_xy=True).transform, sea)
    west,south,east,north = lonlat.bounds
    bounds = dict(minimum_longitude=west-.1, maximum_longitude=east+.1,
                  minimum_latitude=south-.1, maximum_latitude=north+.1)
    report = {"request_bounds_epsg4326":bounds, "samples":[]}
    for name, dataset in DATASETS.items():
        for year,(start,end) in WINDOWS.items():
            file = OUT / f"{name}-{year}.nc"
            copernicusmarine.subset(dataset_id=dataset, **bounds,
                start_datetime=start+"T00:00:00",end_datetime=end+"T23:59:59",
                output_directory=OUT,output_filename=file.name,overwrite=True)
            with xr.open_dataset(file,decode_coords="all") as ds:
                item = {"dataset":dataset,"file":file.name,"dimensions":dict(ds.sizes),
                        "attributes":dict(ds.attrs),"coordinates":{},"variables":{}}
                for k,v in ds.coords.items():
                    info = {"dims":v.dims,"attrs":dict(v.attrs),"dtype":str(v.dtype)}
                    if v.size and v.ndim==1:
                        info.update(first=str(v.values[0]),last=str(v.values[-1]))
                        if np.issubdtype(v.dtype,np.number) and v.size>1:
                            steps=np.diff(v.values.astype(float))
                            info.update(step_min=float(steps.min()),step_max=float(steps.max()))
                        if np.issubdtype(v.dtype,np.datetime64):
                            info["timestamps"]=[str(t) for t in v.values]
                    item["coordinates"][k]=info
                for k,v in ds.data_vars.items():
                    info={"dims":v.dims,"attrs":dict(v.attrs),
                          "grid_mapping":v.encoding.get("grid_mapping",v.attrs.get("grid_mapping")),
                          "fill_value":v.encoding.get("_FillValue")}
                    if np.issubdtype(v.dtype,np.number):
                        a=np.asarray(v.values,dtype=float)
                        valid=a[np.isfinite(a)]
                        info.update(valid_count=int(valid.size),missing_count=int(a.size-valid.size),
                                    minimum=float(valid.min()) if valid.size else None,
                                    maximum=float(valid.max()) if valid.size else None)
                    item["variables"][k]=info
                crs_candidates=[]
                for v in ds.variables.values():
                    attrs=dict(v.attrs)
                    if "grid_mapping_name" in attrs or "crs_wkt" in attrs or "spatial_ref" in attrs:
                        try:
                            crs=CRS.from_wkt(attrs.get("crs_wkt") or attrs["spatial_ref"]) if ("crs_wkt" in attrs or "spatial_ref" in attrs) else CRS.from_cf(attrs)
                            crs_candidates.append(crs.to_string())
                        except Exception:
                            pass
                item["explicit_crs_candidates"]=sorted(set(crs_candidates))
                item["crs_status"]="review_required" if not crs_candidates else "metadata_found_review_required"
                report["samples"].append(item)
                (OUT/"metadata.json").write_text(json.dumps(report,ensure_ascii=False,indent=2,default=str))
                print(json.dumps({"file":file.name,"dimensions":item["dimensions"],"crs":item["explicit_crs_candidates"],"variables":item["variables"]},default=str),flush=True)
    print("Download and metadata audit complete; no raster masking, aggregation or publication performed.")

if __name__=="__main__":
    main()
