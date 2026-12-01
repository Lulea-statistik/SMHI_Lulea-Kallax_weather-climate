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

OUT=Path("audit-output/basis-resolution-eight")
OUT.mkdir(parents=True,exist_ok=True)
YEARS=range(2017,2025)
geo=json.loads(Path("docs/basis-data/cells.geojson").read_text())
report=json.loads(Path("docs/basis-data/overlap.json").read_text())
if report["status"]!="provisional_timeseries_complete": raise ValueError("Missing pilot provenance")
ids={c["id"] for c in report["cells"] if c["coverage"]["CONC"]["valid"]>0}
full={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="provisional_cell" and f["properties"]["id"] in ids}
local={f["properties"]["id"]:shape(f["geometry"]) for f in geo["features"] if f["properties"]["kind"]=="overlap" and f["properties"]["id"] in ids}
if set(full)!=ids or set(local)!=ids: raise ValueError("Incomplete BASIS footprints")
west,south,east,north=unary_union(list(full.values())).bounds
paths=[]
for year in YEARS:
    path=OUT/f"concentration-{year}.nc"
    copernicusmarine.subset(dataset_id="cmems_obs-si_bal_seaice-conc_my_1km",
        minimum_longitude=west-.05,maximum_longitude=east+.05,
        minimum_latitude=south-.05,maximum_latitude=north+.05,
        start_datetime=f"{year}-10-01T00:00:00",end_datetime=f"{year+1}-06-06T23:59:59",
        output_directory=OUT,output_filename=path.name,overwrite=True)
    paths.append(path)
# Explicitly check all grids before concatenating. No automatic outer alignment.
from contextlib import ExitStack
stack=ExitStack()
datasets=[stack.enter_context(xr.open_dataset(p,decode_coords="all")) for p in paths]
reference=verify_grid(datasets[0])
for d in datasets:
    axes=verify_grid(d)
    if any(not np.array_equal(x,y) for x,y in zip(reference,axes)):
        raise ValueError("Copernicus grid differs across seasons")
    if d.ice_concentration.attrs.get("units")!="%":
        raise ValueError("Unexpected concentration units")
combined=xr.concat([d[["ice_concentration"]] for d in datasets],dim="time",join="exact",coords="minimal",compat="equals")
if len(np.unique(combined.time.values))!=combined.sizes["time"]:
    raise ValueError("Duplicate observation timestamps")
project=Transformer.from_crs(4326,3035,always_xy=True).transform
def area(g): return transform(project,g.segmentize(.005)).area/1e6 if not g.is_empty else 0.
rows=[]
with combined as ds:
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
    # Compute coverage on every downloaded date, including fully missing dates.
    values=np.asarray(ds.ice_concentration.transpose("time","latitude","longitude").values,dtype=float)
    valid=np.isfinite(values)&(values>=0)&(values<=100)
    active=valid.any(axis=(1,2))
    if not active.any(): raise ValueError("No dates with valid concentration in downloaded region")
    ever=valid[active].any(axis=0)
    always=valid[active].all(axis=0)
    fixed_area=0.; ever_area=0.; total_grid_area=0.
    coverage_cells=[]; features=[]
    from shapely.geometry import mapping
    for cid,ix,fw,lw in weights:
        ij=(ix[:,0],ix[:,1])
        e=ever[ij]; f=always[ij]
        fixed_area+=float(lw[f].sum());ever_area+=float(lw[e].sum());total_grid_area+=float(lw.sum())
        coverage_cells.append({"cell":cid,"local_grid_km2":float(lw.sum()),"always_valid_km2":float(lw[f].sum()),"ever_valid_km2":float(lw[e].sum())})
        for name,mask in (("always_valid",f),("intermittent",e&~f),("never_valid",~e)):
            parts=[]
            for (i,j),w in zip(ix[mask],lw[mask]):
                if w<=0: continue
                g=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2])).intersection(local[cid])
                if not g.is_empty: parts.append(g)
            if parts:
                features.append({"type":"Feature","geometry":mapping(unary_union(parts)),"properties":{"cell":cid,"kind":name,"area_km2":float(lw[mask].sum())}})
    if fixed_area<=0: raise ValueError("No constant valid municipal analysis area")
    coverage={"downloaded_dates":len(values),"dates_with_regional_values":int(active.sum()),
              "dates_without_regional_values":[str(t)[:10] for t,v in zip(ds.time.values,active) if not v],
              "municipal_sea_km2":report["municipal_sea_km2"],"historically_observed_basis_overlap_km2":total_grid_area,
              "always_valid_km2":fixed_area,"ever_valid_km2":ever_area,
              "intermittent_km2":ever_area-fixed_area,"never_valid_km2":total_grid_area-ever_area,
              "excluded_historical_cell_km2":report["municipal_sea_km2"]-total_grid_area,
              "always_valid_pct_municipal":100*fixed_area/report["municipal_sea_km2"],"cells":coverage_cells,
              "definition":"Always valid across all eight seasons on every date with any regional valid value; fully missing regional dates excluded and explicitly listed. Never valid is not proof of land."}
    (OUT/"coverage-audit.json").write_text(json.dumps(coverage,indent=2,allow_nan=False))
    (OUT/"coverage-mask.geojson").write_text(json.dumps({"type":"FeatureCollection","features":features},allow_nan=False))
    cell_rows=[]; fixed_rows=[]; coverage_rows=[]
    for n,t in enumerate(ds.time.values):
        date=str(t)[:10]; season=int(date[:4])-(int(date[5:7])<7);a=values[n];native_sum=coarse_sum=covered=0.
        fixed_native=fixed_coarse=fixed_covered=0.
        for cid,ix,fw,lw in weights:
            ij=(ix[:,0],ix[:,1]);v=a[ij];ok=valid[n][ij];stable=always[ij]
            fa=float(fw[ok].sum());la=float(lw[ok].sum())
            if fa and la:
                regional=float(np.dot(fw[ok],v[ok])/fa)
                municipal=float(np.dot(lw[ok],v[ok])/la)
                native_sum+=municipal*la;coarse_sum+=regional*la;covered+=la
                cell_rows.append(dict(date=date,season=season,cell=cid,native_pct=municipal,coarse_pct=regional,valid_local_km2=la,valid_full_cell_km2=fa))
            # Fix BOTH the regional aggregation footprint and the municipal denominator.
            sf=float(fw[stable].sum());sl=float(lw[stable].sum())
            if active[n] and sf and sl:
                if not ok[stable].all(): raise ValueError("Constant mask invariant failed")
                regional_fixed=float(np.dot(fw[stable],v[stable])/sf)
                local_fixed=float(np.dot(lw[stable],v[stable])/sl)
                fixed_native+=local_fixed*sl;fixed_coarse+=regional_fixed*sl;fixed_covered+=sl
        coverage_rows.append(dict(date=date,season=season,valid_km2=covered,coverage_pct=100*covered/report["municipal_sea_km2"],regional_data=bool(active[n])))
        if covered:
            rows.append(dict(date=date,season=season,native_pct=native_sum/covered,coarse_pct=coarse_sum/covered,
                difference_pp=(coarse_sum-native_sum)/covered,native_ice_km2=native_sum/100,coarse_ice_km2=coarse_sum/100,
                common_valid_km2=covered,coverage_pct=100*covered/report["municipal_sea_km2"]))
        if active[n]:
            if abs(fixed_covered-fixed_area)>1e-6: raise ValueError("Constant denominator changed")
            fixed_rows.append(dict(date=date,season=season,native_pct=fixed_native/fixed_area,coarse_pct=fixed_coarse/fixed_area,
                difference_pp=(fixed_coarse-fixed_native)/fixed_area,native_ice_km2=fixed_native/100,coarse_ice_km2=fixed_coarse/100,
                common_valid_km2=fixed_area,coverage_pct=100*fixed_area/report["municipal_sea_km2"]))
if not rows: raise ValueError("No paired observations")
def write(name,data):
    with (OUT/name).open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(data[0]));w.writeheader();w.writerows(data)
write("paired-daily.csv",rows);write("paired-cells.csv",cell_rows)
write("fixed-area-daily.csv",fixed_rows);write("daily-coverage.csv",coverage_rows)
def stats(rs):
    if not rs:return {"n":0}
    d=np.array([r["difference_pp"] for r in rs])
    return {"n":len(rs),"bias_pp":float(d.mean()),"mae_pp":float(abs(d).mean()),"rmse_pp":float(np.sqrt(np.mean(d*d))),"max_abs_pp":float(abs(d).max())}
summary={"seasons":list(YEARS),"method":"Full BASIS footprint averages over valid Copernicus marine pixels; compare on identical municipal valid fine-grid area, excluding historically unobserved BASIS cells. Provisional BASIS grid; no raster rendered.","all":stats(rows),"coverage_ge_95":stats([r for r in rows if r["coverage_pct"]>=95]),"phases":{},"timing":{}}
for name,months in [("freeze_up",(10,11,12)),("midwinter",(1,2,3)),("melt",(4,5,6))]:
    summary["phases"][name]=stats([r for r in rows if int(r["date"][5:7]) in months])
for k in ("native_pct","coarse_pct"):
    summary["timing"][k]={}
    for threshold in (10,50,90):
        hits=[r["date"] for r in rows if r["coverage_pct"]>=95 and r[k]>=threshold]
        summary["timing"][k][str(threshold)]={"first":min(hits) if hits else None,"last":max(hits) if hits else None,"observed_days":len(hits)}
summary["coverage_audit"]=coverage
summary["fixed_area"]=stats(fixed_rows)
summary["fixed_area_phases"]={}
for name,months in [("freeze_up",(10,11,12)),("midwinter",(1,2,3)),("melt",(4,5,6))]:
    summary["fixed_area_phases"][name]=stats([r for r in fixed_rows if int(r["date"][5:7]) in months])
summary["fixed_area_timing"]={}
for k in ("native_pct","coarse_pct"):
    summary["fixed_area_timing"][k]={}
    for threshold in (10,50,90):
        hits=[r["date"] for r in fixed_rows if r[k]>=threshold]
        summary["fixed_area_timing"][k][str(threshold)]={"first":min(hits) if hits else None,"last":max(hits) if hits else None,"observed_days":len(hits)}
summary["by_season"]={}
for year in YEARS:
    rr=[r for r in fixed_rows if r["season"]==year]
    cc=[r for r in coverage_rows if r["season"]==year]
    if not rr: raise ValueError(f"No valid dates in {year}")
    result={"fixed_area":stats(rr),"downloaded_dates":len(cc),"valid_dates":len(rr),
            "missing_dates":[r["date"] for r in cc if not r["regional_data"]],
            "phases":{},"timing":{}}
    for name,months in [("freeze_up",(10,11,12)),("midwinter",(1,2,3)),("melt",(4,5,6))]:
        result["phases"][name]=stats([r for r in rr if int(r["date"][5:7]) in months])
    for key in ("native_pct","coarse_pct"):
        result["timing"][key]={}
        for threshold in (10,50,90):
            hits=[r["date"] for r in rr if r[key]>=threshold]
            result["timing"][key][str(threshold)]={"first":min(hits) if hits else None,"last":max(hits) if hits else None,"observed_days":len(hits)}
    summary["by_season"][str(year)]=result
# Pooled timing across multiple winters is not a meaningful season metric.
summary.pop("timing",None)
summary.pop("fixed_area_timing",None)
stack.close()
(OUT/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2))
