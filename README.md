# Service Pulse

Service Pulse is a morning usage dashboard for reviewing reliability, traffic, and spend across eight services in October 2026.

## Run locally

Requires Node.js 20 or newer. Run `npm start` and open [Service Pulse](http://127.0.0.1:3000). The project has no package dependencies. Run `npm test` to check data cleanup and the HTTP endpoints.

## Use the dashboard

The overview opens on the full dataset. Select a service to narrow the view, or apply an inclusive date range. Use the ranked table to find services with high error rates and check traffic, latency, cost, and reporting coverage before investigating. Each bar in the chart shows the daily error rate on hover, focus, or tap.

- Error rate divides total errors by total requests, so days with more traffic carry more weight.
- Total requests reports the observed volume. Coverage counts distinct service-days against the number expected in the current selection.
- Recorded spend sums valid cost values. Peak daily p95 shows the largest reported p95 for a service in the range.
- The investigation prompt compares the final seven calendar days of the selection with the preceding seven. It requires observations on all seven days in each window and highlights the largest service increase of at least 0.10 percentage points.

`GET /api/usage` returns cleaned rows, service names, date bounds, and dataset-wide quality counts. It accepts optional `service`, `from`, and `to` query parameters. Dates use `YYYY-MM-DD`.

## Data handling

The supplied file contains 241 rows. Normalizing case and whitespace exposes two repeated date/service/region keys. One repeats the same measurements and the other has conflicting measurements. The first row in file order wins in both cases because the input has no revision timestamp. The API serves 239 rows after deduplication.

Two missing latency readings and one negative cost become unavailable for their respective metrics. Their traffic still contributes to totals and error rates. The negative cost is ambiguous without billing context, so recorded spend excludes it. The dashboard reports 239 of 240 service-days because web-gateway is missing one day. Aggregates use the observations available on each day.

## One thing I’d change

I’d add a revision timestamp and source identifier to the input. That would let the API resolve conflicting records using their provenance and show operators which correction it applied.
