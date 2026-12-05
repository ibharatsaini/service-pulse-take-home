// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Dashboard } from '../src/client/Dashboard.js';
import { summarizeUsage } from '../src/shared/summary.js';
import { cleanUsage } from '../src/shared/usage.js';

it('shares filters and policy choices in the URL and reflects them in the dashboard', async () => {
  const search = { date: '2026-10-01', service: 'search', region: 'east', requests: 100, errors: 1, p95_ms: 60, cost_usd: 3 };
  const input = [search, search, { ...search, service: 'auth', region: 'west', requests: 300 }];
  vi.stubGlobal('fetch', async (request: string) => {
    const url = new URL(request, location.href);
    const filters = Object.fromEntries(url.searchParams);
    return { ok: true, json: async () => summarizeUsage(cleanUsage(input, filters), filters) };
  });
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  let root = createRoot(container);
  const select = async (field: HTMLSelectElement, value: string) => {
    await act(async () => {
      field.value = value;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };
  const tableService = () => container.querySelector('.breakdown tbody th button')?.textContent;
  const qualityCount = () => container.querySelector('.quality summary')?.textContent;
  try {
    history.replaceState(null, '', '/');
    await act(async () => root.render(<Dashboard />));
    expect(container.querySelectorAll('.breakdown tbody tr')).toHaveLength(2);
    await select(container.querySelector<HTMLSelectElement>('#service-filter')!, 'search');
    expect(tableService()).toBe('search');
    expect(container.querySelectorAll('.breakdown tbody tr')).toHaveLength(1);
    expect(new URLSearchParams(location.search).get('service')).toBe('search');

    const quality = container.querySelector<HTMLDetailsElement>('.quality')!;
    quality.open = true;
    await select(quality.querySelector<HTMLSelectElement>('select')!, 'keep');
    expect(qualityCount()).toBe('Data quality · 3 of 3 rows used');
    expect(new URLSearchParams(location.search).get('duplicates')).toBe('keep');
    expect(container.querySelector('.policy-banner')?.textContent).toContain('Non-default data policies active');

    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<Dashboard />));
    expect(tableService()).toBe('search');
    expect(qualityCount()).toBe('Data quality · 3 of 3 rows used');
    expect(container.querySelector<HTMLSelectElement>('.quality select')?.value).toBe('keep');
  } finally {
    await act(async () => root.unmount());
    container.remove();
    history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  }
});
