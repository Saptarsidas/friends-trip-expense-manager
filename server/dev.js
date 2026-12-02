import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const api = spawn(process.execPath, ['server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: '3001', API_ONLY: '1' },
});

const vite = spawn(npmCmd, ['exec', 'vite'], {
  stdio: 'inherit',
  shell: isWin,
  env: process.env,
});

function shutdown() {
  api.kill();
  vite.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
api.on('exit', (code) => {
  if (code && code !== 0) process.exit(code);
});
vite.on('exit', (code) => {
  api.kill();
  process.exit(code ?? 0);
});
