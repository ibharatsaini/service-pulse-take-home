# Service Pulse

Service Pulse is a morning usage dashboard for reviewing reliability, traffic, and spend across eight services in October 2026.

## Run locally

Requires Node.js 20 or newer. Run `npm start` and open [Service Pulse](http://127.0.0.1:3000). The start command installs the locked dependencies when needed, bundles the React frontend with esbuild, and starts the API. The first run needs access to the npm registry or a populated npm cache. Run `npm test` to check data cleanup, dashboard calculations, and HTTP endpoints.

## Use the dashboard

The overview opens on the full dataset. Filter by service or inclusive date range, or search for a service or region. Sort the service table by any column and select a service to narrow the view. The daily chart switches between error rate, weighted p95 latency, spend, and requests. Hover, tap, or use the arrow keys on the chart to inspect a day.

- Error rate divides total errors by total requests, so days with more traffic carry more weight.
- Weighted p95 is the request-weighted average of the available daily p95 measurements. Computing the true combined p95 would require a latency distribution or request-level timings.
- Recorded spend sums valid cost values. Spend per 1,000 requests uses the traffic associated with those values. Coverage counts distinct service-days against the number expected in the current selection.
- The attention panel compares the final seven calendar days of the selection with the preceding seven. With observations on all seven days of both windows, it highlights the largest error rate increase of at least 0.10 percentage points and the largest weighted p95 increase of at least 100 ms.

`GET /api/usage` returns cleaned rows, service names, date bounds, and dataset-wide quality counts. It accepts optional `service`, `from`, and `to` query parameters. Dates use `YYYY-MM-DD`.

## Data handling

The supplied file contains 241 rows. Normalizing case and whitespace exposes two repeated date/service/region keys. One repeats the same measurements and the other has conflicting measurements. The first row in file order wins in both cases because the input has no revision timestamp. The API serves 239 rows after deduplication.

Two missing latency readings and one negative cost become unavailable for their respective metrics. Their traffic still contributes to totals and error rates. The negative cost is ambiguous without billing context, so recorded spend excludes it. The dashboard reports 239 of 240 service-days because web-gateway is missing one day. Aggregates use the observations available on each day.

## One thing I’d change

I’d add a revision timestamp and source identifier to the input. That would let the API resolve conflicting records using their provenance and show operators which correction it applied.
