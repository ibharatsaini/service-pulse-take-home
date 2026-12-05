import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { aggregate, calendarDays, groupBy, worsening } from './metrics.js';

const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const unitMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const rate = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const display = formatter => value => value == null ? '—' : formatter.format(value);
const integer = display(number);
const dollars = display(money);
const dollarsPerThousand = display(unitMoney);
const percent = display(rate);
const millis = value => value == null ? '—' : integer(Math.round(value)) + ' ms';
const blankFilters = { service: '', from: '', to: '', search: '' };
const chartOptions = {
  rate: { label: 'Error rate', format: percent, step: 0.001 },
  latency: { label: 'p95 latency', format: millis, step: 100 },
  cost: { label: 'Spend / day', format: dollars, step: 100 },
  requests: { label: 'Requests / day', format: display(compact), step: 100_000 },
};

function Metric({ label, value, detail }) {
  return <article className="metric panel"><h2>{label}</h2><strong>{value}</strong><p>{detail}</p></article>;
}

function Alerts({ alerts, selectService }) {
  if (!alerts.length) return null;
  return <section className="panel attention" aria-labelledby="attention">
    <h2 className="section-title" id="attention">Needs attention</h2>
    {alerts.map(({ metric, service, before, after }) => {
      const isRate = metric === 'rate';
      const format = isRate ? percent : millis;
      return <div className="alert" key={metric}>
        <span className="alert-label">Rising</span>
        <span><button className="text-button" onClick={() => selectService(service)}>{service}</button>{' '}
          {isRate ? 'error rate' : 'weighted p95 latency'} rose from {format(before)} to {format(after)} week over week.</span>
      </div>;
    })}
  </section>;
}

function Filters({ filters, services, bounds, update, reset }) {
  return <form className="panel filters" aria-label="Filter usage" onSubmit={event => event.preventDefault()}>
    <label>Service<select value={filters.service} onChange={event => update('service', event.target.value)}>
      <option value="">All services</option>
      {services.map(service => <option key={service}>{service}</option>)}
    </select></label>
    {['from', 'to'].map(field => <label key={field}>{field === 'from' ? 'From' : 'To'}
      <input type="date" min={bounds.from} max={bounds.to} value={filters[field]}
        onInput={event => update(field, event.currentTarget.value)} readOnly={false} />
    </label>)}
    <label className="search">Search<input type="search" placeholder="Service or region" value={filters.search}
      onChange={event => update('search', event.target.value)} /></label>
    <button type="button" onClick={reset}>Reset</button>
  </form>;
}

function TrendChart({ days }) {
  const [metric, setMetric] = useState('rate');
  const [selected, setSelected] = useState(null);
  const canvas = useRef(null);
  const chart = chartOptions[metric];
  const active = selected === null ? null : days[selected];

  useEffect(() => {
    const element = canvas.current;
    const draw = () => {
      const { width, height } = element.getBoundingClientRect();
      const pixelRatio = window.devicePixelRatio || 1;
      element.width = Math.round(width * pixelRatio);
      element.height = Math.round(height * pixelRatio);
      const ctx = element.getContext('2d');
      ctx.scale(pixelRatio, pixelRatio);
      const left = 56;
      const right = width - 15;
      const top = 12;
      const bottom = height - 28;
      const max = Math.max(chart.step, ...days.map(day => day[metric] ?? 0));
      const ceiling = Math.ceil(max / chart.step) * chart.step;
      const x = index => days.length > 1 ? left + index / (days.length - 1) * (right - left) : (left + right) / 2;
      const y = value => bottom - value / ceiling * (bottom - top);

      ctx.font = '11px system-ui';
      ctx.fillStyle = '#526174';
      ctx.strokeStyle = '#e5e9ef';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (let tick = 0; tick <= 4; tick++) {
        const value = ceiling * tick / 4;
        const line = y(value);
        ctx.beginPath();
        ctx.moveTo(left, line);
        ctx.lineTo(right, line);
        ctx.stroke();
        ctx.fillText(chart.format(value), left - 8, line);
      }

      ctx.textAlign = 'center';
      const tickCount = Math.max(1, Math.min(days.length - 1, Math.floor((right - left) / 62)));
      const ticks = new Set(Array.from({ length: tickCount + 1 }, (_, i) => Math.round(i * (days.length - 1) / tickCount)));
      for (const index of ticks) ctx.fillText(days[index].date.slice(5), x(index), bottom + 14);

      ctx.beginPath();
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#2457ba';
      let contiguous = false;
      days.forEach((day, index) => {
        if (day[metric] == null) {
          contiguous = false;
          return;
        }
        if (contiguous) ctx.lineTo(x(index), y(day[metric]));
        else ctx.moveTo(x(index), y(day[metric]));
        contiguous = true;
      });
      ctx.stroke();
      ctx.fillStyle = '#2457ba';
      days.forEach((day, index) => {
        if (day[metric] == null) return;
        ctx.beginPath();
        ctx.arc(x(index), y(day[metric]), active === day ? 5 : 3, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    draw();
    return () => observer.disconnect();
  }, [chart, days, metric, active]);

  function trackPointer(event) {
    const { width, left } = event.currentTarget.getBoundingClientRect();
    const relative = (event.clientX - left - 56) / (width - 71);
    setSelected(Math.min(days.length - 1, Math.max(0, Math.round(relative * (days.length - 1)))));
  }

  function trackKeyboard(event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = selected === null ? 0 : selected + (event.key === 'ArrowRight' ? 1 : -1);
    setSelected(Math.min(days.length - 1, Math.max(0, next)));
  }

  return <section className="panel trend" aria-labelledby="trend">
    <h2 className="section-title" id="trend">Daily trend</h2>
    <div className="chart-options" role="group" aria-label="Chart measure">
      {Object.entries(chartOptions).map(([key, option]) =>
        <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>{option.label}</button>)}
    </div>
    <canvas ref={canvas} tabIndex={0} role="img" aria-label={chart.label + ' by day. Use left and right arrows to inspect dates.'}
      onPointerMove={trackPointer} onPointerDown={trackPointer} onKeyDown={trackKeyboard} />
    <p className="chart-detail" aria-live="polite">
      {active ? active.date + ' · ' + (active[metric] == null ? 'No observation' : chart.format(active[metric]))
        : metric === 'latency' ? 'Request-weighted average of reported daily p95 values.' : 'Hover over the chart or use the arrow keys to inspect a day.'}
    </p>
  </section>;
}

const columns = [
  ['service', 'Service', value => value],
  ['region', 'Region', value => value],
  ['requests', 'Requests', integer],
  ['rate', 'Error rate', percent],
  ['latency', 'Weighted p95', millis],
  ['cost', 'Spend', dollars],
  ['unitCost', '$ / 1k req', dollarsPerThousand],
  ['days', 'Days', integer],
];

function ServiceTable({ services, alerts, dayCount, selectService }) {
  const [sort, setSort] = useState({ key: 'cost', descending: true });
  const sorted = [...services].sort((a, b) => {
    const first = a[sort.key];
    const second = b[sort.key];
    if (first == null || second == null) return Number(first == null) - Number(second == null);
    const order = typeof first === 'string' ? first.localeCompare(second) : first - second;
    return (sort.descending ? -order : order) || a.service.localeCompare(b.service);
  });
  return <section className="panel breakdown" aria-labelledby="breakdown">
    <div className="section-heading"><h2 className="section-title" id="breakdown">By service</h2>
      <p>Select a service to filter.</p></div>
    <div className="table-wrap"><table>
      <thead><tr>{columns.map(([key, label]) => {
        const current = sort.key === key;
        return <th key={key} scope="col" aria-sort={current ? sort.descending ? 'descending' : 'ascending' : undefined}>
          <button onClick={() => setSort({ key, descending: current ? !sort.descending : !['service', 'region'].includes(key) })}>
            {label}{current && <span aria-hidden="true">{sort.descending ? ' ↓' : ' ↑'}</span>}
          </button>
        </th>;
      })}</tr></thead>
      <tbody>{sorted.map(item => <tr key={item.service} onClick={() => selectService(item.service)}>
        {columns.map(([key, , format]) => <td key={key}>
          {key === 'service' ? <><button className="text-button service-name" onClick={event => {
            event.stopPropagation();
            selectService(item.service);
          }}>{item.service}</button>
            {alerts.some(alert => alert.service === item.service) && <span className="flag">Worsening</span>}</>
            : key === 'days' ? item.days + ' / ' + dayCount : format(item[key])}
        </td>)}
      </tr>)}</tbody>
    </table></div>
  </section>;
}

function Quality({ quality, count }) {
  return <details className="panel quality"><summary>Data quality · {count} of {count + quality.duplicates + quality.invalidRows} rows used</summary>
    <p>{quality.normalized} row(s) had normalized names. The first record was kept for each of {quality.duplicates} repeated keys,
      including {quality.conflicts} conflicting repeat(s).</p>
    <p>{quality.missingLatency} unavailable latency value(s) and {quality.invalidCost} unavailable cost value(s) were excluded
      from those calculations. {quality.invalidRows} invalid traffic or identity row(s) were removed.</p>
  </details>;
}

function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(blankFilters);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/usage', { signal: controller.signal });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        setData(await response.json());
      } catch (failure) {
        if (!controller.signal.aborted) setError('Could not load usage. ' + failure.message);
      }
    }
    load();
    return () => controller.abort();
  }, []);

  const update = (field, value) => setFilters(current => ({ ...current, [field]: value }));
  const selectService = name => update('service', name);
  let results;
  if (data) {
    const from = filters.from || data.bounds.from;
    const to = filters.to || data.bounds.to;
    const validRange = from && to && from <= to && from >= data.bounds.from && to <= data.bounds.to;
    const query = filters.search.trim().toLowerCase();
    const matches = row => (!filters.service || row.service === filters.service)
      && (row.service.includes(query) || row.region.includes(query));
    const matchingServices = new Set(data.rows.filter(matches).map(row => row.service));
    const rows = validRange ? data.rows.filter(row => matches(row) && row.date >= from && row.date <= to) : [];
    if (rows.length) {
      const daily = groupBy(rows, 'date');
      const dates = calendarDays(from, to);
      const days = dates.map(date => ({ date, ...aggregate(daily.get(date) ?? []) }));
      const groups = groupBy(rows, 'service');
      const services = [...groups].map(([service, records]) => ({
        service, region: [...new Set(records.map(row => row.region))].sort().join(', '), ...aggregate(records),
      }));
      results = { days, services, alerts: worsening(groups, dates), totals: aggregate(rows),
        observed: services.reduce((sum, item) => sum + item.days, 0), expected: days.length * matchingServices.size };
    } else {
      results = { message: validRange ? 'No usage matches these filters.' : 'Choose a valid date range within the dataset.' };
    }
  }

  return <main className="shell">
    <header className="page-heading"><h1>Service health</h1>
      {data && <p>Data · {data.bounds.from} to {data.bounds.to}</p>}</header>
    {!data && <p className="panel status" role={error ? 'alert' : 'status'}>{error || 'Loading usage…'}</p>}
    {results?.alerts && <Alerts alerts={results.alerts} selectService={selectService} />}
    {data && <Filters filters={filters} services={data.services} bounds={data.bounds} update={update}
      reset={() => setFilters(blankFilters)} />}
    {results?.message && <p className="panel status" role="status">{results.message}</p>}
    {results?.totals && <div className="results">
      <section className="metrics" aria-label="Key metrics">
        <Metric label="Error rate" value={percent(results.totals.rate)}
          detail={integer(results.totals.errors) + ' errors in ' + integer(results.totals.requests) + ' requests'} />
        <Metric label="Weighted p95 latency" value={millis(results.totals.latency)} detail="Request-weighted across reported daily p95 values" />
        <Metric label="Recorded spend" value={dollars(results.totals.cost)}
          detail={results.totals.unitCost == null ? 'No spend per request available'
            : dollarsPerThousand(results.totals.unitCost) + ' per 1,000 requests with recorded cost'} />
      </section>
      <TrendChart key={results.days.map(day => day.date).join()} days={results.days} />
      <ServiceTable services={results.services} alerts={results.alerts} dayCount={results.days.length} selectService={selectService} />
      <p className="coverage">{results.observed} of {results.expected} service-days reported in this view</p>
    </div>}
    {data && <Quality quality={data.quality} count={data.rows.length} />}
  </main>;
}

createRoot(document.getElementById('root')).render(<Dashboard />);
