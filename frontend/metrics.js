const DAY_MS = 86_400_000;

function groupBy(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[field])) groups.set(row[field], []);
    groups.get(row[field]).push(row);
  }
  return groups;
}

function calendarDays(from, to) {
  const days = [];
  const end = Date.parse(to);
  for (let date = Date.parse(from); date <= end; date += DAY_MS) {
    days.push(new Date(date).toISOString().slice(0, 10));
  }
  return days;
}

function aggregate(rows) {
  let requests = 0;
  let errors = 0;
  let costCents = 0;
  let costCount = 0;
  let costRequests = 0;
  let weightedLatency = 0;
  let latencyRequests = 0;
  const dates = new Set();
  for (const row of rows) {
    dates.add(row.date);
    requests += row.requests;
    errors += row.errors;
    if (row.cost_usd !== null) {
      costCents += Math.round(row.cost_usd * 100);
      costRequests += row.requests;
      costCount++;
    }
    if (row.p95_ms !== null) {
      weightedLatency += row.p95_ms * row.requests;
      latencyRequests += row.requests;
    }
  }
  return {
    requests: rows.length ? requests : null,
    errors,
    rate: requests ? errors / requests : null,
    latency: latencyRequests ? weightedLatency / latencyRequests : null,
    cost: costCount ? costCents / 100 : null,
    unitCost: costRequests ? 10 * costCents / costRequests : null,
    days: dates.size,
  };
}

function worsening(groups, days) {
  if (days.length < 14) return [];
  const recentStart = days.at(-7);
  const priorStart = days.at(-14);
  const alerts = new Map();

  for (const [service, rows] of groups) {
    const recent = aggregate(rows.filter(row => row.date >= recentStart));
    const prior = aggregate(rows.filter(row => row.date >= priorStart && row.date < recentStart));
    if (prior.days !== 7 || recent.days !== 7) continue;
    for (const [metric, threshold] of [['rate', 0.001], ['latency', 100]]) {
      const before = prior[metric];
      const after = recent[metric];
      if (before === null || after === null) continue;
      const increase = after - before;
      if (increase >= threshold && increase > (alerts.get(metric)?.increase ?? 0)) {
        alerts.set(metric, { metric, service, before, after, increase });
      }
    }
  }
  return ['rate', 'latency'].map(metric => alerts.get(metric)).filter(Boolean);
}

module.exports = { aggregate, calendarDays, groupBy, worsening };
