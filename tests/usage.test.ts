import { describe, expect, it } from 'vitest';
import { cleanUsage, defaults, type UsageRow } from '../src/shared/usage.js';
import { aggregate } from '../src/shared/summary.js';

const row = (overrides: Partial<UsageRow> = {}): UsageRow => ({
  date: '2026-10-01', service: 'payments-api', region: 'test-region',
  requests: 100, errors: 3, p95_ms: 100, cost_usd: 4, ...overrides,
});

describe('cleanup and opt-in policies', () => {
  it('removes an exact duplicate by default and counts it under the keep policy', () => {
    const raw = [row(), row()];
    const standard = cleanUsage(raw);
    expect(standard.rows).toHaveLength(1);
    expect(standard.quality.issues.duplicate?.count).toBe(1);
    expect(aggregate(cleanUsage(raw, { duplicates: 'keep' }).rows).requests).toBe(200);
  });

  it('excludes only negative cost by default and uses its magnitude on opt-in', () => {
    const raw = [row({ cost_usd: -4.25 }), row({ date: '2026-10-02', requests: 500, cost_usd: 10 })];
    const standard = cleanUsage(raw);
    expect(standard.rows[0]).toEqual(row({ cost_usd: null }));
    expect(standard.quality.issues.negative?.examples).toContain('payments-api · 2026-10-01 · $-4.25');
    expect(aggregate(standard.rows)).toMatchObject({ requests: 600, latency: 100, cost: 10, unitCost: 20 });
    expect(aggregate(cleanUsage(raw, { negative: 'absolute' }).rows)).toMatchObject({ requests: 600, cost: 14.25, unitCost: 23.75 });
  });

  it('skips null latency in weighting and optionally removes the affected row from all metrics', () => {
    const raw = [row({ p95_ms: null }), row({ date: '2026-10-02', p95_ms: 300 })];
    const standard = cleanUsage(raw);
    expect(standard.quality.issues.latency?.count).toBe(1);
    expect(standard.rows[0].p95_ms).toBeNull();
    expect(aggregate(standard.rows)).toMatchObject({ requests: 200, latency: 300 });
    const dropped = cleanUsage(raw, { latency: 'drop' });
    expect(aggregate(dropped.rows)).toMatchObject({ requests: 100, latency: 300 });
    expect(dropped.quality.issues.gap?.count).toBe(1);
  });

  it('keeps the canonical record and reassigns a clash only to one unambiguously missing service', () => {
    const raw = [row(), row({ service: 'Payments-API', requests: 500 }), row({ service: 'web-gateway', date: '2026-10-02' })];
    const standard = cleanUsage(raw);
    expect(standard.rows.map(item => item.requests)).toEqual([100, 100]);
    expect(standard.quality.issues.clash?.count).toBe(1);
    expect(standard.quality.issues.gap?.examples).toContain('web-gateway · 2026-10-01');
    const assigned = cleanUsage(raw, { clash: 'assign' });
    expect(assigned.quality.reassignments).toEqual(['Payments-API → web-gateway · 2026-10-01']);
    expect(assigned.rows.find(item => item.date === '2026-10-01' && item.service === 'web-gateway')?.requests).toBe(500);
    const ambiguous = cleanUsage([...raw, row({ service: 'search', date: '2026-10-02' })], { clash: 'assign' });
    expect(ambiguous.quality.reassignments).toHaveLength(0);
    const known = cleanUsage([...raw, row({ service: 'web-gateway', p95_ms: null })], { clash: 'assign', latency: 'drop' });
    expect(known.quality.reassignments).toHaveLength(0);
  });

  it('sorts late rows and reports gaps without imputing missing service-days', () => {
    const raw = [row({ date: '2026-10-03' }), row()];
    const data = cleanUsage(raw);
    expect(data.rows.map(item => item.date)).toEqual(['2026-10-01', '2026-10-03']);
    expect(data.quality.issues.order?.count).toBe(1);
    expect(data.quality.issues.gap?.examples).toEqual(['payments-api · 2026-10-02']);
    expect(raw[0].date).toBe('2026-10-03');
  });

  it('drops invalid identity or counts and defaults invalid policy values', () => {
    const data = cleanUsage([row({ date: '2026-02-30' }), row({ errors: 101 }), row()], {
      duplicates: true, negative: 'guess', latency: ['drop'], clash: null,
    });
    expect(data.rows).toHaveLength(1);
    expect(data.quality.issues.invalid?.count).toBe(2);
    expect(data.policies).toEqual(defaults);
  });
});
