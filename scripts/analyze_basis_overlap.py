"""BASIS pilot: provisional geographic cell footprints and observed coverage."""
import hashlib
import io
import json
from pathlib import Path
import tempfile
import zipfile
import numpy as np
import requests
import xarray as xr
from shapely.geometry import shape, box, mapping
from shapely.ops import unary_union, transform
from pyproj import Transformer

OUT = Path("basis-overlap")
OUT.mkdir(exist_ok=True)
URL = "https://hdl.handle.net/10013/epic.43465.d001"
EXPECTED = "d79d07d7aaa7f03dcce468f664c07760ad03c0b8b3fdb362dd7924927c615e90"
report = {"status":"pending", "source":URL, "doi":"10.1594/PANGAEA.832353",
          "basis_crs":"unverified datum; provisional EPSG:4326",
          "cell_geometry":"provisional midpoint edges: 0.5 x 0.25 degrees",
          "area_crs":"EPSG:3035", "cells":[]}
def save():
    (OUT/"overlap.json").write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding="utf-8")
try:
    p=Path("docs/seaice_analysis_area.geojson")
    geo=json.loads(p.read_text(encoding="utf-8"))
    report["geometry_sha256"]=hashlib.sha256(p.read_bytes()).hexdigest()
    report["vector_crs_metadata"]=geo.get("crs")
    crs=geo.get("crs")
    if crs and crs.get("properties",{}).get("name") not in ("urn:ogc:def:crs:OGC:1.3:CRS84","urn:ogc:def:crs:EPSG::4326","EPSG:4326"):
        raise ValueError("Unexpected vector CRS")
    report["vector_crs"]="GeoJSON RFC 7946 longitude/latitude, WGS84; explicit metadata recorded above"
    sea=unary_union([shape(f["geometry"]) for f in geo["features"] if f["properties"].get("kind")=="municipal_sea"])
    if sea.is_empty or not sea.is_valid or not (20<sea.bounds[0]<sea.bounds[2]<25 and 64<sea.bounds[1]<sea.bounds[3]<67):
        raise ValueError("Municipal sea geometry missing, invalid or unexpected extent")
    project=Transformer.from_crs("EPSG:4326","EPSG:3035",always_xy=True).transform
    def area(g): return transform(project,g.segmentize(0.005)).area/1e6
    total=area(sea)
    report["municipal_sea_km2"]=total
    response=requests.get(URL,timeout=(30,180))
    response.raise_for_status()
    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
        raw=z.read("Basis_60_78r.cdf")
    if hashlib.sha256(raw).hexdigest()!=EXPECTED:
        raise ValueError("BASIS source differs from inventory #1")
    with tempfile.NamedTemporaryFile(suffix=".nc") as f:
        f.write(raw); f.flush()
        with xr.open_dataset(f.name) as ds:
            x=ds.XAXIS.values; y=ds.YAXIS.values
            if ds.XAXIS.attrs.get("units")!="degrees_east" or ds.YAXIS.attrs.get("units")!="degrees_north" or not np.allclose(np.diff(x),.5) or not np.allclose(np.diff(y),.25):
                raise ValueError("Unexpected grid axes")
            dates=ds.TAXIS.dt
            seasons=(dates.year-xr.where(dates.month<7,1,0)).values
            features=[]
            for j,lat in enumerate(y):
                for i,lon in enumerate(x):
                    cell=box(float(lon)-.25,float(lat)-.125,float(lon)+.25,float(lat)+.125)
                    if not sea.intersects(cell): continue
                    overlap=sea.intersection(cell)
                    km=area(overlap)
                    if km<=0: continue
                    rec={"id":f"{j}_{i}","lat":float(lat),"lon":float(lon),"row":j,"column":i,"overlap_km2":km,"share_municipal_pct":100*km/total,"cell_km2":area(cell),"coverage":{}}
                    for v in ("CONC","FAST","THICK"):
                        a=np.asarray(ds[v].isel(YAXIS=j,XAXIS=i).values,dtype=float)
                        ok=np.isfinite(a)&(a>=0)
                        if v!="THICK": ok &= a<=100
                        rec["coverage"][v]={"valid":int(ok.sum()),"total":len(a),"by_season":{str(int(s)):{"valid":int((ok&(seasons==s)).sum()),"total":int((seasons==s).sum())} for s in np.unique(seasons)}}
                    report["cells"].append(rec)
                    features.append({"type":"Feature","geometry":mapping(cell),"properties":{"id":rec["id"],"overlap_km2":km,"kind":"provisional_cell"}})
                    features.append({"type":"Feature","geometry":mapping(overlap),"properties":{"id":rec["id"],"kind":"overlap"}})
            report["grid_overlap_km2"]=sum(c["overlap_km2"] for c in report["cells"])
            report["outside_grid_km2"]=total-report["grid_overlap_km2"]
            report["cells_with_conc"]=sum(c["coverage"]["CONC"]["valid"]>0 for c in report["cells"])
            report["ever_observed_conc_km2"]=sum(c["overlap_km2"] for c in report["cells"] if c["coverage"]["CONC"]["valid"]>0)
            (OUT/"cells.geojson").write_text(json.dumps({"type":"FeatureCollection","features":features}),encoding="utf-8")
    report["status"]="provisional_overlap_complete"
except Exception as exc:
    report["status"]="failed";report["error"]=str(exc)
    raise
finally:
    save()
