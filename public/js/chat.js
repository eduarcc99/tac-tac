import { encryptText, decryptText } from './crypto.js';
import { toPigpenHTML } from './pigpen.js';
import { mountPigpenKeyboard, mapPhysicalKey } from './keyboard.js';
import { mountCalculator } from './calculator.js';

const FAKE_URL = '/calculadorapro';
const VISIT_KEY = 'tacTacVisitado';
const PASS_KEY = 'tacTacPass';
const MAX_LEN = 2000;

function isSecretPath() {
  return /calculadurapro/i.test(location.pathname);
}

const els = {
  calcCover: document.getElementById('calcCover'),
  gate: document.getElementById('gate'),
  app: document.getElementById('app'),
  passInput: document.getElementById('passInput'),
  unlockBtn: document.getElementById('unlockBtn'),
  gateBackBtn: document.getElementById('gateBackBtn'),
  gateError: document.getElementById('gateError'),
  status: document.getElementById('status'),
  online: document.getElementById('online'),
  thread: document.getElementById('thread'),
  composer: document.getElementById('composer'),
  text: document.getElementById('text'),
  preview: document.getElementById('preview'),
  keyboard: document.getElementById('keyboard'),
  sendBtn: document.getElementById('sendBtn'),
  leaveBtn: document.getElementById('leaveBtn'),
  panicBtn: document.getElementById('panicBtn'),
};

let passphrase = '';
let ws = null;
let allowReconnect = true;
let reconnectTimer = null;
let connGen = 0;
/** ids ya vistos o en proceso (evita duplicados por race al descifrar) */
const seenIds = new Set();
/** @type {Map<string, { plaintext: string, expiresAt: number, el: HTMLElement }>} */
const localMsgs = new Map();

const SENDER_KEY = 'tacTacSender';
/** Id de sesión (va cifrado dentro del mensaje; el servidor no lo ve) */
function getSenderId() {
  try {
    let id = sessionStorage.getItem(SENDER_KEY);
    if (!id) {
      id = crypto.randomUUID().slice(0, 8);
      sessionStorage.setItem(SENDER_KEY, id);
    }
    return id;
  } catch {
    return 'anon';
  }
}

/** Tinta sutil 0–5 a partir del id */
function inkIndex(senderId) {
  let h = 0;
  const s = String(senderId || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 6;
}

function packPayload(text) {
  return JSON.stringify({ b: text, s: getSenderId() });
}

function unpackPayload(raw) {
  try {
    const o = JSON.parse(raw);
    if (o && typeof o.b === 'string') {
      return { text: o.b, sender: typeof o.s === 'string' ? o.s : '' };
    }
  } catch { /* mensaje antiguo: texto plano */ }
  return { text: raw, sender: '' };
}

function redirectFake() {
  window.location.replace(FAKE_URL);
}

function showCalc() {
  els.calcCover.hidden = false;
  els.gate.hidden = true;
  els.app.hidden = true;
  els.passInput.value = '';
  els.gateError.textContent = '';
}

function showGate() {
  els.calcCover.hidden = true;
  els.gate.hidden = false;
  els.app.hidden = true;
  els.passInput.focus();
}

function wipeLocalChat() {
  for (const { el } of localMsgs.values()) el.remove();
  localMsgs.clear();
  seenIds.clear();
  els.thread.innerHTML = '';
  setText('', 0);
  passphrase = '';
  try {
    sessionStorage.removeItem(PASS_KEY);
    sessionStorage.removeItem('tacTacSesion');
  } catch { /* ignore */ }
}

function clearReconnectTimer() {
  if (reconnectTimer != null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

/** Cierra el socket actual sin disparar reintentos basura */
function disconnect({ silent = false } = {}) {
  clearReconnectTimer();
  connGen += 1;
  const sock = ws;
  ws = null;
  if (!sock) return;
  try {
    sock.onopen = null;
    sock.onclose = null;
    sock.onerror = null;
    sock.onmessage = null;
    sock.close();
  } catch { /* ignore */ }
  if (!silent) setStatus('Desconectado', 'warn');
}

function panicExit() {
  allowReconnect = false;
  try {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'panic' }));
    }
  } catch { /* ignore */ }

  wipeLocalChat();
  disconnect({ silent: true });

  window.open('', '_self');
  window.close();
  setTimeout(() => {
    window.location.replace(FAKE_URL);
  }, 120);
}

function checkIncognitoGate() {
  const SESSION_KEY = 'tacTacSesion';
  try {
    const seen = localStorage.getItem(VISIT_KEY);
    const alive = sessionStorage.getItem(SESSION_KEY);
    if (seen && !alive) {
      redirectFake();
      return false;
    }
    localStorage.setItem(VISIT_KEY, '1');
    sessionStorage.setItem(SESSION_KEY, '1');
    return true;
  } catch {
    return true;
  }
}

function setStatus(text, kind = '') {
  els.status.textContent = text;
  els.status.dataset.kind = kind;
}

function setOnline(n) {
  if (!els.online) return;
  const count = Number.isFinite(n) ? n : 0;
  els.online.textContent = count === 1
    ? '1 en línea'
    : `${count} en línea`;
  els.online.dataset.count = String(count);
  els.online.dataset.alone = count <= 1 ? '1' : '0';
}

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

function connect() {
  if (!allowReconnect) return;

  // Una sola conexión viva: cierra zombies de reconexiones anteriores
  clearReconnectTimer();
  if (ws) {
    const old = ws;
    ws = null;
    try {
      old.onopen = null;
      old.onclose = null;
      old.onerror = null;
      old.onmessage = null;
      old.close();
    } catch { /* ignore */ }
  }

  const gen = ++connGen;
  const sock = new WebSocket(wsUrl());
  ws = sock;
  setStatus('Conectando…');

  sock.addEventListener('open', () => {
    if (gen !== connGen || ws !== sock) return;
    setStatus('En línea', 'ok');
  });

  sock.addEventListener('close', () => {
    if (gen !== connGen) return;
    if (ws === sock) ws = null;
    setOnline(0);
    if (!allowReconnect) return;
    setStatus('Desconectado — reintentando…', 'warn');
    clearReconnectTimer();
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (allowReconnect && gen === connGen) connect();
    }, 1500);
  });

  sock.addEventListener('error', () => {
    if (gen !== connGen || ws !== sock) return;
    try { sock.close(); } catch { /* ignore */ }
  });

  sock.addEventListener('message', async (ev) => {
    if (gen !== connGen || ws !== sock) return;

    let data;
    try {
      data = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (data.type === 'presence') {
      setOnline(data.online);
      return;
    }
    if (data.type === 'panic') {
      wipeLocalChat();
      allowReconnect = false;
      disconnect({ silent: true });
      window.location.replace(FAKE_URL);
      return;
    }
    if (data.type !== 'msg' || typeof data.id !== 'string') return;

    // Marcar YA (antes del await) para no montar 2–3 veces el mismo id
    if (seenIds.has(data.id) || localMsgs.has(data.id)) return;
    seenIds.add(data.id);

    let plaintext = '';
    let sender = '';
    let ok = true;
    try {
      const raw = await decryptText(data.ciphertext, passphrase);
      const unpacked = unpackPayload(raw);
      plaintext = unpacked.text;
      sender = unpacked.sender;
    } catch {
      plaintext = '⟨?⟩';
      ok = false;
    }
    if (gen !== connGen) return;
    if (localMsgs.has(data.id)) return;
    mountMessage(data.id, plaintext, data.expiresAt, ok, sender);
  });
}

function mountMessage(id, plaintext, expiresAt, ok, sender = '') {
  const el = document.createElement('article');
  const mine = ok && sender && sender === getSenderId();
  el.className = 'bubble'
    + (ok ? '' : ' bubble-bad')
    + (mine ? ' bubble-mine' : '')
    + (ok && sender ? ` bubble-ink-${inkIndex(sender)}` : '');
  el.dataset.id = id;
  if (sender) el.dataset.sender = sender;

  const body = document.createElement('div');
  body.className = 'bubble-body';
  renderBubbleBody(body, plaintext);
  el.appendChild(body);

  const meta = document.createElement('div');
  meta.className = 'bubble-meta';
  meta.textContent = '·';
  el.appendChild(meta);

  els.thread.appendChild(el);
  els.thread.scrollTop = els.thread.scrollHeight;

  localMsgs.set(id, { plaintext, expiresAt, el });

  const ms = Math.max(0, expiresAt - Date.now());
  window.setTimeout(() => removeMessage(id), ms);
}

function renderBubbleBody(node, plaintext) {
  if (plaintext.startsWith('⟨')) {
    node.textContent = '⟨?⟩';
    node.classList.add('plain');
    return;
  }
  node.classList.remove('plain');
  node.innerHTML = toPigpenHTML(plaintext);
}

function removeMessage(id) {
  const item = localMsgs.get(id);
  if (!item) return;
  item.el.remove();
  localMsgs.delete(id);
}

/** Cursor: índice en el texto (0 = inicio) */
let caret = 0;

function getText() {
  return els.text.value;
}

function setText(next, nextCaret) {
  els.text.value = next;
  caret = Math.max(0, Math.min(nextCaret, next.length));
  updatePreview();
}

function updatePreview() {
  const v = getText();
  els.preview.replaceChildren();

  if (!v) {
    els.preview.classList.add('is-empty');
    const empty = document.createElement('span');
    empty.className = 'preview-empty';
    empty.textContent = '·';
    els.preview.appendChild(empty);
    els.preview.appendChild(makeCaretEl());
    return;
  }

  els.preview.classList.remove('is-empty');
  const chars = [...v];
  for (let i = 0; i <= chars.length; i++) {
    if (i === caret) els.preview.appendChild(makeCaretEl());
    if (i < chars.length) {
      const ch = chars[i];
      const span = document.createElement('span');
      span.className = 'preview-ch';
      span.dataset.index = String(i);
      if (ch === ' ') {
        span.classList.add('pig-space');
      } else {
        const html = toPigpenHTML(ch);
        span.innerHTML = html;
      }
      span.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        // toque en mitad izquierda → antes; derecha → después
        const rect = span.getBoundingClientRect();
        const mid = rect.left + rect.width / 2;
        caret = e.clientX < mid ? i : i + 1;
        updatePreview();
      });
      els.preview.appendChild(span);
    }
  }
}

function makeCaretEl() {
  const c = document.createElement('span');
  c.className = 'preview-caret';
  c.setAttribute('aria-hidden', 'true');
  return c;
}

function insertChar(ch) {
  const v = getText();
  if (!ch || v.length + ch.length > MAX_LEN) return;
  setText(v.slice(0, caret) + ch + v.slice(caret), caret + ch.length);
}

function backspace() {
  const v = getText();
  if (caret <= 0) return;
  setText(v.slice(0, caret - 1) + v.slice(caret), caret - 1);
}

function setupKeyboard() {
  mountPigpenKeyboard(els.keyboard, {
    onInsert: insertChar,
    onBackspace: backspace,
  });

  els.preview.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.preview-ch')) return;
    // tap al final del preview
    if (!getText()) {
      caret = 0;
      updatePreview();
      return;
    }
    caret = getText().length;
    updatePreview();
  });

  window.addEventListener('keydown', (e) => {
    if (els.app.hidden) return;
    if (e.target === els.passInput) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      caret = Math.max(0, caret - 1);
      updatePreview();
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      caret = Math.min(getText().length, caret + 1);
      updatePreview();
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      caret = 0;
      updatePreview();
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      caret = getText().length;
      updatePreview();
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      backspace();
      return;
    }
    if (e.key === 'Delete') {
      e.preventDefault();
      const v = getText();
      if (caret >= v.length) return;
      setText(v.slice(0, caret) + v.slice(caret + 1), caret);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      els.composer.requestSubmit();
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      insertChar(' ');
      return;
    }
    if (e.key.length === 1) {
      if (/[a-z0-9]/i.test(e.key)) {
        const mapped = mapPhysicalKey(e.key);
        if (!mapped) return;
        e.preventDefault();
        insertChar(mapped);
      } else if (/[?!)(%.,;:'"@#$&*+=_\-|\\~<>{}[\]]/.test(e.key)) {
        e.preventDefault();
        insertChar(e.key);
      }
    }
  });
}

let sending = false;

async function sendMessage(ev) {
  ev.preventDefault();
  if (sending) return;
  const text = getText().trim();
  if (!text || !ws || ws.readyState !== WebSocket.OPEN) return;

  sending = true;
  els.sendBtn.disabled = true;
  try {
    const ciphertext = await encryptText(packPayload(text), passphrase);
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'msg', ciphertext }));
    setText('', 0);
  } catch {
    setStatus('Error al cifrar', 'warn');
  } finally {
    sending = false;
    els.sendBtn.disabled = false;
  }
}

function unlock() {
  const value = els.passInput.value;
  if (!value || value.length < 4) {
    els.gateError.textContent = 'Código inválido.';
    return;
  }
  passphrase = value;
  try {
    sessionStorage.setItem(PASS_KEY, passphrase);
  } catch { /* ignore */ }

  els.gate.hidden = true;
  els.app.hidden = false;
  allowReconnect = true;
  connect();
}

function init() {
  const secret = isSecretPath();

  // Candado solo en la URL secreta (calculadurapro)
  if (secret && !checkIncognitoGate()) return;

  showCalc();

  // Misma calculadora en ambas URLs; unlock solo en la secreta
  mountCalculator(els.calcCover, secret
    ? { onUnlock: () => showGate() }
    : {});

  if (!secret) return;

  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('blurred', document.hidden);
  });

  window.addEventListener('blur', () => {
    document.documentElement.classList.add('blurred');
  });
  window.addEventListener('focus', () => {
    if (!document.hidden) document.documentElement.classList.remove('blurred');
  });

  els.unlockBtn.addEventListener('click', unlock);
  els.gateBackBtn.addEventListener('click', () => {
    showCalc();
    mountCalculator(els.calcCover, { onUnlock: () => showGate() });
  });
  els.passInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') unlock();
  });

  els.composer.addEventListener('submit', sendMessage);

  els.leaveBtn.addEventListener('click', () => {
    allowReconnect = false;
    disconnect({ silent: true });
    wipeLocalChat();
    showCalc();
    mountCalculator(els.calcCover, { onUnlock: () => showGate() });
  });

  els.panicBtn.addEventListener('click', panicExit);

  setupKeyboard();
  updatePreview();
}

init();
