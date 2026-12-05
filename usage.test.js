const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');
const { cleanUsage } = require('./usage');
const { handle } = require('./server');

test('normalizes identity, keeps first duplicate, and preserves traffic with bad optional fields', () => {
  const base = { date: '2026-10-12', service: 'payments-api', region: 'ap-south-1',
    requests: 100, errors: 4, p95_ms: null, cost_usd: -10 };
  const { rows, quality } = cleanUsage([base, { ...base }, { ...base, service: ' Payments-API ', requests: 900 },
    { ...base, date: '2026-02-30' }, { ...base, errors: 101 }]);
  assert.deepEqual(rows, [{ ...base, cost_usd: null }]);
  assert.deepEqual(quality, { duplicates: 2, conflicts: 1, normalized: 1,
    invalidRows: 2, missingLatency: 1, invalidCost: 1 });
});

test('serves the dashboard and filters normalized data by inclusive dates and service', async t => {
  const server = http.createServer(handle);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const get = path => fetch(origin + path);
  const page = await get('/');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Usage overview/);
  const dataset = await (await get('/api/usage')).json();
  assert.equal(dataset.services.length, 8);
  assert.equal(dataset.rows.length, 239);
  assert.equal(dataset.quality.conflicts, 1);
  assert.equal(dataset.rows.filter(row => row.service === 'web-gateway').length, 29);
  const filtered = await (await get('/api/usage?service=Payments-API&from=2026-10-18&to=2026-10-19')).json();
  assert.deepEqual(filtered.rows.map(row => row.date), ['2026-10-18', '2026-10-19']);
  assert.ok(filtered.rows.every(row => row.service === 'payments-api'));
  assert.equal(filtered.rows[1].requests, 95398);
  for (const query of ['from=2026-02-30', 'from=2026-10-19&to=2026-10-18']) {
    const response = await get('/api/usage?' + query);
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /date range/);
  }
});
