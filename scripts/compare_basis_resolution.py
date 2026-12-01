"""Paired resolution experiment: aggregate full coarse footprints, not municipal clips."""
import json, csv, os
from pathlib import Path
import numpy as np
import xarray as xr
import copernicusmarine
from shapely.geometry import shape, box
from shapely.ops import transform, unary_union
from pyproj import Transformer
from analyze_copernicus_seaice import verify_grid

OUT=Path("audit-output/basis-resolution")
OUT.mkdir(parents=True,exist_ok=True)
year=int(os.environ.get("TEST_SEASON","2023"))
if not 2017<=year<=2024: raise ValueError("Unsupported season")
geo=json.loads(Path("docs/basis-data/cells.geojson").read_text())
report=json.loads(Path("docs/basis-data/overlap.json").read_text())
if report["status"]!="provisional_timeseries_complete": raise ValueError("Missing pilot provenance")
ids={c["id"] for c in report["cells"] if c["coverage"]["CONC"]["valid"]>0}
full={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="provisional_cell" and f["properties"]["id"] in ids}
local={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="overlap" and f["properties"]["id"] in ids}
if set(full)!=ids or set(local)!=ids: raise ValueError("Incomplete BASIS footprints")
west,south,east,north=unary_union(list(full.values())).bounds
path=OUT/"concentration.nc"
copernicusmarine.subset(dataset_id="cmems_obs-si_bal_seaice-conc_my_1km",
    minimum_longitude=west-.05,maximum_longitude=east+.05,
    minimum_latitude=south-.05,maximum_latitude=north+.05,
    start_datetime=f"{year}-10-01T00:00:00",end_datetime=f"{year+1}-06-06T23:59:59",
    output_directory=OUT,output_filename=path.name,overwrite=True)
project=Transformer.from_crs(4326,3035,always_xy=True).transform
def area(g): return transform(project,g.segmentize(.005)).area/1e6 if not g.is_empty else 0.
rows=[]
with xr.open_dataset(path,decode_coords="all") as ds:
    lon,lat,xe,ye=verify_grid(ds)
    if ds.ice_concentration.attrs.get("units")!="%": raise ValueError("Unexpected concentration units")
    if min(xe)>west or max(xe)<east or min(ye)>south or max(ye)<north: raise ValueError("Download misses coarse cell footprint")
    weights=[]
    for cid in sorted(ids):
        ix=[]; fw=[]; lw=[]
        for i in range(len(lat)):
            for j in range(len(lon)):
                g=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2]))
                if not g.intersects(full[cid]): continue
                a=area(g.intersection(full[cid]))
                if a<=0: continue
                ix.append((i,j));fw.append(a);lw.append(area(g.intersection(local[cid])))
        fw=np.array(fw);lw=np.array(lw);ix=np.array(ix)
        if abs(fw.sum()/area(full[cid])-1)>.001 or abs(lw.sum()/area(local[cid])-1)>.001:
            raise ValueError(f"Geometry partition mismatch {cid}")
        weights.append((cid,ix,fw,lw))
    cell_rows=[]
    for n,t in enumerate(ds.time.values):
        a=ds.ice_concentration.isel(time=n).transpose("latitude","longitude").values
        native_sum=coarse_sum=covered=0.
        for cid,ix,fw,lw in weights:
            v=a[ix[:,0],ix[:,1]]
            ok=np.isfinite(v)&(v>=0)&(v<=100)
            fa=float(fw[ok].sum());la=float(lw[ok].sum())
            if not fa or not la: continue
            regional=float(np.dot(fw[ok],v[ok])/fa)
            municipal=float(np.dot(lw[ok],v[ok])/la)
            native_sum+=municipal*la;coarse_sum+=regional*la;covered+=la
            cell_rows.append(dict(date=str(t)[:10],cell=cid,native_pct=municipal,coarse_pct=regional,valid_local_km2=la,valid_full_cell_km2=fa))
        if covered:
            rows.append(dict(date=str(t)[:10],native_pct=native_sum/covered,coarse_pct=coarse_sum/covered,
                difference_pp=(coarse_sum-native_sum)/covered,native_ice_km2=native_sum/100,coarse_ice_km2=coarse_sum/100,
                common_valid_km2=covered,coverage_pct=100*covered/report["municipal_sea_km2"]))
if not rows: raise ValueError("No paired observations")
def write(name,data):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(data[0]));w.writeheader();w.writerows(data)
write("paired-daily.csv",rows);write("paired-cells.csv",cell_rows)
def stats(rs):
    if not rs:return {"n":0}
    d=np.array([r["difference_pp"] for r in rs])
    return {"n":len(rs),"bias_pp":float(d.mean()),"mae_pp":float(abs(d).mean()),"rmse_pp":float(np.sqrt(np.mean(d*d))),"max_abs_pp":float(abs(d).max())}
summary={"season":year,"method":"Full BASIS footprint averages over valid Copernicus marine pixels; compare on identical municipal valid fine-grid area, excluding historically unobserved BASIS cells. Provisional BASIS grid; no raster rendered.","all":stats(rows),"coverage_ge_95":stats([r for r in rows if r["coverage_pct"]>=95]),"phases":{},"timing":{}}
for name,months in [("freeze_up",(10,11,12)),("midwinter",(1,2,3)),("melt",(4,5,6))]:
    summary["phases"][name]=stats([r for r in rows if int(r["date"][5:7]) in months])
for k in ("native_pct","coarse_pct"):
    summary["timing"][k]={}
    for threshold in (10,50,90):
        hits=[r["date"] for r in rows if r["coverage_pct"]>=95 and r[k]>=threshold]
        summary["timing"][k][str(threshold)]={"first":min(hits) if hits else None,"last":max(hits) if hits else None,"observed_days":len(hits)}
(OUT/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2))
