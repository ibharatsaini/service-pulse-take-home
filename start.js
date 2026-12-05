const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { dependencies } = require('./package.json');

function installed(name, version) {
  try {
    return require(name + '/package.json').version === version;
  } catch (error) {
    if (error.code === 'MODULE_NOT_FOUND') return false;
    throw error;
  }
}

if (!Object.entries(dependencies).every(([name, version]) => installed(name, version))) {
  const install = spawnSync(process.execPath, [process.env.npm_execpath, 'ci', '--no-audit', '--no-fund'], { stdio: 'inherit' });
  if (install.error) throw install.error;
  if (install.status !== 0) process.exit(install.status ?? 1);
}

require('esbuild').buildSync({
  entryPoints: [path.join(__dirname, 'frontend/dashboard.jsx')],
  outfile: path.join(__dirname, 'public/react.bundle.js'),
  bundle: true,
  minify: true,
  legalComments: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
});
require('./server').start();
