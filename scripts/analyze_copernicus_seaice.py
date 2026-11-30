"""Pilot local sea-ice statistics; preserve missing values and native grid."""
import csv
import json
from pathlib import Path
import numpy as np
import xarray as xr
from pyproj import CRS, Transformer
from shapely.geometry import box
from shapely.ops import transform
from fetch_seaice import load_lulea_sea_3006
from pilot_copernicus_seaice import OUT, WINDOWS

# Product ISO metadata supplied by user: WGS 84, nominal 1 km, DOI 10.48670/moi-00131.
# Accept geographic WGS84 only with compatible explicit coordinate metadata.
SOURCE = CRS.from_epsg(4326)
AREA = CRS.from_epsg(3006)

def axis(ds, name, unit, standard):
    a = ds[name]
    if a.dims != (name,) or a.attrs.get("units", "").lower() not in unit:
        raise ValueError(f"Unverified {name} coordinate: {a.attrs}")
    if a.attrs.get("standard_name", standard) != standard:
        raise ValueError(f"Unexpected standard name for {name}")
    x = np.asarray(a.values, dtype=float)
    d = np.diff(x)
    if len(x)<2 or not np.all(np.isfinite(x)) or not (np.all(d>0) or np.all(d<0)):
        raise ValueError(f"Nonmonotonic {name}")
    if not np.allclose(d, np.median(d), rtol=0.01, atol=1e-7):
        raise ValueError(f"Irregular {name}: review cell bounds")
    if a.attrs.get("bounds"):
        raise ValueError("Explicit cell bounds present: review before using midpoint edges")
    return x, np.r_[x[0]-d[0]/2,(x[:-1]+x[1:])/2,x[-1]+d[-1]/2]

def verify_grid(ds):
    for v in ds.variables.values():
        attrs = v.attrs
        if any(k in attrs for k in ("grid_mapping_name","crs_wkt","spatial_ref")):
            crs = CRS.from_wkt(attrs.get("crs_wkt") or attrs["spatial_ref"]) if ("crs_wkt" in attrs or "spatial_ref" in attrs) else CRS.from_cf(attrs)
            if not crs.equals(SOURCE, ignore_axis_order=True):
                raise ValueError(f"Conflicting source CRS {crs}")
    for v in ds.data_vars.values():
        gm=v.encoding.get("grid_mapping",v.attrs.get("grid_mapping"))
        if gm and gm not in ds.variables:
            raise ValueError(f"Unresolved grid mapping {gm}")
    lon,xe=axis(ds,"longitude",{"degrees_east","degree_east","degrees_e","degree_e"},"longitude")
    lat,ye=axis(ds,"latitude",{"degrees_north","degree_north","degrees_n","degree_n"},"latitude")
    if not (9<=lon.min()<=lon.max()<=31 and 53<=lat.min()<=lat.max()<=67):
        raise ValueError("Coordinates outside documented Baltic domain")
    return lon,lat,xe,ye

def weights(ds,sea):
    lon,lat,xe,ye=verify_grid(ds)
    sea_native=transform(Transformer.from_crs(AREA,SOURCE,always_xy=True).transform,sea)
    to_area=Transformer.from_crs(SOURCE,AREA,always_xy=True).transform
    w=np.zeros((len(lat),len(lon)))
    for i in range(len(lat)):
        for j in range(len(lon)):
            cell=box(min(xe[j:j+2]),min(ye[i:i+2]),max(xe[j:j+2]),max(ye[i:i+2]))
            if cell.intersects(sea_native):
                clipped=cell.intersection(sea_native)
                w[i,j]=transform(to_area,clipped).area
    ratio=float(w.sum()/sea.area)
    if not .995<=ratio<=1.005:
        raise ValueError(f"Raster footprint does not cover sea mask: {ratio}")
    return w, {"source_crs":"EPSG:4326 (ISO product metadata + verified geographic axes; explicit mapping checked if present)","area_crs":"EPSG:3006","longitude_step":float(np.median(np.diff(lon))),"latitude_step":float(np.median(np.diff(lat))),"overlap_cells":int((w>0).sum()),"mask_area_km2":sea.area/1e6,"grid_overlap_area_km2":float(w.sum()/1e6),"ratio":ratio}

def main():
    sea=load_lulea_sea_3006()
    rows=[]; reports={}
    for year in WINDOWS:
        with xr.open_dataset(OUT/f"concentration-{year}.nc",decode_coords="all") as c, xr.open_dataset(OUT/f"thickness-{year}.nc",decode_coords="all") as t:
            w,report=weights(c,sea)
            verify_grid(t)
            for k in ("longitude","latitude","time"):
                if not np.array_equal(c[k].values,t[k].values):
                    raise ValueError(f"Different {k} axes for {year}; no silent alignment")
            if c.ice_concentration.attrs.get("units")!="%" or t.ice_thickness.attrs.get("units")!="cm":
                raise ValueError("Unexpected variable units")
            reports[year]=report
            for i,stamp in enumerate(c.time.values):
                a=c.ice_concentration.isel(time=i).transpose("latitude","longitude").values
                b=t.ice_thickness.isel(time=i).transpose("latitude","longitude").values
                valid=(w>0)&np.isfinite(a)&(a>=0)&(a<=100)
                ice=valid&(a>0)
                thick=ice&np.isfinite(b)&(b>=0)
                va=float(w[valid].sum())
                ia=float(w[ice].sum())
                ta=float(w[thick].sum())
                rows.append(dict(date=str(stamp)[:10],year=year,valid_area_km2=va/1e6,
                    coverage_pct=100*va/sea.area,
                    ice_presence_area_km2=ia/1e6 if va else None,
                    ice_presence_pct=100*ia/va if va else None,
                    concentration_weighted_area_km2=float(np.sum(w[valid]*a[valid]/100))/1e6 if va else None,
                    mean_concentration_pct=float(np.sum(w[valid]*a[valid])/va) if va else None,
                    thickness_valid_ice_area_km2=ta/1e6,
                    mean_thickness_cm=float(np.sum(w[thick]*b[thick])/ta) if ta else None,
                    max_cell_thickness_cm=float(b[thick].max()) if ta else None))
    with (OUT/"local-daily.csv").open("w",newline="",encoding="utf-8") as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]))
        writer.writeheader();writer.writerows(rows)
    (OUT/"grid-audit.json").write_text(json.dumps(reports,indent=2))
    print(json.dumps(reports),flush=True)
    for row in rows: print(json.dumps(row),flush=True)
    print("Pilot only: ice presence threshold >0%; missing excluded, not zero. No map rendering or publication.")

if __name__=="__main__":
    main()
