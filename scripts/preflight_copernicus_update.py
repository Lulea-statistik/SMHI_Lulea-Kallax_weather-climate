"""Preflight for recurring concentration updates; no published data changes."""
import json, hashlib
from pathlib import Path
import numpy as np
import copernicusmarine
import xarray as xr
from build_harmonized_seaice_profile import one
from audit_copernicus_anomalies import fingerprint
from analyze_copernicus_seaice import verify_grid
from audit_harmonized_copernicus_thickness import indices

DATASET = "cmems_obs-si_bal_seaice-conc_my_1km"
OUT = Path("audit-output/copernicus-update-preflight")
EXPECTED = "f9bad03a9b8432dea0e89be461e8611fde72d7dbf6f88d7e1f22dc32418d7886"

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    mask = one("fixed-mask.npz")
    with np.load(mask, allow_pickle=False) as m:
        lat, lon, w, fixed = (m[k].copy() for k in ("latitude","longitude","weights_m2","fixed"))
    assert fixed.dtype == np.bool_
    if fingerprint(fixed) != EXPECTED:
        raise ValueError("Fixed mask fingerprint mismatch")
    if w.shape != fixed.shape or fixed.shape != (len(lat),len(lon)):
        raise ValueError("Invalid mask dimensions")
    if not np.all(np.isfinite(w[fixed]) & (w[fixed] > 0)):
        raise ValueError("Invalid fixed weights")
    profile = json.loads(Path("docs/harmonized-seaice-profile.json").read_text())
    area = float(w[fixed].sum()/1e6)
    if not np.isclose(area, profile["meta"]["copernicus_area_km2"], rtol=0, atol=1e-8):
        raise ValueError("Published support area mismatch")
    observed = [r for r in profile["rows"] if r["mode"]=="all_values" and r["source"]=="Copernicus" and r["value"] is not None]
    last = max(r["observed"] for r in observed)
    # Inspect the same reprocessed product, not an uncalibrated near-real-time substitute.
    with copernicusmarine.open_dataset(dataset_id=DATASET) as ds:
        dates = np.asarray(ds.time.values).astype("datetime64[D]")
        if len(dates)==0 or np.isnat(dates).any():
            raise ValueError("Invalid source time axis")
        latest = str(dates.max())
    # Streaming access may omit the CF grid mapping variable. Use the same
    # local NetCDF subset method as the successful historical thickness audit.
    sample = OUT / "latest-concentration.nc"
    copernicusmarine.subset(dataset_id=DATASET,
        minimum_longitude=float(lon.min())-.03,
        maximum_longitude=float(lon.max())+.03,
        minimum_latitude=float(lat.min())-.03,
        maximum_latitude=float(lat.max())+.03,
        start_datetime=latest+"T00:00:00",
        end_datetime=latest+"T23:59:59",
        output_directory=OUT,output_filename=sample.name,overwrite=True)
    with xr.open_dataset(sample,decode_coords="all") as ds:
        x,y,_,_ = verify_grid(ds)
        ix,iy = indices(x,lon),indices(y,lat)
        if ds.ice_concentration.attrs.get("units")!="%":
            raise ValueError("Unexpected concentration unit")
        sample_dates = [str(t)[:10] for t in ds.time.values]
        if sample_dates != [latest]:
            raise ValueError(f"Unexpected subset dates: {sample_dates}")
        a = ds.ice_concentration.isel(time=0,latitude=iy,longitude=ix).transpose("latitude","longitude").values
        local = np.asarray(a[fixed],float)
        good = np.isfinite(local)&(local>=0)&(local<=100)
        coverage = float(w[fixed][good].sum()/w[fixed].sum())
        value = float(np.average(local,weights=w[fixed])) if good.all() else None
    sample.unlink()
    report = dict(dataset=DATASET, source_latest_date=latest, published_latest_week_observation=last,
                  fixed_area_km2=area, source_crs="EPSG:4326", area_crs="EPSG:3006",
                  fixed_mask_fingerprint=EXPECTED, weights_fingerprint=fingerprint(w),
                  latitude_fingerprint=fingerprint(lat), longitude_fingerprint=fingerprint(lon),
                  mask_file_sha256=hashlib.sha256(mask.read_bytes()).hexdigest(),
                  latest_day_coverage_pct=100*coverage, latest_day_concentration_pct=value,
                  publication_changed=False)
    (OUT/"report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")
    # Persist a portable, reviewable exact representation of the original mask.
    payload=dict(latitude=lat.tolist(),longitude=lon.tolist(),weights_m2=w.tolist(),fixed=fixed.tolist(),verification=report)
    (OUT/"fixed-mask.json").write_text(json.dumps(payload,separators=(",",":"),allow_nan=False))
    print("PREFLIGHT",json.dumps(report,allow_nan=False),flush=True)

if __name__=="__main__":
    main()
