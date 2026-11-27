// Which flavors are running low, kept free of Firebase so it can be tested
// with `npm test`. Keep LOW_STOCK_AT in sync with src/lib/ledger.js.

export const LOW_STOCK_AT = 3;

// Flavors at or under the limit, in the general stock and at each point of
// sale. A point of sale only counts the flavors it has carried (a key in its
// stock), so a freezer that never had Mango doesn't report it as sold out.
export function lowStockReport({ products, stock, locations, lowAt = LOW_STOCK_AT }) {
  const low = (counts, onlyCarried) => products
    .filter(p => !onlyCarried || Object.hasOwn(counts || {}, p.id))
    .map(p => ({ id: p.id, name: p.name, left: Number(counts?.[p.id]) || 0 }))
    .filter(f => f.left <= lowAt);
  return [
    { place: 'General', flavors: low(stock, false) },
    ...locations.map(l => ({ place: l.name, flavors: low(l.stock, true) })),
  ].filter(g => g.flavors.length);
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// The notification for a report, or null when nothing is low.
export function reportMessage(groups) {
  if (!groups.length) return null;
  const count = groups.reduce((s, g) => s + g.flavors.length, 0);
  return {
    title: `Poco stock · ${plural(count, 'sabor', 'sabores')}`,
    body: groups
      .map(g => `${g.place}: ${g.flavors.map(f => `${f.name} ${f.left > 0 ? f.left : 'agotado'}`).join(', ')}`)
      .join('\n'),
  };
}
