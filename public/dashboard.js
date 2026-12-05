const byId = id => document.getElementById(id);
const form = byId('filters');
const { service, from, to } = form.elements;
const dayMs = 86_400_000;
const number = new Intl.NumberFormat('en-US');
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const shortDay = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const formatRate = rate => rate === null ? '—' : percent.format(rate);

function summarize(rows) {
  let requests = 0;
  let errors = 0;
  let cents = 0;
  let costCount = 0;
  let peak = null;
  const days = new Set();
  for (const row of rows) {
    requests += row.requests;
    errors += row.errors;
    days.add(row.date);
    if (row.cost_usd !== null) {
      cents += Math.round(row.cost_usd * 100);
      costCount++;
    }
    if (row.p95_ms !== null) peak = Math.max(peak ?? 0, row.p95_ms);
  }
  return { requests, errors, costCount, cost: costCount ? cents / 100 : null, peak,
    days: days.size, rate: requests ? errors / requests : null };
}

function groupBy(rows, field) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row[field])) groups.set(row[field], []);
    groups.get(row[field]).push(row);
  }
  return groups;
}

function renderChart(rows, days) {
  const groups = groupBy(rows, 'date');
  const rates = days.map(day => summarize(groups.get(day) ?? []).rate);
  const scale = Math.ceil(Math.max(.001, ...rates) * 1000) / 1000;
  const plot = document.createElement('div');
  plot.className = 'plot';
  const axis = document.createElement('div');
  axis.className = 'axis';
  for (const label of [shortDay.format(Date.parse(days[0])), 'Scale 0–' + formatRate(scale), shortDay.format(Date.parse(days.at(-1)))]) {
    const span = document.createElement('span');
    span.textContent = label;
    axis.append(span);
  }
  const readout = document.createElement('p');
  readout.className = 'chart-readout';
  readout.setAttribute('aria-live', 'polite');
  days.forEach((day, i) => {
    const rate = rates[i];
    const bar = document.createElement('button');
    bar.type = 'button';
    bar.className = rate === null ? 'bar gap' : 'bar';
    bar.style.height = Math.max(2, (rate ?? 0) / scale * 100) + '%';
    const label = shortDay.format(Date.parse(day)) + ' · ' + (rate === null ? 'No rate available' : formatRate(rate));
    bar.setAttribute('aria-label', label);
    bar.title = label;
    const show = () => { readout.textContent = label; };
    for (const event of ['focus', 'mouseenter', 'click']) bar.addEventListener(event, show);
    plot.append(bar);
  });
  byId('chart').replaceChildren(plot, axis, readout);
}

function renderInsight(groups, days) {
  const insight = byId('insight');
  insight.hidden = true;
  if (days.length < 14) return;
  const currentStart = days.at(-7);
  const previousStart = days.at(-14);
  let largest = null;
  for (const [name, rows] of groups) {
    const recent = summarize(rows.filter(row => row.date >= currentStart));
    const earlier = summarize(rows.filter(row => row.date >= previousStart && row.date < currentStart));
    if (recent.days !== 7 || earlier.days !== 7 || recent.rate === null || earlier.rate === null) continue;
    const increase = recent.rate - earlier.rate;
    if (increase >= .001 && (!largest || increase > largest.increase)) {
      largest = { name, recent, earlier, increase };
    }
  }
  if (!largest) return;
  const heading = document.createElement('strong');
  heading.textContent = 'Investigate ' + largest.name + '. ';
  insight.replaceChildren(heading, 'Its error rate rose from ' + formatRate(largest.earlier.rate)
    + ' to ' + formatRate(largest.recent.rate) + ' in the latest seven days versus the preceding seven days.');
  insight.hidden = false;
}

function spendText(totals) {
  return totals.cost === null ? '—' : dollars.format(totals.cost);
}

function render(data, params) {
  const { rows, services, bounds, quality } = data;
  if (service.options.length === 1) {
    for (const name of services) service.add(new Option(name, name));
    for (const field of [from, to]) {
      field.min = bounds.from;
      field.max = bounds.to;
    }
  }
  byId('coverage').textContent = 'Dataset · ' + bounds.from + ' to ' + bounds.to;
  byId('results').hidden = !rows.length;
  byId('status').textContent = rows.length ? '' : 'No usage matches these filters.';
  if (!rows.length) return;

  const first = Date.parse(params.get('from') || bounds.from);
  const last = Date.parse(params.get('to') || bounds.to);
  const days = [];
  for (let time = first; time <= last; time += dayMs) days.push(new Date(time).toISOString().slice(0, 10));
  const groups = groupBy(rows, 'service');
  const totals = summarize(rows);
  byId('rate').textContent = formatRate(totals.rate);
  byId('errors').textContent = number.format(totals.errors) + ' failed requests';
  byId('volume').textContent = number.format(totals.requests);
  const expected = days.length * (params.get('service') ? 1 : services.length);
  const observed = new Set(rows.map(row => row.date + ' ' + row.service)).size;
  byId('observations').textContent = observed + ' of ' + expected + ' service-days reported';
  byId('spend').textContent = spendText(totals);
  const excluded = rows.length - totals.costCount;
  byId('cost-note').textContent = excluded ? excluded + ' record(s) without usable cost' : 'Across all matching records';
  byId('quality').textContent = 'Across the dataset, ' + quality.normalized + ' row(s) had normalized names. '
    + quality.duplicates + ' repeated keys retained their first record, including ' + quality.conflicts + ' conflicting repeat(s). '
    + quality.missingLatency + ' missing or invalid latency value(s) and ' + quality.invalidCost
    + ' missing or invalid cost value(s) were omitted from their respective metrics. '
    + quality.invalidRows + ' invalid traffic or identity row(s) were removed.';

  const ranked = [...groups].map(([name, records]) => [name, summarize(records)])
    .sort((a, b) => (b[1].rate ?? -1) - (a[1].rate ?? -1) || a[0].localeCompare(b[0]));
  byId('services').replaceChildren(...ranked.map(([name, item]) => {
    const row = document.createElement('tr');
    const values = [name, number.format(item.requests), number.format(item.errors), formatRate(item.rate),
      item.peak === null ? '—' : number.format(item.peak) + ' ms', spendText(item), item.days + ' / ' + days.length];
    for (const value of values) row.insertCell().textContent = value;
    return row;
  }));
  renderChart(rows, days);
  renderInsight(groups, days);
}

let activeRequest;
async function load() {
  activeRequest?.abort();
  activeRequest = new AbortController();
  const { signal } = activeRequest;
  const params = new URLSearchParams([...new FormData(form)].filter(([, value]) => value));
  byId('results').hidden = true;
  byId('status').textContent = 'Loading usage…';
  try {
    const response = await fetch('/api/usage?' + params, { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (!signal.aborted) render(data, params);
  } catch (error) {
    if (!signal.aborted) byId('status').textContent = 'Could not load usage. ' + error.message;
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  load();
});
service.addEventListener('change', () => form.requestSubmit());
form.addEventListener('reset', () => queueMicrotask(load));
load();
