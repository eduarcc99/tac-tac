const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TTL_MS = 5 * 60 * 1000;
const MAX_MESSAGES = 200;
const MAX_PAYLOAD = 8_000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

/** @type {{ id: string, ciphertext: string, createdAt: number, expiresAt: number }[]} */
const messages = [];

app.disable('x-powered-by');

function sendHtml(res, name) {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(PUBLIC_DIR, name));
}

// Rutas HTML primero (mismas páginas; solo cambia la URL)
app.get(['/', '/calculadorapro', '/calculadorapro.html'], (_req, res) => {
  sendHtml(res, 'calculadorapro.html');
});

app.get(['/calculadurapro', '/calculadurapro.html'], (_req, res) => {
  sendHtml(res, 'calculadurapro.html');
});

app.use(express.static(PUBLIC_DIR, {
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
  },
}));

app.get('*', (_req, res) => {
  sendHtml(res, 'calculadorapro.html');
});

function pruneExpired() {
  const now = Date.now();
  while (messages.length && messages[0].expiresAt <= now) {
    messages.shift();
  }
}

function broadcast(raw) {
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(raw);
  }
}

setInterval(pruneExpired, 15_000);

wss.on('connection', (ws) => {
  pruneExpired();
  for (const msg of messages) {
    ws.send(JSON.stringify({
      type: 'msg',
      id: msg.id,
      ciphertext: msg.ciphertext,
      createdAt: msg.createdAt,
      expiresAt: msg.expiresAt,
    }));
  }

  ws.on('message', (buf) => {
    let parsed;
    try {
      parsed = JSON.parse(String(buf));
    } catch {
      return;
    }

    if (parsed?.type === 'panic') {
      messages.length = 0;
      broadcast(JSON.stringify({ type: 'panic' }));
      return;
    }

    if (parsed?.type !== 'msg' || typeof parsed.ciphertext !== 'string') return;
    if (parsed.ciphertext.length === 0 || parsed.ciphertext.length > MAX_PAYLOAD) return;

    pruneExpired();
    const now = Date.now();
    const msg = {
      id: crypto.randomUUID(),
      ciphertext: parsed.ciphertext,
      createdAt: now,
      expiresAt: now + TTL_MS,
    };
    messages.push(msg);
    while (messages.length > MAX_MESSAGES) messages.shift();

    broadcast(JSON.stringify({
      type: 'msg',
      id: msg.id,
      ciphertext: msg.ciphertext,
      createdAt: msg.createdAt,
      expiresAt: msg.expiresAt,
    }));
  });
});

server.listen(PORT, () => {
  console.log(`TAC·TAC en http://localhost:${PORT}`);
  console.log(`URL pública:  /calculadorapro`);
  console.log(`URL real:     /calculadurapro  (o → u)`);
});
