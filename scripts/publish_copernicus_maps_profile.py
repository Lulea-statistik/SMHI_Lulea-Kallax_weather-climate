"""Publish pilot maps and a weekly profile from verified fixed-mask statistics."""
import csv,json,shutil
from pathlib import Path
from datetime import date,timedelta
from PIL import Image
def find(root,name):
    p=list(Path(root).rglob(name))
    if len(p)!=1:raise ValueError(f"Expected one {name}")
    return p[0]
def num(v):return float(v) if v else None
def main():
    raw=find("map-input","summary.json")
    root=raw.parent;summary=json.loads(raw.read_text())
    expected={1980:30,2005:24,2017:176,2025:179}
    if {r["season_start"]:r["dates"] for r in summary}!=expected:raise ValueError("Unexpected pilot inventory")
    target=Path("docs/copernicus-maps");target.mkdir(exist_ok=True)
    ref=None
    for y,n in expected.items():
        src=root/str(y);m=json.loads((src/"manifest.json").read_text())
        if m["display_crs"]!="EPSG:3857" or len(m["dates"])!=n:raise ValueError("Invalid manifest")
        grid=[m[k] for k in ("transform","width","height","bounds_3857","fixed_mask_hash")]
        if ref is None:ref=grid
        if grid!=ref:raise ValueError("Grid mismatch")
        if len(list(src.glob("*.png")))!=2*n:raise ValueError("Unexpected PNG inventory")
        for r in m["dates"]:
            for kind in ("concentration","thickness"):
                with Image.open(src/(r["date"]+"-"+kind+".png")) as im:
                    if im.size!=(m["width"],m["height"]) or im.mode!="RGBA":raise ValueError("Invalid PNG")
                    im.verify()
        shutil.copytree(src,target/str(y),dirs_exist_ok=True)
    (target/"index.json").write_text(json.dumps({"seasons":sorted(expected),"source_run":46647392087}))
    with find("fixed-input","fixed-daily.csv").open() as f:rows=list(csv.DictReader(f))
    if len(rows)!=16625 or sum(r["observed"]=="True" for r in rows)!=4152:raise ValueError("Invalid daily inventory")
    suspect={"1981-01-05","2016-03-21","2016-03-27","2017-12-21","2018-04-11","2019-03-31","2020-04-08"}
    result=[]
    for mode in ("all_values","exclude_suspect"):
        for y in range(1980,2026):
            groups={}
            for r in rows:
                if int(r["season_start"])!=y or r["observed"]!="True" or (mode=="exclude_suspect" and r["date"] in suspect):continue
                d=date.fromisoformat(r["date"]);m=d-timedelta(days=d.weekday())
                if m not in groups or r["date"]<groups[m]["date"]:groups[m]=r
            start=date(y,8,1);end=date(y+1,7,31);d=start-timedelta(days=start.weekday())
            while d<=end:
                if d>=start:
                    r=groups.get(d);extent=num(r["presence_pct"]) if r else None
                    cov=num(r["thickness_coverage_pct"]) if r else None
                    valid=cov is not None and cov>=95
                    result.append(dict(y=y,mode=mode,week=d.isocalendar().week,month=d.month,date=str(d),observed=r["date"] if r else None,extent=extent,mean=num(r["mean_thickness_cm"]) if valid else None,max=num(r["max_cell_thickness_cm"]) if valid else None))
                d+=timedelta(days=7)
    Path("docs/historical-seaice-profile.json").write_text(json.dumps({"source_run":46628197436,"seasons":46,"rows":result},separators=(",",":"),allow_nan=False))
    print("PILOT_PROFILE_PUBLICATION_READY",len(result))
if __name__=="__main__":main()
