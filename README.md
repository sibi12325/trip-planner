# Trip Planner

A free trip cost planner. Type a destination and it shows an estimated total for the whole trip in AUD (flights, accommodation, food and daily costs, extras), with filters for each part and one-tap links to see real prices on Google Flights, Skyscanner, Kayak, Booking.com, Airbnb and Google Hotels.

**Site:** https://sibi12325.github.io/trip-planner/

Starts from Perth by default. You can change the departure airport.

## What's estimated and what's live

| Part | Where the number comes from |
|---|---|
| Flights | Estimate: distance, season (Australian school holidays and Christmas cost more), how far ahead you book, cabin, stops and each airline's usual price level. Bag fees are added for budget airlines. Airlines and nonstop routes are the ones that typically fly from Perth. |
| Stay | Estimate: a price level for each of about 140 destinations (and every country as a fallback), by type (hostel dorm, hostel private room, budget, mid-range and upscale hotel, Airbnb-style room or whole place) and area. |
| Food and daily | Estimate: per person per day by eating style, plus local transport, activities and small costs. |
| Extras | Estimate: travel insurance, airport transfers, eSIM, getting to Perth Airport. Visa fees aren't included. |
| Exchange rates | Live daily from [Frankfurter](https://frankfurter.dev) (European Central Bank rates), refreshed by GitHub Actions. |
| Airports | [OurAirports](https://ourairports.com/data/) (public domain), refreshed monthly. |
| Optional live prices | If you paste your own free RapidAPI key for the "Booking COM" API (booking-com15), the page asks it for real flight and hotel prices. The key stays in your browser. |

The total is shown as a range (low to high) around the most likely figure, plus a suggested budget with a 10% buffer. It works with only a destination: it assumes 1 traveller, a week, leaving in 6 weeks, mid-range style, and tells you so.

No free API gives live prices for every airline, and Airbnb has no public API, so the links are how you check real prices.

## Filters

- **Flights:** stops (any, nonstop only, up to 1), checked bags, cabin, max travel time, departure time (used for live results and the links), leave out budget airlines, leave out any airline, sort by best value, cheapest or fastest.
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
| `docs/js/live.js` | Optional live prices via RapidAPI |
| `docs/js/app.js` | Search box, filters, rendering |
| `scripts/` | Data refresh scripts run by `.github/workflows/update-data.yml` |

## Run locally

```
python3 -m http.server -d docs 8000
npm test
```

## Licence

MIT
