import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { calendarDays, cleanUsage, type UsageRow } from '../src/shared/usage.js';
import { findWorsening, summarizeUsage } from '../src/shared/summary.js';

const dates = calendarDays('2026-10-17', '2026-10-30');
const record = (date: string, cost: number): UsageRow => ({
  date, service: 'gateway', region: 'test', requests: 100, errors: 1, p95_ms: 100, cost_usd: cost,
});

it('skips both sides of a missing weekday and avoids comparing a short calendar window', () => {
  const records = dates.filter(date => date !== '2026-10-19')
    .map(date => record(date, date === '2026-10-26' ? 1000 : 10));
  const groups = new Map([['gateway', records]]);
  expect(findWorsening(groups, dates)).toEqual([]);
  const rise = records.map(item => item.date >= '2026-10-24' ? { ...item, cost_usd: 12 } : item);
  const [alert] = findWorsening(new Map([['gateway', rise]]), dates);
  expect(alert).toMatchObject({ metric: 'cost', before: 60, after: 72, ratio: 1.2 });
  expect(alert.pairs).toHaveLength(6);
  expect(alert.pairs.some(pair => pair.recent === '2026-10-26')).toBe(false);
  expect(findWorsening(groups, dates.slice(1))).toEqual([]);
});

it('excludes both sides when one weekday lacks usable cost while retaining it for error rate', () => {
  const records = dates.map((date, i) => ({ ...record(date, i === 9 ? 999 : 10),
    errors: i < 7 ? 1 : 2, cost_usd: i === 2 ? null : i === 9 ? 999 : 10 }));
  const findings = findWorsening(new Map([['gateway', records]]), dates);
  expect(findings.map(item => [item.metric, item.pairs.length])).toEqual([['rate', 7]]);
});

it('retains 239 real rows by default and flags search errors and latency without a gateway spend false positive', () => {
  const input = JSON.parse(readFileSync(new URL('../data/service-usage.json', import.meta.url), 'utf8'));
  const data = cleanUsage(input);
  const summary = summarizeUsage(data, {});
  expect(data.quality).toMatchObject({ received: 241, used: 239, issues: {
    duplicate: { count: 1 }, negative: { count: 1 }, latency: { count: 2 }, clash: { count: 1 }, gap: { count: 1 },
  } });
  expect(data.quality.issues.order?.examples.some(example => example.includes('ledger · 2026-10-25'))).toBe(true);
  expect(summary.findings.filter(item => item.service === 'search').map(item => item.metric)).toEqual(['latency', 'rate']);
  expect(summary.findings.some(item => item.service === 'web-gateway' && item.metric === 'cost')).toBe(false);
  expect(summary.coverage).toEqual({ observed: 239, expected: 240 });
  expect(cleanUsage(input, { clash: 'assign' }).quality).toMatchObject({ used: 240,
    reassignments: ['Payments-API → web-gateway · 2026-10-19'] });
});
