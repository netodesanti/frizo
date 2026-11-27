import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthReport, allTimeReport, placeReport, reportMonths, shiftMonth } from './report.js';

// Local-time ISO, like the app saves.
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
let n = 0;
const order = (date, quantities, extra = {}) => {
  const totalBags = Object.values(quantities).reduce((s, v) => s + v, 0);
  return { _id: `o${++n}`, date, quantities, totalBags, totalPrice: totalBags * 1000, status: 'pagado', customer: 'Ana', ...extra };
};

test('shiftMonth crosses years', () => {
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2025-12', 1), '2026-01');
});

test('reportMonths lists every month from the first sale to now, newest first', () => {
  const orders = [order(at(2026, 9, 3), { verde: 1 }), order(at(2026, 11, 1), { verde: 1 })];
  assert.deepEqual(reportMonths(orders, new Date(2026, 10, 27)), ['2026-11', '2026-10', '2026-09']);
  assert.deepEqual(reportMonths([], new Date(2026, 10, 27)), ['2026-11']);
});

test('monthReport: totals, change vs last month and the top flavor', () => {
  const orders = [
    order(at(2026, 10, 5), { verde: 10 }),
    order(at(2026, 11, 2), { verde: 3, antioxidante: 5 }),
    order(at(2026, 11, 20), { antioxidante: 4 }),
    order(at(2026, 11, 21), { verde: 50 }, { status: 'cancelado' }),
  ];
  const r = monthReport({ orders, costs: [{ date: '2026-11-03T00:00:00.000Z', amount: 2000 }] }, '2026-11');
  assert.equal(r.bags, 12);
  assert.equal(r.prevBags, 10);
  assert.equal(r.deltaPct, 20);
  assert.equal(r.topFlavor.id, 'antioxidante');
  assert.equal(r.topFlavor.share, 75);
  assert.equal(r.paid, 12000);
  assert.equal(r.profit, 10000);
  assert.ok(r.record);
});

test('monthReport: weeks run Monday to Sunday, with short ends joined to the next week', () => {
  // November 2026 starts on a Sunday and ends on a Monday.
  const r = monthReport({ orders: [order(at(2026, 11, 1), { verde: 2 }), order(at(2026, 11, 3), { verde: 7 }), order(at(2026, 11, 30), { boost: 1 })], costs: [] }, '2026-11');
  assert.deepEqual(r.weeks.map(w => [w.from, w.to]), [[1, 8], [9, 15], [16, 22], [23, 30]]);
  assert.deepEqual([r.bestWeek.from, r.bestWeek.to, r.bestWeek.bags], [1, 8, 9]);
  assert.equal(r.weeks.at(-1).bags, 1);
  // February 2027 starts on a Monday: four full weeks, nothing to join.
  const f = monthReport({ orders: [], costs: [] }, '2027-02');
  assert.deepEqual(f.weeks.map(w => [w.from, w.to]), [[1, 7], [8, 14], [15, 21], [22, 28]]);
});

test('monthReport: the point of sale with the most bags, with what it paid and owes', () => {
  const orders = [
    order(at(2026, 11, 4), { verde: 6 }, { locationId: 'L1', customer: 'Demasa', status: 'entregado', paidAmount: 2000 }),
    order(at(2026, 11, 9), { verde: 2 }, { locationId: 'L2', customer: 'Otro' }),
  ];
  const r = monthReport({ orders, costs: [], locations: [{ _id: 'L1', name: 'Demasa' }] }, '2026-11');
  assert.equal(r.topPlace.name, 'Demasa');
  assert.equal(r.topPlace.bags, 6);
  assert.equal(r.topPlace.paid, 2000);
  assert.equal(r.topPlace.owed, 4000);
});

test('monthReport: badges for a big, fully paid month', () => {
  const orders = [order(at(2026, 10, 1), { verde: 10 }), order(at(2026, 11, 1), { verde: 120 })];
  const ids = monthReport({ orders, costs: [] }, '2026-11').badges.map(b => b.id);
  assert.deepEqual(ids, ['club', 'record', 'paid']);
});

test('allTimeReport: first order, top customer and their rhythm', () => {
  const orders = [
    order(at(2026, 3, 12), { verde: 2 }, { customer: 'Marta' }),
    order(at(2026, 3, 22), { boost: 1 }, { customer: 'marta ' }),
    order(at(2026, 4, 1), { verde: 1 }, { customer: 'Marta' }),
    order(at(2026, 4, 2), { verde: 9 }, { customer: 'Demasa', locationId: 'L1' }),
  ];
  const r = allTimeReport({ orders, costs: [], locations: [{ _id: 'L1' }] }, new Date(2026, 3, 11, 12));
  assert.equal(r.first.customer, 'Marta');
  assert.equal(r.days, 31);
  assert.equal(r.bags, 13);
  assert.equal(r.topFlavor.id, 'verde');
  assert.equal(r.topFlavor.orders, 3);
  assert.equal(r.topCustomer.orders, 3);
  assert.equal(r.topCustomer.every, 10);
  // Points of sale don't count as customers.
  assert.deepEqual(r.topCustomers, [{ name: 'Marta', orders: 3, bags: 4 }]);
  assert.equal(r.badges.find(b => b.id === 'place').title, 'Congelador afuera');
});

test('allTimeReport: distinct delivery places, by coordinates or address', () => {
  const orders = [
    order(at(2026, 5, 1), { verde: 1 }, { lat: 9.93, lng: -84.08 }),
    order(at(2026, 5, 2), { verde: 1 }, { lat: 9.93, lng: -84.08 }),
    order(at(2026, 5, 3), { verde: 1 }, { location: 'Casa de Ana' }),
    order(at(2026, 5, 4), { verde: 1 }, { location: 'casa de ana ' }),
  ];
  const r = allTimeReport({ orders, costs: [] }, new Date(2026, 4, 10));
  assert.equal(r.places.count, 2);
  assert.equal(r.places.points.length, 1);
});

test('allTimeReport: what each partner paid in expenses', () => {
  const orders = [order(at(2026, 5, 1), { verde: 1 })];
  const costs = [{ date: '2026-05-01T00:00:00.000Z', amount: 500, paidBy: 'a' }, { date: '2026-05-02T00:00:00.000Z', amount: 300, paidBy: 'b' }, { amount: 200, paidBy: 'a', date: '2026-05-03T00:00:00.000Z' }];
  const r = allTimeReport({ orders, costs, partners: [{ id: 'a', name: 'Samir' }, { id: 'b', name: 'Neto' }] }, new Date(2026, 4, 10));
  assert.deepEqual(r.spentBy.map(p => p.spent), [700, 300]);
});

test('allTimeReport is null with no sales', () => {
  assert.equal(allTimeReport({ orders: [], costs: [] }), null);
});

test('placeReport: one freezer\'s sales, money, restocks and months', () => {
  const orders = [
    order(at(2026, 9, 10), { verde: 4 }, { locationId: 'L1', customer: 'Demasa', status: 'pagado' }),
    order(at(2026, 11, 3), { antioxidante: 6, verde: 1 }, { locationId: 'L1', customer: 'Demasa', status: 'entregado', paidAmount: 1000 }),
    order(at(2026, 11, 4), { boost: 9 }, { customer: 'Ana' }),
  ];
  const movements = [
    { type: 'restock', locationId: 'L1', quantities: { verde: 10, antioxidante: 8 }, date: at(2026, 9, 1) },
    { type: 'restock', locationId: 'L1', quantities: { verde: 6 }, date: at(2026, 11, 1) },
    { type: 'restock', locationId: 'L2', quantities: { verde: 50 }, date: at(2026, 11, 1) },
  ];
  const r = placeReport({ orders, movements, locations: [{ _id: 'L1', name: 'Demasa', stock: { verde: 3, boost: 2 } }] }, 'L1', new Date(2026, 10, 27));
  assert.equal(r.name, 'Demasa');
  assert.equal(r.bags, 11);
  assert.equal(r.paid, 5000);
  assert.equal(r.owed, 6000);
  assert.equal(r.sold, 11000);
  assert.equal(r.topFlavor.id, 'antioxidante');
  assert.deepEqual(r.months.map(m => [m.key, m.bags]), [['2026-09', 4], ['2026-10', 0], ['2026-11', 7]]);
  assert.equal(r.bestMonth.key, '2026-11');
  assert.deepEqual([r.restocks, r.placed, r.stock], [2, 24, 5]);
});
