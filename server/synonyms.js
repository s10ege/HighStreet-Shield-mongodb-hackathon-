const words = {
  sesame: ['sesame', 'tahini', 'hummus', 'houmous', 'halva', 'baba ganoush', "za'atar"],
  peanut: ['peanut', 'satay', 'groundnut', 'pad thai'],
  nuts: ['almond', 'hazelnut', 'walnut', 'pesto', 'praline', 'frangipane', 'cashew', 'pistachio', 'baklava'],
  milk: ['milk', 'cheese', 'butter', 'ghee', 'paneer', 'whey', 'cream', 'yoghurt'],
  gluten: ['wheat', 'bread', 'flour', 'pasta', 'couscous', 'seitan'],
  egg: ['egg', 'mayonnaise', 'meringue', 'aioli'],
}

function matchMenu(menu, allergen) {
  const terms = Object.hasOwn(words, allergen) ? words[allergen] : [allergen]
  const matched = []
  for (const item of Array.isArray(menu) ? menu : []) {
    if (typeof item !== 'string') continue
    const lower = item.toLowerCase()
    const via = terms.find(word => lower.includes(word))
    if (via) matched.push({ item, via, allergen })
  }
  return matched
}

module.exports = { matchMenu }
