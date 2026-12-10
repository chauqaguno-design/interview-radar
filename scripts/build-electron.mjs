import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const sharedOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: false,
  external: ['electron'],
  loader: {
    '.md': 'text',
  },
  alias: {
    '@shared': path.resolve(rootDir, 'src/shared'),
  },
};

await Promise.all([
  esbuild.build({
    ...sharedOptions,
    entryPoints: [path.resolve(rootDir, 'src/main/index.ts')],
    outfile: path.resolve(rootDir, 'dist-electron/main.cjs'),
  }),
  esbuild.build({
    ...sharedOptions,
    entryPoints: [path.resolve(rootDir, 'src/preload/index.ts')],
    outfile: path.resolve(rootDir, 'dist-electron/preload.cjs'),
  }),
]);

console.log('[build-electron] Built dist-electron/main.cjs and dist-electron/preload.cjs');
