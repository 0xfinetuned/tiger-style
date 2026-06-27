// Marginal waitlist server — zero dependencies, Node 18+.
// Serves index.html and stores signups in waitlist.jsonl next to this file.
//
//   PORT=3000 ADMIN_TOKEN=change-me node server.js
//
//   POST /api/waitlist          {email, plan, ts, ua}  -> appends to waitlist.jsonl
//   GET  /api/waitlist.csv      requires ?token=ADMIN_TOKEN -> CSV export
//   GET  /                      landing page

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const DATA_FILE = path.join(__dirname, 'waitlist.jsonl');
const INDEX = path.join(__dirname, 'index.html');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');

  if (req.method === 'POST' && url.pathname === '/api/waitlist') {
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 10_000) req.destroy(); });
    req.on('end', () => {
      try {
        const b = JSON.parse(raw);
        if (!EMAIL_RE.test(String(b.email || ''))) return send(res, 400, '{"error":"invalid email"}');
        const entry = {
          email: String(b.email).slice(0, 254).toLowerCase().trim(),
          plan: String(b.plan || '').slice(0, 100),
          ts: new Date().toISOString(),
          ua: String(b.ua || '').slice(0, 300),
          ip: (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim(),
        };
        fs.appendFile(DATA_FILE, JSON.stringify(entry) + '\n', err => {
          if (err) { console.error('write failed:', err); return send(res, 500, '{"error":"storage"}'); }
          console.log(`signup: ${entry.email} (${entry.plan})`);
          send(res, 200, '{"ok":true}');
        });
      } catch { send(res, 400, '{"error":"bad json"}'); }
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/waitlist.csv') {
    if (!ADMIN_TOKEN || url.searchParams.get('token') !== ADMIN_TOKEN) return send(res, 403, '{"error":"forbidden"}');
    let rows = [];
    try { rows = fs.readFileSync(DATA_FILE, 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch {}
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = ['email,plan,ts,ip', ...rows.map(r => [r.email, r.plan, r.ts, r.ip].map(esc).join(','))].join('\n');
    return send(res, 200, csv, 'text/csv');
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return fs.readFile(INDEX, (err, data) => {
      if (err) return send(res, 500, 'index.html missing', 'text/plain');
      send(res, 200, data, 'text/html; charset=utf-8');
    });
  }

  send(res, 404, 'not found', 'text/plain');
});

server.listen(PORT, () => console.log(`Marginal listening on :${PORT}, data -> ${DATA_FILE}`));
