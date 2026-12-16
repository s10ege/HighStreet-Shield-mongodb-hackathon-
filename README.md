# HighStreet Shield

A live allergen recall map for Dalston food shops: when the UK Food Standards Agency announces an allergy recall, the shops that sell the allergen light up on the map within seconds.

Hackathon project, built in one evening by a team of three at **Buildathon London by MongoDB & HYPE** (Ramen Space, Dalston, 2026-12-15).

![A sesame recall lights up 38 Dalston shops on the 3D map](docs/recall-map.jpg)

## How it works

- **Real data.** Shops are real E8 businesses from the FSA Food Hygiene Rating Scheme, recalls come from the FSA allergy alert feed. (Shop menus are illustrative demo data.)
- **Change streams.** A new recall in MongoDB triggers the matcher; every exposure it writes is pushed to the browser over Server-Sent Events. No polling.
- **`$geoNear`.** A `2dsphere` query finds shops within 1.5 km of the venue: red under 500 m (pull now), amber beyond (check stock).
- **Allergen synonyms.** Menus are matched under other names too, so tahini, hummus and baba ganoush all count as sesame.
- **Live map.** A 3D MapLibre map where exposed shops rise as glowing pillars. Click one for what matched and a pull-from-shelf checklist.

![Shop detail: what matched and the checklist](docs/shop-detail.jpg)

**Stack:** MongoDB Atlas, Node.js + Express, MapLibre GL, vanilla JS.

## Run it

You need Node 20+ and a MongoDB that supports change streams (a free Atlas M0 cluster works).

```sh
git clone https://github.com/s10ege/HighStreet-Shield-mongodb-hackathon-.git
cd HighStreet-Shield-mongodb-hackathon-
npm install
cp .env.example .env   # set MONGODB_URI to your own Atlas connection string
npm run seed           # loads shops and recalls (falls back to seed/cache offline)
npm start              # http://localhost:3000
```

Press **Simulate sesame recall** and watch the map. `init.md` is the build brief we worked from on the night.

## Credits

Data: Food Standards Agency food alerts and Food Hygiene Rating Scheme APIs (Open Government Licence v3.0). Map: OpenStreetMap contributors.
