// Static file server for ExitLab. `node serve.js` -> http://localhost:8080 (PORT overrides).
// Serves a fixed allow-list, so nothing else in the folder (tests, notes, .git) is reachable.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2' };
// Same policy as the <meta> tag in index.html, so a static host without this server is covered too.
const CSP = "default-src 'self'; worker-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const ALLOWED = /^\/(index\.html|proof\.html|style\.css|ui\/[\w.-]+\.js|ui\/fonts\/[\w.-]+\.woff2|sim\/(engine|presets|optimizer)\.js)$/;

function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = url.pathname === '/' ? '/index.html' : url.pathname;
  const headers = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' };
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, headers); return res.end(); }
  if (!ALLOWED.test(route)) { res.writeHead(404, { ...headers, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
  const file = path.join(ROOT, route);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { ...headers, 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { ...headers, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

if (require.main === module) {
  http.createServer(handler).listen(PORT, () => console.log(`ExitLab on http://localhost:${PORT}`));
}
module.exports = { handler, ALLOWED, CSP };
