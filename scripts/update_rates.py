"""Write docs/data/rates.json: how much of each currency 1 AUD buys.

Uses Frankfurter (free, no key): https://frankfurter.dev
Run by the GitHub Actions workflow every day.
"""
import json
import os
import urllib.request

OUT = os.path.join(os.path.dirname(__file__), "..", "docs", "data", "rates.json")
URLS = [
    "https://api.frankfurter.dev/v1/latest?base=AUD",
    "https://api.frankfurter.app/latest?from=AUD",
]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "trip-planner-rates/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def main():
    last = None
    for url in URLS:
        try:
            d = get(url)
            rates = d.get("rates") or {}
            if rates:
                out = {"base": "AUD", "date": d.get("date"), "source": "Frankfurter (European Central Bank rates)", "rates": rates}
                with open(OUT, "w", encoding="utf-8") as f:
                    json.dump(out, f, indent=1, sort_keys=True)
                print(f"wrote {len(rates)} rates for {out['date']}")
                return
        except Exception as e:  # try the next address
            last = e
    raise SystemExit(f"could not get rates: {last}")


if __name__ == "__main__":
    main()
