const isDay = value => typeof value === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;

function cleanUsage(input) {
  const quality = { duplicates: 0, conflicts: 0, normalized: 0, invalidRows: 0, missingLatency: 0, invalidCost: 0 };
  const records = new Map();
  for (const row of input) {
    if (!row || !isDay(row.date)
      || typeof row.service !== 'string' || !row.service.trim()
      || typeof row.region !== 'string' || !row.region.trim()
      || !Number.isSafeInteger(row.requests) || !Number.isSafeInteger(row.errors)
      || row.errors < 0 || row.requests < row.errors) {
      quality.invalidRows++;
      continue;
    }
    const service = row.service.trim().toLowerCase();
    const region = row.region.trim().toLowerCase();
    if (service !== row.service || region !== row.region) quality.normalized++;
    const key = JSON.stringify([row.date, service, region]);
    const metrics = { requests: row.requests, errors: row.errors, p95_ms: row.p95_ms, cost_usd: row.cost_usd };
    if (records.has(key)) {
      quality.duplicates++;
      if (Object.keys(metrics).some(field => records.get(key)[field] !== metrics[field])) quality.conflicts++;
      continue;
    }
    records.set(key, { date: row.date, service, region, ...metrics });
  }
  const rows = [...records.values()].map(row => {
    if (!Number.isFinite(row.p95_ms) || row.p95_ms < 0) {
      quality.missingLatency++;
      row.p95_ms = null;
    }
    if (!Number.isFinite(row.cost_usd) || row.cost_usd < 0) {
      quality.invalidCost++;
      row.cost_usd = null;
    }
    return row;
  }).sort((a, b) => a.date.localeCompare(b.date));
  return { rows, quality };
}

module.exports = { cleanUsage, isDay };
