import { spawn } from 'node:child_process';
import { execSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function waitForVite(url, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error('Timed out waiting for Vite dev server'));
        } else {
          setTimeout(check, 400);
        }
      });
    };
    check();
  });
}

execSync('node scripts/generate-icon.mjs', { cwd: rootDir, stdio: 'inherit' });
execSync('node scripts/build-electron.mjs', { cwd: rootDir, stdio: 'inherit' });
await waitForVite('http://localhost:5178');

const electronBin = path.resolve(
  rootDir,
  'node_modules/.bin',
  process.platform === 'win32' ? 'electron.cmd' : 'electron'
);

const child = spawn(electronBin, ['.'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    VITE_DEV_SERVER_URL: 'http://localhost:5178',
  },
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
