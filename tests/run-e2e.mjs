import { spawn } from 'node:child_process';

const port = process.env.PORT || '3000';
const serverProc = spawn('npx.cmd', ['tsx', 'server/index.ts'], {
  env: { ...process.env, PORT: port, NODE_ENV: 'production' },
  stdio: ['ignore', 'pipe', 'pipe'],
  shell: true,
});

serverProc.stdout.on('data', (d) => process.stdout.write(`[SERVER] ${d}`));
serverProc.stderr.on('data', (d) => process.stderr.write(`[SERVER-ERR] ${d}`));

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error('Server failed to start within timeout');
}

try {
  await waitForHealth();
  const e2eProc = spawn('node', ['tests/e2e.mjs'], {
    env: { ...process.env, E2E_BASE_URL: `http://localhost:${port}` },
    stdio: 'inherit',
  });
  const code = await new Promise((resolve) => e2eProc.on('exit', resolve));
  if (code !== 0) {
    process.exitCode = code ?? 1;
  }
} finally {
  spawn('taskkill', ['/pid', String(serverProc.pid), '/f', '/t'], { shell: true });
}
