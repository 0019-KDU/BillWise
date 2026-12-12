// Bundle the seed and end-to-end scripts so Electron can run them.
// They run inside Electron because better-sqlite3 is built for Electron, not plain Node.
import { build } from 'esbuild'

await build({
  entryPoints: {
    seed: 'scripts/seed.ts',
    e2e: 'scripts/e2e.ts',
    'make-icon': 'scripts/make-icon.ts',
    'unit.test': 'scripts/unit.test.ts'
  },
  outdir: 'out/scripts',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  packages: 'external',
  sourcemap: 'inline',
  logLevel: 'warning'
})
