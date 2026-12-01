"""Paired thickness pilot on identical ice-covered support.
Concentration weighted thickness, and equivalent thickness over valid sea.
No missing ice thickness is interpreted as zero.
"""
import csv,json,os
from pathlib import Path
import numpy as np
import xarray as xr
import copernicusmarine
from shapely.geometry import shape,box
from shapely.ops import transform,unary_union
from pyproj import Transformer
from analyze_copernicus_seaice import verify_grid
OUT=Path("audit-output/thickness-gaps")
OUT.mkdir(parents=True,exist_ok=True)
YEARS=[2015,2016,2017,2019,2022,2023]
geo=json.loads(Path("docs/basis-data/cells.geojson").read_text())
report=json.loads(Path("docs/basis-data/overlap.json").read_text())
ids={c["id"] for c in report["cells"] if c["coverage"]["CONC"]["valid"]>0}
full={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="provisional_cell" and f["properties"]["id"] in ids}
local={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="overlap" and f["properties"]["id"] in ids}
if set(full)!=ids or set(local)!=ids: raise ValueError("Incomplete BASIS footprints")
west,south,east,north=unary_union(list(full.values())).bounds
# Download per winter and verify all native grids before analysis.
from contextlib import ExitStack
stack=ExitStack()
pairs={}
reference=None
stable=None
for year in YEARS:
    for name,dataset in [("concentration","cmems_obs-si_bal_seaice-conc_my_1km"),("thickness","cmems_obs-si_bal_phy-sit_my_l4-1km_P1D-m")]:
        copernicusmarine.subset(dataset_id=dataset,minimum_longitude=west-.05,maximum_longitude=east+.05,
            minimum_latitude=south-.05,maximum_latitude=north+.05,
            start_datetime=f"{year}-10-01T00:00:00",end_datetime=f"{year+1}-06-06T23:59:59",
            output_directory=OUT,output_filename=f"{name}-{year}.nc",overwrite=True)
    c=stack.enter_context(xr.open_dataset(OUT/f"concentration-{year}.nc",decode_coords="all"))
    h=stack.enter_context(xr.open_dataset(OUT/f"thickness-{year}.nc",decode_coords="all"))
    pairs[year]=(c,h)
    axes=verify_grid(c)
    if reference is None:reference=axes
    for ds in (c,h):
        if any(not np.array_equal(a,b) for a,b in zip(reference,verify_grid(ds))):raise ValueError("Grid mismatch across products or winters")
    if c.ice_concentration.attrs.get("units")!="%" or h.ice_thickness.attrs.get("units")!="cm":raise ValueError("Unexpected units")
    cv=np.asarray(c.ice_concentration.transpose("time","latitude","longitude").values,dtype=float)
    valid=np.isfinite(cv)&(cv>=0)&(cv<=100)
    active=valid.any(axis=(1,2))
    if not active.any():raise ValueError(f"No concentration data {year}")
    mask=valid[active].all(axis=0)
    stable=mask if stable is None else stable&mask
project=Transformer.from_crs(4326,3035,always_xy=True).transform
def area(g):return transform(project,g.segmentize(.005)).area/1e6 if not g.is_empty else 0.
def div(a,b):return float(a/b) if b>0 else None
# Audit common concentration support across the selected winters.
# Separate local and whole coarse-footprint ice area; no inference from ice-free pixels.
rows=[];pixel_rows=[];features=[]
for year,(c,h) in pairs.items():
    lon,lat,xe,ye=verify_grid(c)
    cd=[str(t)[:10] for t in c.time.values];hd=[str(t)[:10] for t in h.time.values]
    if len(set(cd))!=len(cd) or len(set(hd))!=len(hd):raise ValueError("Duplicate dates")
    if min(xe)>west or max(xe)<east or min(ye)>south or max(ye)<north:raise ValueError("Incomplete footprints")
    cv=np.asarray(c.ice_concentration.transpose("time","latitude","longitude").values,dtype=float)
    hv=np.asarray(h.ice_thickness.transpose("time","latitude","longitude").values,dtype=float)
    valid=np.isfinite(cv)&(cv>=0)&(cv<=100)
    active=valid.any(axis=(1,2))
    hm={d:i for i,d in enumerate(hd)}
    # Union of actual municipal overlap geometry and full coarse footprints.
    local_union=unary_union(list(local.values()));full_union=unary_union(list(full.values()))
    ij=[];fw=[];lw=[];geoms=[]
    from shapely.geometry import mapping
    for i in range(len(lat)):
        for j in range(len(lon)):
            if not stable[i,j]:continue
            p=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2]))
            if not p.intersects(full_union):continue
            a=area(p.intersection(full_union))
            if a<=0:continue
            ij.append((i,j));fw.append(a);lw.append(area(p.intersection(local_union)));geoms.append(p)
    ij=np.asarray(ij);fw=np.asarray(fw);lw=np.asarray(lw);ix=(ij[:,0],ij[:,1])
    if not lw.sum()>0:raise ValueError("Empty municipal mask")
    if np.any(lw>fw+1e-6):raise ValueError("Local weights exceed full")
    ice_days=np.zeros(len(lw),dtype=int);missing_days=np.zeros(len(lw),dtype=int)
    for n,d in enumerate(cd):
        if not active[n]:continue
        f=cv[n][ix]/100
        if not np.all(np.isfinite(f)&(f>=0)&(f<=1)):raise ValueError("Invalid common concentration")
        z=hv[hm[d]][ix] if d in hm else np.full(len(lw),np.nan)
        ice=f>0
        good=np.isfinite(z)&(z>=0)
        missing=ice&~good
        ice_days+=ice;missing_days+=missing
        li=float(np.dot(lw,f));lm=float(np.dot(lw[missing],f[missing]))
        fi=float(np.dot(fw,f));fm=float(np.dot(fw[missing],f[missing]))
        rows.append(dict(season=year,date=d,thickness_timestamp_present=d in hm,fixed_local_sea_km2=float(lw.sum()),
            local_ice_km2=li,local_missing_ice_km2=lm,local_coverage_pct=div(100*(li-lm),li),
            regional_ice_km2=fi,regional_missing_ice_km2=fm,regional_coverage_pct=div(100*(fi-fm),fi),
            local_valid_thickness_pixels=int(np.sum(good&(lw>0))),local_ice_pixels=int(np.sum(ice&(lw>0)))))
    for k,(i,j) in enumerate(ij):
        if lw[k]<=0:continue
        p=dict(season=year,row=int(i),column=int(j),lon=float(lon[j]),lat=float(lat[i]),
            local_sea_km2=float(lw[k]),ice_days=int(ice_days[k]),missing_ice_days=int(missing_days[k]),
            missing_ice_day_pct=div(100*missing_days[k],ice_days[k]))
        pixel_rows.append(p)
        if missing_days[k]>0:
            features.append(dict(type="Feature",geometry=mapping(geoms[k].intersection(local_union)),properties=p))
stack.close()
for name,rr in [("daily",rows),("pixels",pixel_rows)]:
    with (OUT/f"{name}.csv").open("w",newline="") as f:
        w=csv.DictWriter(f,fieldnames=list(rr[0]));w.writeheader();w.writerows(rr)
(OUT/"missing-ice-pixels.geojson").write_text(json.dumps(dict(type="FeatureCollection",features=features),allow_nan=False))
summary={"method":"Fixed common concentration mask across selected six seasons; positive concentration-weighted ice area; zero thickness is valid by numeric convention; missing or negative thickness on ice excluded. Missing on ice is not necessarily a missing source chart. Local polygons EPSG:4326 provisional BASIS geometry; area EPSG:3035. No raster rendered.","groups":{}}
for y in YEARS:
    rs=[r for r in rows if r["season"]==y]
    local_ice=sum(r["local_ice_km2"] for r in rs);regional_ice=sum(r["regional_ice_km2"] for r in rs)
    lm=sum(r["local_missing_ice_km2"] for r in rs);rm=sum(r["regional_missing_ice_km2"] for r in rs)
    bad=[r for r in rs if r["local_missing_ice_km2"]>1e-8]
    summary["groups"][str(y)]={"concentration_dates":len(rs),"fixed_local_sea_km2":rs[0]["fixed_local_sea_km2"],
        "ice_dates":sum(r["local_ice_km2"]>0 for r in rs),"local_incomplete_dates":len(bad),
        "local_all_ice_missing_dates":sum(r["local_ice_km2"]>0 and r["local_coverage_pct"]<1e-8 for r in rs),
        "regional_incomplete_dates":sum(r["regional_missing_ice_km2"]>1e-8 for r in rs),
        "missing_timestamp_dates":sum(not r["thickness_timestamp_present"] for r in rs),
        "local_ice_area_day_coverage_pct":div(100*(local_ice-lm),local_ice),"regional_ice_area_day_coverage_pct":div(100*(regional_ice-rm),regional_ice),
        "first_local_gap":bad[0]["date"] if bad else None,"last_local_gap":bad[-1]["date"] if bad else None,
        "local_gap_dates_by_month":{str(m):sum(int(r["date"][5:7])==m for r in bad) for m in (10,11,12,1,2,3,4,5,6)}}
(OUT/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2,allow_nan=False))
