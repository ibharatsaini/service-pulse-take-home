import Fastify from 'fastify';
import serveStatic from '@fastify/static';
import { cleanUsage, filterUsage, invalidRange, parseFilters, parsePolicies, type Policies } from '../shared/usage.js';
import { summarizeUsage } from '../shared/summary.js';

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
      if (!filters) return reply.code(400).send({ error: invalidRange });
      const data = cleaned(parsePolicies(request.query));
      return endpoint === 'summary'
        ? summarizeUsage(data, filters)
        : { ...data, rows: filterUsage(data, filters) };
    });
  }
  if (clientDir) app.register(serveStatic, { root: clientDir });
  return app;
}
