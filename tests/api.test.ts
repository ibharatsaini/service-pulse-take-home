import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildApp } from '../src/server/app.js';

let app: ReturnType<typeof buildApp>;
beforeEach(() => {
  app = buildApp([
    { date: '2026-10-01', service: 'search', region: 'test-east', requests: 100, errors: 1, p95_ms: 50, cost_usd: -2 },
    { date: '2026-10-02', service: 'search', region: 'test-east', requests: 200, errors: 4, p95_ms: 100, cost_usd: 3 },
    { date: '2026-10-01', service: 'auth', region: 'test-west', requests: 50, errors: 1, p95_ms: 40, cost_usd: 1 },
  ]);
});
afterEach(() => app.close());

it('GET /api/usage serves filtered rows and reports conservative defaults for invalid policies', async () => {
  const result = await app.inject('/api/usage?service=SEARCH&search=TEST-EAST&from=2026-10-01&to=2026-10-01&negative=guess');
  expect(result.statusCode).toBe(200);
  expect(result.json()).toMatchObject({
    rows: [{ date: '2026-10-01', service: 'search', cost_usd: null, requests: 100 }],
    policies: { negative: 'exclude' }, quality: { received: 3, used: 3 },
  });
});

it('GET /api/summary applies policies before aggregating and handles empty and invalid views', async () => {
  const result = await app.inject('/api/summary?search=east&negative=absolute');
  expect(result.statusCode).toBe(200);
  expect(result.json()).toMatchObject({ totals: { requests: 300, errors: 5, cost: 5 }, policies: { negative: 'absolute' } });
  expect((await app.inject('/api/summary?service=unknown')).json()).toMatchObject({ byService: [], findings: [] });
  expect((await app.inject('/api/summary?from=2026-02-30')).statusCode).toBe(400);
  expect((await app.inject('/api/summary?from=2026-10-02&to=2026-10-01')).statusCode).toBe(400);
});
