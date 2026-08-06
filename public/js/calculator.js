/**
 * Calculadora científica (tapadera).
 * En /calculadurapro: HH.MM=== (hora local) abre el código de ingreso.
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

function currentTimeTokens() {
  const now = new Date();
  const tokens = [];
  for (const offset of [0, -1]) {
    const d = new Date(now.getTime() + offset * 60_000);
    const h = d.getHours();
    const m = pad2(d.getMinutes());
    tokens.push(`${pad2(h)}.${m}`);
    tokens.push(`${h}.${m}`);
  }
  return new Set(tokens);
}

function isUnlockPath() {
  return /calculadurapro/i.test(location.pathname);
}

function formatNum(n) {
  if (!Number.isFinite(n)) return 'Error';
  const s = Number(n.toPrecision(12)).toString();
  return s.length > 14 ? n.toExponential(6) : s;
}

/**
 * @param {HTMLElement} root
 * @param {{ onUnlock?: () => void }} opts
 */
export function mountCalculator(root, { onUnlock } = {}) {
  if (root._calcAbort) root._calcAbort.abort();
  root._calcAbort = new AbortController();
  const { signal } = root._calcAbort;

  let display = '0';
  let acc = null;
  let op = null;
  let fresh = true;
  let eqStreak = 0;
  let timeCandidate = '';
  let deg = true;
  let memory = 0;
  let hist = [];

  root.classList.add('calc-app');
  root.hidden = false;
  root.innerHTML = `
    <header class="calc-head">
      <div>
        <h1 class="calc-title">Calc<span>Pro</span></h1>
        <p class="calc-sub">científica · grados / radianes</p>
      </div>
      <button type="button" class="calc-mode" id="calcMode" title="Cambiar DEG/RAD">DEG</button>
    </header>
    <div class="calc-hist" id="calcHist"></div>
    <div class="calc-screen" id="calcScreen" aria-live="polite">0</div>
    <div class="calc-pad" id="calcPad"></div>
  `;

  const screen = root.querySelector('#calcScreen');
  const pad = root.querySelector('#calcPad');
  const histEl = root.querySelector('#calcHist');
  const modeBtn = root.querySelector('#calcMode');

  const layout = [
    ['mc', 'mr', 'm+', 'm−', '⌫'],
    ['sin', 'cos', 'tan', 'log', 'ln'],
    ['x²', '√', 'xʸ', '1/x', 'n!'],
    ['π', 'e', '(', ')', 'exp'],
    ['C', '±', '%', '÷', 'mod'],
    ['7', '8', '9', '×', 'Rand'],
    ['4', '5', '6', '−', 'Ans'],
    ['1', '2', '3', '+', '×10ˣ'],
    ['0', '.', '='],
  ];

  let inv = false;
  let lastAns = 0;

  for (const row of layout) {
    const rowEl = document.createElement('div');
    rowEl.className = 'calc-row';
    for (const key of row) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'calc-key';
      if (key === '0') btn.classList.add('calc-key-wide');
      if ('÷×−+='.includes(key) || key === 'mod' || key === 'xʸ') btn.classList.add('calc-key-op');
      if (['C', '±', '%', '⌫', 'mc', 'mr', 'm+', 'm−'].includes(key)) btn.classList.add('calc-key-fn');
      if (['sin', 'cos', 'tan', 'log', 'ln', 'x²', '√', '1/x', 'n!', 'π', 'e', 'exp', 'Rand', 'Ans', '×10ˣ', '(', ')'].includes(key)) {
        btn.classList.add('calc-key-sci');
      }
      btn.textContent = key;
      btn.dataset.key = key;
      rowEl.appendChild(btn);
    }
    pad.appendChild(rowEl);
  }

  // Add 2nd toggle in head area via mode-like button — put on first sci row by replacing unused
  // Insert 2nd button into header next to mode
  const invBtn = document.createElement('button');
  invBtn.type = 'button';
  invBtn.className = 'calc-mode calc-inv';
  invBtn.id = 'calcInv';
  invBtn.textContent = '2nd';
  invBtn.title = 'sin⁻¹ cos⁻¹ tan⁻¹';
  root.querySelector('.calc-head').appendChild(invBtn);

  function pushHist(line) {
    hist.unshift(line);
    if (hist.length > 4) hist.pop();
    histEl.innerHTML = hist.map((h) => `<div>${h}</div>`).join('');
  }

  function render() {
    const shown = display.length > 16 ? `${display.slice(0, 16)}…` : display;
    screen.textContent = shown;
  }

  function resetEq() {
    eqStreak = 0;
    timeCandidate = '';
  }

  function setDisplay(n) {
    display = formatNum(n);
    lastAns = Number.isFinite(n) ? n : lastAns;
    fresh = true;
  }

  function toRad(x) {
    return deg ? (x * Math.PI) / 180 : x;
  }

  function fromRad(x) {
    return deg ? (x * 180) / Math.PI : x;
  }

  function tryTimeUnlock() {
    if (!isUnlockPath() || typeof onUnlock !== 'function') return false;
    if (!currentTimeTokens().has(timeCandidate)) return false;
    if (eqStreak < 3) return false;
    onUnlock();
    return true;
  }

  function applyOp(nextOp) {
    const n = parseFloat(display);
    if (acc == null || op == null) {
      acc = n;
    } else {
      acc = compute(acc, n, op);
      display = formatNum(acc);
    }
    op = nextOp;
    fresh = true;
    resetEq();
    render();
  }

  function compute(a, b, operator) {
    switch (operator) {
      case '+': return a + b;
      case '−': return a - b;
      case '×': return a * b;
      case '÷': return b === 0 ? NaN : a / b;
      case 'mod': return b === 0 ? NaN : a % b;
      case 'xʸ': return a ** b;
      case '×10ˣ': return a * (10 ** b);
      default: return b;
    }
  }

  function unary(fn, label) {
    const n = parseFloat(display);
    const r = fn(n);
    pushHist(`${label}(${n}) = ${formatNum(r)}`);
    setDisplay(r);
    resetEq();
    render();
  }

  function factorial(n) {
    if (n < 0 || !Number.isInteger(n) || n > 170) return NaN;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }

  function updateInvLabels() {
    const map = inv
      ? { sin: 'sin⁻¹', cos: 'cos⁻¹', tan: 'tan⁻¹' }
      : { sin: 'sin', cos: 'cos', tan: 'tan' };
    for (const [k, label] of Object.entries(map)) {
      const btn = pad.querySelector(`button[data-key="${k}"]`);
      if (btn) btn.textContent = label;
    }
    invBtn.classList.toggle('is-on', inv);
  }

  function onKey(key) {
    if (key === '⌫') {
      if (fresh || display.length <= 1) {
        display = '0';
        fresh = true;
      } else {
        display = display.slice(0, -1);
      }
      resetEq();
      render();
      return;
    }

    if (key === 'C') {
      display = '0';
      acc = null;
      op = null;
      fresh = true;
      resetEq();
      render();
      return;
    }

    if (key === '±') {
      if (display !== '0' && display !== 'Error') {
        display = display.startsWith('-') ? display.slice(1) : `-${display}`;
      }
      resetEq();
      render();
      return;
    }

    if (key === '%') {
      setDisplay(parseFloat(display) / 100);
      resetEq();
      render();
      return;
    }

    if (key === 'mc') { memory = 0; return; }
    if (key === 'mr') {
      setDisplay(memory);
      fresh = true;
      render();
      return;
    }
    if (key === 'm+') { memory += parseFloat(display) || 0; return; }
    if (key === 'm−') { memory -= parseFloat(display) || 0; return; }

    if (key === 'π') { setDisplay(Math.PI); render(); resetEq(); return; }
    if (key === 'e') { setDisplay(Math.E); render(); resetEq(); return; }
    if (key === 'Ans') { setDisplay(lastAns); render(); resetEq(); return; }
    if (key === 'Rand') { setDisplay(Math.random()); render(); resetEq(); return; }

    if (key === 'sin') {
      unary(
        (x) => (inv ? fromRad(Math.asin(x)) : Math.sin(toRad(x))),
        inv ? 'sin⁻¹' : 'sin',
      );
      return;
    }
    if (key === 'cos') {
      unary(
        (x) => (inv ? fromRad(Math.acos(x)) : Math.cos(toRad(x))),
        inv ? 'cos⁻¹' : 'cos',
      );
      return;
    }
    if (key === 'tan') {
      unary(
        (x) => (inv ? fromRad(Math.atan(x)) : Math.tan(toRad(x))),
        inv ? 'tan⁻¹' : 'tan',
      );
      return;
    }
    if (key === 'log') { unary((x) => Math.log10(x), 'log'); return; }
    if (key === 'ln') { unary((x) => Math.log(x), 'ln'); return; }
    if (key === '√') { unary((x) => Math.sqrt(x), '√'); return; }
    if (key === 'x²') { unary((x) => x * x, 'sqr'); return; }
    if (key === '1/x') { unary((x) => (x === 0 ? NaN : 1 / x), '1/x'); return; }
    if (key === 'n!') { unary((x) => factorial(x), 'n!'); return; }
    if (key === 'exp') { unary((x) => Math.exp(x), 'exp'); return; }

    if (key === '(' || key === ')') {
      // Visual only for cover — no expression parser; ignore
      return;
    }

    if (key === 'xʸ' || key === '×10ˣ' || key === 'mod' || '÷×−+'.includes(key)) {
      applyOp(key);
      return;
    }

    if (key === '.') {
      if (fresh) {
        display = '0.';
        fresh = false;
      } else if (!display.includes('.')) {
        display += '.';
      }
      resetEq();
      render();
      return;
    }

    if (key >= '0' && key <= '9') {
      if (fresh || display === '0' || display === 'Error') {
        display = key;
        fresh = false;
      } else if (display.length < 18) {
        display += key;
      }
      resetEq();
      render();
      return;
    }

    if (key === '=') {
      if (eqStreak === 0) {
        timeCandidate = display.replace(/=+$/, '');
      }
      if (
        isUnlockPath()
        && /^\d{1,2}\.\d{2}$/.test(timeCandidate)
        && (eqStreak > 0 || display.replace(/=+$/, '') === timeCandidate)
      ) {
        eqStreak += 1;
        display = `${timeCandidate}${'='.repeat(eqStreak)}`;
        render();
        if (tryTimeUnlock()) return;
        fresh = true;
        return;
      }

      const n = parseFloat(display);
      if (acc != null && op) {
        const r = compute(acc, n, op);
        pushHist(`${acc} ${op} ${n} = ${formatNum(r)}`);
        setDisplay(r);
        acc = null;
        op = null;
      }
      fresh = true;
      resetEq();
      render();
    }
  }

  pad.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-key]');
    if (!btn) return;
    onKey(btn.dataset.key);
  }, { signal });

  modeBtn.addEventListener('click', () => {
    deg = !deg;
    modeBtn.textContent = deg ? 'DEG' : 'RAD';
    modeBtn.classList.toggle('is-rad', !deg);
  }, { signal });

  invBtn.addEventListener('click', () => {
    inv = !inv;
    updateInvLabels();
  }, { signal });

  window.addEventListener('keydown', (e) => {
    if (root.hidden) return;
    const map = {
      Enter: '=',
      '=': '=',
      Escape: 'C',
      Backspace: '⌫',
      '*': '×',
      '/': '÷',
      '-': '−',
      '+': '+',
    };
    if (map[e.key]) {
      e.preventDefault();
      onKey(map[e.key]);
      return;
    }
    if (/^[0-9.]$/.test(e.key)) {
      e.preventDefault();
      onKey(e.key);
    }
  }, { signal });

  render();
}
