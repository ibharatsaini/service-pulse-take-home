import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
const manifest = lock.packages[''];
const packages = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
function installed(name) {
  try {
    const path = new URL('../node_modules/' + name + '/package.json', import.meta.url);
    return JSON.parse(readFileSync(path, 'utf8')).version === lock.packages['node_modules/' + name].version;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

function npm(...args) {
  const result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!packages.every(installed)) npm('ci', '--include=dev', '--no-audit', '--no-fund');
npm('run', 'build');
const server = spawn(process.execPath, [require.resolve('../dist/server/index.js')], { stdio: 'inherit' });
server.once('error', error => { console.error(error); process.exitCode = 1; });
server.once('exit', code => { process.exitCode = code ?? 1; });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.kill(signal));
