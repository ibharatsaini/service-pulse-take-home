import Fastify from 'fastify';
import serveStatic from '@fastify/static';
import { cleanUsage, filterUsage, isDay, parsePolicies, type Filters, type Policies } from '../shared/usage.js';
import { summarizeUsage } from '../shared/summary.js';

function parseFilters(query: Record<string, unknown>): Filters | null {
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

export function buildApp(raw: unknown[], clientDir?: string) {
  const app = Fastify();
  const cache = new Map<string, ReturnType<typeof cleanUsage>>();
  const cleaned = (policies: Policies) => {
    const key = JSON.stringify(policies);
    let data = cache.get(key);
    if (!data) {
      data = cleanUsage(raw, policies);
      cache.set(key, data);
    }
    return data;
  };

  for (const endpoint of ['usage', 'summary'] as const) {
    app.get<{ Querystring: Record<string, unknown> }>('/api/' + endpoint, (request, reply) => {
      const filters = parseFilters(request.query);
      if (!filters) return reply.code(400).send({ error: 'Enter a valid inclusive date range (YYYY-MM-DD).' });
      const data = cleaned(parsePolicies(request.query));
      return endpoint === 'summary'
        ? summarizeUsage(data, filters)
        : { ...data, rows: filterUsage(data, filters) };
    });
  }
  if (clientDir) app.register(serveStatic, { root: clientDir });
  return app;
}
