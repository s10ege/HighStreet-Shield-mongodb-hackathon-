const fs = require('node:fs/promises');
const path = require('node:path');
const { MongoClient } = require('mongodb');
const { shopsFrom, recallsFrom } = require('./data');
require('dotenv').config();

const venue = { type: 'Point', coordinates: [-0.0750, 51.5469] };
const radius = 1500;
const minimumShops = 40;

async function getJson(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`FSA HTTP ${response.status}`);
  return response.json();
}

async function fetchPages() {
  const page = n => getJson(
    `https://api.ratings.food.gov.uk/Establishments?address=E8&pageSize=200&pageNumber=${n}`,
    { 'x-api-version': '2', accept: 'application/json' }
  );
  const first = await page(1);
  const rest = Array.from({ length: first.meta.totalPages - 1 }, (_, i) => page(i + 2));
  return [first, ...await Promise.all(rest)];
}

function prepareShops(pages) {
  const { totalPages, totalCount } = pages[0].meta;
  const rows = pages.flatMap(page => page.establishments);
  if (pages.length !== totalPages || rows.length !== totalCount ||
      pages.some((page, i) => page.meta.pageNumber !== i + 1)) {
    throw new Error('Incomplete FHRS response');
  }
  const shops = shopsFrom(pages);
  if (shops.length < minimumShops) throw new Error('Too few usable shops');
  return shops;
}

function prepareRecalls(raw) {
  const recalls = recallsFrom(raw);
  if (!recalls.length || recalls.some(r => !r._id || !r.title || !r.url || !r.date)) {
    throw new Error('Incomplete allergy alerts');
  }
  return recalls;
}

async function load(name, download, prepare) {
  const file = path.join(__dirname, 'cache', name + '.json');
  if (process.env.SEED_OFFLINE !== '1') {
    let raw, docs;
    try {
      raw = await download();
      docs = prepare(raw);
    } catch (err) {
      console.warn(`${name}: ${err.message}. Trying cached data.`);
    }
    if (docs) {
      // Never overwrite a good snapshot with a partial download.
      const tmp = file + '.' + process.pid + '.tmp';
      await fs.writeFile(tmp, JSON.stringify(raw, null, 2) + '\n');
      await fs.rename(tmp, file);
      console.log(`${name}: ${docs.length} from FSA`);
      return docs;
    }
  }
  const docs = prepare(JSON.parse(await fs.readFile(file, 'utf8')));
  console.log(`${name}: ${docs.length} from cache`);
  return docs;
}

async function seed(db, shops, recalls) {
  // Check the replacement with the actual geospatial index before retiring the old map.
  const staging = await db.createCollection('shops_seed_' + process.pid + '_' + Date.now());
  let published = false;
  try {
    await staging.insertMany(shops);
    await staging.createIndex({ location: '2dsphere' });
    const nearby = await staging.aggregate([
      { $geoNear: { near: venue, distanceField: 'd', maxDistance: radius, spherical: true } },
      { $count: 'total' },
    ]).next();
    if (!nearby || nearby.total < minimumShops) throw new Error('Too few shops near Ramen Space');
    await staging.rename('shops', { dropTarget: true });
    published = true;
    console.log(`shops: ${nearby.total} within ${radius} m of Ramen Space`);
  } finally {
    if (!published) await staging.drop();
  }

  // Preserve simulated alerts, prior FSA history and the matcher's exposures.
  await db.collection('recalls').bulkWrite(recalls.map(doc => ({
    replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
  })));
  console.log(`recalls: ${recalls.length} FSA alerts synced`);
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Set MONGODB_URI in .env before running npm run seed');
  const [shops, recalls] = await Promise.all([
    load('shops', fetchPages, prepareShops),
    load('recalls', () => getJson('https://data.food.gov.uk/food-alerts/id?type=AA&_limit=20&_sort=-created'), prepareRecalls),
  ]);
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    await seed(client.db('shield'), shops, recalls);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('Seed failed:', err.message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, '[redacted]'));
    process.exitCode = 1;
  });
}
