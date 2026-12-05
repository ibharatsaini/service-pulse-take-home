const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { cleanUsage, isDay } = require('./usage');

const { rows, quality } = cleanUsage(require('./service-usage.json'));
const services = [...new Set(rows.map(row => row.service))].sort();
const bounds = { from: rows[0]?.date ?? null, to: rows.at(-1)?.date ?? null };
const assets = {
  '/': ['index.html', 'text/html'],
  '/styles.css': ['styles.css', 'text/css'],
  '/dashboard.js': ['dashboard.js', 'text/javascript'],
};

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

function handle(req, res) {
  const json = (status, payload) => send(res, status, 'application/json', JSON.stringify(payload));
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return json(405, { error: 'Use GET for this endpoint.' });

  if (url.pathname === '/api/usage') {
    const service = url.searchParams.get('service')?.trim().toLowerCase();
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if ((from !== null && !isDay(from)) || (to !== null && !isDay(to)) || (from && to && from > to)) {
      return json(400, { error: 'Enter a valid date range in YYYY-MM-DD format.' });
    }
    const filtered = rows.filter(row => (!service || row.service === service)
      && (!from || row.date >= from) && (!to || row.date <= to));
    return json(200, { rows: filtered, services, bounds, quality });
  }
  if (!Object.hasOwn(assets, url.pathname)) return json(404, { error: 'Page not found.' });
  const [file, type] = assets[url.pathname];
  send(res, 200, type, fs.readFileSync(path.join(__dirname, 'public', file)));
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  http.createServer(handle).listen(port, '127.0.0.1', () => {
    console.log('Service Pulse is running at http://127.0.0.1:' + port);
  });
}

module.exports = { handle };
