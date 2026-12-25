# Trip Planner

A free trip cost planner. Type a destination and it shows an estimated total for the whole trip in AUD (flights, accommodation, food and daily costs, extras), with filters for each part and one-tap links to see real prices on Google Flights, Skyscanner, Kayak, Booking.com, Airbnb and Google Hotels.

**Site:** https://sibitravelplanner.pages.dev/ (hosted free on Cloudflare Pages; the old GitHub Pages address forwards there)

Starts from Perth by default. You can change the departure airport.

## What's estimated and what's live

| Part | Where the number comes from |
|---|---|
| Flights | Estimate: distance, season (Australian school holidays and Christmas cost more), how far ahead you book, cabin, stops and each airline's usual price level. Bag fees are added for budget airlines. Airlines and nonstop routes are the ones that typically fly from Perth. |
| Stay | Estimate: a price level for each of about 140 destinations (and every country as a fallback), by type (hostel dorm, hostel private room, budget, mid-range and upscale hotel, Airbnb-style room or whole place) and area. |
| Food and daily | Estimate: per person per day by eating style, plus local transport, activities and small costs. |
| Extras | Estimate: travel insurance, airport transfers, eSIM, getting to and from your home airport. Visa fees aren't included. |
| Exchange rates | Live daily from [Frankfurter](https://frankfurter.dev) (European Central Bank rates), refreshed by GitHub Actions. |
| Airports | [OurAirports](https://ourairports.com/data/) (public domain), refreshed monthly. |
| Visa rules | Passport Index data via [imorte/passport-index-data](https://github.com/imorte/passport-index-data) (unofficial), refreshed daily into `docs/data/visa/`. Shown as a guide next to each government's own pages (`docs/js/entry.js`). |
| Board map | [Natural Earth](https://www.naturalearthdata.com) 1:110m land (public domain), drawn as one SVG path (`docs/data/world.json`). No map tiles or keys. |

The total is shown as a range (low to high) around the most likely figure, plus a suggested budget with a 10% buffer. It works with only a destination: it assumes 1 traveller, a week, leaving in 6 weeks, mid-range style, and tells you so.

No free API gives live prices for every airline, and Airbnb has no public API, so the links are how you check real prices.

## Logs and feedback

On the Cloudflare site, every search (inputs and the totals shown), every error and every feedback note is saved in a free Cloudflare D1 database called `trip-planner-logs`. People get a random ID, no names or IP addresses are stored, and the page says so. Feedback notes include that person's last 15 events from the last 2 days. Events older than 90 days are deleted.

To read them: Cloudflare dashboard → **Storage & databases** → **D1** → `trip-planner-logs` → **Console**, then run a query:

```sql
-- Latest feedback, with the searches that led to it
SELECT id, ts, message, recent FROM feedback ORDER BY id DESC LIMIT 20;

-- Latest errors
SELECT ts, uid, error, input FROM events WHERE kind IN ('error', 'live') ORDER BY id DESC LIMIT 50;

-- Latest searches
SELECT ts, uid, input, output FROM events WHERE kind = 'search' ORDER BY id DESC LIMIT 50;

-- Most searched destinations this week
SELECT json_extract(input, '$.to.name') AS city, json_extract(input, '$.to.iata') AS airport, COUNT(*) AS n
FROM events WHERE kind = 'search' AND ts > datetime('now', '-7 days') GROUP BY 1, 2 ORDER BY n DESC LIMIT 20;
```

Don't print logs in GitHub Actions: this repo is public, so its run logs are too.

## Pin board

**Pin to my board** saves a trip (every choice and filter, plus its budget) to a board stored in the same D1 database, table `boards`. There are no accounts. Each board has:

- a **board code** like `ABCD-2345`, kept in the browser, which opens and edits the board on any device, and
- a **share id**, used in links like `/?board=k3j9x2m8qp`, which opens the board read-only. People who open it can reopen any trip or pin it to their own board.

On the Clipboard view you can tick two or three trips and compare them side by side (flights, stay, food, extras, total, per person per day), worked out again from each trip's saved picks.

Boards are deleted 7 days after their last change (pinning or unpinning a trip). The API is `functions/api/board.js`: `GET ?code=` or `?share=`, and `POST` with `op` set to `add`, `remove` or `check`. Pins are cleaned on the server so only the fields the board shows are kept, up to 60 per board.

```sql
-- How many boards and pins are around
SELECT COUNT(*) AS boards, SUM(json_array_length(pins)) AS pins FROM boards;
```

## Deploying

`.github/workflows/deploy-cloudflare.yml` deploys `docs/` and `functions/` to Cloudflare Pages (project `sibitravelplanner`) on every push, after the daily data update, and when run by hand. It needs the repository secrets `CLOUDFLARE_API_TOKEN` (permissions: Cloudflare Pages Edit, D1 Edit) and `CLOUDFLARE_ACCOUNT_ID`, and creates the database and project if they're missing.

## Filters

- **Flights:** stops (any, nonstop only, up to 1), checked bags, cabin, max travel time, departure time (a reminder to pick it on the booking sites), leave out budget airlines, leave out any airline, sort by best value, cheapest or fastest.
- **Stay:** types, areas, max price per night, sort.
- **Food and daily:** eating style, local transport and activities on or off.
- **Extras:** each one on or off.

The whole search, filters and picks are saved in the page address, so **Copy link to this trip** shares exactly what you see.

## Files

| File | What it does |
|---|---|
| `docs/index.html`, `docs/style.css` | The page (GitHub Pages serves `docs/`) |
| `docs/js/estimate.js` | All the cost maths, unit tested |
| `docs/js/cities.js` | Destination price levels and areas |
| `docs/js/flights.js` | Airlines, Perth nonstop routes, typical connections |
| `docs/js/links.js` | Pre-filled search links |
| `docs/js/app.js` | Search box, filters, rendering |
| `functions/api/` | Cloudflare Pages Functions: `/api/log`, `/api/feedback`, `/api/board`, `/api/health` |
| `docs/js/board.js` | The pin board: map and clipboard views, sharing |
| `docs/js/entry.js` | Visa wording and official entry pages per country |
| `docs/js/telemetry.js` | Anonymous logging and the feedback form |
| `schema.sql`, `wrangler.toml` | Log database tables and Cloudflare config |
| `scripts/` | Data refresh scripts run by `.github/workflows/update-data.yml` |

## Run locally

```
python3 -m http.server -d docs 8000
npm test
```

## Licence

MIT

## Security

- Every database query uses bound parameters, so text people type is never run as SQL.
- Trip data from links, boards and pins goes through `docs/js/clean.js`, which keeps only known fields of the right type. The board API runs the same check before it saves a pin.
- Everything shown on the page is escaped, and the security policy in `docs/_headers` blocks inline and outside scripts.
- The API only takes JSON from this site, caps body sizes while reading, and rate-limits per visitor (a hash of the IP, never the IP itself) in the `hits` table.
- Board codes are random from 31 letters and digits; wrong-code lookups are limited to 20 an hour per visitor.
