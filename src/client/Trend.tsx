import { useEffect, useRef, useState } from 'react';
import { metrics, type Metric, type Point } from '../shared/summary.js';
import { formatAxis, formatMetric, metricLabel } from './format.js';

function line(points: Point[], metric: Metric, x: (i: number) => number, y: (value: number) => number) {
  let contiguous = false;
  return points.map((point, i) => {
    const value = point[metric];
    if (value === null) {
      contiguous = false;
      return '';
    }
    const command = (contiguous ? 'L' : 'M') + x(i) + ' ' + y(value);
    contiguous = true;
    return command;
  }).join(' ');
}

function domain(points: Point[], metric: Metric) {
  const top = Math.max(0, ...points.map(point => point[metric] ?? 0));
  if (!top) return { rate: .001, latency: 100, cost: 100, requests: 1000 }[metric];
  const magnitude = 10 ** Math.floor(Math.log10(top));
  const unit = magnitude / 2;
  return Math.ceil(top / unit) * unit;
}

export function Sparkline({ points, metric }: { points: Point[]; metric: Metric }) {
  if (!points.some(point => point[metric] !== null)) return <span aria-label="No reported values">—</span>;
  const x = (i: number) => 3 + i / Math.max(1, points.length - 1) * 80;
  const ceiling = domain(points, metric);
  const y = (value: number) => 20 - value / ceiling * 16;
  const observed = points.filter(point => point[metric] !== null);
  const latest = observed.at(-1)!;
  return <svg className="sparkline" viewBox="0 0 86 23" role="img"
    aria-label={metricLabel[metric] + ', most recent value ' + formatMetric[metric](latest[metric]) + ' on ' + latest.date}>
    <path d={line(points, metric, x, y)} />
    <circle cx={x(points.indexOf(latest))} cy={y(latest[metric]!)} r="2" />
  </svg>;
}

export function Trend({ points, metric, onMetric }: { points: Point[]; metric: Metric; onMetric: (metric: Metric) => void }) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [width, setWidth] = useState(800);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(210, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const active = points.find(point => point.date === cursor);
  const height = width < 450 ? 194 : 238;
  const plot = { left: 58, right: width - 19, top: 12, bottom: height - 28 };
  const ceiling = domain(points, metric);
  const x = (i: number) => points.length === 1 ? (plot.left + plot.right) / 2 :
    plot.left + i / Math.max(1, points.length - 1) * (plot.right - plot.left);
  const y = (value: number) => plot.bottom - value / ceiling * (plot.bottom - plot.top);
  const tickCount = Math.max(1, Math.min(points.length - 1, Math.floor((plot.right - plot.left) / 62)));
  const tickIndices = [...new Set(Array.from({ length: tickCount + 1 }, (_, i) =>
    Math.round(i * (points.length - 1) / tickCount)))];
  const hasValues = points.some(point => point[metric] !== null);

  return <section className="panel trend" aria-labelledby="trend">
    <h2 className="section-title" id="trend">Daily trend</h2>
    <div className="chart-options" role="group" aria-label="Chart measure">
      {metrics.map(key => <button key={key} type="button" aria-pressed={metric === key}
        onClick={() => onMetric(key)}>{metricLabel[key]}</button>)}
    </div>
    <div ref={container}>
      {hasValues ? <svg className="trend-svg" viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={metricLabel[metric] + ' by day. Open daily values for a text alternative.'}
        onPointerMove={event => {
          const bounds = event.currentTarget.getBoundingClientRect();
          const coordinate = (event.clientX - bounds.left) * width / bounds.width;
          const index = Math.round((coordinate - plot.left) / (plot.right - plot.left) * (points.length - 1));
          setCursor(points[Math.max(0, Math.min(points.length - 1, index))].date);
        }}
        onPointerLeave={() => setCursor(null)}>
        {[0, 1, 2, 3, 4].map(tick => {
          const value = ceiling * tick / 4;
          return <g key={tick}><line className="gridline" x1={plot.left} x2={plot.right} y1={y(value)} y2={y(value)} />
            <text textAnchor="end" dominantBaseline="middle" x={plot.left - 7} y={y(value)}>{formatAxis[metric](value)}</text></g>;
        })}
        {tickIndices.map(index => <text textAnchor="middle" key={index} x={x(index)} y={plot.bottom + 17}>
          {points[index].date.slice(5)}</text>)}
        <path className="trend-line" d={line(points, metric, x, y)} />
        {points.map((point, i) => point[metric] !== null &&
          <circle className="trend-point" key={point.date} cx={x(i)} cy={y(point[metric]!)} r={active === point ? 5 : 3} />)}
      </svg> : <p className="chart-empty">No {metricLabel[metric].toLowerCase()} data in this view.</p>}
    </div>
    {hasValues && <p className="chart-detail">{active
      ? active.date + ' · ' + (active[metric] === null ? 'No observation' : formatMetric[metric](active[metric]))
      : 'Hover over the chart to inspect a day. Gaps indicate unavailable values.'}</p>}
    <details className="daily-values"><summary>Daily values</summary>
      <table aria-label={metricLabel[metric] + ' by date'}>
        <thead><tr><th scope="col">Date</th><th scope="col">{metricLabel[metric]}</th></tr></thead>
        <tbody>{points.map(point => <tr key={point.date}><td>{point.date}</td>
          <td>{point[metric] === null ? 'Unavailable' : formatMetric[metric](point[metric])}</td></tr>)}</tbody>
      </table>
    </details>
  </section>;
}
