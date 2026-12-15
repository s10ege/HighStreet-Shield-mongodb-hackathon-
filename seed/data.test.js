// Run with node --test seed/data.test.js. No network or Atlas credentials needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { shopsFrom, recallsFrom } = require('./data');
const pages = require('./cache/shops.json');
const alerts = require('./cache/recalls.json');
const shops = shopsFrom(pages);

test('usable E8 shops have unique IDs, numeric GeoJSON and stable demo menus', () => {
  assert.equal(new Set(shops.map(shop => shop._id)).size, shops.length);
  const reversed = new Map(shopsFrom([...pages].reverse()).map(s => [s._id, s.menu]));
  for (const shop of shops) {
    assert.ok(Number.isSafeInteger(shop._id));
    assert.match(shop.postcode, /^E8 /i);
    assert.equal(shop.location.type, 'Point');
    const [lng, lat] = shop.location.coordinates;
    assert.ok(Number.isFinite(lng) && lng > -0.2 && lng < 0);
    assert.ok(Number.isFinite(lat) && lat > 51.4 && lat < 51.7);
    assert.ok(shop.menu.length >= 4 && shop.menu.length <= 6);
    assert.deepEqual(shop.menu, reversed.get(shop._id));
  }
});

test('missing coordinates, duplicates and non-food retailers do not add pins', () => {
  const row = pages.flatMap(p => p.establishments).find(r => r.FHRSID === shops[0]._id);
  const establishments = [
    row, row,
    { ...row, FHRSID: 1, geocode: { latitude: '51.54', longitude: null } },
    { ...row, FHRSID: 2, BusinessType: 'Retailers - other', BusinessName: 'Test Chemist' },
  ];
  assert.deepEqual(shopsFrom([{ establishments }]), [shops[0]]);
});

test('nearby menus meet the demo target and show sesame in both zones', () => {
  // Approximate local distances here. The seed checks coverage with MongoDB $geoNear.
  const distance = ({ location: { coordinates: [lng, lat] } }) =>
    Math.hypot((lng + 0.075) * 69230, (lat - 51.5469) * 111320);
  const nearby = shops.filter(s => distance(s) <= 1500);
  assert.ok(nearby.length >= 40);
  const sesame = /tahini|hummus|halva|baba ganoush/i;
  const other = /satay|groundnut oil|pad thai|pesto|praline|frangipane|ghee|paneer|whey/i;
  const hidden = nearby.filter(s => s.menu.some(item => sesame.test(item) || other.test(item)));
  const share = hidden.length / nearby.length;
  assert.ok(share >= 0.20 && share <= 0.25, `Hidden allergen share: ${share}`);
  assert.ok(nearby.some(s => distance(s) <= 500 && s.menu.includes('Hummus wrap with tahini')));
  assert.ok(nearby.some(s => distance(s) > 500 && s.menu.some(item => sesame.test(item))));
});

test('real FSA alerts use the shared schema and canonical allergen labels', () => {
  const recalls = recallsFrom(alerts);
  assert.equal(recalls.length, 20);
  const allowed = new Set(['egg', 'milk', 'sesame', 'peanut', 'nuts', 'mustard', 'gluten',
    'soya', 'celery', 'fish', 'crustaceans', 'molluscs', 'lupin', 'sulphur dioxide']);
  for (const alert of recalls) {
    assert.equal(alert.simulated, false);
    assert.match(alert._id, /^FSA-AA-/);
    assert.match(alert.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(alert.title && alert.url && alert.products.length && alert.allergens.length);
    assert.ok(alert.allergens.every(label => allowed.has(label)));
    assert.equal(new Set(alert.allergens).size, alert.allergens.length);
  }
});
