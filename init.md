# HighStreet Shield - init

Read this whole file before you start your agent, and give it to your agent as its first instruction together with `git.md`.
Event: Buildathon London by MongoDB & HYPE, Ramen Space, Dalston. Demo applications close before 22:00 tonight. Done and demoable beats perfect.

## The product in one breath

The UK Food Standards Agency (FSA) publishes allergy recalls ("product X contains undeclared sesame").
Small shops miss them. HighStreet Shield shows a live map of real Dalston food shops (from the FSA hygiene ratings API).
When a recall lands, MongoDB finds the shops near Ramen Space whose menus contain that allergen - even under another name
("tahini" is sesame) - and the map turns them red or amber live, one by one. Click a red shop to get its pull-from-shelf checklist.

## Demo script (60 seconds, this is the acceptance test)

1. Map of Dalston with grey dots for real shops. Ramen Space marked.
2. Press "Simulate sesame recall".
3. Shops light up red / amber live (pushed by a MongoDB change stream, not polling). Counter goes up.
4. Click a red shop: "Hummus wrap - tahini = sesame", plus a 3-line checklist.
5. Press Reset, ready for the next run.

## MongoDB features we show (say these on stage)

- `2dsphere` index + `$geoNear` aggregation: blast radius around Ramen Space.
- Change streams: recall insert -> matcher runs; exposure insert -> browser updates live (Server-Sent Events).
- Flexible documents: shops, recalls and exposures with nested arrays, no migrations.

## Costs and keys

Everything is free. Both government APIs need no key. Map tiles are OpenStreetMap via Leaflet.
The only secret is the MongoDB Atlas connection string. It lives in `.env` (gitignored). Never put it in git: this repo is public.
Atlas free cluster (M0) supports change streams. In Atlas: Network Access -> add 0.0.0.0/0 for tonight (three laptops, venue Wi-Fi), Database Access -> one user with readWrite.

## Working together from three laptops

- Branches: Emre `data`, Soner `backend`, Zafer `frontend`. Details in `git.md`. Soner merges all three into `main` after the end-to-end test.
- ONE shared database: Soner creates one Atlas M0 cluster and sends the same `MONGODB_URI` to Emre and Zafer privately (group DM, never in git). Everyone's `.env` has the same URI, so Emre's seed is instantly visible to everyone.
- To run the whole app on your own laptop, merge the others' pushed branches into yours (`git fetch origin && git merge origin/data origin/backend origin/frontend`), then `npm start`. Folders never overlap, so this does not conflict.
- To open ONE running server from the other laptops (Zafer hitting Soner's backend, or the final demo link), use a free quick tunnel, no account needed:
  `npx cloudflared tunnel --url http://localhost:3000` and share the printed `https://....trycloudflare.com` link in the group. Same Wi-Fi alternative: `http://<laptop-LAN-IP>:3000` (the server listens on 0.0.0.0).
- Only ONE server runs the matcher against the shared DB at a time, or two matchers write duplicate exposures. Soner's server is "the" server; others start theirs only for quick checks, then stop it.

## Stack and layout (do not change without telling the others)

- Node 20+ (built-in `fetch`), plain CommonJS, `express`, `mongodb`, `dotenv`. No frameworks, no build step, no TypeScript.
- One database: `shield`. Connection string in `.env` as `MONGODB_URI` (copy `.env.example`).

| Path | Owner | Branch | What |
|---|---|---|---|
| `seed/seed.js`, `seed/cache/*.json` | Emre (data) | `data` | fetch + clean + insert shops and recalls |
| `server/*.js` | Soner (backend) | `backend` | Express API, matcher, change streams, SSE |
| `public/*` | Zafer (frontend) | `frontend` | Leaflet map UI, served statically by the server |
| `package.json`, `init.md`, `git.md`, `.env.example` | shared (Soner) | `main` | change only after telling the group |

Run: `npm install`, `cp .env.example .env` (paste URI), `npm run seed`, `npm start`, open http://localhost:3000

## The contract (everyone codes against this, so nobody waits on anybody)

Ramen Space: `lng -0.0750, lat 51.5469` (Dalston Square, E8 3GT).

### Collection `shops` (written by Emre)
```json
{ "_id": 1456414, "name": "FRUIT AND VEG GARDEN LTD", "type": "Restaurant/Cafe/Canteen",
  "postcode": "E8 1HP", "rating": "5",
  "location": { "type": "Point", "coordinates": [-0.0758673, 51.5421982] },
  "menu": ["Hummus wrap", "Falafel box", "Baklava"] }
```
Index: `db.shops.createIndex({ location: "2dsphere" })` (the seed creates it). Coordinates are numbers, `[lng, lat]` order.

### Collection `recalls` (real ones from Emre's seed, simulated ones from Soner's API)
```json
{ "_id": "FSA-AA-03-2018", "title": "...", "allergens": ["sesame"], "products": ["..."],
  "date": "2018-01-22", "url": "https://www.food.gov.uk/news-alerts/alert/...", "simulated": false }
```
Allergens are lowercase words from the FSA labels (egg, milk, sesame, peanut, nuts, mustard, gluten, soya, celery, fish, crustaceans, molluscs, lupin, sulphur dioxide).
The matcher reacts only to recalls with `simulated: true`, so re-running the seed never floods the map.

### Collection `exposures` (written by Soner's matcher)
```json
{ "recallId": "SIM-...", "shopId": 1456414, "shopName": "...", "location": { "type": "Point", "coordinates": [-0.07, 51.54] },
  "distanceM": 312, "level": "red", "matched": [{ "item": "Hummus wrap", "via": "tahini", "allergen": "sesame" }],
  "checklist": ["Pull Hummus wrap from sale now", "Check supplier lot codes for tahini", "Put an allergy notice at the till"],
  "createdAt": "2026-12-15T21:00:00Z" }
```
`level`: `red` if within 500 m of Ramen Space, else `amber`. Search radius 1500 m.

### HTTP API (port 3000, listens on 0.0.0.0, serves `public/` at `/`, CORS open)
- `GET /api/shops` -> array of shops (all fields above).
- `GET /api/recalls` -> latest 20 recalls, newest first.
- `GET /api/exposures?recallId=...` -> exposures for a recall (for page reload).
- `POST /api/recalls/simulate` body `{ "allergen": "sesame" }` (default sesame) -> inserts a simulated recall and returns it. The change stream does the rest.
- `GET /api/stream` -> Server-Sent Events. Events: `event: recall` (data = recall JSON) and `event: exposure` (data = exposure JSON). Exposures go out ~250 ms apart so the map lights up one by one.
- `POST /api/reset` -> deletes all exposures and simulated recalls, then sends `event: reset`.

## Role briefs: research first (5-10 min), then build

### Emre - data (`seed/`, branch `data`)
Research:
- FHRS API: `GET https://api.ratings.food.gov.uk/Establishments?address=E8&pageSize=200&pageNumber=N` with headers `x-api-version: 2` and `accept: application/json`. 624 results for E8; about 80% have `geocode.latitude/longitude` (strings, convert to numbers). Fields: `FHRSID`, `BusinessName`, `BusinessType`, `PostCode`, `RatingValue`.
- FSA alerts: `GET https://data.food.gov.uk/food-alerts/id?type=AA&_limit=20&_sort=-created`. Allergens are in `items[].problem[].allergen[].label`, products in `items[].productDetails[].productName`, id in `notation`, link in `alertURL`.
Build `seed/seed.js` (`npm run seed`):
- Fetch all E8 pages, keep food businesses with a geocode, drop retailers that sell no food. Write `shops`.
- Give every shop a believable 4-6 item `menu` by business type (cafe, takeaway, pub, bakery, grocer). About 20-25% of shops within 1.5 km must contain hidden-name allergens: tahini, hummus, halva, baba ganoush (sesame); satay, groundnut oil, pad thai (peanut); pesto, praline, frangipane (nuts); ghee, paneer, whey (milk). Deterministic (seeded by FHRSID) so every run gives the same map.
- Fetch recent allergy alerts into `recalls` (`simulated: false`).
- Save the raw API results to `seed/cache/shops.json` and `seed/cache/recalls.json`, include them in git, and fall back to them when the network fails (venue Wi-Fi).
- Drop and recreate `shops` and its `2dsphere` index on each run. Leave `exposures` alone.
Done when: `npm run seed` prints counts, and `db.shops.aggregate([{ $geoNear: { near: { type: "Point", coordinates: [-0.0750, 51.5469] }, distanceField: "d", maxDistance: 1500 } }])` returns 40+ shops.
Push the seed first: the others need real data. Then help Zafer with polish or write the 30-second pitch.

### Soner - backend (`server/`, branch `backend`)
Research:
- Change streams on Atlas M0: `collection.watch([{ $match: { operationType: "insert" } }])`. Atlas is always a replica set, so this works. One watcher per collection in the server process.
- `$geoNear` must be the first pipeline stage and needs the 2dsphere index; `distanceField` gives metres for GeoJSON points.
- SSE in Express: `res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" })`, write `event: x\ndata: {...}\n\n`, keep a Set of clients, remove on `close`.
Build:
- `server/server.js`: Express, static `public/`, the API above, connects with `MONGODB_URI`, listens on `0.0.0.0`.
- `server/synonyms.js`: allergen -> words (sesame: sesame, tahini, hummus, houmous, halva, baba ganoush, za'atar; peanut: peanut, satay, groundnut, pad thai; nuts: almond, hazelnut, walnut, pesto, praline, frangipane, cashew, pistachio, baklava; milk: milk, cheese, butter, ghee, paneer, whey, cream, yoghurt; gluten: wheat, bread, flour, pasta, couscous, seitan; egg: egg, mayonnaise, meringue, aioli). Case-insensitive substring match over each menu item.
- `server/matcher.js`: on a simulated recall insert -> `$geoNear` 1500 m around Ramen Space -> match menus -> build exposures (level, matched, checklist) -> `insertMany`. A change stream on `exposures` pushes each one to SSE clients, 250 ms apart.
Done when: `curl -X POST localhost:3000/api/recalls/simulate` makes `curl -N localhost:3000/api/stream` print a recall and a burst of exposures.
Until Emre's seed lands: insert 5 fake shops near Ramen Space by hand with the schema above.

### Zafer - frontend (`public/`, branch `frontend`)
Research:
- Leaflet from CDN (`https://unpkg.com/leaflet@1.9.4/dist/leaflet.css` and `.js`), OpenStreetMap tiles, `L.circleMarker` (easy to recolour with `setStyle`).
- Browser `EventSource('/api/stream')` with `addEventListener('exposure', ...)`.
Build `public/index.html`, `public/app.js`, `public/style.css`:
- Full-screen map centred on Ramen Space (zoom 16), a special marker for Ramen Space, a faint 1.5 km circle.
- Grey dot per shop from `GET /api/shops`; keep a `Map` of shopId -> marker.
- Big "Simulate sesame recall" button (plus a small allergen dropdown) and a Reset button.
- On `exposure`: recolour the dot red or amber with a pulse animation, and bump a big counter ("7 shops exposed").
- Click a coloured dot: popup with the shop name, matched items ("Hummus wrap - tahini = sesame") and the checklist.
- Side panel: live recall feed (real FSA recalls from `GET /api/recalls` plus simulated ones arriving over SSE).
- Projector-friendly: large fonts, dark theme, high contrast.
- Relative URLs only (`/api/...`), so the page works on localhost, a LAN IP and the tunnel link alike.
Until the backend lands: mock with `public/mock.json` and a fake timer that emits exposures, switchable with `?mock=1`.

## Timeline (adjust to the real clock)

- T+0: everyone reads this and `git.md`, switches to their branch, puts the shared Atlas URI in `.env`, `npm install`.
- T+0 to T+10: research and start. Emre pushes the seed first.
- T+10 to T+25: build against the contract, push small steps to your branch, merge the others' branches locally to try the whole app.
- T+25: Soner merges `data`, `backend`, `frontend` into `main`, runs the demo script end to end, opens the tunnel link on the other two laptops.
- T+30: freeze. Only demo fixes on `main`, by Soner. Rehearse once. Apply for a demo slot.

## Rules for your agent

- Work only on your branch and only inside your own folder. Do not touch someone else's folder or the shared files.
- Do not add dependencies; if you truly need one, tell Soner, who owns `package.json`.
- No paid APIs, no sign-ups, no secrets in git.
- Follow `git.md`.
