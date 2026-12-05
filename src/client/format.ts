import type { Metric } from '../shared/summary.js';

const number = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const preciseUsd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percentage = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const value = (formatter: Intl.NumberFormat) => (input: number | null) => input === null ? '—' : formatter.format(input);
export const integer = value(number);
export const dollars = value(usd);
export const exactDollars = value(preciseUsd);
export const percent = value(percentage);
export const millis = (input: number | null) => input === null ? '—' : number.format(Math.round(input)) + ' ms';
export const metricLabel: Record<Metric, string> = { rate: 'Error rate', latency: 'Weighted p95', cost: 'Spend', requests: 'Requests' };
export const formatMetric = { rate: percent, latency: millis, cost: exactDollars, requests: integer };
export const formatAxis = { rate: percent, latency: millis, cost: dollars, requests: value(compact) };
