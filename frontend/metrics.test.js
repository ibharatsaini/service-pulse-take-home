const assert = require('node:assert/strict');
const { test } = require('node:test');
const { aggregate, calendarDays, worsening } = require('./metrics');

test('weights rate and latency independently and uses covered traffic for cost efficiency', () => {
  const rows = [
    { date: '2026-10-01', requests: 100, errors: 8, p95_ms: 200, cost_usd: null },
    { date: '2026-10-02', requests: 300, errors: 4, p95_ms: 100, cost_usd: 3 },
    { date: '2026-10-03', requests: 600, errors: 3, p95_ms: null, cost_usd: 6 },
  ];
  assert.deepEqual(aggregate(rows), {
    requests: 1000, errors: 15, rate: 0.015, latency: 125, cost: 9, unitCost: 10, days: 3,
  });
  assert.equal(aggregate([]).requests, null);
});

test('flags worsening only when both calendar windows have all seven days', () => {
  const days = calendarDays('2026-10-01', '2026-10-14');
  const rows = days.map((date, index) => ({
    date, requests: 1000, errors: index < 7 ? 1 : 4, p95_ms: index < 7 ? 100 : 400, cost_usd: 2,
  }));
  const alerts = worsening(new Map([['complete', rows], ['incomplete', rows.slice(1)]]), days);
  assert.deepEqual(alerts.map(({ metric, service }) => [metric, service]), [
    ['rate', 'complete'], ['latency', 'complete'],
  ]);
  assert.deepEqual(worsening(new Map([['incomplete', rows.slice(1)]]), days), []);
});
