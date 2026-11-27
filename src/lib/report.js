// Numbers behind the story-style reports (Reportes): one month, or everything
// since the first order. Pure, so `npm test` covers it. Imports stay relative.
import { sumBy, sumQty, summarize, paidOf, owedOf } from './ledger.js';

const DAY = 86400000;
const live = (orders) => orders.filter(o => o.status !== 'cancelado');
const pad = (n) => String(n).padStart(2, '0');

// Month keys look like "2026-11". Orders carry a full timestamp, so they're read
// in local time; expense dates are UTC midnight of the chosen day (see lib/format).
export const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const orderMonth = (o) => monthKey(new Date(o.date));
const costMonth = (c) => (c.date || '').slice(0, 7);
export const shiftMonth = (key, by) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + by, 1));
};

// Every month from the first sale to now, newest first.
export function reportMonths(orders, now = new Date()) {
  const current = monthKey(now);
  const first = live(orders).reduce((min, o) => (orderMonth(o) < min ? orderMonth(o) : min), current);
  const out = [];
  for (let k = current; k >= first; k = shiftMonth(k, -1)) out.push(k);
  return out;
}

// Bags of each flavor, most sold first.
function flavorTotals(orders) {
  const by = {};
  for (const o of orders) for (const [id, n] of Object.entries(o.quantities || {})) by[id] = (by[id] || 0) + (Number(n) || 0);
  return Object.entries(by).filter(([, n]) => n > 0).map(([id, bags]) => ({ id, bags })).sort((a, b) => b.bags - a.bags);
}

const custKey = (name) => (name || '').trim().toLowerCase();

// Customers (not points of sale), most orders first.
function customerTotals(orders) {
  const by = new Map();
  for (const o of orders) {
    if (o.locationId || !custKey(o.customer)) continue;
    const k = custKey(o.customer);
    const c = by.get(k) || { name: o.customer.trim(), orders: 0, bags: 0, dates: [] };
    c.orders++; c.bags += o.totalBags || 0; c.dates.push(o.date);
    by.set(k, c);
  }
  return [...by.values()].sort((a, b) => b.orders - a.orders || b.bags - a.bags);
}

const MONTH_CLUBS = [50, 100, 200, 300, 400, 500, 750, 1000, 1500, 2000];
const ALL_CLUBS = [100, 250, 500, 1000, 2500, 5000, 10000];
const club = (steps, n) => [...steps].reverse().find(s => n >= s);

export function monthReport({ orders, costs, locations = [] }, key) {
  const all = live(orders);
  const inMonth = all.filter(o => orderMonth(o) === key);
  const s = summarize(inMonth, costs.filter(c => costMonth(c) === key));

  const bagsByMonth = {};
  for (const o of all) bagsByMonth[orderMonth(o)] = (bagsByMonth[orderMonth(o)] || 0) + (o.totalBags || 0);
  const prevKey = shiftMonth(key, -1);
  const prevBags = bagsByMonth[prevKey] || 0;
  const earlier = Object.entries(bagsByMonth).filter(([k]) => k < key).map(([, n]) => n);
  const record = earlier.length > 0 && s.bags > Math.max(...earlier);

  const flavors = flavorTotals(inMonth);
  const top = flavors[0] && { ...flavors[0], share: Math.round((flavors[0].bags / s.bags) * 100) };

  // Monday-to-Sunday weeks, cut at the month's edges.
  const [y, m] = key.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const weeks = [];
  for (let d = 1; d <= lastDay;) {
    const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;
    const to = Math.min(lastDay, d + 6 - dow);
    weeks.push({ from: d, to, bags: 0 });
    d = to + 1;
  }
  // A stub of 1-3 days at either end of the month joins the week next to it.
  const days = (w) => w.to - w.from + 1;
  if (weeks.length > 1 && days(weeks[0]) < 4) { weeks[1].from = weeks[0].from; weeks.shift(); }
  if (weeks.length > 1 && days(weeks.at(-1)) < 4) { weeks.at(-2).to = weeks.at(-1).to; weeks.pop(); }
  for (const o of inMonth) {
    const day = new Date(o.date).getDate();
    const w = weeks.find(x => day >= x.from && day <= x.to);
    if (w) w.bags += o.totalBags || 0;
  }
  const bestWeek = weeks.reduce((b, w) => (w.bags > b.bags ? w : b), weeks[0]);

  // The point of sale that moved the most bags this month.
  const byPlace = new Map();
  for (const o of inMonth) {
    if (!o.locationId) continue;
    const p = byPlace.get(o.locationId) || { id: o.locationId, name: locations.find(l => l._id === o.locationId)?.name || o.customer, bags: 0, paid: 0, owed: 0 };
    p.bags += o.totalBags || 0; p.paid += paidOf(o); p.owed += owedOf(o);
    byPlace.set(o.locationId, p);
  }
  const topPlace = [...byPlace.values()].sort((a, b) => b.bags - a.bags)[0] || null;

  const regular = customerTotals(inMonth).find(c => c.orders >= 3) || null;
  const deltaPct = prevBags ? Math.round(((s.bags - prevBags) / prevBags) * 100) : null;

  const badges = [];
  const c = club(MONTH_CLUBS, s.bags);
  if (c) badges.push({ id: 'club', big: c.toLocaleString('en-US'), sub: 'BOLSAS', ring: `CLUB DE LOS ${c.toLocaleString('en-US')} • ` });
  if (record) badges.push({ id: 'record', big: '#1', sub: 'MES', ring: 'MEJOR MES • DE LA HISTORIA • ' });
  else if (deltaPct > 0) badges.push({ id: 'growth', big: `+${deltaPct}%`, sub: 'VS MES PASADO', ring: 'CRECIENDO • CRECIENDO • ' });
  if (s.count > 0 && s.pending === 0) badges.push({ id: 'paid', big: '0', sub: 'POR COBRAR', ring: 'TODO COBRADO • CERO DEUDAS • ' });
  if (regular) badges.push({ id: 'regular', big: String(regular.orders), sub: 'PEDIDOS', ring: `CLIENTE FIEL • ${regular.name.toUpperCase()} • ` });

  return {
    key, prevKey, bags: s.bags, orders: s.count, prevBags, deltaPct, record,
    paid: s.paid, owed: s.pending, spent: s.spent, profit: s.profit,
    topFlavor: top || null, weeks, bestWeek, topPlace, badges: badges.slice(0, 3),
  };
}

// Points a delivery went to: by coordinates when the order has them, else by address text.
function places(orders) {
  const seen = new Map();
  for (const o of orders) {
    if (o.locationId) continue;
    const k = o.lat && o.lng ? `${o.lat.toFixed(4)},${o.lng.toFixed(4)}` : (o.location || '').trim().toLowerCase();
    if (k && !seen.has(k)) seen.set(k, o.lat && o.lng ? { lat: o.lat, lng: o.lng } : null);
  }
  return { count: seen.size, points: [...seen.values()].filter(Boolean) };
}

// Consecutive months with sales, counting back from the current month
// (or from last month, while this one has none yet).
function streak(orders, now) {
  const months = new Set(orders.map(orderMonth));
  let k = monthKey(now);
  if (!months.has(k)) k = shiftMonth(k, -1);
  let n = 0;
  while (months.has(k)) { n++; k = shiftMonth(k, -1); }
  return n;
}

export function allTimeReport({ orders, costs, locations = [], partners = [] }, now = new Date()) {
  const all = live(orders).sort((a, b) => a.date.localeCompare(b.date));
  if (!all.length) return null;
  const s = summarize(all, costs);
  const first = all[0];
  const days = Math.max(1, Math.floor((now - new Date(first.date)) / DAY) + 1);

  const flavors = flavorTotals(all);
  const top = { ...flavors[0], share: Math.round((flavors[0].bags / s.bags) * 100),
    orders: all.filter(o => (o.quantities?.[flavors[0].id] || 0) > 0).length };

  const customers = customerTotals(all);
  const best = customers[0] || null;
  let topCustomer = null;
  if (best) {
    const ds = best.dates.sort();
    const gaps = ds.slice(1).map((d, i) => (new Date(d) - new Date(ds[i])) / DAY);
    topCustomer = { name: best.name, orders: best.orders, bags: best.bags, since: ds[0],
      every: gaps.length ? Math.max(1, Math.round(sumBy(gaps, g => g) / gaps.length)) : null };
  }

  const spentBy = partners.map(p => ({ ...p, spent: sumBy(costs.filter(c => c.paidBy === p.id), c => c.amount) }));
  const loyal = customers.filter(c => c.orders >= 5).length;
  const run = streak(all, now);

  const badges = [];
  const c = club(ALL_CLUBS, s.bags);
  if (c) badges.push({ id: 'club', icon: '🏆', tone: 'gold', title: `Club de los ${c.toLocaleString('en-US')}`, text: `Pasaron las ${c.toLocaleString('en-US')} bolsas vendidas` });
  // Points of sale are Frizo freezers kept at other businesses, not shops of their own.
  if (locations.length) {
    const one = locations.length === 1;
    badges.push({ id: 'place', icon: '❄️', tone: 'pink', title: one ? 'Congelador afuera' : `${locations.length} congeladores afuera`,
      text: one ? `Sus bolsas también se venden en ${locations[0].name || 'otro lugar'}` : 'Sus bolsas se venden en otros lugares' });
  }
  if (run >= 3) badges.push({ id: 'streak', icon: '🔥', tone: 'lime', title: `Racha de ${run}`, text: `${run} meses seguidos con ventas` });
  if (loyal) badges.push({ id: 'loyal', icon: '🫶', tone: 'silver', title: 'Clientela fiel', text: `${loyal} cliente${loyal > 1 ? 's' : ''} pidi${loyal > 1 ? 'eron' : 'ó'} 5+ veces` });

  return {
    first: { date: first.date, customer: first.locationId ? null : first.customer }, days,
    bags: s.bags, orders: s.count, paid: s.paid, spent: s.spent, profit: s.profit,
    topFlavor: top, places: places(all), topCustomer, spentBy, badges,
    topCustomers: customers.slice(0, 3).map(c => ({ name: c.name, orders: c.orders, bags: c.bags })),
    flavorsSold: flavors.length,
  };
}

// One point of sale: a Frizo freezer kept at another business. Its sales are the
// orders tagged with its locationId; restocks are the bags taken to it.
export function placeReport({ orders, movements = [], locations = [] }, id, now = new Date()) {
  const loc = locations.find(l => l._id === id);
  const sales = live(orders).filter(o => o.locationId === id).sort((a, b) => a.date.localeCompare(b.date));
  const restocks = movements.filter(m => m.locationId === id && m.type === 'restock');
  const s = summarize(sales, []);
  const first = [sales[0]?.date, ...restocks.map(m => m.date), loc?.createdAt].filter(Boolean).sort()[0] || null;

  const flavors = flavorTotals(sales);
  const top = flavors[0] ? { ...flavors[0], share: Math.round((flavors[0].bags / s.bags) * 100) } : null;

  // Bags sold each month, from the first activity to now (at most the last 6).
  const byMonth = {};
  for (const o of sales) byMonth[orderMonth(o)] = (byMonth[orderMonth(o)] || 0) + (o.totalBags || 0);
  const months = [];
  if (first) for (let k = monthKey(now); k >= monthKey(new Date(first)) && months.length < 6; k = shiftMonth(k, -1)) months.unshift({ key: k, bags: byMonth[k] || 0 });
  const bestMonth = months.reduce((b, m) => (!b || m.bags > b.bags ? m : b), null);

  const weeks = first ? Math.max(1, (now - new Date(first)) / (7 * DAY)) : 1;
  return {
    name: loc?.name || sales[0]?.customer || 'Punto de venta', first,
    bags: s.bags, sales: s.count, paid: s.paid, owed: s.pending, sold: s.paid + s.pending,
    topFlavor: top, months, bestMonth,
    restocks: restocks.length, placed: sumBy(restocks, m => sumQty(m.quantities)), stock: sumQty(loc?.stock),
    perWeek: Math.round((s.bags / weeks) * 10) / 10,
  };
}
