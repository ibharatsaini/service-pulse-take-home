import source from '../../data/service-usage.json?raw';
import { summarizeUsage } from '../shared/summary.js';
import { cleanUsage, invalidRange, parseFilters } from '../shared/usage.js';

const raw: unknown[] = JSON.parse(source);

export function pagesSummary(query: string) {
  const values = Object.fromEntries(new URLSearchParams(query));
  const filters = parseFilters(values);
  if (!filters) throw new Error(invalidRange);
  return summarizeUsage(cleanUsage(raw, values), filters);
}
