"""Write docs/data/world.json: a small outline of the world's land for the board map.

Source: Natural Earth 1:110m land (public domain), https://www.naturalearthdata.com
Projection: plain longitude/latitude (equirectangular), cropped to 84N..58S.
Run by hand; the coastline doesn't change much.
"""
import json
import os
import urllib.request

URL = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson"
OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "data", "world.json")
W, TOP, BOTTOM = 1000.0, 84.0, -58.0
S = W / 360.0
H = (TOP - BOTTOM) * S


def xy(lon, lat):
    return round((lon + 180) * S, 1), round((TOP - lat) * S, 1)


def ring_path(ring):
    pts = []
    for lon, lat in ring:
        lat = max(BOTTOM, min(TOP, lat))
        p = xy(lon, lat)
        if not pts or abs(p[0] - pts[-1][0]) + abs(p[1] - pts[-1][1]) >= 0.8:
            pts.append(p)
    if len(pts) < 4:
        return ""
    return "M" + "L".join(f"{x:g} {y:g}" for x, y in pts) + "Z"


def main():
    with urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "trip-planner-map/1.0"}), timeout=60) as r:
        geo = json.load(r)
    parts = []
    for f in geo["features"]:
        g = f["geometry"]
        polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
        for poly in polys:
            outer = poly[0]
            if max(lat for _, lat in outer) < BOTTOM:
                continue  # Antarctica
            d = ring_path(outer)
            if d:
                parts.append(d)
    out = {"w": W, "h": round(H, 1), "top": TOP, "bottom": BOTTOM, "source": "Natural Earth 1:110m land (public domain)", "d": "".join(parts)}
    with open(OUT, "w") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print("wrote", OUT, len(out["d"]), "chars")


if __name__ == "__main__":
    main()
