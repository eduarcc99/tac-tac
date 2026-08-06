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
/** @type {Map<string, { plaintext: string, expiresAt: number, el: HTMLElement }>} */
const localMsgs = new Map();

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
  els.thread.innerHTML = '';
  els.text.value = '';
  updatePreview();
  passphrase = '';
  try {
    sessionStorage.removeItem(PASS_KEY);
    sessionStorage.removeItem('tacTacSesion');
  } catch { /* ignore */ }
}

function panicExit() {
  allowReconnect = false;
  try {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'panic' }));
    }
  } catch { /* ignore */ }

  wipeLocalChat();

  try {
    ws?.close();
  } catch { /* ignore */ }
  ws = null;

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

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/ws`;
}

function connect() {
  if (!allowReconnect) return;
  ws = new WebSocket(wsUrl());
  setStatus('Conectando…');

  ws.addEventListener('open', () => setStatus('En línea', 'ok'));
  ws.addEventListener('close', () => {
    if (!allowReconnect) return;
    setStatus('Desconectado — reintentando…', 'warn');
    setTimeout(connect, 1500);
  });
  ws.addEventListener('error', () => ws?.close());

  ws.addEventListener('message', async (ev) => {
    let data;
    try {
      data = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (data.type === 'panic') {
      wipeLocalChat();
      allowReconnect = false;
      try { ws?.close(); } catch { /* ignore */ }
      window.location.replace(FAKE_URL);
      return;
    }
    if (data.type !== 'msg') return;
    if (localMsgs.has(data.id)) return;

    let plaintext = '';
    let ok = true;
    try {
      plaintext = await decryptText(data.ciphertext, passphrase);
    } catch {
      plaintext = '⟨?⟩';
      ok = false;
    }
    mountMessage(data.id, plaintext, data.expiresAt, ok);
  });
}

function mountMessage(id, plaintext, expiresAt, ok) {
  const el = document.createElement('article');
  el.className = 'bubble' + (ok ? '' : ' bubble-bad');
  el.dataset.id = id;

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

function updatePreview() {
  const v = els.text.value;
  if (!v) {
    els.preview.innerHTML = '<span class="preview-empty">·</span>';
    els.preview.classList.add('is-empty');
    return;
  }
  els.preview.classList.remove('is-empty');
  els.preview.innerHTML = toPigpenHTML(v);
}

function insertChar(ch) {
  if (els.text.value.length >= MAX_LEN) return;
  els.text.value += ch;
  updatePreview();
}

function backspace() {
  els.text.value = els.text.value.slice(0, -1);
  updatePreview();
}

function setupKeyboard() {
  mountPigpenKeyboard(els.keyboard, {
    onInsert: insertChar,
    onBackspace: backspace,
  });

  window.addEventListener('keydown', (e) => {
    if (els.app.hidden) return;
    if (e.target === els.passInput) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === 'Backspace') {
      e.preventDefault();
      backspace();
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
    if (e.key.length === 1 && /[a-z0-9]/i.test(e.key)) {
      const mapped = mapPhysicalKey(e.key);
      if (!mapped) return;
      e.preventDefault();
      insertChar(mapped);
    }
  });
}

async function sendMessage(ev) {
  ev.preventDefault();
  const text = els.text.value.trim();
  if (!text || !ws || ws.readyState !== WebSocket.OPEN) return;

  els.sendBtn.disabled = true;
  try {
    const ciphertext = await encryptText(text, passphrase);
    ws.send(JSON.stringify({ type: 'msg', ciphertext }));
    els.text.value = '';
    updatePreview();
  } catch {
    setStatus('Error al cifrar', 'warn');
  } finally {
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
    try { ws?.close(); } catch { /* ignore */ }
    wipeLocalChat();
    allowReconnect = true;
    showCalc();
    mountCalculator(els.calcCover, { onUnlock: () => showGate() });
  });

  els.panicBtn.addEventListener('click', panicExit);

  setupKeyboard();
  updatePreview();
}

init();
