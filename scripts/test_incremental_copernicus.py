"""Offline synthetic regression cases using the actual published profile as baseline."""
import copy
import json
import unittest
from datetime import date
from update_copernicus_concentration import extend, SOURCE, MODES

class IncrementalTests(unittest.TestCase):
    def setUp(self):
        self.original=json.loads(SOURCE.read_text())
        # Freeze the regression fixture at the verified historical baseline.
        self.original["rows"]=[r for r in self.original["rows"] if r["y"]<=2025]
        for r in self.original["rows"]:
            if r["source"]=="Copernicus" and r["observed"]>"2026-05-10":
                r.update(value=None,observed=None,source=None)
        self.original["meta"]["copernicus_seasons"]=46
        self.original["meta"].pop("incremental_weekly_observations",None)

    def row(self,result,day,mode="all_values"):
        return next(r for r in result["rows"] if r["date"]==day and r["mode"]==mode)

    def test_no_new_data(self):
        result,n=extend(self.original,[])
        self.assertEqual(n,0)
        self.assertEqual(result,self.original)

    def test_new_season_and_first_observation(self):
        baseline=copy.deepcopy(self.original)
        result,n=extend(self.original,[(date(2026,11,5),75),(date(2026,11,2),12),(date(2026,11,16),0)])
        self.assertEqual(n,2)
        self.assertEqual(self.original,baseline)
        self.assertEqual(result["meta"]["copernicus_seasons"],baseline["meta"]["copernicus_seasons"]+1)
        for mode in MODES:
            r=self.row(result,"2026-11-02",mode)
            self.assertEqual((r["value"],r["observed"],r["y"]),(12,"2026-11-02",2026))
            self.assertIsNone(self.row(result,"2026-11-09",mode)["value"])
            self.assertEqual(self.row(result,"2026-11-16",mode)["value"],0)
        old={(r["mode"],r["date"]):r for r in baseline["rows"]}
        current={(r["mode"],r["date"]):r for r in result["rows"]}
        self.assertEqual(len(current),len(result["rows"]))
        for key,r in old.items():
            self.assertEqual(current[key],r)
        again,n=extend(result,[(date(2026,11,2),99)])
        self.assertEqual(n,0)
        self.assertEqual(again,result)

    def test_iso_year_boundary(self):
        result,n=extend(self.original,[(date(2026,12,31),50),(date(2027,1,1),90),(date(2027,1,4),60)])
        self.assertEqual(n,2)
        r=self.row(result,"2026-12-28")
        self.assertEqual((r["week"],r["month"],r["y"],r["value"]),(53,12,2026,50))
        r=self.row(result,"2027-01-04")
        self.assertEqual((r["week"],r["month"],r["y"],r["value"]),(1,1,2026,60))

    def test_invalid_values_rejected(self):
        for v in (-1,101,float("nan"),float("inf")):
            with self.subTest(value=v),self.assertRaises(ValueError):
                extend(self.original,[(date(2026,11,2),v)])

    def test_later_season_partial_boundary(self):
        result,n=extend(self.original,[(date(2026,8,1),20),(date(2026,8,3),30)])
        self.assertEqual(n,1)
        self.assertEqual(self.row(result,"2026-08-03")["value"],30)
        self.assertIsNone(self.row(result,"2026-07-27")["value"])

    def test_old_placeholder_may_be_filled(self):
        result,n=extend(self.original,[(date(2026,5,11),0)])
        self.assertEqual(n,1)
        self.assertEqual(self.row(result,"2026-05-11")["value"],0)
        self.assertEqual(self.row(result,"2026-05-04"),self.row(self.original,"2026-05-04"))

if __name__=="__main__":
    unittest.main(verbosity=2)
