import type { Summary } from '../shared/summary.js';

export async function loadSummary(query: string, signal: AbortSignal): Promise<Summary> {
  if (import.meta.env.MODE === 'pages') {
    const { pagesSummary } = await import('./pages-summary.js');
    return pagesSummary(query);
  }

  const response = await fetch('/api/summary' + (query ? '?' + query : ''), { signal });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? ('HTTP ' + response.status));
  }
  return response.json();
}
