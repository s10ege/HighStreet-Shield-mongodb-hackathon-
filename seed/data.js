const { createHash } = require('node:crypto');

// FHRS supplies the business details only. All menus are fictional demo data.
const menus = {
  cafe: ['Flat white', 'Granola bowl', 'Roast tomato soup', 'Falafel box', 'Avocado toast', 'Lemon drizzle cake', 'Mint tea'],
  takeaway: ['Chicken shawarma', 'Falafel box', 'Chilli fries', 'Rice bowl', 'Grilled halloumi', 'Lemonade', 'Slaw'],
  pub: ['Fish and chips', 'Steak pie', 'Roast potatoes', 'Beef burger', 'Onion rings', 'Apple crumble', 'Garden peas'],
  bakery: ['Sourdough bread', 'Olive focaccia', 'Cinnamon bun', 'Rye loaf', 'Fruit scone', 'Meringue', 'Blueberry muffin'],
  grocer: ['Olives', 'Fresh dates', 'Orange juice', 'Dried apricots', 'Oat flakes', 'Green lentils', 'Basmati rice'],
};

// Weight sesame for the opening demo. The first two choices in each row contain sesame.
const specials = {
  cafe: ['Hummus wrap with tahini', 'Baba ganoush plate', 'Satay salad', 'Pesto toastie', 'Whey smoothie'],
  takeaway: ['Hummus wrap with tahini', 'Falafel with tahini', 'Pad thai', 'Pesto pizza', 'Paneer tikka'],
  pub: ['Hummus wrap with tahini', 'Baba ganoush dip', 'Chicken satay', 'Praline tart', 'Ghee roast potatoes'],
  bakery: ['Tahini cookie', 'Halva brownie', 'Satay chicken pasty', 'Frangipane tart', 'Paneer puff'],
  grocer: ['Hummus pot', 'Halva', 'Groundnut oil', 'Basil pesto', 'Ghee'],
};

function category(name, type) {
  if (/school|academy|childcare|hospice|primark|antique shop|merkur slots|community centre|youth hub|gym\b/i.test(name)) return;
  if (/bakery|bakehouse|boulangerie|cakes?\b|greggs|bagels?|gail's|baklava|biscuit|croissants?|ararat bread/i.test(name)) return 'bakery';
  if (type === 'Retailers - supermarkets/hypermarkets') return 'grocer';
  if (type === 'Retailers - other') {
    // This category also covers pharmacies, newsagents and non-food shops.
    if (/cafe\b/i.test(name)) return 'cafe';
    if (/food|grocer|market|deli|general store|convenience|pantry|londis|iceland|tesco|costcutter|nisa\b|tfc\b|fruit|veg\b|spices|chocolate|honey|grains|local store/i.test(name)) return 'grocer';
    return;
  }
  if (type.startsWith('Pub/')) return 'pub';
  if (/^Takeaway\/|^Mobile caterer/.test(type)) return 'takeaway';
  if (/^(Restaurant\/|Other catering premises)/.test(type)) {
    if (/pizza|burger|doner|chicken|kebab|takeaway|shawarma|fish bar|wings?\b/i.test(name)) return 'takeaway';
    if (/\bpub\b|taproom|\barms\b/i.test(name)) return 'pub';
    return 'cafe';
  }
}

function menuFor(id, kind) {
  // Mix FHRSID bits so adjacent IDs don't get the same menu. Independent of page order.
  const [chance, offset, size, pick] = createHash('sha256').update(String(id)).digest();
  const pool = menus[kind];
  const start = offset % pool.length;
  const count = 4 + (size % 3);
  const menu = pool.concat(pool).slice(start, start + count);
  if (chance / 256 < 0.22) menu[0] = specials[kind][pick % specials[kind].length];
  return menu;
}

function shopsFrom(pages) {
  const shops = new Map();
  for (const row of pages.flatMap(page => page.establishments)) {
    const { FHRSID: id, BusinessName: name, BusinessType: type, PostCode: postcode, geocode } = row;
    if (!Number.isSafeInteger(id) || !name || !type || !/^E8\s/i.test(postcode)) continue;
    const lng = Number(geocode?.longitude);
    const lat = Number(geocode?.latitude);
    // Reject empty fields (Number(null) is zero) and coordinates outside London.
    if (!(lng > -0.55 && lng < 0.35 && lng !== 0 && lat > 51.25 && lat < 51.75)) continue;
    const kind = category(name, type);
    if (!kind) continue;
    shops.set(id, {
      _id: id, name, type, postcode, rating: String(row.RatingValue ?? 'AwaitingInspection'),
      location: { type: 'Point', coordinates: [lng, lat] },
      menu: menuFor(id, kind),
    });
  }
  return [...shops.values()];
}

function canonicalLabel(label) {
  const word = label.trim().toLowerCase();
  if (/^peanuts?$/.test(word)) return 'peanut';
  if (/^(almond|brazil nut|cashew|hazelnut|macadamia|pecan|pistachio|walnut|tree nut|nuts?\b)/.test(word)) return 'nuts';
  if (/gluten|wheat|barley|rye|oats/.test(word)) return 'gluten';
  if (/sulphite|sulphur dioxide/.test(word)) return 'sulphur dioxide';
  if (/^soy/.test(word)) return 'soya';
  if (/^sesame/.test(word)) return 'sesame';
  return word === 'eggs' ? 'egg' : word;
}

function recallsFrom({ items }) {
  return items.map(item => {
    const labels = (item.problem ?? []).flatMap(p => p.allergen ?? []).flatMap(a => a.label ?? []);
    const products = (item.productDetails ?? []).map(p => p.productName).filter(Boolean);
    return {
      _id: item.notation, title: item.title,
      allergens: [...new Set(labels.map(canonicalLabel))],
      products: [...new Set(products)], date: item.created.slice(0, 10),
      url: item.alertURL, simulated: false,
    };
  });
}

module.exports = { shopsFrom, recallsFrom };
