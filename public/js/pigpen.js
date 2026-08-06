/**
 * Alfabeto personal (clave manuscrita) — sin ñ.
 * Números: mismos diamantes Pigpen (0–4 / 5–9 con punto).
 */

const DIAMOND = {
  0: 'tr', 1: 'br', 2: 'full', 3: 'bl', 4: 'tl',
};

/** Paths SVG en viewBox 0..20 (pueden ser varios segmentos). */
const LETTERS = {
  // π estilizada
  a: 'M3 7 Q10 3 17 7 M6 7 V17 M14 7 V17',
  // dos postes con trazo
  b: 'M6 4 V16 M14 4 V16 M6 7 H14',
  // Z con barra
  c: 'M4 5 H16 L4 15 H16 M6 10 H14',
  // D abierta |)
  d: 'M5 4 V16 M8 4 Q16 10 8 16',
  // ≡
  e: 'M4 6 H16 M4 10 H16 M4 14 H16',
  // barra con guiones a la izquierda
  f: 'M12 4 V16 M5 8 H12 M5 12 H12',
  // >
  g: 'M6 5 L15 10 L6 15',
  // +
  h: 'M10 4 V16 M4 10 H16',
  // ↑
  i: 'M10 16 V5 M6 9 L10 4 L14 9',
  // h minúscula
  j: 'M6 3 V16 M6 9 Q12 9 12 16',
  // Γ
  k: 'M5 16 V5 H15',
  // L / 1 con base
  l: 'M8 4 V15 H15',
  // cuadrado con X
  m: 'M4 4 H16 V16 H4 Z M4 4 L16 16 M16 4 L4 16',
  // N / H cruzada
  n: 'M5 4 V16 M15 4 V16 M5 4 L15 16',
  // diamante
  o: 'M10 3 L17 10 L10 17 L3 10 Z',
  // [ con tick
  p: 'M14 4 H6 V16 H14 M14 16 H17',
  // λ
  q: 'M12 3 L7 17 M12 3 L16 17 M5 10 H12',
  // |:
  r: 'M7 4 V16 M13 7 V9 M13 12 V14',
  // //
  s: 'M7 5 L11 15 M11 5 L15 15',
  // ⊥
  t: 'M4 14 H16 M10 14 V5',
  // v
  u: 'M4 6 L10 16 L16 6',
  // //
  v: 'M5 4 L9 16 M11 4 L15 16',
  // ///
  w: 'M3 4 L7 16 M8 4 L12 16 M13 4 L17 16',
  // =
  x: 'M4 7 H16 M4 13 H16',
  // y
  y: 'M4 4 L10 11 L16 4 M10 11 V17',
  // ≠
  z: 'M4 7 H16 M4 13 H16 M14 4 L6 16',
};

function baseDigit(ch) {
  if (ch < '0' || ch > '9') return null;
  const n = Number(ch);
  if (n <= 4) return { shape: String(n), dot: false };
  return { shape: String(n - 5), dot: true };
}

function diamondPath(key) {
  const N = [10, 2];
  const E = [18, 10];
  const S = [10, 18];
  const W = [2, 10];
  const seg = (a, b) => `M${a[0]} ${a[1]} L${b[0]} ${b[1]}`;
  switch (key) {
    case 'full':
      return `M${N[0]} ${N[1]} L${E[0]} ${E[1]} L${S[0]} ${S[1]} L${W[0]} ${W[1]} Z`;
    case 'tr':
      return [seg(W, S), seg(S, E), seg(W, N)].join(' ');
    case 'br':
      return [seg(W, N), seg(N, E), seg(W, S)].join(' ');
    case 'bl':
      return [seg(N, E), seg(E, S), seg(N, W)].join(' ');
    case 'tl':
      return [seg(E, S), seg(S, W), seg(E, N)].join(' ');
    default:
      return '';
  }
}

function wrapSvg(d, { dot = false, closed = false } = {}) {
  const dotCircle = dot
    ? '<circle cx="10" cy="10" r="1.6" fill="currentColor"/>'
    : '';
  return (
    `<svg class="pig" viewBox="0 0 20 20" aria-hidden="true">` +
    `<path d="${d}" fill="none" stroke="currentColor" stroke-width="1.7" ` +
    `stroke-linecap="round" stroke-linejoin="round"${closed ? '' : ''}/>` +
    dotCircle +
    `</svg>`
  );
}

function glyphSvg(ch) {
  const lower = ch.toLowerCase();
  // Normalizar por si llega ñ
  if (lower === 'ñ') return null;

  if (LETTERS[lower]) {
    const closed = lower === 'm' || lower === 'o';
    return wrapSvg(LETTERS[lower], { closed });
  }

  const digit = baseDigit(ch);
  if (digit) {
    const key = DIAMOND[digit.shape];
    return wrapSvg(diamondPath(key), { dot: digit.dot, closed: key === 'full' });
  }

  return null;
}

/** SVG markup for a single character, or null */
export function glyphFor(ch) {
  return glyphSvg(ch);
}

export function toPigpenHTML(text) {
  return [...text].map((ch) => {
    if (ch === ' ') return '<span class="pig-space" aria-hidden="true"></span>';
    if (ch === '\n') return '<br/>';
    const svg = glyphSvg(ch);
    if (svg) {
      return `<span class="pig-char" data-ch="${escapeAttr(ch)}">${svg}</span>`;
    }
    return `<span class="pig-plain">${escapeHtml(ch)}</span>`;
  }).join('');
}

export function isPigpenChar(ch) {
  const lower = ch.toLowerCase();
  return Boolean(LETTERS[lower] || baseDigit(ch));
}

function escapeHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(s) {
  return escapeHtml(s);
}
