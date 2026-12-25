"""Build docs/data/airports.json from OurAirports (public domain).

Keeps airports with scheduled passenger service and an IATA code
(large and medium airports). Run: python3 scripts/build_airports.py [airports.csv countries.csv]
With no arguments it downloads the CSVs from the ourairports-data GitHub repo.
"""
import csv
import io
import json
import os
import sys
import urllib.request

BASE = "https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/"
OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "data", "airports.json")


def read(path_or_name):
    if os.path.exists(path_or_name):
        with open(path_or_name, encoding="utf-8") as f:
            return f.read()
    with urllib.request.urlopen(BASE + path_or_name, timeout=60) as r:
        return r.read().decode("utf-8")


def main():
    a_src = sys.argv[1] if len(sys.argv) > 2 else "airports.csv"
    c_src = sys.argv[2] if len(sys.argv) > 2 else "countries.csv"
    countries = {r["code"]: [r["name"], r["continent"]] for r in csv.DictReader(io.StringIO(read(c_src)))}
    out = []
    for r in csv.DictReader(io.StringIO(read(a_src))):
        iata = (r.get("iata_code") or "").strip()
        if len(iata) != 3 or r["scheduled_service"] != "yes":
            continue
        if r["type"] not in ("large_airport", "medium_airport"):
            continue
        out.append([
            iata,
            r["name"],
            r["municipality"] or "",
            r["iso_country"],
            round(float(r["latitude_deg"]), 3),
            round(float(r["longitude_deg"]), 3),
            1 if r["type"] == "large_airport" else 0,
        ])
    out.sort(key=lambda x: (-x[6], x[0]))
    data = {
        "source": "OurAirports (public domain), ourairports.com",
        "fields": ["iata", "name", "city", "country", "lat", "lon", "large"],
        "countries": countries,
        "airports": out,
    }
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {len(out)} airports to {OUT}")


if __name__ == "__main__":
    main()
