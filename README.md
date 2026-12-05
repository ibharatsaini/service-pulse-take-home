# Service Pulse

A morning dashboard for reliability, latency, and spend across eight services. Open **Needs attention** first, then select a finding to investigate its service.

## Open online

Open the [live dashboard](https://ibharatsaini.github.io/service-pulse-take-home/) from your browser. The hosted build calculates results locally from the bundled dataset. To run the Fastify API, use the local command below.

GitHub Actions tests and publishes the site on each push to `main`. After committing changes, deploy them with `git push origin HEAD:main`.

## Run locally

Use Node.js 20 or newer with npm. Run `npm start` and open [Service Pulse](http://127.0.0.1:3000/). The command installs locked dependencies when needed, type-checks and builds the client and server, and serves both on one port. The first run needs npm registry access or a populated package cache.

- `npm run dev` starts the Vite client on [port 5173](http://127.0.0.1:5173/) and watches the Fastify API on port 3000. Run `npm ci` first if dependencies are missing.
- `npm test` runs the Vitest suite.
- `PORT` overrides the API port. Vite proxies API requests to that same port in development.

## Use the dashboard

Filter by service, inclusive dates, or a case-insensitive service or region search. Click a service row or use its service button to filter. Sort by any labeled table column and switch the daily chart and per-service sparklines among error rate, weighted p95, spend, and requests. Expand **Daily values** for the chart's text alternative. The interface follows your system light or dark mode.

Expand **Data quality** for examples and policy dropdowns. Filters, chart metric, sort, and policy choices are stored in the URL. A banner identifies views with any non-default policy and offers a reset.

## What the supplied data contains

The supplied file has 241 rows. The default uses 239 rows and reports 239 of 240 expected service-days. The approved cost policy keeps the negative-cost row's traffic and latency, which is why the count is 239.

| Issue | Example | Default and available override |
| --- | --- | --- |
| Exact duplicate | `payments-api` on October 12 | Keep one copy. Opt in to counting both. |
| Negative cost | `search`, −$130.28 on October 9 | Exclude the cost and keep its traffic and latency. Opt in to using the absolute cost. |
| Missing p95 | `media-resize` on October 5 and `auth-api` on October 15 | Keep each row and exclude its unavailable latency from latency calculations. Opt in to dropping both rows. |
| Conflicting service name | `Payments-API` and `payments-api` on October 19 | Keep the canonical `payments-api` row. Opt in to reassigning the spelling variant only when exactly one eligible conflicting row and one service without a source row share the date. Here, the destination is `web-gateway`. |
| Out-of-order date | `ledger` on October 25 follows October 26 rows | Report the source ordering issue and sort chronologically. |
| Missing service-day | `web-gateway` on October 19 | Leave the day unavailable and omit its weekday pair from comparisons. |

Issue counts are dataset-wide. Coverage in the service table reflects the current filters and policy choices. Invalid policy values fall back to the default.

## Design decisions

- **Error rate** uses total errors divided by total requests. **Weighted p95** is an approximation that weights each available daily p95 by its request count. A combined percentile requires a latency distribution or request-level timings.
- **Recorded spend** sums usable costs. Spend per 1,000 requests uses the traffic associated with those costs.
- **Findings** require a 14-calendar-day selection. For each service and metric, the final seven dates are paired with the same weekdays one week earlier. Each side of a pair is dropped if either value is unavailable. This controls for the lower weekend traffic and gives the two compared windows equal coverage. Thresholds are 1.5× for error rate, 30% for latency, and 20% for spend.
- The hand-written SVG charts handle 30 dates, gaps, and sparklines without a charting dependency. Sparklines have their own per-service scales.

## API and files

- `GET /api/usage` returns cleaned, filtered rows and dataset-wide quality metadata.
- `GET /api/summary` returns headline metrics, daily and per-service series, findings with matched date pairs, and quality metadata.
- Both accept `service`, `from`, `to`, and `search`. Dates are inclusive and use `YYYY-MM-DD`. Policy overrides use `duplicates=keep`, `negative=absolute`, `latency=drop`, and `clash=assign`.
- `data/` holds the source file, `src/shared/` holds pure cleanup and aggregation, `src/server/` contains Fastify, `src/client/` contains React, and `tests/` contains Vitest.

## Verification

Thirteen Vitest tests cover the hosted build, the cleaning rules, all four overrides, invalid inputs, weekday coverage, the real dataset, both API endpoints, and a React component check for filters, policies, and URL restoration. While checking combined policies, I found that dropping a row with missing latency could make a service appear eligible for reassignment. I fixed eligibility to use source-row presence and added a regression assertion. I also ran `npm start` from a clean copy and confirmed it installed dependencies and served the page, bundle, and API on one port.

I started the production app and exercised finding clicks, service and region filtering, inclusive dates, reversed dates, the empty state, all four cleanup dropdowns, the chart switch, sorting, and URL restoration in the browser. The default displayed **0.38%** errors, approximately **151 ms** weighted p95, and **$16,713** recorded spend. It flagged `search` for errors (**0.84% → 2.70%**) and latency (**336 ms → 1,105 ms**), with no `web-gateway` spend flag. Keeping the duplicate used 240 rows, dropping the missing latency rows used 237, and reassigning the clash restored the missing service-day. Taking the absolute cost raised displayed spend to $16,844 while keeping the same row count. I also checked the chart's keyboard-accessible daily values, the layout at 360 px, and the Vite development proxy.

## With more time

I would add source record IDs and revision timestamps so a conflicting row can be resolved against its provenance.
