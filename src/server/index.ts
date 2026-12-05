import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildApp } from './app.js';

const raw: unknown = JSON.parse(readFileSync(resolve('data/service-usage.json'), 'utf8'));
if (!Array.isArray(raw)) throw new Error('The usage dataset must contain an array of rows.');
const clientDir = resolve('dist/client');
const app = buildApp(raw, existsSync(clientDir) ? clientDir : undefined);
try {
  const url = await app.listen({ port: Number(process.env.PORT ?? 3000), host: '127.0.0.1' });
  console.log('Service Health is running at ' + url);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
