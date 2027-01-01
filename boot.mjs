// Lightweight startup wrapper so Cloud Run health checks pass immediately
// while app/server.mjs restores saved jobs and media from Supabase.
import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const outerPort = Number(process.env.PORT) || 3000;
const innerPort = Number(process.env.INNER_PORT) || (outerPort === 65535 ? 3001 : outerPort + 1);
const args = process.argv.slice(2);
const serverEntry = join(root, 'app', 'server.mjs');

let ready = false;
let markReady;
const whenReady = new Promise((resolve) => { markReady = resolve; });
let stopping = false;
let probeTimer = null;

const child = spawn(process.execPath, [serverEntry, ...(args.length ? args : ['--hosted'])], {
  cwd: root,
  env: { ...process.env, PORT: String(innerPort) },
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  clearTimeout(probeTimer);
  if (stopping) {
    process.exit(code ?? 0);
    return;
  }
  console.error(`boot: app/server.mjs exited before shutdown (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
  process.exit(code || 1);
});

child.on('error', (err) => {
  clearTimeout(probeTimer);
  console.error('boot: failed to start app/server.mjs:', err.message);
  process.exit(1);
});

function probe() {
  if (ready || stopping) return;
  const socket = createConnection({ host: '127.0.0.1', port: innerPort });
  socket.setTimeout(1000);
  socket.once('connect', () => {
    socket.destroy();
    ready = true;
    markReady();
    console.log(`boot: app/server.mjs ready on internal port ${innerPort}`);
  });
  const retry = () => {
    socket.destroy();
    if (!ready && !stopping) probeTimer = setTimeout(probe, 50);
  };
  socket.once('error', retry);
  socket.once('timeout', retry);
}

function proxy(req, res) {
  const upstream = httpRequest(
    {
      host: '127.0.0.1',
      port: innerPort,
      method: req.method,
      path: req.url,
      headers: req.headers,
      timeout: 0,
    },
    (upRes) => {
      res.writeHead(upRes.statusCode ?? 502, upRes.headers);
      upRes.pipe(res);
    },
  );
  upstream.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '2' });
      res.end(JSON.stringify({ error: 'The studio is starting up. Try again in a moment.' }));
    } else {
      res.destroy(err);
    }
  });
  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy();
  });
  req.pipe(upstream);
}

const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : ready ? 'ok' : 'starting');
    return;
  }
  // app/server.mjs opens its port at once and holds back only what needs the saved data, so this wait is short.
  if (!ready) await whenReady;
  if (res.destroyed) return;
  proxy(req, res);
});

server.listen(outerPort, '0.0.0.0', () => {
  console.log(`boot: listening on http://0.0.0.0:${outerPort} (proxying to ${innerPort} when ready)`);
  probe();
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    clearTimeout(probeTimer);
    server.close();
    child.kill(sig);
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
