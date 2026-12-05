export const policyOptions = {
  duplicates: ['remove', 'keep'],
  negative: ['exclude', 'absolute'],
  latency: ['skip', 'drop'],
  clash: ['exclude', 'assign'],
} as const;

export type Policies = { [K in keyof typeof policyOptions]: (typeof policyOptions)[K][number] };
export const defaults: Policies = { duplicates: 'remove', negative: 'exclude', latency: 'skip', clash: 'exclude' };

export function parsePolicies(values: Record<string, unknown>): Policies {
  return {
    duplicates: values.duplicates === 'keep' ? 'keep' : defaults.duplicates,
    negative: values.negative === 'absolute' ? 'absolute' : defaults.negative,
    latency: values.latency === 'drop' ? 'drop' : defaults.latency,
    clash: values.clash === 'assign' ? 'assign' : defaults.clash,
  };
}

export interface UsageRow {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number | null;
}

type IssueCode = 'duplicate' | 'negative' | 'latency' | 'clash' | 'order' | 'gap' | 'invalid';
export interface Issue { count: number; examples: string[]; }
export type Issues = Partial<Record<IssueCode, Issue>>;

export function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function calendarDays(from: string, to: string) {
  const days: string[] = [];
  for (let time = Date.parse(from); time <= Date.parse(to); time += 86_400_000) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

export function groupBy<T, K>(rows: T[], key: (row: T) => K) {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const value = key(row);
    const group = groups.get(value);
    if (group) group.push(row);
    else groups.set(value, [row]);
  }
  return groups;
}

type Candidate = { row: UsageRow; original: string; copies: number };

export function cleanUsage(input: unknown[], requested: Record<string, unknown> = {}) {
  const policies = parsePolicies(requested);
  const issues: Issues = {};
  const candidates = new Map<string, Candidate>();
  const issue = (code: IssueCode, example: string) => {
    const item = issues[code] ??= { count: 0, examples: [] };
    item.count++;
    if (item.examples.length < 5) item.examples.push(example);
  };
  let latest = '';
  for (const [index, value] of input.entries()) {
    const raw = value as Record<string, unknown> | null;
    if (!raw || !isDay(raw.date) || typeof raw.service !== 'string' || !raw.service.trim() ||
      typeof raw.region !== 'string' || !raw.region.trim() || typeof raw.requests !== 'number' ||
      typeof raw.errors !== 'number' || !Number.isSafeInteger(raw.requests) || !Number.isSafeInteger(raw.errors) ||
      raw.errors < 0 || raw.requests < raw.errors) {
      issue('invalid', 'Source row ' + (index + 1) + ' has invalid identity, date, or counts');
      continue;
    }
    const label = raw.service + ' · ' + raw.date;
    if (raw.date < latest) issue('order', label + ' followed ' + latest);
    if (raw.date > latest) latest = raw.date;
    const identity = JSON.stringify([raw.date, raw.service, raw.region, raw.requests, raw.errors, raw.p95_ms, raw.cost_usd]);
    const repeated = candidates.get(identity);
    if (repeated) {
      issue('duplicate', label);
      if (policies.duplicates === 'keep') repeated.copies++;
      continue;
    }
    const latency = typeof raw.p95_ms === 'number' && Number.isFinite(raw.p95_ms) && raw.p95_ms >= 0 ? raw.p95_ms : null;
    let cost = typeof raw.cost_usd === 'number' && Number.isFinite(raw.cost_usd) ? raw.cost_usd : null;
    if (latency === null) issue('latency', label);
    if (cost !== null && cost < 0) {
      issue('negative', label + ' · $' + cost.toFixed(2));
      cost = policies.negative === 'absolute' ? Math.abs(cost) : null;
    } else if (cost === null) {
      issue('invalid', label + ' has unavailable cost');
    }
    candidates.set(identity, {
      original: raw.service,
      copies: 1,
      row: { date: raw.date, service: raw.service.trim().toLowerCase(), region: raw.region.trim().toLowerCase(),
        requests: raw.requests, errors: raw.errors, p95_ms: latency, cost_usd: cost },
    });
  }

  const all = [...candidates.values()];
  const services = [...new Set(all.map(item => item.row.service))].sort();
  const dates = [...new Set(all.map(item => item.row.date))].sort();
  const bounds = { from: dates[0] ?? null, to: dates.at(-1) ?? null };
  const accepted: Candidate[] = [];
  const excluded = new Map<string, Candidate[]>();
  for (const group of groupBy(all, ({ row }) => JSON.stringify([row.date, row.service, row.region])).values()) {
    if (group.length === 1) {
      accepted.push(group[0]);
      continue;
    }
    const canonical = group.filter(item => item.original === item.row.service);
    const winner = canonical.length === 1 ? canonical[0] : undefined;
    if (winner) accepted.push(winner);
    const rejected = group.filter(item => item !== winner);
    for (const item of rejected) {
      issue('clash', item.original + ' · ' + item.row.date + ' conflicts with ' + item.row.service);
    }
    // Only a spelling variant with an unambiguous canonical match is eligible for reassignment.
    if (winner) {
      const date = winner.row.date;
      excluded.set(date, [...(excluded.get(date) ?? []), ...rejected]);
    }
  }

  const kept = accepted.filter(({ row }) => policies.latency !== 'drop' || row.p95_ms !== null);
  const sourceDaily = groupBy(accepted, item => item.row.date);
  const daily = groupBy(kept, item => item.row.date);
  const reassignments: string[] = [];
  if (bounds.from && bounds.to) {
    for (const date of calendarDays(bounds.from, bounds.to)) {
      const observed = new Set((daily.get(date) ?? []).map(item => item.row.service));
      const sourceServices = new Set((sourceDaily.get(date) ?? []).map(item => item.row.service));
      const missing = services.filter(service => !sourceServices.has(service));
      const replacements = excluded.get(date) ?? [];
      if (policies.clash === 'assign' && missing.length === 1 && replacements.length === 1 &&
        (policies.latency !== 'drop' || replacements[0].row.p95_ms !== null)) {
        const replacement = replacements[0];
        kept.push({ ...replacement, row: { ...replacement.row, service: missing[0] } });
        observed.add(missing[0]);
        reassignments.push(replacement.original + ' → ' + missing[0] + ' · ' + date);
      }
      for (const service of services) if (!observed.has(service)) issue('gap', service + ' · ' + date);
    }
  }

  const rows = kept.flatMap(({ row, copies }) => Array.from({ length: copies }, () => ({ ...row })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service) || a.region.localeCompare(b.region));
  return { rows, services, bounds, policies, quality: { received: input.length, used: rows.length, issues, reassignments } };
}

export type CleanedUsage = ReturnType<typeof cleanUsage>;
export interface Filters { service?: string; from?: string; to?: string; search?: string; }

export const invalidRange = 'Enter a valid inclusive date range (YYYY-MM-DD).';

export function parseFilters(query: Record<string, unknown>): Filters | null {
  const { from, to, service, search } = query;
  if ((from !== undefined && !isDay(from)) || (to !== undefined && !isDay(to)) ||
    (typeof from === 'string' && typeof to === 'string' && from > to)) return null;
  return {
    from: typeof from === 'string' ? from : undefined,
    to: typeof to === 'string' ? to : undefined,
    service: typeof service === 'string' ? service : undefined,
    search: typeof search === 'string' ? search : undefined,
  };
}

export function filterUsage(data: CleanedUsage, filters: Filters) {
  const query = filters.search?.trim().toLowerCase() ?? '';
  const service = filters.service?.trim().toLowerCase();
  return data.rows.filter(row => (!service || row.service === service) &&
    (!filters.from || row.date >= filters.from) && (!filters.to || row.date <= filters.to) &&
    (row.service.includes(query) || row.region.includes(query)));
}
