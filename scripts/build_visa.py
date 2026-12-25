"""Write docs/data/visa/XX.json for every passport: what each destination asks for.

Source: Passport Index data, collected by https://github.com/imorte/passport-index-data
(an unofficial project that reads https://www.passportindex.org). Shown in the app as a
guide only, next to links to each government's own page.
Run by the GitHub Actions workflow every day; files only change when the data does.
"""
import json
import os
import re
import urllib.request

BASE = "https://raw.githubusercontent.com/imorte/passport-index-data/main/"
OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "data", "visa")
CODES = {"visa free": "F", "visa on arrival": "A", "eta": "T", "e-visa": "E", "visa required": "V", "no admission": "X"}


def get(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "trip-planner-visa/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf-8")


def main():
    data = json.loads(get("passport-index.json"))
    m = re.search(r"Last updated:\s*\*\*(.+?)\*\*", get("README.md"))
    updated = m.group(1).strip() if m else None
    os.makedirs(OUT, exist_ok=True)
    n = 0
    for passport, dests in data.items():
        if not re.fullmatch(r"[A-Z]{2}", passport):
            continue
        rows = {}
        for dest, v in dests.items():
            code = CODES.get((v.get("status") or "").lower())
            if not code or not re.fullmatch(r"[A-Z]{2}", dest):
                continue
            days = v.get("days")
            rows[dest] = [code, int(days)] if isinstance(days, (int, float)) and days > 0 else [code]
        out = {"passport": passport, "updated": updated, "dest": rows}
        with open(os.path.join(OUT, passport + ".json"), "w") as fh:
            json.dump(out, fh, separators=(",", ":"), sort_keys=True)
        n += 1
    with open(os.path.join(OUT, "index.json"), "w") as fh:
        json.dump({"updated": updated, "passports": sorted(p for p in data if re.fullmatch(r"[A-Z]{2}", p))}, fh, separators=(",", ":"))
    print("wrote", n, "passports, updated", updated)


if __name__ == "__main__":
    main()
