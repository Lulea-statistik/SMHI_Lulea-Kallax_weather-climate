"""Preserve original mask without recomputing weights or geometry."""
import hashlib
import json
from pathlib import Path
import numpy as np

EXPECTED = {
    "fixed_mask_fingerprint": "f9bad03a9b8432dea0e89be461e8611fde72d7dbf6f88d7e1f22dc32418d7886",
    "weights_fingerprint": "7cb6e99edd3ea718605036e39b676dd44507f730a9c559d4de1d6e1b45a226ff",
    "latitude_fingerprint": "df6c161b4e170ad26dc4d10d3bd93ffcd760135d4fc6082ce3d543832ec3189a",
    "longitude_fingerprint": "754d2f411b10029276511d3e46dce1064ce04aad468ca95ffa67bb5244ab449c",
}
def fingerprint(a):
    a = np.asarray(a,dtype="<f8").copy()
    a[np.isnan(a)] = np.nan
    a[a==0] = 0
    return hashlib.sha256(a.tobytes()).hexdigest()

def main():
    files = list(Path("verified-input").rglob("fixed-mask.json"))
    if len(files)!=1:
        raise ValueError("Expected exactly one verified mask")
    payload = json.loads(files[0].read_text())
    verification = payload["verification"]
    fixed = np.asarray(payload["fixed"])
    w = np.asarray(payload["weights_m2"],float)
    lat = np.asarray(payload["latitude"],float)
    lon = np.asarray(payload["longitude"],float)
    if fixed.dtype != np.bool_ or fixed.shape != w.shape or fixed.shape != (len(lat),len(lon)):
        raise ValueError("Invalid mask dimensions or type")
    for key, arr in zip(EXPECTED,(fixed,w,lat,lon)):
        if fingerprint(arr)!=EXPECTED[key] or verification[key]!=EXPECTED[key]:
            raise ValueError(f"Fingerprint mismatch: {key}")
    if not np.all(np.isfinite(w[fixed]) & (w[fixed]>0)):
        raise ValueError("Invalid mask weights")
    area=float(w[fixed].sum()/1e6)
    if not np.isclose(area,2332.427640364645,rtol=0,atol=1e-8):
        raise ValueError("Incorrect fixed area")
    if verification["source_crs"]!="EPSG:4326" or verification["area_crs"]!="EPSG:3006":
        raise ValueError("Unexpected CRS")
    out=Path("data/copernicus")
    out.mkdir(parents=True,exist_ok=True)
    target=out/"fixed-mask.json"
    if target.exists() and target.read_bytes()!=files[0].read_bytes():
        raise ValueError("Refusing to overwrite an existing different mask")
    target.write_bytes(files[0].read_bytes())
    print("VERIFIED_MASK",json.dumps(dict(area_km2=area,source_run=46904318047,sha256=hashlib.sha256(target.read_bytes()).hexdigest())))
if __name__=="__main__":
    main()
