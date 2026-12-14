#!/usr/bin/env node
// Runs the Prisma CLI from this package's directory (where package.json#prisma
// points at the schema), resolving the CLI from this package's own dependencies.
// Used inside the production images, where pnpm's deployed layout puts the
// prisma binary outside the app's node_modules/.bin:
//   node node_modules/@ivms/db/scripts/prisma.cjs generate
//   node node_modules/@ivms/db/scripts/prisma.cjs migrate deploy
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const pkgDir = path.resolve(__dirname, '..');
const cli = path.join(
  path.dirname(require.resolve('prisma/package.json', { paths: [pkgDir] })),
  'build/index.js',
);

const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  cwd: pkgDir,
});
process.exit(result.status ?? 1);
