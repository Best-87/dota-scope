import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { build } from '../node_modules/esbuild/lib/main.js';

const rootDir = resolve(process.cwd());
const testsDir = join(rootDir, 'tests');
const outDir = join(rootDir, '.cache', 'tests');

const testFiles = readdirSync(testsDir)
  .filter((f) => f.endsWith('.test.ts'))
  .map((f) => join(testsDir, f));

if (testFiles.length === 0) {
  console.error('No se encontraron archivos *.test.ts en tests/');
  process.exit(1);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

try {
  await build({
    entryPoints: testFiles,
    bundle: true,
    platform: 'node',
    format: 'esm',
    outdir: outDir,
    outExtension: { '.js': '.mjs' },
  });

  const compiledFiles = readdirSync(outDir)
    .filter((f) => f.endsWith('.mjs'))
    .map((f) => join(outDir, f));

  const result = spawnSync(process.execPath, ['--test', ...compiledFiles], {
    stdio: 'inherit',
  });

  process.exitCode = result.status ?? 1;
} finally {
  if (existsSync(outDir)) {
    rmSync(outDir, { recursive: true, force: true });
  }
}
