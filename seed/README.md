# HighStreet Shield data

The [FSA hygiene ratings](https://api.ratings.food.gov.uk/) supply business names, ratings and locations. The [FSA food alerts](https://data.food.gov.uk/food-alerts/) supply real recalls. Both snapshots are covered by the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

**Menus and matches are fictional.** They illustrate the demo and make no claim about what a business sells or whether a recall affects it. The shop filter uses business categories and names, so some food sellers may be missed.

From the project root, after installing the project dependencies:

- Run `node --test seed/data.test.js` to check the snapshots without a database.
- Set `MONGODB_URI` in the ignored local `.env` file. Run `npm run seed` to refresh the snapshots and load the shared `shield` database. Each source falls back to its own snapshot on failure.
- Use `SEED_OFFLINE=1 npm run seed` to skip both FSA requests. MongoDB must still be reachable.

The seed builds and indexes a replacement set of shops, confirms at least 40 shops within 1.5 km of Ramen Space, then replaces `shops`. It upserts real alerts by FSA ID and leaves simulations and exposures in place.

## 30-second pitch

“Imagine you run a café in Dalston. A sesame recall lands, but your menu says tahini. Would you catch it? HighStreet Shield uses MongoDB to find nearby shops and flag possible matches as they happen. Watch the map light up. Click a shop and you get a checklist of what to check and pull from sale. These are real shops and real public alerts. For this demo, we simulated the menus and the sesame recall.”
