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
OUT=Path("audit-output/basis-thickness-eight")
OUT.mkdir(parents=True,exist_ok=True)
YEARS=range(2017,2025)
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
rows=[]
missing_dates=[]
for year,(c,h) in pairs.items():
    lon,lat,xe,ye=verify_grid(c)
    axes=verify_grid(h)
    if any(not np.array_equal(a,b) for a,b in zip((lon,lat,xe,ye),axes)):raise ValueError("Different spatial grids")
    if c.ice_concentration.attrs.get("units")!="%" or h.ice_thickness.attrs.get("units")!="cm":raise ValueError("Unexpected units")
    if min(xe)>west or max(xe)<east or min(ye)>south or max(ye)<north:raise ValueError("Incomplete footprints")
    cd=[str(t)[:10] for t in c.time.values];hd=[str(t)[:10] for t in h.time.values]
    if len(set(cd))!=len(cd) or len(set(hd))!=len(hd):raise ValueError("Duplicate daily dates")
    cv=np.asarray(c.ice_concentration.transpose("time","latitude","longitude").values,dtype=float)
    hv=np.asarray(h.ice_thickness.transpose("time","latitude","longitude").values,dtype=float)
    valid=np.isfinite(cv)&(cv>=0)&(cv<=100)
    active=valid.any(axis=(1,2))
    if not active.any():raise ValueError("No concentration data")
    weights=[]
    for cid in sorted(ids):
        ix=[];fw=[];lw=[]
        for i in range(len(lat)):
            for j in range(len(lon)):
                g=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2]))
                if not g.intersects(full[cid]):continue
                a=area(g.intersection(full[cid]))
                if a<=0:continue
                ix.append((i,j));fw.append(a);lw.append(area(g.intersection(local[cid])))
        ix=np.array(ix);fw=np.array(fw);lw=np.array(lw)
        if abs(fw.sum()/area(full[cid])-1)>.001 or abs(lw.sum()/area(local[cid])-1)>.001:raise ValueError("Partition mismatch")
        keep=stable[ix[:,0],ix[:,1]]
        weights.append((cid,ix[keep],fw[keep],lw[keep]))
    fixed=float(sum(w[3].sum() for w in weights))
    if fixed<=0:raise ValueError("No constant concentration support")
    hm={d:i for i,d in enumerate(hd)}
    for n,d in enumerate(cd):
        if not active[n]:continue
        if d not in hm:
            missing_dates.append(d);continue
        native_volume=coarse_volume=valid_ice=total_ice=known_sea=0.
        joint_volume=joint_ice=0.
        joint_complete=True
        for cid,ix,fw,lw in weights:
            ij=(ix[:,0],ix[:,1]);f=cv[n][ij]/100;z=hv[hm[d]][ij]
            ice=f>0
            good=ice&np.isfinite(z)&(z>=0)
            known=(~ice)|good
            total_ice+=float(np.dot(lw,f))
            local_ice=float(np.dot(lw[good],f[good]))
            valid_ice+=local_ice
            known_sea+=float(lw[known].sum())
            # Joint coarse concentration and thickness, only if ALL regional
            # ice-bearing pixels have known thickness. Preserve zero-ice cells.
            if lw.sum()>0:
                if not known.all():
                    joint_complete=False
                elif fw.sum()>0:
                    regional_fraction=float(np.dot(fw,f)/fw.sum())
                    regional_equiv=float(np.dot(fw[good]*f[good],z[good])/fw.sum())
                    joint_ice+=regional_fraction*float(lw.sum())
                    joint_volume+=regional_equiv*float(lw.sum())
            if not local_ice:continue
            region_ice=float(np.dot(fw[good],f[good]))
            if region_ice<=0:raise ValueError("Missing regional ice denominator")
            regional_mean=float(np.dot(fw[good]*f[good],z[good])/region_ice)
            native_volume+=float(np.dot(lw[good]*f[good],z[good]))
            coarse_volume+=regional_mean*local_ice
        # Both scenarios use exactly the same known local ice fraction.
        # Ice-free pixels contribute zero only when concentration is valid and zero.
        native=div(native_volume,valid_ice);coarse=div(coarse_volume,valid_ice)
        rows.append(dict(date=d,season=year,fixed_sea_km2=fixed,ice_km2=total_ice,
            known_ice_km2=valid_ice,ice_thickness_coverage_pct=div(100*valid_ice,total_ice),
            known_sea_km2=known_sea,native_ice_mean_cm=native,coarse_ice_mean_cm=coarse,
            native_equivalent_cm=div(native_volume,known_sea),coarse_equivalent_cm=div(coarse_volume,known_sea),
            joint_ice_mean_cm=div(joint_volume,joint_ice) if joint_complete else None,
            joint_equivalent_cm=div(joint_volume,fixed) if joint_complete else None,
            joint_ice_km2=joint_ice if joint_complete else None,
            joint_complete=joint_complete))
stack.close()
if not rows:raise ValueError("No matched dates")
with (OUT/"daily.csv").open("w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def stats(rs,key,coarse="coarse"):
    p=[(r["native_"+key],r[coarse+"_"+key]) for r in rs if r["native_"+key] is not None and r[coarse+"_"+key] is not None]
    if not p:return {"n":0}
    p=np.asarray(p);d=p[:,1]-p[:,0]
    return {"n":len(d),"bias_cm":float(d.mean()),"mae_cm":float(abs(d).mean()),"rmse_cm":float(np.sqrt(np.mean(d*d))),"max_abs_cm":float(abs(d).max()),"native_max_daily_mean_cm":float(p[:,0].max()),"coarse_max_daily_mean_cm":float(p[:,1].max())}
summary={"seasons":list(YEARS),"fixed_concentration_sea_km2":fixed,"municipal_coverage_pct":100*fixed/report["municipal_sea_km2"],
    "matched_dates":len(rows),"missing_thickness_dates":missing_dates,"method":"Local ice concentration weighted thickness; coarse regional ice weighted mean applied to same local valid ice area. Equivalent thickness uses known sea only. Missing ice thickness excluded, not zero. Daily ice support varies; not a historical THICK validation.","groups":{}}
groups={"all":rows,**{str(y):[r for r in rows if r["season"]==y] for y in YEARS},"ice_coverage_ge_95":[r for r in rows if r["ice_thickness_coverage_pct"] is not None and r["ice_thickness_coverage_pct"]>=95]}
for name,months in [("freeze_up",(10,11,12)),("midwinter",(1,2,3)),("melt",(4,5,6))]:
    groups[name]=[r for r in rows if int(r["date"][5:7]) in months]
for name,rs in groups.items():
    cov=[r["ice_thickness_coverage_pct"] for r in rs if r["ice_thickness_coverage_pct"] is not None]
    summary["groups"][name]={"dates":len(rs),"mean_ice_coverage_pct":float(np.mean(cov)) if cov else None,"ice_mean":stats(rs,"ice_mean_cm"),"equivalent":stats(rs,"equivalent_cm"),"joint_ice_mean":stats(rs,"ice_mean_cm","joint"),"joint_equivalent":stats(rs,"equivalent_cm","joint"),"joint_complete_dates":sum(r["joint_complete"] for r in rs)}
(OUT/"summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2,allow_nan=False))
