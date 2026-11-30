"""Read-only sample audit of the historical SMHI ice map API."""
import csv
import io
import zipfile
from datetime import date
from pathlib import Path
import requests
import shapefile
from pyproj import CRS
from fetch_seaice import API_BASE, extract_links, SESSION, read_shapefile_zip, load_lulea_sea_3006

def main():
    sea = load_lulea_sea_3006()
    rows = []
    for year in range(2003, 2019):
        for month, day in [(2, 15), (3, 1), (11, 15)]:
            d = date(year, month, day)
            row = dict(date=str(d), status='', http='', url='', crs='', fields='', local_features=0, chartdates='', ice_types='', error='')
            codes = []
            try:
                base = f"{API_BASE}/year/{year}/month/{month}/day/{day}"
                response = None
                for suffix in ('', '.xml', '.json'):
                    try:
                        r = SESSION.get(base+suffix, timeout=20)
                        codes.append(str(r.status_code))
                        if r.status_code != 200:
                            continue
                        links = [u for u in extract_links(r) if '.zip' in u.lower()]
                        if r.content[:2] == b'PK':
                            response = r
                            break
                        if links:
                            r = SESSION.get(links[-1], timeout=45)
                            codes.append(str(r.status_code))
                            if r.status_code == 200 and r.content[:2] == b'PK':
                                response = r
                                break
                    except requests.RequestException as exc:
                        codes.append(type(exc).__name__)
                if response is None:
                    row['status'] = 'not_found' if codes and all(c == '404' for c in codes) else 'unresolved'
                else:
                    row['url'] = response.url
                    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
                        names = z.namelist()
                        shp = next(n for n in names if n.lower().endswith('.shp'))
                        prj = next(n for n in names if n.lower() == (shp[:-4]+'.prj').lower())
                        dbf = next(n for n in names if n.lower() == (shp[:-4]+'.dbf').lower())
                        row['crs'] = CRS.from_wkt(z.read(prj).decode('utf-8')).to_string()
                        reader = shapefile.Reader(dbf=io.BytesIO(z.read(dbf)))
                        fields = {f[0].lower() for f in reader.fields[1:]}
                        row['fields'] = ';'.join(sorted(fields))
                    dates, types = set(), set()
                    for geom, props, crs in read_shapefile_zip(response.content):
                        if not geom.is_empty and geom.intersection(sea).area > 0:
                            row['local_features'] += 1
                            dates.add(str(props.get('chartdate'))[:10])
                            types.add(str(props.get('type')))
                    row['chartdates'] = ';'.join(sorted(dates))
                    row['ice_types'] = ';'.join(sorted(types))
                    required = {'chartdate','type','iceact','icetck','icemax','icemin'}
                    row['status'] = 'verified_sample' if required <= fields and row['local_features'] and dates == {str(d)} else 'schema_date_or_coverage_review'
            except Exception as exc:
                row['status'] = 'error'
                row['error'] = str(exc)
            row['http'] = ';'.join(codes)
            rows.append(row)
            print(row, flush=True)
    out = Path('audit-output')
    out.mkdir(exist_ok=True)
    with (out/'seaice-archive-samples.csv').open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

if __name__ == '__main__':
    main()
