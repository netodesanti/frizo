import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowStockReport, reportMessage } from './low-stock.js';

const products = [
  { id: 'verde', name: 'Batido Verde' },
  { id: 'boost', name: 'Boost Inmune' },
  { id: 'mango', name: 'Mango' },
];

test('general stock reports every flavor at or under the limit, missing ones as 0', () => {
  const groups = lowStockReport({ products, stock: { verde: 10, boost: 3 }, locations: [] });
  assert.deepEqual(groups, [{ place: 'General', flavors: [
    { id: 'boost', name: 'Boost Inmune', left: 3 },
    { id: 'mango', name: 'Mango', left: 0 },
  ] }]);
});

test('a point of sale only reports flavors it carries', () => {
  const groups = lowStockReport({
    products, stock: { verde: 20, boost: 20, mango: 20 },
    locations: [
      { name: 'Café Central', stock: { verde: 1, boost: 8 } },
      { name: 'Gimnasio', stock: { mango: 0 } },
      { name: 'Oficina', stock: {} },
    ],
  });
  assert.deepEqual(groups, [
    { place: 'Café Central', flavors: [{ id: 'verde', name: 'Batido Verde', left: 1 }] },
    { place: 'Gimnasio', flavors: [{ id: 'mango', name: 'Mango', left: 0 }] },
  ]);
});

test('the limit can be changed', () => {
  const groups = lowStockReport({ products, stock: { verde: 5, boost: 6, mango: 9 }, locations: [], lowAt: 5 });
  assert.deepEqual(groups[0].flavors.map(f => f.id), ['verde']);
});

test('nothing low means no notification', () => {
  const groups = lowStockReport({ products, stock: { verde: 9, boost: 9, mango: 9 }, locations: [] });
  assert.deepEqual(groups, []);
  assert.equal(reportMessage(groups), null);
});

test('the message lists one line per place and says when a flavor is sold out', () => {
  const msg = reportMessage([
    { place: 'General', flavors: [{ name: 'Mango', left: 2 }, { name: 'Boost Inmune', left: 0 }] },
    { place: 'Café Central', flavors: [{ name: 'Batido Verde', left: 1 }] },
  ]);
  assert.deepEqual(msg, {
    title: 'Poco stock · 3 sabores',
    body: 'General: Mango 2, Boost Inmune agotado\nCafé Central: Batido Verde 1',
  });
});
