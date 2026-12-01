"""Render actual archived rasters on a common Web Mercator grid; pilot only."""
import csv,json
from pathlib import Path
import numpy as np
import xarray as xr
from PIL import Image
from pyproj import Transformer
from shapely.ops import transform
from shapely.geometry import mapping
from rasterio.transform import from_bounds
from rasterio.warp import reproject,calculate_default_transform,Resampling,transform_bounds
from rasterio.features import geometry_mask
from analyze_copernicus_seaice import verify_grid
from audit_copernicus_anomalies import fingerprint
from fetch_seaice import load_lulea_sea_3006

OUT=Path("audit-output/copernicus-map-pilot")
YEARS=(1980,2005,2017,2025)
EXPECTED={1980:30,2005:24,2017:176,2025:179}
def one(root,name):
    p=list(Path(root).rglob(name))
    if len(p)!=1:raise ValueError(f"Expected one {name}: {p}")
    return p[0]
def colorize(values,kind,sea):
    rgba=np.zeros((*values.shape,4),dtype=np.uint8)
    rgba[sea]=[165,165,165,255] # unknown
    valid=sea&np.isfinite(values)&(values>=0)
    # -2 is a separate, verified below-10% concentration category for thickness.
    rgba[sea&(values==-2)]=[30,100,150,255]
    maximum=100 if kind=="concentration" else 70
    q=np.clip(values[valid]/maximum,0,1)
    rgba[valid]=np.column_stack([30+215*q,100+145*q,150+100*q,np.full(len(q),255)]).astype(np.uint8)
    return rgba
def main():
    OUT.mkdir(parents=True,exist_ok=True)
    with np.load(one("fixed-input","fixed-mask.npz"),allow_pickle=False) as m:
        lat,lon,w,fixed=(m[k].copy() for k in ("latitude","longitude","weights_m2","fixed"))
    if fingerprint(fixed)!="f9bad03a9b8432dea0e89be461e8611fde72d7dbf6f88d7e1f22dc32418d7886" or fixed.sum()!=2943:raise ValueError("Unexpected fixed mask")
    with one("fixed-input","fixed-daily.csv").open() as f:
        daily={r["date"]:r for r in csv.DictReader(f) if r["observed"]=="True"}
    sea=load_lulea_sea_3006()
    if abs(sea.area/1e6-2703.3390282845676)>.001:raise ValueError("Sea area changed")
    native=transform(Transformer.from_crs(3006,4326,always_xy=True).transform,sea)
    merc=transform(Transformer.from_crs(3006,3857,always_xy=True).transform,sea)
    report=[]
    for year in YEARS:
        folder=one("history-input",str(year))
        dest=OUT/str(year);dest.mkdir(exist_ok=True)
        old={r["date"]:r for r in json.loads((folder/"daily.json").read_text())}
        dates=[]
        with xr.open_dataset(folder/"concentration.nc",decode_coords="all") as c,xr.open_dataset(folder/"thickness.nc",decode_coords="all") as t:
            x,y,xe,ye=verify_grid(c);verify_grid(t)
            for ds in (c,t):
                if not np.array_equal(ds.latitude.values,lat) or not np.array_equal(ds.longitude.values,lon):raise ValueError("Grid mismatch")
            if not np.array_equal(c.time.values,t.time.values):raise ValueError("Time mismatch")
            if c.ice_concentration.attrs.get("units")!="%" or t.ice_thickness.attrs.get("units")!="cm":raise ValueError("Unit mismatch")
            # Verify affine grid approximation against actual midpoint edges.
            bounds=(min(xe),min(ye),max(xe),max(ye))
            src=from_bounds(*bounds,len(x),len(y))
            if np.max(np.abs(np.sort(x)-(src.c+(np.arange(len(x))+.5)*src.a)))>abs(src.a)*.01 or np.max(np.abs(np.sort(y)[::-1]-(src.f+(np.arange(len(y))+.5)*src.e)))>abs(src.e)*.01:raise ValueError("Non-affine grid")
            def northup(a):
                if y[0]<y[-1]:a=a[::-1,:]
                if x[0]>x[-1]:a=a[:,::-1]
                return np.ascontiguousarray(a)
            # Clip in source CRS, using positive intersection weights from verified native analysis.
            local=w>0
            srcsea=geometry_mask([mapping(native)],out_shape=w.shape,transform=src,invert=True,all_touched=True)
            if np.any(northup(local)&~srcsea):raise ValueError("Native geometry/mask mismatch")
            # 500 m in projected coordinates, display only. Nearest-neighbor preserves categories.
            dst,width,height=calculate_default_transform("EPSG:4326","EPSG:3857",len(x),len(y),*bounds,resolution=500)
            dstsea=geometry_mask([mapping(merc)],out_shape=(height,width),transform=dst,invert=True,all_touched=False)
            def warp(a):
                out=np.full((height,width),np.nan,dtype=np.float32)
                reproject(northup(a).astype(np.float32),out,src_transform=src,src_crs="EPSG:4326",src_nodata=np.nan,dst_transform=dst,dst_crs="EPSG:3857",dst_nodata=np.nan,resampling=Resampling.nearest)
                out[~dstsea]=np.nan
                return out
            fixed_display=warp(np.where(fixed,1.,np.nan))
            if not np.any(np.isfinite(fixed_display)):raise ValueError("Empty projected mask")
            west,south,east,north=dst.c,dst.f+height*dst.e,dst.c+width*dst.a,dst.f
            view=transform_bounds("EPSG:3857","EPSG:4326",west,south,east,north)
            # Independently check inverse mapping of a sample of destination pixel centres.
            inv=Transformer.from_crs(3857,4326,always_xy=True)
            rr,cc=np.where(np.isfinite(fixed_display))
            for k in np.linspace(0,len(rr)-1,50,dtype=int):
                row,col=int(rr[k]),int(cc[k]);xx,yy=dst*(col+.5,row+.5);lo,la=inv.transform(xx,yy);sc,sr=(~src)*(lo,la)
                if not northup(fixed)[int(np.floor(sr)),int(np.floor(sc))]:raise ValueError("Inverse location test failed")
            for i,stamp in enumerate(c.time.values):
                key=str(stamp)[:10]
                if key not in daily:continue
                a=c.ice_concentration.isel(time=i).transpose("latitude","longitude").values
                b=t.ice_thickness.isel(time=i).transpose("latitude","longitude").values
                if fingerprint(a[local])!=old[key]["concentration_hash"] or fingerprint(b[local])!=old[key]["thickness_hash"]:raise ValueError(f"Source mismatch {key}")
                valid=fixed&np.isfinite(a)&(a>=0)&(a<=100)
                if not np.array_equal(valid,fixed):raise ValueError("Incomplete fixed mask")
                ice=valid&(a>=10)
                presence=100*w[ice].sum()/w[fixed].sum()
                if abs(presence-float(daily[key]["presence_pct"]))>1e-8:raise ValueError("Statistics mismatch")
                thickness=np.where(valid&~ice,-2.,np.where(ice&np.isfinite(b)&(b>=0),b,np.nan))
                for kind,arr in (("concentration",np.where(valid,a,np.nan)),("thickness",thickness)):
                    projected=warp(arr)
                    if kind=="concentration" and not np.array_equal(np.isfinite(projected),np.isfinite(fixed_display)):raise ValueError("Projected concentration mask mismatch")
                    Image.fromarray(colorize(projected,kind,dstsea),"RGBA").save(dest/(key+"-"+kind+".png"),optimize=True)
                dates.append(dict(date=key,presence_pct=presence,quality_flags=daily[key]["quality_flags"],thickness_coverage_pct=float(daily[key]["thickness_coverage_pct"]) if daily[key]["thickness_coverage_pct"] else None))
        if len(dates)!=EXPECTED[year]:raise ValueError(f"Unexpected date count {year}: {len(dates)}")
        info=dict(season_start=year,dates=dates,source_crs="EPSG:4326 (product metadata + verified axes)",area_crs="EPSG:3006",display_crs="EPSG:3857",resolution_projected_m=500,transform=list(dst)[:6],width=width,height=height,bounds_3857=[west,south,east,north],leaflet_bounds=[[view[1],view[0]],[view[3],view[2]]],resampling="nearest",fixed_mask_hash=fingerprint(fixed),native_affine_tolerance_cell_fraction=.01)
        (dest/"manifest.json").write_text(json.dumps(info,allow_nan=False))
        report.append({**info,"dates":len(dates)})
        print("MAP_PILOT",json.dumps(report[-1]),flush=True)
    (OUT/"summary.json").write_text(json.dumps(report,indent=2))
if __name__=="__main__":main()
