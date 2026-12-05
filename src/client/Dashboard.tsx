import { useEffect, useState } from 'react';
import { defaults, isDay, parsePolicies, type Policies } from '../shared/usage.js';
import { metrics, type Finding, type Metric, type Summary } from '../shared/summary.js';
import { dollars, exactDollars, formatMetric, integer, metricLabel, millis, percent } from './format.js';
import { hasOverrides, Quality } from './Quality.js';
import { Sparkline, Trend } from './Trend.js';

const columns = [
  { key: 'service', label: 'Service' }, { key: 'region', label: 'Region' },
  { key: 'requests', label: 'Requests' }, { key: 'rate', label: 'Error rate' },
  { key: 'latency', label: 'Weighted p95' }, { key: 'cost', label: 'Spend' },
  { key: 'unitCost', label: '$ / 1k req' }, { key: 'days', label: 'Days' },
] as const;

type SortKey = typeof columns[number]['key'];
type View = {
  service: string; from: string; to: string; search: string;
  metric: Metric; sort: SortKey; dir: 'asc' | 'desc'; policies: Policies;
};
const defaultView: View = { service: '', from: '', to: '', search: '', metric: 'rate', sort: 'cost', dir: 'desc', policies: defaults };

function readView(): View {
  const query = new URLSearchParams(location.search);
  const from = query.get('from');
  const to = query.get('to');
  const metric = metrics.find(item => item === query.get('metric'));
  const sort = columns.find(column => column.key === query.get('sort'))?.key;
  return {
    service: query.get('service')?.trim().toLowerCase() ?? '',
    from: isDay(from) ? from : '',
    to: isDay(to) ? to : '',
    search: query.get('search') ?? '',
    metric: metric ?? defaultView.metric,
    sort: sort ?? defaultView.sort,
    dir: query.get('dir') === 'asc' ? 'asc' : 'desc',
    policies: parsePolicies(Object.fromEntries(query)),
  };
}

function queryFor(view: View, displayState = false) {
  const query = new URLSearchParams();
  for (const field of ['service', 'from', 'to', 'search'] as const) {
    if (view[field]) query.set(field, view[field]);
  }
  for (const key of Object.keys(defaults) as (keyof Policies)[]) {
    if (view.policies[key] !== defaults[key]) query.set(key, view.policies[key]);
  }
  if (displayState) {
    if (view.metric !== defaultView.metric) query.set('metric', view.metric);
    if (view.sort !== defaultView.sort) query.set('sort', view.sort);
    if (view.dir !== defaultView.dir) query.set('dir', view.dir);
  }
  return query.toString();
}

function Filters({ view, data, update, reset }: {
  view: View; data?: Summary; update: (change: Partial<View>, replace?: boolean) => void; reset: () => void;
}) {
  const services = data?.services ?? [];
  return <form className="panel filters" aria-label="Filter usage" onSubmit={event => event.preventDefault()}>
    <label>Service<select id="service-filter" value={view.service}
      onChange={event => update({ service: event.currentTarget.value })}>
      <option value="">All services</option>
      {view.service && !services.includes(view.service) && <option>{view.service}</option>}
      {services.map(name => <option key={name}>{name}</option>)}
    </select></label>
    {(['from', 'to'] as const).map(field => <label key={field}>{field === 'from' ? 'From' : 'To'}
      <input type="date" min={data?.bounds.from ?? undefined} max={data?.bounds.to ?? undefined}
        value={view[field]} onInput={event => update({ [field]: event.currentTarget.value })} />
    </label>)}
    <label className="search">Search<input type="search" placeholder="Service or region"
      value={view.search} onChange={event => update({ search: event.currentTarget.value }, true)} /></label>
    <button type="button" onClick={reset}>Reset filters</button>
  </form>;
}

function Attention({ findings, days, selectService }: { findings: Finding[]; days: number; selectService: (name: string) => void }) {
  return <section className="panel attention" aria-labelledby="attention">
    <h2 className="section-title" id="attention">Needs attention</h2>
    {!findings.length && <p>{days < 14
      ? 'Select at least 14 calendar days to compare matching weekdays.'
      : 'No increases met the alert thresholds in the available weekday pairs.'}</p>}
    {findings.map(finding => {
      const { service, metric, before, after, ratio, pairs } = finding;
      const format = formatMetric[metric];
      const change = ratio === null ? 'up from zero' : (ratio >= 2 ? ratio.toFixed(1) + '×' : '+' + Math.round((ratio - 1) * 100) + '%');
      return <button type="button" className="alert" key={service + metric} onClick={() => selectService(service)}>
        <span className="alert-label">Rising</span>
        <span><strong>{service}</strong> {metricLabel[metric].toLowerCase()} rose from {format(before)} to {format(after)}
          {' '}({change}) across {pairs.length} of 7 matched weekday pairs.</span>
      </button>;
    })}
  </section>;
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <article className="metric panel"><h2>{label}</h2><strong>{value}</strong><p>{detail}</p></article>;
}

function ServiceTable({ data, view, update, selectService }: {
  data: Summary; view: View; update: (change: Partial<View>) => void; selectService: (name: string) => void;
}) {
  const sorted = [...data.byService].sort((a, b) => {
    const first = a[view.sort];
    const second = b[view.sort];
    if (first === null || second === null) return Number(first === null) - Number(second === null);
    const order = typeof first === 'string' ? first.localeCompare(String(second)) : first - Number(second);
    return (view.dir === 'asc' ? order : -order) || a.service.localeCompare(b.service);
  });
  return <section className="panel breakdown" aria-labelledby="breakdown">
    <div className="section-heading"><h2 className="section-title" id="breakdown">By service</h2>
      <p>Select a service to filter. Sparklines use per-service scales.</p></div>
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Service metrics table">
      <table><thead><tr>{columns.map(({ key, label }) =>
        <th key={key} scope="col" aria-sort={view.sort === key ? view.dir === 'asc' ? 'ascending' : 'descending' : undefined}>
          <button type="button" onClick={() => update({
            sort: key,
            dir: view.sort === key ? view.dir === 'asc' ? 'desc' : 'asc' : ['service', 'region'].includes(key) ? 'asc' : 'desc',
          })}>{label}{view.sort === key && <span aria-hidden="true">{view.dir === 'asc' ? ' ↑' : ' ↓'}</span>}</button>
        </th>)}
        <th scope="col">Trend</th>
      </tr></thead>
      <tbody>{sorted.map(item => <tr key={item.service} onClick={() => selectService(item.service)}>
        <th scope="row"><button className="text-button service-name" type="button" onClick={event => {
          event.stopPropagation();
          selectService(item.service);
        }}>{item.service}</button>
          {data.findings.some(finding => finding.service === item.service) && <span className="flag">Worsening</span>}
        </th>
        <td>{item.region}</td><td>{integer(item.requests)}</td><td>{percent(item.rate)}</td><td>{millis(item.latency)}</td>
        <td>{dollars(item.cost)}</td><td>{exactDollars(item.unitCost)}</td><td>{item.days} / {data.daily.length}</td>
        <td><Sparkline points={item.daily} metric={view.metric} /></td>
      </tr>)}</tbody></table>
    </div>
    <p className="coverage">{data.coverage.observed} of {data.coverage.expected} service-days reported in this view</p>
  </section>;
}

type Result = { query: string; data?: Summary; error?: string };

export function Dashboard() {
  const [view, setView] = useState(readView);
  const [result, setResult] = useState<Result>();
  const [lastData, setLastData] = useState<Summary>();
  const [retry, setRetry] = useState(0);
  const query = queryFor(view);

  useEffect(() => {
    const onNavigation = () => setView(readView());
    addEventListener('popstate', onNavigation);
    return () => removeEventListener('popstate', onNavigation);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/summary' + (query ? '?' + query : ''), { signal: controller.signal });
        if (!response.ok) {
          const body = await response.json().catch(() => null);
          throw new Error(body?.error ?? ('HTTP ' + response.status));
        }
        const data: Summary = await response.json();
        if (controller.signal.aborted) return;
        setLastData(data);
        setResult({ query, data });
      } catch (failure) {
        if (!controller.signal.aborted) setResult({ query, error: failure instanceof Error ? failure.message : 'Unexpected error.' });
      }
    }
    load();
    return () => controller.abort();
  }, [query, retry]);

  function update(change: Partial<View>, replace = false) {
    const next = { ...view, ...change };
    const params = queryFor(next, true);
    const url = location.pathname + (params ? '?' + params : '') + location.hash;
    if (url !== location.pathname + location.search + location.hash) {
      if (replace) history.replaceState(null, '', url);
      else history.pushState(null, '', url);
    }
    setView(next);
  }
  function selectService(service: string) {
    document.getElementById('service-filter')?.focus();
    update({ service });
  }
  const active = result?.query === query ? result : undefined;
  const data = active?.data;

  return <main className="shell">
    <header className="page-heading"><h1>Service health</h1>
      {lastData?.bounds.from && <p>Dataset · {lastData.bounds.from} to {lastData.bounds.to}</p>}</header>
    {hasOverrides(view.policies) && <aside className="policy-banner" aria-label="Non-default data policies">
      <div><strong>Non-default data policies active</strong><p>All metrics and findings reflect the selected cleanup policies.</p></div>
      <button type="button" onClick={() => update({ policies: defaults })}>Restore defaults</button>
    </aside>}
    {data && <Attention findings={data.findings} days={data.daily.length} selectService={selectService} />}
    <Filters view={view} data={lastData} update={update}
      reset={() => update({ service: '', search: '', from: '', to: '' })} />
    {!active && <p className="panel status" role="status">Loading usage…</p>}
    {active?.error && <div className="panel status" role="alert"><p>Could not load usage. {active.error}</p>
      <button type="button" onClick={() => { setResult(undefined); setRetry(current => current + 1); }}>Retry</button></div>}
    {data && !data.byService.length && <p className="panel status" role="status">No usage matches these filters.</p>}
    {data && !!data.byService.length && <div className="results">
      <section className="metrics" aria-label="Key metrics">
        <MetricCard label="Error rate" value={percent(data.totals.rate)}
          detail={integer(data.totals.errors) + ' errors in ' + integer(data.totals.requests) + ' requests'} />
        <MetricCard label="Weighted p95 latency" value={millis(data.totals.latency)}
          detail="Approximation weighted by requests across reported daily p95 values." />
        <MetricCard label="Recorded spend" value={dollars(data.totals.cost)}
          detail={data.totals.unitCost === null ? 'Spend per 1,000 requests unavailable'
            : exactDollars(data.totals.unitCost) + ' per 1,000 requests with recorded cost'} />
      </section>
      <Trend points={data.daily} metric={view.metric} onMetric={metric => update({ metric })} />
      <ServiceTable data={data} view={view} update={update} selectService={selectService} />
    </div>}
    <Quality quality={data?.quality} policies={view.policies} setPolicy={(key, value) =>
      update({ policies: parsePolicies({ ...view.policies, [key]: value }) })} />
  </main>;
}
