"""Compare published SMHI polygons with Copernicus on identical dates and areas."""
import csv
import json
import math
from pathlib import Path
import numpy as np
import xarray as xr
from shapely.geometry import box, shape, mapping, Polygon
from shapely import make_valid
from shapely.ops import transform, unary_union
from shapely.strtree import STRtree
from pyproj import Transformer
from fetch_seaice import ROOT, load_lulea_sea_3006, season_label
from datetime import date
from analyze_copernicus_seaice import verify_grid, SOURCE, AREA
from pilot_copernicus_seaice import OUT, SEASON

THRESHOLDS = (0,10,15,30)
TO_AREA = Transformer.from_crs(SOURCE,AREA,always_xy=True).transform
TO_NATIVE = Transformer.from_crs(AREA,SOURCE,always_xy=True).transform

def polygonal(g):
    # Drop only zero-area components, never simplify polygon boundaries.
    if g.is_empty:
        return Polygon()
    if not g.is_valid:
        g=make_valid(g)
    if g.geom_type in ("Polygon","MultiPolygon"):
        return g
    if hasattr(g,"geoms"):
        parts=[polygonal(p) for p in g.geoms]
        parts=[p for p in parts if not p.is_empty]
        return unary_union(parts) if parts else Polygon()
    return Polygon()

def area_intersection(a,b):
    if a.is_empty or b.is_empty:
        return Polygon()
    return polygonal(a.intersection(b))

def cells(ds, sea):
    lon,lat,xe,ye=verify_grid(ds)
    native=transform(TO_NATIVE,sea)
    indices=[]; polygons=[]
    for i in range(len(lat)):
        for j in range(len(lon)):
            g=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2])).intersection(native)
            if not g.is_empty and g.area>0:
                indices.append((i,j)); polygons.append(polygonal(transform(TO_AREA,g)))
    return np.array(indices),polygons

def write_csv(path, rows):
    if not rows:
        raise ValueError(f"No rows for {path}")
    with path.open("w",newline="",encoding="utf-8") as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)

def ratio(n,d):
    return 100*n/d if d>0 else None

def compare():
    sea=load_lulea_sea_3006()
    rows=[]; skipped=[]; masks=[]; summaries={}
    for year in ([SEASON] if SEASON else ["2018","2024"]):
        with xr.open_dataset(OUT/f"concentration-{year}.nc",decode_coords="all") as c, xr.open_dataset(OUT/f"thickness-{year}.nc",decode_coords="all") as t:
            verify_grid(t)
            for k in ("longitude","latitude","time"):
                if not np.array_equal(c[k].values,t[k].values):
                    raise ValueError(f"Different {k} axes")
            if c.ice_concentration.attrs.get("units")!="%" or t.ice_thickness.attrs.get("units")!="cm":
                raise ValueError("Unexpected units")
            ij,polys=cells(c,sea)
            valid_masks=[]
            for n,stamp in enumerate(c.time.values):
                key=str(stamp)[:10]
                a=c.ice_concentration.isel(time=n).transpose("latitude","longitude").values[ij[:,0],ij[:,1]]
                b=t.ice_thickness.isel(time=n).transpose("latitude","longitude").values[ij[:,0],ij[:,1]]
                valid=np.isfinite(a)&(a>=0)&(a<=100)
                if valid.any(): valid_masks.append(valid)
                label=season_label(date.fromisoformat(key))
                path=ROOT/"docs"/"seaice"/label.replace("/","-")/(key+".geojson")
                if not path.exists() or not valid.any():
                    skipped.append({"date":key,"reason":"missing SMHI map or Copernicus values"});continue
                fc=json.loads(path.read_text())
                p=fc["properties"]
                if p.get("geometry_crs")!="EPSG:4326" or p.get("area_crs")!="EPSG:3006" or p.get("source_date")!=key:
                    raise ValueError(f"Unverified map metadata {key}")
                features=fc["features"]
                if any(f["properties"].get("source_date")!=key for f in features):
                    raise ValueError(f"Mixed dates {key}")
                print("COMPARE_DATE",key,flush=True)
                coverage=polygonal(unary_union([polygonal(transform(TO_AREA,shape(f["geometry"]))) for f in features if f["properties"]["kind"]=="smhi_analysis"]))
                if coverage.is_empty: raise ValueError(f"No SMHI coverage {key}")
                ice_features=[f for f in features if f["properties"]["kind"]=="ice"]
                geoms=[polygonal(transform(TO_AREA,shape(f["geometry"]))) for f in ice_features]
                ice=polygonal(unary_union(geoms)) if geoms else Polygon()
                areas=np.array([area_intersection(g,coverage).area if v else 0. for g,v in zip(polys,valid)])
                common=float(areas.sum())
                if common<=0: raise ValueError(f"No common coverage {key}")
                common_geom=polygonal(unary_union([area_intersection(g,coverage) for g,v in zip(polys,valid) if v]))
                smhi_ice=area_intersection(ice,common_geom).area
                # For thickness, compare only co-ice area with valid thickness in both sources.
                tree=STRtree(geoms)
                paired_area=smhi_sum=cop_sum=0.
                duplicate_area=conflict_area=0.
                for i in np.flatnonzero(valid&(a>0)&np.isfinite(b)&(b>=0)):
                    cell=area_intersection(polys[i],coverage)
                    parts=[]
                    for j in tree.query(cell,predicate="intersects"):
                        value=ice_features[int(j)]["properties"].get("mean_thickness_cm")
                        if value is None or not math.isfinite(float(value)) or float(value)<0: continue
                        g=area_intersection(cell,geoms[int(j)])
                        if g.area>0: parts.append((g,float(value)))
                    if not parts:
                        continue
                    # Merge identical thickness values; exclude only areas where values conflict.
                    by_value={}
                    for g,v in parts:
                        by_value.setdefault(v,[]).append(g)
                    groups=[(unary_union(gs),v) for v,gs in by_value.items()]
                    total=unary_union([g for g,v in groups])
                    conflicts=unary_union([area_intersection(g,h) for j,(g,v) in enumerate(groups) for h,u in groups[j+1:] if g.intersects(h)])
                    duplicate_area+=max(0.,sum(g.area for g,v in parts)-total.area)
                    conflict_area+=conflicts.area
                    for g,v in groups:
                        clean=g if conflicts.is_empty else polygonal(g.difference(conflicts))
                        area=clean.area
                        paired_area+=area
                        smhi_sum+=area*v
                        cop_sum+=area*float(b[i])
                month=int(key[5:7])
                phase="freeze_up" if month in (10,11,12) else "midwinter" if month in (1,2,3) else "melt"
                row={"date":key,"year":year,"season":label,"phase":phase,"common_area_km2":common/1e6,"common_coverage_pct":ratio(common,sea.area),
                     "smhi_ice_presence_pct":ratio(smhi_ice,common),
                     "copernicus_mean_concentration_pct":float(np.sum(areas[valid]*a[valid])/common),
                     "paired_thickness_area_km2":paired_area/1e6,
                     "smhi_thickness_overlap_excess_km2":duplicate_area/1e6,
                     "smhi_conflicting_thickness_excluded_km2":conflict_area/1e6,
                     "smhi_paired_mean_thickness_cm":smhi_sum/paired_area if paired_area else None,
                     "copernicus_paired_mean_thickness_cm":cop_sum/paired_area if paired_area else None}
                for threshold in THRESHOLDS:
                    hit=valid&((a>0) if threshold==0 else (a>=threshold))
                    row[f"copernicus_presence_{threshold}_pct"]=ratio(float(areas[hit].sum()),common)
                rows.append(row)
            if not valid_masks: raise ValueError(f"No valid masks {year}")
            always=np.logical_and.reduce(valid_masks);ever=np.logical_or.reduce(valid_masks)
            for kind,selector in (("always_valid",always),("never_valid",~ever),("intermittent",ever&~always)):
                geom=unary_union([g for g,v in zip(polys,selector) if v])
                if not geom.is_empty:
                    masks.append({"type":"Feature","properties":{"year":year,"kind":kind,"area_km2":geom.area/1e6,"geometry_crs":"EPSG:4326"},"geometry":mapping(transform(TO_NATIVE,geom))})
    write_csv(OUT/"paired-daily.csv",rows)
    (OUT/"paired-skipped.json").write_text(json.dumps(skipped,indent=2))
    (OUT/"coverage-mask.geojson").write_text(json.dumps({"type":"FeatureCollection","features":masks}))
    groups={y:[r for r in rows if r["year"]==y] for y in sorted({r["year"] for r in rows})}
    groups["all"]=rows
    for phase in ("freeze_up","midwinter","melt"):
        groups[phase]=[r for r in rows if r["phase"]==phase]
    for year,subset in groups.items():
        metrics={}
        pairs=[("smhi_ice_presence_pct",f"copernicus_presence_{k}_pct") for k in THRESHOLDS]+[("smhi_paired_mean_thickness_cm","copernicus_paired_mean_thickness_cm")]
        for x,y in pairs:
            p=np.array([(r[x],r[y]) for r in subset if r[x] is not None and r[y] is not None],dtype=float)
            if not len(p): metrics[y]={"n":0};continue
            diff=p[:,1]-p[:,0]
            metrics[y]={"n":len(p),"bias":float(diff.mean()),"mae":float(abs(diff).mean()),"rmse":float(np.sqrt(np.mean(diff**2))),"correlation":float(np.corrcoef(p.T)[0,1]) if len(p)>1 and np.ptp(p[:,0])>1e-9 and np.ptp(p[:,1])>1e-9 else None}
        summaries[year]=metrics
    (OUT/"comparison-summary.json").write_text(json.dumps(summaries,indent=2,allow_nan=False))
    # First/last matched dates above a shared threshold, not exact onset/end.
    timing={}
    for column in ["smhi_ice_presence_pct"]+[f"copernicus_presence_{k}_pct" for k in THRESHOLDS]:
        timing[column]={}
        for level in (1,10,50,90):
            hits=[r["date"] for r in rows if r[column] is not None and r[column]>=level]
            timing[column][str(level)]={"first":min(hits) if hits else None,"last":max(hits) if hits else None,"matched_days_above":len(hits)}
    (OUT/"matched-season-timing.json").write_text(json.dumps(timing,indent=2))
    print("MATCHED_TIMING",json.dumps(timing),flush=True)
    print("PAIRED_SUMMARY",json.dumps(summaries,allow_nan=False),flush=True)
    print("MASK_AREAS",json.dumps([f["properties"] for f in masks]),flush=True)
    print("SKIPPED",json.dumps(skipped),flush=True)
    for row in rows: print("PAIRED_DAY",json.dumps(row),flush=True)

if __name__=="__main__":
    compare()
