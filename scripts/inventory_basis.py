"""Inventory original BASIS NetCDF without assuming CRS or computing local statistics."""
import hashlib
import json
import pathlib
import tempfile
import zipfile
import tarfile
import io
import xarray as xr
import numpy as np
import requests

URL = "https://hdl.handle.net/10013/epic.43465.d001"
OUT = pathlib.Path("basis-inventory")
OUT.mkdir(exist_ok=True)
report = {"doi": "10.1594/PANGAEA.832353", "license": "CC BY 3.0",
          "source": URL, "files": [], "status": "pending"}
def save():
    (OUT / "inventory.json").write_text(json.dumps(report, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
def inspect(name, raw):
    with tempfile.NamedTemporaryFile(suffix=".nc") as f:
        f.write(raw)
        f.flush()
        with xr.open_dataset(f.name, decode_times=False, mask_and_scale=False) as ds:
            item = {"name": name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                    "dimensions": dict(ds.sizes), "attributes": dict(ds.attrs), "variables": {}}
            for key, var in ds.variables.items():
                entry = {"dimensions": list(var.dims), "shape": list(var.shape),
                         "dtype": str(var.dtype), "attributes": dict(var.attrs)}
                if key in ds.coords or key.lower() in ("lat", "lon", "latitude", "longitude", "time"):
                    values = np.asarray(var.values)
                    if values.size <= 10000:
                        entry["values"] = values.tolist()
                    if np.issubdtype(values.dtype, np.number) and values.size and np.isfinite(values).any():
                        entry["min"] = float(np.nanmin(values))
                        entry["max"] = float(np.nanmax(values))
                item["variables"][key] = entry
            try:
                decoded = xr.decode_cf(ds)
                for key in decoded.coords:
                    v = decoded[key]
                    if np.issubdtype(v.dtype, np.datetime64) or v.attrs.get("standard_name") == "time":
                        item["decoded_time"] = {"coordinate": key, "first": str(v.min().values), "last": str(v.max().values), "count": int(v.size)}
            except Exception as exc:
                item["time_decode_error"] = str(exc)
            report["files"].append(item)
try:
    response = requests.get(URL, timeout=(30,180), headers={"User-Agent":"BASIS historical ice research inventory"}, stream=True)
    report["resolved_url"] = response.url
    report["http_status"] = response.status_code
    report["content_type"] = response.headers.get("Content-Type")
    response.raise_for_status()
    chunks = []
    size = 0
    for chunk in response.iter_content(1024*1024):
        size += len(chunk)
        if size > 100*1024*1024:
            raise ValueError("Download exceeds 100 MiB safety limit")
        chunks.append(chunk)
    raw = b"".join(chunks)
    report["download_bytes"] = len(raw)
    report["download_sha256"] = hashlib.sha256(raw).hexdigest()
    stream = io.BytesIO(raw)
    if zipfile.is_zipfile(stream):
        with zipfile.ZipFile(stream) as z:
            report["archive_members"] = z.namelist()
            for m in z.infolist():
                if m.filename.lower().endswith((".nc",".nc4",".cdf")) and m.file_size <= 100*1024*1024:
                    inspect(m.filename,z.read(m))
    elif raw.startswith((b"CDF",b"\\x89HDF")):
        inspect("BASIS.nc",raw)
    else:
        try:
            with tarfile.open(fileobj=io.BytesIO(raw),mode="r:*") as t:
                report["archive_members"] = t.getnames()
                for m in t.getmembers():
                    if m.isfile() and m.name.lower().endswith((".nc",".nc4",".cdf")) and m.size <= 100*1024*1024:
                        inspect(m.name,t.extractfile(m).read())
        except tarfile.ReadError:
            raise ValueError("Response is not NetCDF or a supported archive; inspect resolved URL")
    if not report["files"]:
        raise ValueError("No readable NetCDF files found")
    report["status"] = "inventoried"
except Exception as exc:
    report["status"] = "failed"
    report["error"] = str(exc)
    raise
finally:
    save()
