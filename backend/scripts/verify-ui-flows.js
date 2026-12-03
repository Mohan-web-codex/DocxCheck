/**
 * DocxCheck - Automated UI/UX Route & API Proxy Smoke Verifier
 * Boots authoritative Express backend + compiled Next.js production server,
 * verifies every Sprint 1-7 route & legacy redirect, exercises end-to-end API
 * proxy calls (/auth/guest -> /quotas -> /settings -> /documents),
 * and terminates all spawned child processes cleanly on exit.
 */

const { spawn, execSync } = require('child_process');
const path = require('path');
const net = require('net');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const BACKEND_DIR = path.resolve(__dirname, '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function killChildTree(child) {
  if (!child || !child.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // Process may have already exited
  }
}

async function isPortFreeOnAllInterfaces(port) {
  const canBind = await new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });
  if (!canBind) return false;

  // Also ensure nothing is listening on loopback IPv4/IPv6
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);
    await fetch(`http://127.0.0.1:${port}/healthz`, { signal: controller.signal });
    clearTimeout(timer);
    return false;
  } catch {
    return true;
  }
}

async function waitForHttp(url, timeoutMs = 30000, childProc = null, stderrChunks = []) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (childProc && childProc.exitCode !== null) {
      throw new Error(`Child process exited early (${childProc.exitCode}): ${stderrChunks.join('')}`);
    }
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {
      // keep polling
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  // Match next.config.mjs built rewrite default (http://localhost:5000) unless busy
  const port5000Free = await isPortFreeOnAllInterfaces(5000);
  const backendPort = port5000Free ? 5000 : await getFreePort();
  const frontendPort = await getFreePort();
  const backendUrl = `http://127.0.0.1:${backendPort}`;
  const frontendUrl = `http://127.0.0.1:${frontendPort}`;

  let backendProc = null;
  let frontendProc = null;
  const backendStderr = [];
  const frontendStderr = [];

  try {
    console.log(`[UI Verify] Starting Express backend on ${backendUrl}...`);
    backendProc = spawn(process.execPath, ['server.js'], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        PORT: String(backendPort),
        NODE_ENV: 'test',
        RUN_LIVE_DB_TESTS: 'false',
        EMBEDDED_WORKER: 'false',
        FRONTEND_URL: frontendUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    backendProc.stderr.on('data', (d) => backendStderr.push(d.toString()));

    await waitForHttp(`${backendUrl}/healthz`, 20000, backendProc, backendStderr);
    console.log('[UI Verify] Backend /healthz ready.');

    console.log(`[UI Verify] Starting Next.js server on ${frontendUrl}...`);
    const nextCli = path.join(FRONTEND_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
    frontendProc = spawn(process.execPath, [nextCli, 'start', '-H', '127.0.0.1', '-p', String(frontendPort)], {
      cwd: FRONTEND_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(frontendPort),
        NEXT_PUBLIC_BACKEND_URL: backendUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    frontendProc.stderr.on('data', (d) => frontendStderr.push(d.toString()));

    await waitForHttp(`${frontendUrl}/`, 25000, frontendProc, frontendStderr);
    console.log('[UI Verify] Next.js server ready.');

    // 1. Verify all primary routes return HTTP 200 without Next error boundaries
    const primaryRoutes = [
      '/',
      '/workspace',
      '/workspace/library',
      '/workspace/activity',
      '/workspace/compare',
      '/workspace/summarize-translate',
      '/workspace/studio',
      '/workspace/reports',
      '/workspace/settings',
    ];

    for (const route of primaryRoutes) {
      const res = await fetch(`${frontendUrl}${route}`, { redirect: 'manual' });
      const html = await res.text();
      if (res.status !== 200) {
        throw new Error(`Expected HTTP 200 for ${route}, got ${res.status}`);
      }
      if (html.includes('Application error:') || html.includes('__next_error__')) {
        throw new Error(`Next.js error boundary rendered on ${route}`);
      }
      console.log(`  ✓ ${route} -> 200 OK`);
    }

    // 2. Verify legacy compatibility routes return 200 or 307/308 cleanly
    const legacyRoutes = [
      '/workspace/summarize',
      '/workspace/translate',
      '/workspace/tools',
      '/workspace/converter',
      '/workspace/excel',
    ];

    for (const route of legacyRoutes) {
      const res = await fetch(`${frontendUrl}${route}`, { redirect: 'manual' });
      if (![200, 307, 308].includes(res.status)) {
        throw new Error(`Expected 200/307/308 for legacy route ${route}, got ${res.status}`);
      }
      console.log(`  ✓ ${route} (legacy) -> ${res.status}`);
    }

    // 3. Verify proxied /healthz & /readyz plus direct CORS preflight (http://localhost:3001)
    const healthRes = await fetch(`${frontendUrl}/healthz`);
    if (healthRes.status !== 200) {
      throw new Error(`GET /healthz via proxy failed with ${healthRes.status}`);
    }
    const healthJson = await healthRes.json();
    if (healthJson?.status !== 'ok') {
      throw new Error(`Unexpected /healthz payload: ${JSON.stringify(healthJson)}`);
    }
    console.log('  ✓ Proxy GET /healthz -> 200 OK');

    const readyRes = await fetch(`${frontendUrl}/readyz`);
    if (readyRes.status !== 200) {
      throw new Error(`GET /readyz via proxy failed with ${readyRes.status}`);
    }
    const readyJson = await readyRes.json();
    if (readyJson?.status !== 'ready') {
      throw new Error(`Unexpected /readyz payload: ${JSON.stringify(readyJson)}`);
    }
    console.log('  ✓ Proxy GET /readyz -> 200 Ready');

    const corsRes = await fetch(`${backendUrl}/api/v1/auth/guest`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3001',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization',
      },
    });
    if (![200, 204].includes(corsRes.status)) {
      throw new Error(`CORS preflight returned HTTP ${corsRes.status}`);
    }
    const allowOrigin = corsRes.headers.get('access-control-allow-origin');
    const exposeHeaders = (corsRes.headers.get('access-control-expose-headers') || '').toLowerCase();
    if (allowOrigin !== 'http://localhost:3001') {
      throw new Error(`Expected Access-Control-Allow-Origin http://localhost:3001, got ${allowOrigin}`);
    }
    if (!exposeHeaders.includes('content-disposition') || !exposeHeaders.includes('x-request-id')) {
      throw new Error(`Missing expected Access-Control-Expose-Headers: ${exposeHeaders}`);
    }
    console.log('  ✓ CORS OPTIONS preflight (http://localhost:3001) -> 204 + headers verified');

    // 4. Verify live API proxy flow through Next.js rewrites
    const guestRes = await fetch(`${frontendUrl}/api/v1/auth/guest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (guestRes.status !== 201) {
      throw new Error(`POST /api/v1/auth/guest failed with ${guestRes.status}`);
    }
    const guestJson = await guestRes.json();
    const token = guestJson?.data?.token;
    if (!token) {
      throw new Error('Guest bootstrap response missing JWT token');
    }
    console.log('  ✓ Proxy POST /api/v1/auth/guest -> 201 + JWT');

    const authHeaders = { Authorization: `Bearer ${token}` };
    for (const apiPath of ['/api/v1/quotas', '/api/v1/settings', '/api/v1/documents']) {
      const apiRes = await fetch(`${frontendUrl}${apiPath}`, { headers: authHeaders });
      if (apiRes.status !== 200) {
        throw new Error(`GET ${apiPath} via proxy failed with ${apiRes.status}`);
      }
      console.log(`  ✓ Proxy GET ${apiPath} -> 200 OK`);
    }

    console.log('\n✓ All UI routes and API proxy smoke checks passed cleanly!');
  } finally {
    killChildTree(frontendProc);
    killChildTree(backendProc);
  }
}

main().catch((err) => {
  console.error(`\n✖ UI Verification Failed: ${err.message}`);
  process.exit(1);
});
