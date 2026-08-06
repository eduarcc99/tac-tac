import { glyphFor } from './pigpen.js';

/**
 * Teclado Pigpen con layout QWERTY corrido 1 espacio a la izquierda (wrap por fila).
 * Pulsar S → inserta a; pulsar Q → inserta p.
 * En cada tecla se muestra la forma Pigpen de la letra que se inserta.
 */

const ROWS = [
  '1234567890',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
];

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

/**
 * @param {HTMLElement} root
 * @param {{ onInsert: (ch: string) => void, onBackspace: () => void }} handlers
 */
export function mountPigpenKeyboard(root, { onInsert, onBackspace }) {
  root.classList.add('pig-keyboard');
  root.innerHTML = '';

  for (const row of ROWS) {
    const rowEl = document.createElement('div');
    rowEl.className = 'pig-kb-row';
    for (const pos of row) {
      const insert = shiftedChar(pos);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pig-kb-key';
      if (pos === 'f' || pos === 'j') {
        btn.classList.add('pig-kb-home');
        btn.title = 'guía';
      }
      btn.dataset.pos = pos;
      btn.dataset.insert = insert;
      btn.setAttribute('aria-label', `insertar ${insert}`);
      const svg = glyphFor(insert);
      btn.innerHTML = svg || `<span class="pig-kb-fallback">${insert}</span>`;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        onInsert(insert);
      });
      rowEl.appendChild(btn);
    }
    root.appendChild(rowEl);
  }

  const actions = document.createElement('div');
  actions.className = 'pig-kb-row pig-kb-actions';

  const space = document.createElement('button');
  space.type = 'button';
  space.className = 'pig-kb-key pig-kb-space';
  space.textContent = 'espacio';
  space.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onInsert(' ');
  });

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'pig-kb-key pig-kb-back';
  back.setAttribute('aria-label', 'borrar');
  back.textContent = '⌫';
  back.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    onBackspace();
  });

  actions.append(space, back);
  root.appendChild(actions);
}

/** Aplica el mismo corrido a teclado físico */
export function mapPhysicalKey(key) {
  if (key === ' ' || key === 'Spacebar') return ' ';
  if (key.length !== 1) return null;
  const shifted = shiftedChar(key);
  if (shifted) return shifted;
  // signos / letras fuera de filas: pasar tal cual (ñ, etc.)
  return key;
}
