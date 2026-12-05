import { calendarDays, filterUsage, groupBy, type CleanedUsage, type Filters, type UsageRow } from './usage.js';

export const metrics = ['rate', 'latency', 'cost', 'requests'] as const;
export type Metric = typeof metrics[number];
type FindingMetric = Exclude<Metric, 'requests'>;

export function aggregate(rows: UsageRow[]) {
  let requests = 0;
  let errors = 0;
  let costCents = 0;
  let costRequests = 0;
  let costCount = 0;
  let latencySum = 0;
  let latencyRequests = 0;
  for (const row of rows) {
    requests += row.requests;
    errors += row.errors;
    if (row.cost_usd !== null) {
      costCents += Math.round(row.cost_usd * 100);
      costRequests += row.requests;
      costCount++;
    }
    if (row.p95_ms !== null) {
      latencySum += row.p95_ms * row.requests;
      latencyRequests += row.requests;
    }
  }
  return {
    requests: rows.length ? requests : null,
    errors,
    rate: requests ? errors / requests : null,
    latency: latencyRequests ? latencySum / latencyRequests : null,
    cost: costCount ? costCents / 100 : null,
    unitCost: costRequests ? 10 * costCents / costRequests : null,
    days: new Set(rows.map(row => row.date)).size,
  };
}

function daily(rows: UsageRow[], dates: string[]) {
  const groups = groupBy(rows, row => row.date);
  return dates.map(date => ({ date, ...aggregate(groups.get(date) ?? []) }));
}

export type Point = ReturnType<typeof daily>[number];

export interface Finding {
  service: string;
  metric: FindingMetric;
  before: number;
  after: number;
  ratio: number | null;
  pairs: { prior: string; recent: string }[];
}

const thresholds: Record<FindingMetric, number> = { rate: 1.5, latency: 1.3, cost: 1.2 };

export function findWorsening(groups: Map<string, UsageRow[]>, dates: string[]): Finding[] {
  if (dates.length < 14) return [];
  const comparison = dates.slice(-14, -7).map((prior, i) => ({ prior, recent: dates[dates.length - 7 + i] }));
  const findings: Finding[] = [];
  for (const [service, rows] of groups) {
    const byDate = groupBy(rows, row => row.date);
    for (const metric of Object.keys(thresholds) as FindingMetric[]) {
      const pairs = comparison.filter(({ prior, recent }) =>
        aggregate(byDate.get(prior) ?? [])[metric] !== null && aggregate(byDate.get(recent) ?? [])[metric] !== null);
      if (!pairs.length) continue;
      const before = aggregate(pairs.flatMap(pair => byDate.get(pair.prior) ?? []))[metric]!;
      const after = aggregate(pairs.flatMap(pair => byDate.get(pair.recent) ?? []))[metric]!;
      if (after <= before || after < before * thresholds[metric] - Number.EPSILON) continue;
      findings.push({ service, metric, before, after, ratio: before > 0 ? after / before : null, pairs });
    }
  }
  return findings.sort((a, b) => (b.ratio ?? Infinity) - (a.ratio ?? Infinity) ||
    a.service.localeCompare(b.service) || a.metric.localeCompare(b.metric));
}

export function summarizeUsage(data: CleanedUsage, filters: Filters) {
  const { bounds, services, policies, quality } = data;
  const from = bounds.from && filters.from && filters.from > bounds.from ? filters.from : bounds.from;
  const to = bounds.to && filters.to && filters.to < bounds.to ? filters.to : bounds.to;
  const dates = from && to ? calendarDays(from, to) : [];
  const rows = filterUsage(data, filters);
  const groups = groupBy(rows, row => row.service);
  const matchingServices = filters.search
    ? new Set(filterUsage(data, { service: filters.service, search: filters.search }).map(row => row.service)).size
    : filters.service ? Number(services.includes(filters.service.trim().toLowerCase())) : services.length;
  const byService = [...groups].map(([service, records]) => ({
    service,
    region: [...new Set(records.map(row => row.region))].sort().join(', '),
    ...aggregate(records),
    daily: daily(records, dates),
  }));
  return {
    bounds, services, policies, quality,
    coverage: { observed: byService.reduce((sum, item) => sum + item.days, 0), expected: matchingServices * dates.length },
    totals: aggregate(rows),
    daily: daily(rows, dates),
    byService,
    findings: findWorsening(groups, dates),
  };
}

export type Summary = ReturnType<typeof summarizeUsage>;
