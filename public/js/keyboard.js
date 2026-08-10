import { glyphFor } from './pigpen.js';

/**
 * Teclado en 3 capas (ciclo con el botón inferior izquierdo):
 * letters → symbols → faces → letters
 */

const ROWS = [
  '1234567890',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
];

const SYMBOL_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
  ['.', ',', '?', '!', "'", '%', '+', '=', '*', '#'],
  ['_', '\\', '|', '~', '<', '>', '{', '}', '[', ']'],
];

/** Kaomoji + ASCII curados (texto, tipográficos) */
const FACE_ROWS = [
  [':-)', ':-D', ';-)', ':-(', ':-P', '^_^'],
  [':)', ';)', ':(', ':D', 'xD', '-_-'],
  ['(｡･∀･)ﾉ', 'ヾ(•ω•`)o', '(*￣▽￣*)', '(´･･)ﾉ'],
  ['(╥﹏╥)', '(✿´‿`✿)', '(づ￣ 3￣)づ', '\\(^o^)/'],
  ['(￣o￣) zZ', 'ᓚᘏᗢ', '(◕‿◕)', '<3'],
];

const MODES = ['letters', 'symbols', 'faces'];

const TOGGLE_LABEL = {
  letters: '?123',
  symbols: '(^_^)',
  faces: 'ABC',
};

const TOGGLE_TITLE = {
  letters: 'Signos',
  symbols: 'Kaomoji / ASCII',
  faces: 'Letras',
};

/** Letra que produce al pulsar la tecla en posición `pos` */
export function shiftedChar(pos) {
  const c = String(pos).toLowerCase();
  for (const row of ROWS) {
    const i = row.indexOf(c);
    if (i === -1) continue;
    return row[(i - 1 + row.length) % row.length];
  }
  return null;
}

function nextMode(mode) {
  const i = MODES.indexOf(mode);
  return MODES[(i + 1) % MODES.length];
}

/**
 * @param {HTMLElement} root
 * @param {{ onInsert: (ch: string) => void, onBackspace: () => void }} handlers
 */
export function mountPigpenKeyboard(root, { onInsert, onBackspace }) {
  if (root._kbAbort) root._kbAbort.abort();
  root._kbAbort = new AbortController();
  const { signal } = root._kbAbort;

  let mode = 'letters';

  root.classList.add('pig-keyboard');

  function addKey(rowEl, label, insert, extraClass = '') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pig-kb-key ${extraClass}`.trim();
    btn.setAttribute('aria-label', `insertar ${insert}`);
    if (extraClass.includes('pig-kb-face')) {
      btn.textContent = label;
    } else if (extraClass.includes('pig-kb-sym')) {
      btn.textContent = label;
    } else {
      const svg = glyphFor(insert);
      btn.innerHTML = svg || `<span class="pig-kb-fallback">${label}</span>`;
    }
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onInsert(insert);
    }, { signal });
    rowEl.appendChild(btn);
    return btn;
  }

  function paint() {
    root.innerHTML = '';
    root.dataset.mode = mode;

    if (mode === 'letters') {
      for (const row of ROWS) {
        const rowEl = document.createElement('div');
        rowEl.className = 'pig-kb-row';
        for (const pos of row) {
          const insert = shiftedChar(pos);
          const btn = addKey(rowEl, insert, insert);
          if (pos === 'f' || pos === 'j') {
            btn.classList.add('pig-kb-home');
            btn.title = 'guía';
          }
        }
        root.appendChild(rowEl);
      }
    } else if (mode === 'symbols') {
      for (const row of SYMBOL_ROWS) {
        const rowEl = document.createElement('div');
        rowEl.className = 'pig-kb-row';
        for (const sym of row) {
          addKey(rowEl, sym, sym, 'pig-kb-sym');
        }
        root.appendChild(rowEl);
      }
    } else {
      for (const row of FACE_ROWS) {
        const rowEl = document.createElement('div');
        rowEl.className = 'pig-kb-row pig-kb-face-row';
        for (const face of row) {
          addKey(rowEl, face, face, 'pig-kb-face');
        }
        root.appendChild(rowEl);
      }
    }

    const actions = document.createElement('div');
    actions.className = 'pig-kb-row pig-kb-actions';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'pig-kb-key pig-kb-toggle';
    toggle.textContent = TOGGLE_LABEL[mode];
    toggle.title = TOGGLE_TITLE[mode];
    toggle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      mode = nextMode(mode);
      paint();
    }, { signal });

    const space = document.createElement('button');
    space.type = 'button';
    space.className = 'pig-kb-key pig-kb-space';
    space.textContent = 'espacio';
    space.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onInsert(' ');
    }, { signal });

    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'pig-kb-key pig-kb-back';
    back.setAttribute('aria-label', 'borrar');
    back.textContent = '⌫';
    back.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      onBackspace();
    }, { signal });

    actions.append(toggle, space, back);
    root.appendChild(actions);
  }

  paint();
}

/** Aplica el mismo corrido a teclado físico (letras/dígitos) */
export function mapPhysicalKey(key) {
  if (key === ' ' || key === 'Spacebar') return ' ';
  if (key.length !== 1) return null;
  const shifted = shiftedChar(key);
  if (shifted) return shifted;
  return key;
}
