"""Recompute both class conventions from actual cell-level artifact, retaining complete dates."""
import csv,json,statistics,math
from pathlib import Path
from collections import defaultdict
OUT=Path("audit-output/thickness-followup");OUT.mkdir(parents=True,exist_ok=True)
root=Path("inputs/classes")
cells=defaultdict(list)
with (root/"cells.csv").open() as f:
    for r in csv.DictReader(f):cells[r["date"]].append(r)
rows=[]
with (root/"daily.csv").open() as f:
    for r in csv.DictReader(f):
        if r["joint_complete"]!="True":continue
        d=r["date"];cs=cells[d];ice=float(r["joint_ice_km2"]);sea=float(r["fixed_sea_km2"])
        if not math.isclose(sum(float(c["local_coarse_ice_km2"]) for c in cs),ice,rel_tol=1e-8,abs_tol=1e-8):raise ValueError("Ice area mismatch")
        vols=[sum(float(c["local_coarse_ice_km2"])*float(c["original_cm"]) for c in cs),
              sum(float(c["local_coarse_ice_km2"])*float(c["classified_cm"]) for c in cs),
              sum(float(c["local_coarse_ice_km2"])*(48.5 if float(c["classified_cm"])==49.5 else float(c["classified_cm"])) for c in cs)]
        if ice>0:
            if not math.isclose(vols[1]/ice,float(r["class_ice_mean_cm"]),abs_tol=1e-8):raise ValueError("Original class reconstruction mismatch")
        if not math.isclose(vols[1]/sea,float(r["class_equivalent_cm"]),abs_tol=1e-8):raise ValueError("Equivalent mismatch")
        row={"date":d,"season":int(r["season"])}
        for label,v in zip(("original","class49","class48"),vols):
            row[label+"_ice_mean_cm"]=v/ice if ice>0 else None
            row[label+"_equivalent_cm"]=v/sea
        rows.append(row)
with (OUT/"class-comparison.csv").open("w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def stats(rs,key,a,b):
    p=[(r[a+"_"+key],r[b+"_"+key]) for r in rs if r[a+"_"+key] is not None and r[b+"_"+key] is not None]
    if not p:return {"n":0}
    d=[y-x for x,y in p]
    return {"n":len(d),"bias_cm":statistics.mean(d),"mae_cm":statistics.mean(map(abs,d)),"max_abs_cm":max(map(abs,d)),"reference_peak_cm":max(x for x,y in p),"comparison_peak_cm":max(y for x,y in p)}
summary={"source_run":46638332524,"method":"Only replacement 49.5 -> 48.5; unchanged class boundaries and weights. Complete joint dates only. Not a verification of original class boundaries.","groups":{}}
for name,rs in {"all":rows,**{str(y):[r for r in rows if r["season"]==y] for y in range(2017,2025)}}.items():
    summary["groups"][name]={key:{a+"_vs_"+b:stats(rs,key,a,b) for a,b in (("original","class49"),("original","class48"),("class49","class48"))} for key in ("ice_mean_cm","equivalent_cm")}
(OUT/"class-summary.json").write_text(json.dumps(summary,indent=2,allow_nan=False))
print(json.dumps(summary,indent=2,allow_nan=False))
