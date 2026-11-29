// Laptop mode: serves the game's files and relays races on the same port.
// Usage: node server/local.mjs [port]   (default 8080)
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { join, parseRoomUrl, MAX_BYTES } from './relay-core.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
// What the app serves: the same list as TOP_FILES and TOP_DIRS in tools/stamp.mjs, plus sw.js (a test checks).
// Everything else (.git, tests, server, package.json) stays private.
const TOP_FILES = ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js'];
const TOP_DIRS = ['assets', 'vendor', 'src'];
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Tells the game to use this machine as its relay.
const INJECT = "<script>window.KART_RELAY = 'same-origin'</script>\n";
const withRelayHint = (html) => html.replace('<script', INJECT + '<script');

function fileServer(root) {
  return async (req, res) => {
    const plain = (code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(text); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'Method not allowed');
    let rel;
    // Read the raw path: new URL() would quietly tidy "/../" away.
    try { rel = decodeURIComponent(req.url.split(/[?#]/)[0]); } catch { return plain(400, 'Bad request'); }
    if (rel.includes('\0')) return plain(400, 'Bad request');
    if (rel.split(/[\\/]/).includes('..')) return plain(403, 'Forbidden');
    const segs = rel.split(/[\\/]/).filter(Boolean);
    if (segs.some((s) => s.startsWith('.'))) return plain(404, 'Not found');
    // The first segment must be an app file or folder ("/" is index.html).
    if (segs.length && !TOP_FILES.includes(segs[0]) && !TOP_DIRS.includes(segs[0])) return plain(404, 'Not found');
    let file = path.join(root, rel);
    // Anything that resolves outside the project folder is refused.
    if (file !== root && !file.startsWith(root + path.sep)) return plain(403, 'Forbidden');
    try {
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      let body = await readFile(file);
      const ext = path.extname(file).toLowerCase();
      if (path.basename(file) === 'index.html') body = Buffer.from(withRelayHint(body.toString('utf8')));
      res.writeHead(200, {
        'Content-Type': TYPES[ext] || 'application/octet-stream',
        'Content-Length': body.length,
        'Cache-Control': 'no-store', // so edits show up on reload
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch { plain(404, 'Not found'); }
  };
}

export function start({ port = 8080, root = DEFAULT_ROOT } = {}) {
  const server = http.createServer(fileServer(path.resolve(root)));
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_BYTES });
  server.on('upgrade', (req, socket, head) => {
    const target = parseRoomUrl(req.url);
    if (!target) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => join(ws, target));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve({
      port: server.address().port,
      close() {
        wss.clients.forEach((c) => c.terminate());
        server.closeAllConnections();
        return new Promise((done) => server.close(done));
      },
    }));
  });
}

function addresses() {
  return Object.values(networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wanted = Number(process.argv[2]) || 8080;
  const { port } = await start({ port: wanted });
  console.log('Safari Sprint laptop mode is running.');
  const ips = addresses();
  if (ips.length) {
    console.log('On each phone or tablet open:');
    ips.forEach((ip) => console.log(`  http://${ip}:${port}`));
  } else console.log(`No wifi address found. On this computer open http://localhost:${port}`);
}
