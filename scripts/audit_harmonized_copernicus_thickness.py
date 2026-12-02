"""Read-only whole-series thickness audit on PR122 fixed support."""
import csv,json,os
from pathlib import Path
from collections import defaultdict
import numpy as np
import xarray as xr
import copernicusmarine
from analyze_copernicus_seaice import verify_grid
from audit_copernicus_anomalies import fingerprint
from build_harmonized_seaice_profile import one

OUT=Path("audit-output/harmonized-copernicus-thickness")
DATASETS={"concentration":"cmems_obs-si_bal_seaice-conc_my_1km",
          "thickness":"cmems_obs-si_bal_phy-sit_my_l4-1km_P1D-m"}

def indices(source,target):
    ix=np.array([np.argmin(abs(source-x)) for x in target])
    if len(set(ix))!=len(ix) or not np.allclose(source[ix],target,rtol=0,atol=1e-7):
        raise ValueError("Fixed mask coordinates not matched")
    return ix

def main():
    OUT.mkdir(parents=True,exist_ok=True)
    with np.load(one("fixed-mask.npz"),allow_pickle=False) as m:
        lat,lon,w,fixed=(m[k].copy() for k in ("latitude","longitude","weights_m2","fixed"))
    if fingerprint(fixed)!="f9bad03a9b8432dea0e89be461e8611fde72d7dbf6f88d7e1f22dc32418d7886":
        raise ValueError("Wrong mask")
    weights=w[fixed]/1e6
    sea=float(weights.sum())
    with one("fixed-daily.csv").open() as f:
        ref={r["date"]:r for r in csv.DictReader(f) if r["observed"]=="True"}
    if len(ref)!=4152:raise ValueError("Unexpected reference dates")
    rows=[]
    for y in range(1980,2026):
        dates=sorted(d for d,r in ref.items() if int(r["season_start"])==y)
        if not dates:raise ValueError(f"No dates {y}")
        paths={}
        for name,dataset in DATASETS.items():
            p=OUT/f"{name}-{y}.nc"
            copernicusmarine.subset(dataset_id=dataset,minimum_longitude=float(lon.min())-.03,
                maximum_longitude=float(lon.max())+.03,minimum_latitude=float(lat.min())-.03,
                maximum_latitude=float(lat.max())+.03,start_datetime=dates[0]+"T00:00:00",
                end_datetime=dates[-1]+"T23:59:59",output_directory=OUT,output_filename=p.name,overwrite=True)
            paths[name]=p
        with xr.open_dataset(paths["concentration"],decode_coords="all") as c,xr.open_dataset(paths["thickness"],decode_coords="all") as h:
            maps=[]
            for ds,var,unit in [(c,"ice_concentration","%"),(h,"ice_thickness","cm")]:
                x,z,_,_=verify_grid(ds)
                if ds[var].attrs.get("units")!=unit:raise ValueError("Unexpected units")
                arr=ds[var].isel(latitude=indices(z,lat),longitude=indices(x,lon)).transpose("time","latitude","longitude").values
                dd=[str(t)[:10] for t in ds.time.values]
                if len(set(dd))!=len(dd):raise ValueError("Duplicate date")
                maps.append(dict(zip(dd,arr)))
            cm,hm=maps
            for d in dates:
                f=np.asarray(cm[d][fixed],float)/100
                if not np.all(np.isfinite(f)&(f>=0)&(f<=1)):raise ValueError(f"Invalid concentration {d}")
                if not np.isclose(np.dot(weights,f),float(ref[d]["concentration_weighted_area_km2"]),rtol=1e-7,atol=1e-5):
                    raise ValueError(f"Reference ice area mismatch {d}")
                z=np.asarray(hm[d][fixed],float) if d in hm else np.full(len(weights),np.nan)
                for threshold in (0,15):
                    ice=(f>0)&(f>=threshold/100)
                    good=ice&np.isfinite(z)&(z>0)
                    a=float(np.dot(weights[ice],f[ice]))
                    v=float(np.dot(weights[good],f[good]))
                    p=float(np.dot(weights[good]*f[good],z[good]))
                    complete=np.isclose(a,v,rtol=1e-12,atol=1e-8)
                    # Continuous values classified using half-integer boundaries
                    # between documented integer cm classes. Open top class uses 73.
                    cls=np.array([1.5,4.5,9.5,16.5,25.5,36.5,49.5,64.5,73.0])[np.digitize(z[good],[2.5,6.5,12.5,20.5,30.5,42.5,56.5,72.5])]
                    q=float(np.dot(weights[good]*f[good],cls))
                    rows.append(dict(season=y,date=d,threshold_pct=threshold,sea_km2=sea,ice_km2=a,valid_ice_km2=v,
                        coverage_pct=100*v/a if a else None,complete=bool(complete),
                        positive_ice_zero_thickness_cells=int(np.sum(ice&(z==0))),
                        observed_ice_mean_cm=p/v if v else None,classified_ice_mean_cm=q/v if v else None,
                        partial_equivalent_cm=p/sea,complete_equivalent_cm=p/sea if complete else None,
                        complete_volume_million_m3=p/100 if complete else None,
                        classified_complete_equivalent_cm=q/sea if complete else None))
        for p in paths.values():p.unlink()
        print("SEASON",y,len(dates),flush=True)
    if len(rows)!=2*len(ref):raise ValueError("Date count mismatch")
    with (OUT/"daily.csv").open("w",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
    groups=defaultdict(list)
    for r in rows:
        t=str(r["threshold_pct"])
        for k in ("all",r["date"][5:7],"season_"+str(r["season"])):groups[t+"/"+k].append(r)
    summary={}
    for k,rs in groups.items():
        icy=[r for r in rs if r["ice_km2"]>0]
        a=sum(r["ice_km2"] for r in icy)
        summary[k]=dict(observations=len(rs),ice_observations=len(icy),coverage_pct=100*sum(r["valid_ice_km2"] for r in icy)/a if a else None,
            counts={str(t):sum(r["coverage_pct"]>=t-1e-9 for r in icy) for t in (90,95,99,100)})
    (OUT/"summary.json").write_text(json.dumps(dict(sea_km2=sea,area_crs="EPSG:3006",source_crs="EPSG:4326",groups=summary),indent=2,allow_nan=False))
if __name__=="__main__":main()
