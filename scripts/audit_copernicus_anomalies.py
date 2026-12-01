"""Read-only targeted audit of original Copernicus grids and archived SMHI polygons."""
import hashlib
import json
from datetime import date, timedelta
from pathlib import Path
import numpy as np
import xarray as xr
import copernicusmarine
from shapely.ops import transform, unary_union
from shapely.geometry import shape, Polygon
from fetch_seaice import ROOT, load_lulea_sea_3006, season_label
from pilot_copernicus_seaice import DATASETS
from compare_copernicus_smhi import cells, polygonal, area_intersection, TO_AREA, TO_NATIVE
from analyze_copernicus_seaice import verify_grid

OUT=Path("audit-output/copernicus-anomalies")
TARGETS=("2017-12-21","2018-04-11","2019-03-31","2020-04-08")

def fingerprint(a):
    # Canonicalize NaN payload and byte order; preserve all finite values.
    a=np.asarray(a,dtype="<f8").copy()
    a[np.isnan(a)]=np.nan
    a[a==0]=0
    return hashlib.sha256(a.tobytes()).hexdigest()

def flags(rows):
    """Candidates only. Missing dates are never treated as zero."""
    for i,r in enumerate(rows):
        if r.get("presence_pct") is None:
            continue
        p=rows[i-1] if i else None
        q=rows[i+1] if i+1<len(rows) else None
        v=r["presence_pct"]
        prev=p.get("presence_pct") if p else None
        nxt=q.get("presence_pct") if q else None
        adjacent=lambda x: x is not None and abs((date.fromisoformat(x["date"])-date.fromisoformat(r["date"])).days)==1
        f=[]
        if v==0 and adjacent(p) and adjacent(q) and prev is not None and nxt is not None and min(prev,nxt)>10:
            f.append("isolated_zero")
        if p and p.get("concentration_hash")==r["concentration_hash"]:
            f.append("repeated_concentration_grid")
        if adjacent(p) and prev is not None and abs(v-prev)>30:
            f.append("large_daily_change")
        if p and p.get("valid_mask_hash")!=r["valid_mask_hash"]:
            f.append("changed_valid_mask")
        r["flags"]=f
    return rows

def audit():
    OUT.mkdir(parents=True,exist_ok=True)
    sea=load_lulea_sea_3006()
    west,south,east,north=transform(TO_NATIVE,sea).bounds
    bounds=dict(minimum_longitude=west-.1,maximum_longitude=east+.1,minimum_latitude=south-.1,maximum_latitude=north+.1)
    report={}
    for target in TARGETS:
        d=date.fromisoformat(target)
        start=d-timedelta(days=3);end=d+timedelta(days=3)
        for name,dataset in DATASETS.items():
            copernicusmarine.subset(dataset_id=dataset,**bounds,start_datetime=str(start)+"T00:00:00",end_datetime=str(end)+"T23:59:59",output_directory=OUT,output_filename=f"{target}-{name}.nc",overwrite=True)
        rows=[]
        with xr.open_dataset(OUT/f"{target}-concentration.nc",decode_coords="all") as c, xr.open_dataset(OUT/f"{target}-thickness.nc",decode_coords="all") as t:
            verify_grid(t)
            for k in ("longitude","latitude","time"):
                if not np.array_equal(c[k].values,t[k].values):
                    raise ValueError(f"Different {k} axes for {target}")
            if c.ice_concentration.attrs.get("units")!="%" or t.ice_thickness.attrs.get("units")!="cm":
                raise ValueError("Unexpected units")
            ij,polys=cells(c,sea)
            w=np.array([g.area for g in polys])
            prev=None
            for n,stamp in enumerate(c.time.values):
                key=str(stamp)[:10]
                a=c.ice_concentration.isel(time=n).transpose("latitude","longitude").values
                b=t.ice_thickness.isel(time=n).transpose("latitude","longitude").values
                local=a[ij[:,0],ij[:,1]]
                valid=np.isfinite(local)&(local>=0)&(local<=100)
                va=w[valid].sum()
                row={"date":key,"target":key==target,"valid_area_km2":float(va/1e6),
                     "presence_pct":float(100*w[valid&(local>=10)].sum()/va) if va else None,
                     "valid_cells":int(valid.sum()),"zero_cells":int((valid&(local==0)).sum()),
                     "concentration_hash":fingerprint(local),"full_subset_concentration_hash":fingerprint(a),
                     "thickness_hash":fingerprint(b[ij[:,0],ij[:,1]]),"valid_mask_hash":fingerprint(valid)}
                if prev is not None:
                    equal=(local==prev)|(np.isnan(local)&np.isnan(prev))
                    row["changed_local_concentration_cells"]=int((~equal).sum())
                prev=local.copy()
                for name in ("sea_ice_classification","product_quality"):
                    if name in c and set(c[name].dims)=={"time","latitude","longitude"}:
                        v=c[name].isel(time=n).transpose("latitude","longitude").values[ij[:,0],ij[:,1]]
                        values,counts=np.unique(v[np.isfinite(v)],return_counts=True)
                        row[name+"_counts"]={str(float(x)):int(y) for x,y in zip(values,counts)}
                        row[name+"_attrs"]={k:str(v) for k,v in c[name].attrs.items()}
                path=ROOT/"docs"/"seaice"/season_label(date.fromisoformat(key)).replace("/","-")/(key+".geojson")
                if path.exists():
                    raw=path.read_bytes();fc=json.loads(raw);p=fc["properties"]
                    if p.get("geometry_crs")!="EPSG:4326" or p.get("area_crs")!="EPSG:3006" or p.get("source_date")!=key:
                        raise ValueError(f"Unverified SMHI metadata {key}")
                    if any(f["properties"].get("source_date")!=key for f in fc["features"]):
                        raise ValueError(f"Mixed SMHI dates {key}")
                    coverage=polygonal(unary_union([polygonal(transform(TO_AREA,shape(f["geometry"]))) for f in fc["features"] if f["properties"]["kind"]=="smhi_analysis"]))
                    ice=polygonal(unary_union([polygonal(transform(TO_AREA,shape(f["geometry"]))) for f in fc["features"] if f["properties"]["kind"]=="ice"]))
                    areas=np.array([area_intersection(g,coverage).area if v else 0 for g,v in zip(polys,valid)])
                    common=areas.sum()
                    common_geom=polygonal(unary_union([area_intersection(g,coverage) for g,v in zip(polys,valid) if v]))
                    row.update(smhi_archived_geojson_sha256=hashlib.sha256(raw).hexdigest(),
                               common_area_km2=float(common/1e6),
                               smhi_presence_common_pct=float(100*area_intersection(ice,common_geom).area/common) if common else None,
                               cop_presence_common_pct=float(100*areas[valid&(local>=10)].sum()/common) if common else None)
                    (OUT/f"smhi-{key}.geojson").write_bytes(raw)
                rows.append(row)
        if not any(r["target"] for r in rows):
            raise ValueError(f"Missing target date {target}")
        report[target]=flags(rows)
        for r in rows:
            print("AUDIT_DAY",json.dumps(r,allow_nan=False),flush=True)
        (OUT/"audit.json").write_text(json.dumps(report,indent=2,allow_nan=False))
    print("Audit complete: flags only; no source values changed.")

if __name__=="__main__":
    audit()
