import { expect, it } from 'vitest';
import { pagesSummary } from '../src/client/pages-summary.js';

it('recomputes the public dashboard from the bundled dataset and URL choices', () => {
  const standard = pagesSummary('');
  expect(standard.quality.used).toBe(239);
  expect(standard.findings.map(({ service, metric }) => [service, metric]))
    .toEqual([['search', 'latency'], ['search', 'rate']]);
  const assigned = pagesSummary('service=web-gateway&clash=assign&from=2026-10-19&to=2026-10-19');
  expect(assigned.coverage).toEqual({ observed: 1, expected: 1 });
  expect(assigned.quality.used).toBe(240);
  expect(() => pagesSummary('from=2026-10-20&to=2026-10-19')).toThrow(/valid inclusive date range/);
});
