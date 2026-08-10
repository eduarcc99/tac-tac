const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const TTL_MS = 5 * 60 * 1000;
const MAX_MESSAGES = 200;
const MAX_PAYLOAD = 8_000;

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

/** @type {{ id: string, ciphertext: string, createdAt: number, expiresAt: number }[]} */
const messages = [];

app.disable('x-powered-by');

const shellFile = path.join(__dirname, 'public', 'shell.html');

function sendShell(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(shellFile);
}

// Rutas gemelas primero (misma página; solo cambia la letra o/u)
app.get('/calculadorapro', sendShell);
app.get('/calculadurapro', sendShell);

app.use(express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  setHeaders(res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
  },
}));

app.get('*', sendShell);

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

function onlineCount() {
  let n = 0;
  for (const client of wss.clients) {
    if (client.readyState === 1) n += 1;
  }
  return n;
}

function broadcastPresence() {
  broadcast(JSON.stringify({ type: 'presence', online: onlineCount() }));
}

setInterval(pruneExpired, 15_000);

wss.on('connection', (ws) => {
  pruneExpired();
  let lastCipher = '';
  let lastAt = 0;

  // Contador al unirse (incluye a este socket)
  setImmediate(broadcastPresence);

  for (const msg of messages) {
    ws.send(JSON.stringify({
      type: 'msg',
      id: msg.id,
      ciphertext: msg.ciphertext,
      createdAt: msg.createdAt,
      expiresAt: msg.expiresAt,
    }));
  }

  ws.on('close', () => {
    setImmediate(broadcastPresence);
  });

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

    const now = Date.now();
    // Evita doble envío accidentado del mismo cliente (< 1.2s)
    if (parsed.ciphertext === lastCipher && now - lastAt < 1200) return;
    lastCipher = parsed.ciphertext;
    lastAt = now;

    pruneExpired();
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
