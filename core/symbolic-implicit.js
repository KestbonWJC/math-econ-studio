// core/symbolic-implicit.js
// Symbolic Implicit & Logarithmic Differentiation Engine + Complete Unit 12 Lesson Library
// Designed for step-by-step pedagogical algebra demonstrations where y = f(x) is treated
// as an independent inner function layer (composite function) and never pops the answer early.

const EPS = 1e-9;

const TRIG_FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'cosec']);
const FUNC_ALIASES = {
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  cot: 'cot',
  sec: 'sec',
  cosec: 'cosec',
  csc: 'cosec',
  asin: 'asin',
  arcsin: 'asin',
  acos: 'acos',
  arccos: 'acos',
  atan: 'atan',
  arctan: 'atan',
  ln: 'ln',
  log: 'ln',
  exp: 'exp',
  sqrt: 'sqrt',
  abs: 'abs',
};

// ============================================================
// AST Constructors
// ============================================================

export const num = (value) => ({ kind: 'num', value });
export const symConst = (symbol, value) => ({ kind: 'const', symbol, value });
export const varX = () => ({ kind: 'var', name: 'x' });
export const varY = () => ({ kind: 'varY' });
export const varParam = (name) => ({ kind: 'param', name }); // e.g., constant parameter 'a'
export const dydxNode = () => ({ kind: 'dydx' });
export const neg = (arg) => ({ kind: 'neg', arg });
export const bin = (op, left, right) => ({ kind: 'bin', op, left, right });
export const call = (name, arg) => ({ kind: 'call', name, arg });
export const diffOp = (arg) => ({ kind: 'diff', arg });
export const eqNode = (left, right) => ({ kind: 'eq', left, right });
export const pmNode = (arg) => ({ kind: 'pm', arg }); // ± arg
export const textMath = (text, accent = null) => ({ kind: 'text', text, accent });
export const piecewiseNode = (lhs, clauses) => ({ kind: 'piecewise', lhs, clauses }); // clauses: [{ expr, cond }]
export const multiLineNode = (lines) => ({ kind: 'multiline', lines }); // array of AST nodes stacked vertically

export function fmtNum(v) {
  if (!Number.isFinite(v)) return '—';
  if (Math.abs(v) < 1e-10) return '0';
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  return String(Number(v.toFixed(4)));
}

export function cloneAst(n) {
  if (!n || typeof n !== 'object') return n;
  if (Array.isArray(n)) return n.map(cloneAst);
  const out = {};
  for (const [k, v] of Object.entries(n)) out[k] = cloneAst(v);
  return out;
}

export function containsY(n) {
  if (!n) return false;
  if (n.kind === 'varY' || n.kind === 'dydx') return true;
  if (n.arg && containsY(n.arg)) return true;
  if (n.left && containsY(n.left)) return true;
  if (n.right && containsY(n.right)) return true;
  return false;
}

export function containsX(n) {
  if (!n) return false;
  if (n.kind === 'var') return true;
  if (n.arg && containsX(n.arg)) return true;
  if (n.left && containsX(n.left)) return true;
  if (n.right && containsX(n.right)) return true;
  return false;
}

export function containsDydx(n) {
  if (!n) return false;
  if (n.kind === 'dydx') return true;
  if (n.arg && containsDydx(n.arg)) return true;
  if (n.left && containsDydx(n.left)) return true;
  if (n.right && containsDydx(n.right)) return true;
  return false;
}

function isNum(n, val) {
  return n && n.kind === 'num' && Math.abs(n.value - val) < EPS;
}

function isZero(n) {
  return isNum(n, 0);
}

function isOne(n) {
  return isNum(n, 1);
}

function isNegOne(n) {
  return (n && n.kind === 'num' && Math.abs(n.value + 1) < EPS) ||
    (n && n.kind === 'neg' && isOne(n.arg));
}

function isConstE(n) {
  return n && n.kind === 'const' && n.symbol === 'e';
}

// ============================================================
// Recursive-Descent Parser for Expressions & Equations in (x, y, a)
// Supports implicit multiplication: 2xy, 3y^2, x sin(y), e^(xy), ln(x+y), sin^-1(x)
// ============================================================

function tokenize(raw) {
  const src = String(raw || '')
    .replace(/−|–|—/g, '-')
    .replace(/×|·/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/π/g, 'pi')
    .replace(/√/g, 'sqrt')
    .trim();

  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const str = src.slice(i, j);
      const val = parseFloat(str);
      if (!Number.isFinite(val)) throw new Error(`Invalid number: ${str}`);
      tokens.push({ type: 'num', value: val, text: str });
      i = j;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < src.length && /[a-zA-Z]/.test(src[j])) j++;
      const word = src.slice(i, j);
      const lower = word.toLowerCase();
      if (FUNC_ALIASES[lower]) {
        tokens.push({ type: 'func', name: FUNC_ALIASES[lower], text: word });
      } else if (lower === 'pi') {
        tokens.push({ type: 'const', symbol: 'π', value: Math.PI, text: word });
      } else {
        // Split implicit variable chains like "xy", "ey", "ax"
        for (let k = 0; k < word.length; k++) {
          const c = word[k].toLowerCase();
          if (c === 'x') tokens.push({ type: 'varX', text: 'x' });
          else if (c === 'y') tokens.push({ type: 'varY', text: 'y' });
          else if (c === 'e') tokens.push({ type: 'const', symbol: 'e', value: Math.E, text: 'e' });
          else if (c === 'a') tokens.push({ type: 'param', name: 'a', text: 'a' });
          else throw new Error(`Unknown identifier "${word}"`);
        }
      }
      i = j;
      continue;
    }
    if ('+-*/^()='.includes(ch)) {
      tokens.push({ type: ch, text: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character "${ch}"`);
  }

  // Insert implicit '*' between adjacent multiplicative atoms
  const out = [];
  const isValueEnd = (t) =>
    t.type === 'num' || t.type === 'varX' || t.type === 'varY' ||
    t.type === 'const' || t.type === 'param' || t.type === ')';
  const isValueStart = (t) =>
    t.type === 'num' || t.type === 'varX' || t.type === 'varY' ||
    t.type === 'const' || t.type === 'param' || t.type === 'func' || t.type === '(';

  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    const isFuncPowArg =
      (cur.type === '(' || cur.type === 'varX' || cur.type === 'varY') &&
      prev &&
      prev.type === 'num' &&
      (
        (out.length >= 3 && out[out.length - 3].type === 'func' && out[out.length - 2].type === '^') ||
        (out.length >= 4 && out[out.length - 4].type === 'func' && out[out.length - 3].type === '^' && out[out.length - 2].type === '-')
      );
    if (out.length > 0 && isValueEnd(prev) && isValueStart(cur) && !isFuncPowArg) {
      out.push({ type: '*', text: '*' });
    }
    out.push(cur);
  }
  return out;
}

export function parseExprXY(str) {
  const tokens = tokenize(str);
  if (!tokens.length) throw new Error('Empty expression');
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const next = () => tokens[pos++] || null;

  function parseAdd() {
    let left = parseMul();
    while (peek() && (peek().type === '+' || peek().type === '-')) {
      const op = next().type;
      const right = parseMul();
      left = bin(op, left, right);
    }
    return left;
  }

  function parseMul() {
    let left = parseUnary();
    while (peek() && (peek().type === '*' || peek().type === '/')) {
      const op = next().type;
      const right = parseUnary();
      left = bin(op, left, right);
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === '+') {
      next();
      return parseUnary();
    }
    if (peek() && peek().type === '-') {
      next();
      const inner = parseUnary();
      if (inner.kind === 'num') return num(-inner.value);
      return neg(inner);
    }
    return parsePow();
  }

  function parsePow() {
    let base = parsePrimary();
    if (peek() && peek().type === '^') {
      next();
      const exp = parseUnary();
      base = bin('^', base, exp);
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');
    if (t.type === 'num') {
      next();
      return num(t.value);
    }
    if (t.type === 'varX') {
      next();
      return varX();
    }
    if (t.type === 'varY') {
      next();
      return varY();
    }
    if (t.type === 'param') {
      next();
      return varParam(t.name);
    }
    if (t.type === 'const') {
      next();
      return symConst(t.symbol, t.value);
    }
    if (t.type === 'func') {
      next();
      let fnName = t.name;
      let shorthandPow = null;

      // Support sin^-1(x) and sin^2(y)
      if (peek() && peek().type === '^') {
        next();
        const expNode = parseUnary();
        if (isNegOne(expNode) && TRIG_FUNCS.has(fnName)) {
          const invMap = { sin: 'asin', cos: 'acos', tan: 'atan', cot: 'acot', sec: 'asec', cosec: 'acsc' };
          fnName = invMap[fnName] || fnName;
        } else {
          shorthandPow = expNode;
        }
      }

      let arg;
      if (peek() && peek().type === '(') {
        next();
        arg = parseAdd();
        if (!peek() || peek().type !== ')') throw new Error(`Missing ")" after ${fnName}(`);
        next();
      } else {
        arg = parsePow();
      }
      let node = fnName === 'exp' ? bin('^', symConst('e', Math.E), arg) : call(fnName, arg);
      if (shorthandPow) node = bin('^', node, shorthandPow);
      return node;
    }
    if (t.type === '(') {
      next();
      const inner = parseAdd();
      if (!peek() || peek().type !== ')') throw new Error('Missing closing ")"');
      next();
      return inner;
    }
    throw new Error(`Unexpected token "${t.text}"`);
  }

  const ast = parseAdd();
  if (pos < tokens.length) throw new Error(`Unexpected "${tokens[pos].text}"`);
  return ast;
}

export function parseEquationXY(raw) {
  const s = String(raw || '').trim();
  const parts = s.split('=');
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) {
    throw new Error('Please enter an equation with one "=" sign (e.g. y^2 - x = 0 or xy + e^y = x^3)');
  }
  return eqNode(parseExprXY(parts[0]), parseExprXY(parts[1]));
}

// ============================================================
// Numeric Evaluation F(x, y) for Implicit Curve Plotting & Verification
// ============================================================

export function evalAstXY(node, x, y, a = 2) {
  if (!node) return NaN;
  switch (node.kind) {
    case 'num': return node.value;
    case 'const': return node.value;
    case 'var': return x;
    case 'varY': return y;
    case 'param': return a;
    case 'neg': return -evalAstXY(node.arg, x, y, a);
    case 'eq': return evalAstXY(node.left, x, y, a) - evalAstXY(node.right, x, y, a);
    case 'call': {
      const v = evalAstXY(node.arg, x, y, a);
      switch (node.name) {
        case 'sin': return Math.sin(v);
        case 'cos': return Math.cos(v);
        case 'tan': return Math.tan(v);
        case 'cot': return Math.abs(Math.sin(v)) < 1e-9 ? NaN : Math.cos(v) / Math.sin(v);
        case 'sec': return Math.abs(Math.cos(v)) < 1e-9 ? NaN : 1 / Math.cos(v);
        case 'cosec': return Math.abs(Math.sin(v)) < 1e-9 ? NaN : 1 / Math.sin(v);
        case 'asin': return Math.abs(v) <= 1 ? Math.asin(v) : NaN;
        case 'acos': return Math.abs(v) <= 1 ? Math.acos(v) : NaN;
        case 'atan': return Math.atan(v);
        case 'ln': return v > 0 ? Math.log(v) : NaN;
        case 'exp': return Math.exp(v);
        case 'sqrt': return v >= 0 ? Math.sqrt(v) : NaN;
        case 'abs': return Math.abs(v);
        default: return NaN;
      }
    }
    case 'bin': {
      const l = evalAstXY(node.left, x, y, a);
      const r = evalAstXY(node.right, x, y, a);
      if (node.op === '+') return l + r;
      if (node.op === '-') return l - r;
      if (node.op === '*') return l * r;
      if (node.op === '/') return Math.abs(r) < 1e-12 ? NaN : l / r;
      if (node.op === '^') {
        if (l < 0 && Number.isInteger(r)) return Math.pow(l, r);
        return Math.pow(l, r);
      }
      return NaN;
    }
    default: return NaN;
  }
}

export function numericalImplicitSlope(eqAst, x, y, a = 2) {
  const h = 1e-5;
  const f = (xx, yy) => evalAstXY(eqAst, xx, yy, a);
  const fx = (f(x + h, y) - f(x - h, y)) / (2 * h);
  const fy = (f(x, y + h) - f(x, y - h)) / (2 * h);
  if (!Number.isFinite(fx) || !Number.isFinite(fy) || Math.abs(fy) < 1e-8) return NaN;
  return -fx / fy;
}

// ============================================================
// AST Simplification
// ============================================================

export function simplify(node) {
  if (!node) return node;
  if (node.kind === 'num' || node.kind === 'const' || node.kind === 'var' || node.kind === 'varY' || node.kind === 'dydx' || node.kind === 'param') {
    return node;
  }
  if (node.kind === 'eq') {
    return eqNode(simplify(node.left), simplify(node.right));
  }
  if (node.kind === 'diff') {
    return diffOp(simplify(node.arg));
  }
  if (node.kind === 'neg') {
    const a = simplify(node.arg);
    if (isZero(a)) return num(0);
    if (a.kind === 'num') return num(-a.value);
    if (a.kind === 'neg') return a.arg;
    if (a.kind === 'bin' && a.op === '*' && a.left.kind === 'num') {
      return simplify(bin('*', num(-a.left.value), a.right));
    }
    return neg(a);
  }
  if (node.kind === 'call') {
    return call(node.name, simplify(node.arg));
  }
  if (node.kind === 'bin') {
    const l = simplify(node.left);
    const r = simplify(node.right);
    const op = node.op;

    if (op === '+') {
      if (isZero(l)) return r;
      if (isZero(r)) return l;
      if (l.kind === 'num' && r.kind === 'num') return num(l.value + r.value);
      if (r.kind === 'neg') return simplify(bin('-', l, r.arg));
      if (r.kind === 'num' && r.value < 0) return simplify(bin('-', l, num(-r.value)));
      return bin('+', l, r);
    }
    if (op === '-') {
      if (isZero(r)) return l;
      if (isZero(l)) return simplify(neg(r));
      if (l.kind === 'num' && r.kind === 'num') return num(l.value - r.value);
      if (r.kind === 'neg') return simplify(bin('+', l, r.arg));
      if (r.kind === 'num' && r.value < 0) return simplify(bin('+', l, num(-r.value)));
      return bin('-', l, r);
    }
    if (op === '*') {
      if (isZero(l) || isZero(r)) return num(0);
      if (isOne(l)) return r;
      if (isOne(r)) return l;
      if (isNegOne(l)) return simplify(neg(r));
      if (isNegOne(r)) return simplify(neg(l));
      if (l.kind === 'num' && r.kind === 'num') return num(l.value * r.value);
      if (r.kind === 'num' && l.kind !== 'num') return simplify(bin('*', r, l));
      // Combine numeric coefficients: c1 * (c2 * expr) => (c1*c2) * expr
      if (l.kind === 'num' && r.kind === 'bin' && r.op === '*' && r.left.kind === 'num') {
        return simplify(bin('*', num(l.value * r.left.value), r.right));
      }
      if (l.kind === 'neg' && r.kind === 'neg') return simplify(bin('*', l.arg, r.arg));
      if (l.kind === 'neg') return simplify(neg(bin('*', l.arg, r)));
      if (r.kind === 'neg') return simplify(neg(bin('*', l, r.arg)));
      // Keep dy/dx on the right: (dy/dx) * A => A * (dy/dx)
      if (l.kind === 'dydx' && r.kind !== 'dydx') return simplify(bin('*', r, l));
      // (A * dy/dx) * B => (A * B) * dy/dx
      if (l.kind === 'bin' && l.op === '*' && l.right.kind === 'dydx') {
        return simplify(bin('*', bin('*', l.left, r), dydxNode()));
      }
      if (r.kind === 'bin' && r.op === '*' && r.right.kind === 'dydx') {
        return simplify(bin('*', bin('*', l, r.left), dydxNode()));
      }
      // (a / b) * (dy/dx) stays clean
      return bin('*', l, r);
    }
    if (op === '/') {
      if (isZero(l)) return num(0);
      if (isOne(r)) return l;
      if (isNegOne(r)) return simplify(neg(l));
      if (l.kind === 'num' && r.kind === 'num') {
        if (l.value % r.value === 0) return num(l.value / r.value);
      }
      return bin('/', l, r);
    }
    if (op === '^') {
      if (isZero(r)) return num(1);
      if (isOne(r)) return l;
      if (isZero(l)) return num(0);
      if (isOne(l)) return num(1);
      if (l.kind === 'num' && r.kind === 'num') {
        const p = Math.pow(l.value, r.value);
        if (Number.isInteger(p) && Math.abs(p) < 1e6) return num(p);
      }
      return bin('^', l, r);
    }
  }
  return node;
}

// ============================================================
// Term-Splitting, Symbolic Implicit Differentiation w.r.t. x (treating y = f(x))
// ============================================================

function flattenSum(node, sign = 1, acc = []) {
  if (!node) return acc;
  if (node.kind === 'bin' && node.op === '+') {
    flattenSum(node.left, sign, acc);
    flattenSum(node.right, sign, acc);
  } else if (node.kind === 'bin' && node.op === '-') {
    flattenSum(node.left, sign, acc);
    flattenSum(node.right, -sign, acc);
  } else if (node.kind === 'neg') {
    flattenSum(node.arg, -sign, acc);
  } else {
    acc.push({ sign, node });
  }
  return acc;
}

function normalizeTermSign(t) {
  let sign = t.sign;
  let node = t.node;
  if (node.kind === 'neg') {
    sign *= -1;
    node = node.arg;
  } else if (node.kind === 'num' && node.value < 0) {
    sign *= -1;
    node = num(-node.value);
  } else if (node.kind === 'bin' && node.op === '*' && node.left.kind === 'num' && node.left.value < 0) {
    sign *= -1;
    node = simplify(bin('*', num(-node.left.value), node.right));
  }
  return { sign, node };
}

function buildSum(terms, preferPositiveFirst = false) {
  const nonZero = terms
    .filter((t) => t && !isZero(t.node))
    .map(normalizeTermSign);
  if (nonZero.length === 0) return num(0);
  const ordered = preferPositiveFirst
    ? [...nonZero.filter((t) => t.sign > 0), ...nonZero.filter((t) => t.sign < 0)]
    : nonZero;
  let cur = ordered[0].sign < 0 ? simplify(neg(ordered[0].node)) : ordered[0].node;
  for (let i = 1; i < ordered.length; i++) {
    const t = ordered[i];
    cur = t.sign < 0 ? bin('-', cur, t.node) : bin('+', cur, t.node);
  }
  return cur;
}

/**
 * Differentiates an AST node with respect to x, treating y = f(x) via Chain Rule.
 * Records rules used and composite-layer decompositions along the way.
 */
function diffWRTx(node, meta = { rules: new Set(), details: [] }) {
  if (!node) return num(0);
  if (node.kind === 'num' || node.kind === 'const' || node.kind === 'param') {
    meta.rules.add('constant');
    return num(0);
  }
  if (node.kind === 'var') {
    meta.rules.add('power');
    return num(1);
  }
  if (node.kind === 'varY') {
    meta.rules.add('implicit_y');
    return dydxNode();
  }
  if (node.kind === 'neg') {
    return simplify(neg(diffWRTx(node.arg, meta)));
  }
  if (node.kind === 'bin') {
    const { op, left, right } = node;
    if (op === '+' || op === '-') {
      meta.rules.add('sum_diff');
      return simplify(bin(op, diffWRTx(left, meta), diffWRTx(right, meta)));
    }
    if (op === '*') {
      const lHasVar = containsX(left) || containsY(left);
      const rHasVar = containsX(right) || containsY(right);
      if (!lHasVar) {
        return simplify(bin('*', cloneAst(left), diffWRTx(right, meta)));
      }
      if (!rHasVar) {
        return simplify(bin('*', cloneAst(right), diffWRTx(left, meta)));
      }
      meta.rules.add('product');
      const dl = diffWRTx(left, meta);
      const dr = diffWRTx(right, meta);
      return simplify(bin('+', bin('*', dl, cloneAst(right)), bin('*', cloneAst(left), dr)));
    }
    if (op === '/') {
      const rHasVar = containsX(right) || containsY(right);
      if (!rHasVar) {
        return simplify(bin('/', diffWRTx(left, meta), cloneAst(right)));
      }
      meta.rules.add('quotient');
      const dl = diffWRTx(left, meta);
      const dr = diffWRTx(right, meta);
      return simplify(
        bin('/', bin('-', bin('*', dl, cloneAst(right)), bin('*', cloneAst(left), dr)), bin('^', cloneAst(right), num(2)))
      );
    }
    if (op === '^') {
      const baseHasVar = containsX(left) || containsY(left);
      const expHasVar = containsX(right) || containsY(right);
      if (!baseHasVar && !expHasVar) return num(0);
      // Power rule + Chain Rule: u^n => n * u^(n-1) * u'
      if (baseHasVar && !expHasVar) {
        meta.rules.add('power');
        const du = diffWRTx(left, meta);
        if (containsY(left) || left.kind !== 'var') meta.rules.add('chain');
        const newExp = right.kind === 'num' ? num(right.value - 1) : bin('-', cloneAst(right), num(1));
        return simplify(bin('*', bin('*', cloneAst(right), bin('^', cloneAst(left), newExp)), du));
      }
      // Exponential rule + Chain Rule: e^u => e^u * u' or a^u => a^u * ln(a) * u'
      if (!baseHasVar && expHasVar) {
        meta.rules.add('exp');
        const du = diffWRTx(right, meta);
        if (containsY(right) || right.kind !== 'var') meta.rules.add('chain');
        if (isConstE(left)) {
          return simplify(bin('*', cloneAst(node), du));
        }
        return simplify(bin('*', bin('*', cloneAst(node), call('ln', cloneAst(left))), du));
      }
      // General u(x)^v(x) => u^v * (v' ln(u) + v * u' / u)
      meta.rules.add('log_diff');
      const du = diffWRTx(left, meta);
      const dv = diffWRTx(right, meta);
      const inner = bin('+', bin('*', dv, call('ln', cloneAst(left))), bin('/', bin('*', cloneAst(right), du), cloneAst(left)));
      return simplify(bin('*', cloneAst(node), inner));
    }
  }
  if (node.kind === 'call') {
    const u = node.arg;
    const du = diffWRTx(u, meta);
    if (containsY(u) || u.kind !== 'var') meta.rules.add('chain');
    switch (node.name) {
      case 'sin':
        meta.rules.add('trig');
        return simplify(bin('*', call('cos', cloneAst(u)), du));
      case 'cos':
        meta.rules.add('trig');
        return simplify(bin('*', neg(call('sin', cloneAst(u))), du));
      case 'tan':
        meta.rules.add('trig');
        return simplify(bin('*', bin('^', call('sec', cloneAst(u)), num(2)), du));
      case 'cot':
        meta.rules.add('trig');
        return simplify(bin('*', neg(bin('^', call('cosec', cloneAst(u)), num(2))), du));
      case 'sec':
        meta.rules.add('trig');
        return simplify(bin('*', bin('*', call('sec', cloneAst(u)), call('tan', cloneAst(u))), du));
      case 'cosec':
        meta.rules.add('trig');
        return simplify(bin('*', neg(bin('*', call('cosec', cloneAst(u)), call('cot', cloneAst(u)))), du));
      case 'ln':
        meta.rules.add('log');
        return simplify(bin('*', bin('/', num(1), cloneAst(u)), du));
      case 'sqrt':
        meta.rules.add('power');
        return simplify(bin('*', bin('/', num(1), bin('*', num(2), call('sqrt', cloneAst(u)))), du));
      case 'asin':
        meta.rules.add('inv_trig');
        return simplify(bin('*', bin('/', num(1), call('sqrt', bin('-', num(1), bin('^', cloneAst(u), num(2))))), du));
      case 'acos':
        meta.rules.add('inv_trig');
        return simplify(bin('*', bin('/', num(-1), call('sqrt', bin('-', num(1), bin('^', cloneAst(u), num(2))))), du));
      case 'atan':
        meta.rules.add('inv_trig');
        return simplify(bin('*', bin('/', num(1), bin('+', num(1), bin('^', cloneAst(u), num(2)))), du));
      default:
        return num(0);
    }
  }
  return num(0);
}

/**
 * Expands products where one factor is a sum containing dy/dx so we can cleanly separate
 * terms with dy/dx from terms without dy/dx: e.g. e^(xy)*(y + x*dy/dx) => y*e^(xy) + x*e^(xy)*dy/dx.
 */
function expandLinearDydx(node) {
  if (!node) return node;
  if (node.kind === 'neg') {
    const inner = expandLinearDydx(node.arg);
    if (inner.kind === 'bin' && (inner.op === '+' || inner.op === '-')) {
      return simplify(bin(inner.op === '+' ? '-' : '+', neg(inner.left), inner.right));
    }
    return simplify(neg(inner));
  }
  if (node.kind === 'bin' && (node.op === '+' || node.op === '-')) {
    return simplify(bin(node.op, expandLinearDydx(node.left), expandLinearDydx(node.right)));
  }
  if (node.kind === 'bin' && node.op === '*') {
    const l = expandLinearDydx(node.left);
    const r = expandLinearDydx(node.right);
    if (r.kind === 'bin' && (r.op === '+' || r.op === '-') && containsDydx(r)) {
      return simplify(bin(r.op, expandLinearDydx(bin('*', cloneAst(l), r.left)), expandLinearDydx(bin('*', cloneAst(l), r.right))));
    }
    if (l.kind === 'bin' && (l.op === '+' || l.op === '-') && containsDydx(l)) {
      return simplify(bin(l.op, expandLinearDydx(bin('*', l.left, cloneAst(r))), expandLinearDydx(bin('*', l.right, cloneAst(r)))));
    }
    return simplify(bin('*', l, r));
  }
  if (node.kind === 'bin' && node.op === '/') {
    const l = expandLinearDydx(node.left);
    const r = expandLinearDydx(node.right);
    if (l.kind === 'bin' && (l.op === '+' || l.op === '-') && containsDydx(l)) {
      return simplify(bin(l.op, bin('/', l.left, cloneAst(r)), bin('/', l.right, cloneAst(r))));
    }
    return simplify(bin('/', l, r));
  }
  return node;
}

/**
 * Splits a single multiplicative term into { coeff, hasDydx }.
 * Assumes dy/dx appears at most linearly.
 */
function extractDydxCoeff(node) {
  if (!containsDydx(node)) return { hasDydx: false, coeff: node };
  if (node.kind === 'dydx') return { hasDydx: true, coeff: num(1) };
  if (node.kind === 'neg') {
    const inner = extractDydxCoeff(node.arg);
    return { hasDydx: inner.hasDydx, coeff: simplify(neg(inner.coeff)) };
  }
  if (node.kind === 'bin' && node.op === '*') {
    if (containsDydx(node.right)) {
      const r = extractDydxCoeff(node.right);
      return { hasDydx: true, coeff: simplify(bin('*', cloneAst(node.left), r.coeff)) };
    }
    if (containsDydx(node.left)) {
      const l = extractDydxCoeff(node.left);
      return { hasDydx: true, coeff: simplify(bin('*', l.coeff, cloneAst(node.right))) };
    }
  }
  if (node.kind === 'bin' && node.op === '/') {
    if (containsDydx(node.left)) {
      const l = extractDydxCoeff(node.left);
      return { hasDydx: true, coeff: simplify(bin('/', l.coeff, cloneAst(node.right))) };
    }
  }
  return { hasDydx: true, coeff: num(1) };
}

// ============================================================
// Composite Layer Inspector: Extracts every y-term for the "y = f(x) 剥洋葱" X-Ray Card
// ============================================================

export function astToInlineText(node, xray = false) {
  if (!node) return '';
  switch (node.kind) {
    case 'num': return fmtNum(node.value);
    case 'const': return node.symbol;
    case 'var': return 'x';
    case 'varY': return xray ? 'f(x)' : 'y';
    case 'param': return node.name;
    case 'dydx': return xray ? "f'(x)" : 'dy/dx';
    case 'neg': return `−${astToInlineText(node.arg, xray)}`;
    case 'call': {
      const fn = node.name === 'asin' ? 'sin⁻¹' : node.name === 'acos' ? 'cos⁻¹' : node.name === 'atan' ? 'tan⁻¹' : node.name === 'sqrt' ? '√' : node.name;
      return `${fn}(${astToInlineText(node.arg, xray)})`;
    }
    case 'bin': {
      const l = astToInlineText(node.left, xray);
      const r = astToInlineText(node.right, xray);
      if (node.op === '+') return `${l} + ${r}`;
      if (node.op === '-') return `${l} − ${r}`;
      if (node.op === '/') return `${l}/${r}`;
      if (node.op === '^') {
        const base = (node.left.kind === 'bin' || node.left.kind === 'neg') ? `(${l})` : (xray && node.left.kind === 'varY' ? '[f(x)]' : l);
        const supMap = { '2': '²', '3': '³', '4': '⁴' };
        if (supMap[r]) return `${base}${supMap[r]}`;
        return `${base}^(${r})`;
      }
      if (node.op === '*') {
        if (node.left.kind === 'num' && (node.right.kind === 'var' || node.right.kind === 'varY')) return `${l}${r}`;
        if (node.left.kind === 'var' && node.right.kind === 'varY' && !xray) return 'xy';
        return `${l}·${r}`;
      }
      return `${l} ${node.op} ${r}`;
    }
    default: return '';
  }
}

export function extractYLayersFromEquation(eqAst) {
  const layers = [];
  const seen = new Set();

  function addLayer(item) {
    const key = `${item.kind}|${item.termStr}`;
    if (seen.has(key)) return;
    seen.add(key);
    layers.push(item);
  }

  function inspectTerm(node) {
    if (!node || !containsY(node)) return;
    if (node.kind === 'neg') { inspectTerm(node.arg); return; }
    if (node.kind === 'bin' && (node.op === '+' || node.op === '-')) {
      inspectTerm(node.left);
      inspectTerm(node.right);
      return;
    }
    // Strip leading numeric coefficient (e.g. 2xy -> inspect xy, 3y^2 -> inspect y^2)
    if (node.kind === 'bin' && node.op === '*' && !containsX(node.left) && !containsY(node.left)) {
      inspectTerm(node.right);
      return;
    }
    if (node.kind === 'bin' && node.op === '*' && !containsX(node.right) && !containsY(node.right)) {
      inspectTerm(node.left);
      return;
    }

    // 1. Plain y
    if (node.kind === 'varY') {
      addLayer({
        kind: 'direct',
        termStr: 'y',
        xrayStr: 'f(x)',
        ruleEn: 'Direct y = f(x)',
        ruleBi: '隐函数本体 y = f(x)',
        outerEn: 'Identity: □ → 1',
        outerBi: '直接求导：y → dy/dx',
        innerEn: 'Inner: y = f(x) → dy/dx',
        innerBi: '本质：d/dx[f(x)] = f′(x)',
        resultY: 'dy/dx',
        resultFx: "f'(x)",
      });
      return;
    }

    // 2. Power of y: y^n
    if (node.kind === 'bin' && node.op === '^' && node.left.kind === 'varY' && node.right.kind === 'num') {
      const n = node.right.value;
      const nStr = fmtNum(n);
      const nm1 = n - 1;
      const powText = nm1 === 1 ? 'y' : (nm1 === 2 ? 'y²' : `y^${fmtNum(nm1)}`);
      const powFx = nm1 === 1 ? 'f(x)' : (nm1 === 2 ? '[f(x)]²' : `[f(x)]^${fmtNum(nm1)}`);
      addLayer({
        kind: 'chain',
        termStr: astToInlineText(node, false),
        xrayStr: astToInlineText(node, true),
        ruleEn: 'Chain Rule (Power)',
        ruleBi: '链式法则 · 幂函数复合',
        outerEn: `Outer: (□)^${nStr} → ${nStr}□${nm1 === 1 ? '' : (nm1 === 2 ? '²' : `^${fmtNum(nm1)}`)}`,
        outerBi: `外层 (□)^${nStr} 求导 → ${nStr}□${nm1 === 1 ? '' : (nm1 === 2 ? '²' : `^${fmtNum(nm1)}`)}`,
        innerEn: 'Inner: y = f(x) → · dy/dx',
        innerBi: '内层 y = f(x) 求导 → × dy/dx',
        resultY: `${nStr}${powText} · dy/dx`,
        resultFx: `${nStr}${powFx} · f'(x)`,
      });
      return;
    }

    // 3. Exponential e^u where u contains y
    if (node.kind === 'bin' && node.op === '^' && isConstE(node.left) && containsY(node.right)) {
      const uY = astToInlineText(node.right, false);
      const uFx = astToInlineText(node.right, true);
      const du = diffWRTx(node.right, { rules: new Set(), details: [] });
      addLayer({
        kind: 'chain',
        termStr: astToInlineText(node, false),
        xrayStr: astToInlineText(node, true),
        ruleEn: 'Chain Rule (Exp)',
        ruleBi: '链式法则 · 指数复合',
        outerEn: `Outer: e^(□) → e^(${uY})`,
        outerBi: `外层 e^(□) 求导 → e^(${uY})`,
        innerEn: `Inner: u = ${uY} → · (${astToInlineText(du, false)})`,
        innerBi: `内层 ${uY} 对 x 求导 → × (${astToInlineText(du, false)})`,
        resultY: `e^(${uY}) · (${astToInlineText(du, false)})`,
        resultFx: `e^(${uFx}) · (${astToInlineText(du, true)})`,
      });
      return;
    }

    // 4. Function call f(u) where u contains y: sin(y), cos(y), ln(y), ln(x+y)...
    if (node.kind === 'call' && containsY(node.arg)) {
      const fn = node.name;
      const uY = astToInlineText(node.arg, false);
      const uFx = astToInlineText(node.arg, true);
      const du = diffWRTx(node.arg, { rules: new Set(), details: [] });
      const duY = astToInlineText(du, false);
      const duFx = astToInlineText(du, true);
      const outerMap = {
        sin: { en: `Outer: sin(□) → cos(${uY})`, bi: `外层 sin(□) 求导 → cos(${uY})`, resY: `cos(${uY})`, resFx: `cos(${uFx})` },
        cos: { en: `Outer: cos(□) → −sin(${uY})`, bi: `外层 cos(□) 求导 → −sin(${uY})`, resY: `−sin(${uY})`, resFx: `−sin(${uFx})` },
        tan: { en: `Outer: tan(□) → sec²(${uY})`, bi: `外层 tan(□) 求导 → sec²(${uY})`, resY: `sec²(${uY})`, resFx: `sec²(${uFx})` },
        ln: { en: `Outer: ln(□) → 1/(${uY})`, bi: `外层 ln(□) 求导 → 1/(${uY})`, resY: `(1/${uY})`, resFx: `(1/${uFx})` },
        sqrt: { en: `Outer: √□ → 1/(2√${uY})`, bi: `外层 √□ 求导 → 1/(2√${uY})`, resY: `1/(2√${uY})`, resFx: `1/(2√${uFx})` },
      };
      const om = outerMap[fn] || {
        en: `Outer: ${fn}(□)′`,
        bi: `外层 ${fn}(□) 求导`,
        resY: `${fn}′(${uY})`,
        resFx: `${fn}′(${uFx})`,
      };
      addLayer({
        kind: 'chain',
        termStr: astToInlineText(node, false),
        xrayStr: astToInlineText(node, true),
        ruleEn: `Chain Rule (${fn})`,
        ruleBi: `链式法则 · ${fn}(□) 复合`,
        outerEn: om.en,
        outerBi: om.bi,
        innerEn: `Inner: ${uY} → · ${duY}`,
        innerBi: `内层 ${uY} 求导 → × ${duY}`,
        resultY: `${om.resY} · ${duY}`,
        resultFx: `${om.resFx} · ${duFx}`,
      });
      return;
    }

    // 5. Product involving both x and y: e.g. x*y, x^2*y
    if (node.kind === 'bin' && node.op === '*' && containsX(node) && containsY(node)) {
      const uStr = astToInlineText(node.left, false);
      const vStr = astToInlineText(node.right, false);
      const du = diffWRTx(node.left, { rules: new Set(), details: [] });
      const dv = diffWRTx(node.right, { rules: new Set(), details: [] });
      const full = diffWRTx(node, { rules: new Set(), details: [] });
      addLayer({
        kind: 'product',
        termStr: astToInlineText(node, false),
        xrayStr: astToInlineText(node, true),
        ruleEn: 'Product Rule (u·v)',
        ruleBi: '乘法法则 · x 与 y(x) 相乘',
        outerEn: `u = ${uStr} (u′ = ${astToInlineText(du, false)})`,
        outerBi: `左因子 u = ${uStr} → u′ = ${astToInlineText(du, false)}`,
        innerEn: `v = ${vStr} (v′ = ${astToInlineText(dv, false)})`,
        innerBi: `右因子 v = ${vStr} → v′ = ${astToInlineText(dv, false)}`,
        resultY: astToInlineText(full, false),
        resultFx: astToInlineText(full, true),
      });
      return;
    }

    // Fallback: recurse into children
    if (node.left) inspectTerm(node.left);
    if (node.right) inspectTerm(node.right);
    if (node.arg) inspectTerm(node.arg);
  }

  if (eqAst && eqAst.kind === 'eq') {
    inspectTerm(eqAst.left);
    inspectTerm(eqAst.right);
  }
  return layers;
}

// ============================================================
// General Custom Implicit Equation Step-by-Step Generator
// ============================================================

export function differentiateImplicitEquation(eqStr) {
  let eqAst;
  try {
    eqAst = parseEquationXY(eqStr);
  } catch (err) {
    return { error: err.message, steps: [], layers: [] };
  }

  if (!containsY(eqAst)) {
    return {
      error: 'Equation must contain y (e.g. y^2 - x = 0, xy + e^y = x^3, x = sin(y))',
      steps: [],
      layers: [],
    };
  }

  const layers = extractYLayersFromEquation(eqAst);
  const steps = [];

  // Step 0: Given Equation (Zero spoilers!)
  steps.push({
    stage: 'given',
    badgeEn: 'Given Equation',
    badgeBi: '原隐函数方程',
    ruleColor: 'primary',
    titleEn: 'Start from the implicit equation relating x and y',
    titleBi: '观察方程：y 与 x 混在一起，无需先解出 y = f(x)',
    hintEn: 'Do not solve for y first — ask: where is the hidden function y = f(x)?',
    hintBi: '先别急着求导！先找出方程里藏着的未知函数 y = f(x) 在哪些位置。',
    ast: cloneAst(eqAst),
    highlightY: false,
  });

  // Step 1: Reveal y = f(x) Composite Layers (X-Ray)
  steps.push({
    stage: 'spot_y',
    badgeEn: 'Step 1 · Spot y = f(x)',
    badgeBi: '第 1 步 · 识别 y = f(x) 内层',
    ruleColor: 'aigc',
    titleEn: 'View every y as an independent function y = f(x)',
    titleBi: '核心突破：把每一个 y 都看作一个独立的复合内层函数 f(x)',
    hintEn: layers.length > 0
      ? `Spotted ${layers.length} y-term(s): ${layers.map((l) => `${l.termStr} = ${l.xrayStr}`).join(' , ')}`
      : 'Treat y as f(x) before differentiating with respect to x',
    hintBi: layers.length > 0
      ? `识别到 ${layers.length} 处含 y 结构：${layers.map((l) => `${l.termStr} 视作 ${l.xrayStr}`).join(' ， ')}`
      : '把 y 视作独立函数 f(x)，准备两边同时对 x 求导',
    ast: cloneAst(eqAst),
    highlightY: true,
    forceXrayOnStep: true,
  });

  // Step 2: Wrap both sides in d/dx[ ... ]
  const lhsTerms = flattenSum(eqAst.left);
  const rhsTerms = flattenSum(eqAst.right);
  const wrapTerms = (terms) => {
    if (terms.length === 1 && terms[0].sign > 0) return diffOp(cloneAst(terms[0].node));
    return buildSum(terms.map((t) => ({ sign: t.sign, node: diffOp(cloneAst(t.node)) })));
  };
  const wrappedEq = eqNode(wrapTerms(lhsTerms), wrapTerms(rhsTerms));

  steps.push({
    stage: 'apply_ddx',
    badgeEn: 'Step 2 · Apply d/dx',
    badgeBi: '第 2 步 · 两边逐项对 x 求导',
    ruleColor: 'warning',
    titleEn: 'Apply d/dx to every term on both sides of the equation',
    titleBi: '方程等号左右两边逐项套上 d/dx[ · ] 算子（暂不展开，先思考每项法则）',
    hintEn: 'Terms with x differentiate normally; terms with y trigger Chain Rule (× dy/dx) or Product Rule!',
    hintBi: '纯 x 项正常求导；含 y 项必须触发链式法则（外导 × dy/dx）或乘法法则！',
    ast: wrappedEq,
    highlightY: true,
  });

  // Step 3: Differentiate each term symbolically
  const meta = { rules: new Set(), details: [] };
  const diffL = simplify(diffWRTx(eqAst.left, meta));
  const diffR = simplify(diffWRTx(eqAst.right, meta));
  const diffEq = eqNode(diffL, diffR);

  const ruleTagList = [];
  if (meta.rules.has('chain')) ruleTagList.push('Chain Rule 链式法则');
  if (meta.rules.has('product')) ruleTagList.push('Product Rule 乘法法则');
  if (meta.rules.has('quotient')) ruleTagList.push('Quotient Rule 除法法则');
  if (meta.rules.has('trig')) ruleTagList.push('Trig 三角求导');
  if (meta.rules.has('exp')) ruleTagList.push('Exp 指数求导');
  if (meta.rules.has('log')) ruleTagList.push('Log 对数求导');

  steps.push({
    stage: 'differentiate',
    badgeEn: 'Step 3 · Chain / Product Rule',
    badgeBi: '第 3 步 · 展开求导（乘上 dy/dx）',
    ruleColor: 'danger',
    titleEn: 'Differentiate each term — every y-layer produces a · dy/dx factor!',
    titleBi: '逐项求导：每一个含 y 的复合层求导后，都乘出了内层导数 dy/dx！',
    hintEn: ruleTagList.length ? `Rules applied: ${ruleTagList.join(' · ')}` : 'Differentiated both sides with respect to x',
    hintBi: ruleTagList.length ? `本步使用法则：${ruleTagList.join(' · ')}` : '已完成左右两边对 x 的求导',
    ast: diffEq,
    highlightDydx: true,
    unlockAnatomy: true,
  });

  // Expand linear dy/dx terms to group cleanly
  const expL = expandLinearDydx(diffL);
  const expR = expandLinearDydx(diffR);

  const lFlat = flattenSum(expL);
  const rFlat = flattenSum(expR);

  // Move all dy/dx terms to LHS, all non-dy/dx terms to RHS
  const dydxTerms = [];
  const otherTerms = [];
  for (const t of lFlat) {
    if (containsDydx(t.node)) dydxTerms.push({ sign: t.sign, node: t.node });
    else otherTerms.push({ sign: -t.sign, node: t.node });
  }
  for (const t of rFlat) {
    if (containsDydx(t.node)) dydxTerms.push({ sign: -t.sign, node: t.node });
    else otherTerms.push({ sign: t.sign, node: t.node });
  }

  // If all dy/dx terms have negative sign, flip both sides for cleaner algebra!
  const allNegDydx = dydxTerms.length > 0 && dydxTerms.every((t) => t.sign < 0);
  if (allNegDydx) {
    dydxTerms.forEach((t) => { t.sign *= -1; });
    otherTerms.forEach((t) => { t.sign *= -1; });
  }

  const groupedL = simplify(buildSum(dydxTerms, true));
  const groupedR = simplify(buildSum(otherTerms, true));

  // Step 4: Group dy/dx terms on LHS (only if non-trivial rearrangement happened)
  const needsGroupStep = lFlat.some((t) => !containsDydx(t.node) && !isZero(t.node)) ||
    rFlat.some((t) => containsDydx(t.node));

  if (needsGroupStep) {
    steps.push({
      stage: 'group',
      badgeEn: 'Step 4 · Collect dy/dx Terms',
      badgeBi: '第 4 步 · 移项归类（含 dy/dx 放左边）',
      ruleColor: 'primary',
      titleEn: 'Move all dy/dx terms to the LHS and all remaining terms to the RHS',
      titleBi: '代数移项：把所有含 dy/dx 的项移到等号左边，不含 dy/dx 的项移到右边（注意变号）',
      hintEn: 'Treat dy/dx just like an unknown variable X that we want to solve for!',
      hintBi: '把 dy/dx 当作一个待解的未知数，做普通的移项变形！',
      ast: eqNode(groupedL, groupedR),
      highlightDydx: true,
      unlockAnatomy: true,
    });
  }

  // Extract coefficient sum for factoring
  const coeffTerms = dydxTerms.map((t) => {
    const ext = extractDydxCoeff(t.node);
    return { sign: t.sign, node: ext.coeff };
  });
  const coeffSum = simplify(buildSum(coeffTerms, true));

  // Step 5: Factor out dy/dx (when there are 2+ dy/dx terms)
  if (dydxTerms.length >= 2) {
    const factoredL = bin('*', coeffSum, dydxNode());
    steps.push({
      stage: 'factor',
      badgeEn: `Step ${steps.length} · Factor Out dy/dx`,
      badgeBi: `第 ${steps.length} 步 · 提取公因式 dy/dx`,
      ruleColor: 'aigc',
      titleEn: 'Factor out the common dy/dx from the left-hand side',
      titleBi: '合并同类项：提取左边所有项的公因式 dy/dx',
      hintEn: '(coefficient of dy/dx) · dy/dx = RHS',
      hintBi: '写成（系数括号）· dy/dx = 右边表达式 的标准线性形式',
      ast: eqNode(factoredL, groupedR),
      highlightDydx: true,
      unlockAnatomy: true,
    });
  }

  // Final Step: Divide by coefficient to isolate dy/dx
  let finalRhs;
  if (isZero(coeffSum)) {
    return {
      error: 'dy/dx cancelled out completely — check your equation.',
      steps,
      layers,
    };
  }
  if (isOne(coeffSum)) {
    finalRhs = groupedR;
  } else if (isNegOne(coeffSum)) {
    finalRhs = simplify(neg(groupedR));
  } else {
    finalRhs = simplify(bin('/', groupedR, coeffSum));
  }

  steps.push({
    stage: 'final',
    isFinal: true,
    badgeEn: '✓ Final · Isolate dy/dx',
    badgeBi: '✓ 最终结果 · 除系数解出 dy/dx',
    ruleColor: 'success',
    titleEn: isOne(coeffSum)
      ? 'dy/dx is now isolated!'
      : 'Divide both sides by the coefficient of dy/dx to get the final derivative',
    titleBi: isOne(coeffSum)
      ? '已直接解出 dy/dx！'
      : '两边同除以 dy/dx 前的系数，得到最终隐函数导数',
    hintEn: 'Notice the derivative can depend on BOTH x and y — specify a point (x₀, y₀) on the curve to get a numeric gradient.',
    hintBi: '注意结果可以同时含有 x 和 y：代入曲线上具体点 (x₀, y₀) 即可算出该点切线斜率！',
    ast: eqNode(dydxNode(), finalRhs),
    highlightDydx: true,
    unlockAnatomy: true,
  });

  // Pick a reasonable default curve view & probe point
  const curveInfo = findSampleCurvePoint(eqAst);

  return {
    id: 'custom',
    category: 'custom',
    titleEn: `Custom: ${eqStr}`,
    titleBi: `自定义方程：${eqStr}`,
    eqText: eqStr,
    eqAst,
    finalRhsAst: finalRhs,
    steps,
    layers,
    curve: {
      eqAst,
      xRange: [-4.5, 4.5],
      yRange: [-4.5, 4.5],
      defaultPoint: curveInfo,
    },
  };
}

function findSampleCurvePoint(eqAst, xMin = -3.5, xMax = 3.5, yMin = -3.5, yMax = 3.5, a = 2) {
  let best = null;
  let bestErr = Infinity;
  const N = 40;
  for (let i = 0; i <= N; i++) {
    const x = xMin + (i / N) * (xMax - xMin);
    for (let j = 0; j < N; j++) {
      const y1 = yMin + (j / N) * (yMax - yMin);
      const y2 = yMin + ((j + 1) / N) * (yMax - yMin);
      const v1 = evalAstXY(eqAst, x, y1, a);
      const v2 = evalAstXY(eqAst, x, y2, a);
      if (Number.isFinite(v1) && Number.isFinite(v2) && v1 * v2 <= 0) {
        // Bisect for accuracy
        let lo = y1;
        let hi = y2;
        let vlo = v1;
        for (let k = 0; k < 18; k++) {
          const mid = (lo + hi) / 2;
          const vm = evalAstXY(eqAst, x, mid, a);
          if (!Number.isFinite(vm)) break;
          if (vlo * vm <= 0) { hi = mid; } else { lo = mid; vlo = vm; }
        }
        const ym = (lo + hi) / 2;
        const slope = numericalImplicitSlope(eqAst, x, ym, a);
        const distFromCenter = Math.hypot(x - 1, ym - 1);
        if (Number.isFinite(slope) && Math.abs(slope) < 12 && distFromCenter < bestErr) {
          bestErr = distFromCenter;
          best = { x: Number(x.toFixed(3)), y: Number(ym.toFixed(3)) };
        }
      }
    }
  }
  return best || { x: 1, y: 1 };
}

// ============================================================
// Curated Unit 12 Lesson Library (ALL Examples, Activities & Exercises!)
// ============================================================

function makeUnit12Library() {
  const P = parseExprXY;
  const EQ = parseEquationXY;

  return [
    // ==================== 12.1 IMPLICITLY DEFINED FUNCTIONS ====================
    {
      id: 'ex-12-1',
      tab: 'concept',
      code: 'Example 12.1',
      shortLabel: 'Ex 12.1: y − x² = 0',
      titleEn: 'Example 12.1 — Implicitly Defined Function (y − x² = 0)',
      titleBi: '例题 12.1 — 什么是隐函数？(y − x² = 0)',
      eqText: 'y - x^2 = 0',
      eqAst: EQ('y - x^2 = 0'),
      layers: [
        {
          kind: 'direct',
          termStr: 'y − x² = 0',
          xrayStr: 'f(x) − x² = 0',
          ruleEn: 'Equation vs Function',
          ruleBi: '方程 vs 函数',
          outerEn: 'Equation relates pairs (x, y)',
          outerBi: '方程：描述 (x, y) 满足的关系',
          innerEn: 'Function: 1 input x → 1 output y',
          innerBi: '函数：每个 x 只对应唯一一个 y',
          resultY: 'f(x) = x² (unique!)',
          resultFx: 'f(x) = x² (唯一函数)',
        },
      ],
      curve: {
        eqAst: EQ('y - x^2 = 0'),
        xRange: [-3.5, 3.5],
        yRange: [-1.5, 6.5],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.1 · Given',
          badgeBi: '例题 12.1 · 题目',
          ruleColor: 'primary',
          titleEn: 'What function of x is implicitly defined by y − x² = 0?',
          titleBi: '方程 y − x² = 0 隐式定义了哪一个关于 x 的函数？',
          hintEn: 'Remember the distinction: an equation relates x and y; a function gives exactly ONE output y for each input x.',
          hintBi: '核心区分：方程只是约束 (x, y) 的等式；函数则要求每个输入 x 只给出唯一输出 y。',
          ast: EQ('y - x^2 = 0'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Solve for y',
          badgeBi: '第 1 步 · 移项解出 y',
          ruleColor: 'aigc',
          titleEn: 'Rearrange the equation to express y in terms of x',
          titleBi: '将 −x² 移到等号右侧，直接解出 y 与 x 的关系',
          hintEn: 'Add x² to both sides.',
          hintBi: '等式两边同时加 x²。',
          ast: EQ('y = x^2'),
          highlightY: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Conclusion · Unique Function',
          badgeBi: '✓ 结论 · 唯一隐式定义函数',
          ruleColor: 'success',
          titleEn: 'Each x gives exactly ONE y ⇒ implicitly defines f(x) = x²',
          titleBi: '每个 x 对应唯一一个 y ⇒ 该方程隐式定义了函数 f(x) = x²',
          hintEn: 'This is the simplest case — next in Example 12.2, one equation can hide MULTIPLE functions!',
          hintBi: '这是最简单的情况；下一题例 12.2 会看到：一个方程里面可以藏着不止一个函数！',
          ast: eqNode(textMath('f(x)', 'aigc'), P('x^2')),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'ex-12-2',
      tab: 'concept',
      code: 'Example 12.2',
      shortLabel: 'Ex 12.2: y² − x = 0',
      titleEn: 'Example 12.2 — Multi-Branch Equation (y² − x = 0)',
      titleBi: '例题 12.2 — 一个方程隐含多个函数 (y² − x = 0)',
      eqText: 'y^2 - x = 0',
      eqAst: EQ('y^2 - x = 0'),
      branchModes: [
        { id: 'all', labelEn: 'Full Curve y²=x', labelBi: '完整曲线 y²=x' },
        { id: 'pos', labelEn: 'f₁(x) = +√x', labelBi: '上支 +√x' },
        { id: 'neg', labelEn: 'f₂(x) = −√x', labelBi: '下支 −√x' },
      ],
      layers: [
        {
          kind: 'chain',
          termStr: 'y² = x',
          xrayStr: '[f(x)]² = x',
          ruleEn: 'Two Branches (x ≥ 0)',
          ruleBi: '一对多冲突 → 拆分分支',
          outerEn: 'x < 0: NO real y solutions',
          outerBi: 'x < 0 无解（因为 y² ≥ 0）',
          innerEn: 'x > 0: TWO values +√x and −√x',
          innerBi: 'x > 0 有两个 y 值，必须选符号',
          resultY: 'f₁(x)=√x  or  f₂(x)=−√x',
          resultFx: 'f₁(x)=√x 或 f₂(x)=−√x',
        },
      ],
      curve: {
        eqAst: EQ('y^2 - x = 0'),
        xRange: [-1.5, 6.5],
        yRange: [-3.2, 3.2],
        defaultPoint: { x: 4, y: 2 },
        showVerticalLineAt: 4,
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.2 · Given',
          badgeBi: '例题 12.2 · 题目',
          ruleColor: 'primary',
          titleEn: 'What function of x is implicitly defined by y² − x = 0?',
          titleBi: '方程 y² − x = 0 隐式定义了什么函数？',
          hintEn: 'Try solving for y — does every x give exactly one y?',
          hintBi: '试着解出 y：每个 x 都能给出唯一一个 y 吗？',
          ast: EQ('y^2 - x = 0'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Domain Check',
          badgeBi: '第 1 步 · 移项与定义域限制',
          ruleColor: 'warning',
          titleEn: 'Rewrite as y² = x: since y² ≥ 0 for all real y, we must have x ≥ 0',
          titleBi: '移项得 y² = x：因为实数 y² ≥ 0，所以 x < 0 时无解，必须限制 x ≥ 0',
          hintEn: 'No real points exist to the left of the y-axis.',
          hintBi: 'y 轴左侧（x < 0）没有任何曲线点。',
          ast: eqNode(P('y^2'), P('x')),
          highlightY: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Two Outputs!',
          badgeBi: '第 2 步 · 开平方出现双值冲突',
          ruleColor: 'danger',
          titleEn: 'Taking square roots gives y = ±√x — TWO values of y for every x > 0!',
          titleBi: '开平方得 y = ±√x：每个 x > 0 都对应两个 y 值，不满足函数的「唯一输出」定义！',
          hintEn: 'For example at x = 4, both y = +2 and y = −2 satisfy the equation.',
          hintBi: '比如 x = 4 时，y = +2 和 y = −2 同时满足方程（竖线测试交于两点）。',
          ast: eqNode(varY(), pmNode(P('sqrt(x)'))),
          highlightY: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Step 3 · Choose a Sign (2 Branches)',
          badgeBi: '✓ 第 3 步 · 选定正负号得到两个分支函数',
          ruleColor: 'success',
          titleEn: 'For x ≥ 0, choosing + or − gives [at least] TWO implicitly defined functions',
          titleBi: '在 x ≥ 0 上选定正号或负号，至少隐式定义了两个函数（切到「图像联动」看上下两支！）',
          hintEn: 'Why does the textbook say "[at least] two"? See Activity 12.1 next!',
          hintBi: '为什么教材特意加了括号说「[至少]两个」？点击下一题 Activity 12.1 揭晓！',
          ast: multiLineNode([
            eqNode(textMath('f₁(x)', 'primary'), P('sqrt(x)')),
            eqNode(textMath('f₂(x)', 'danger'), neg(P('sqrt(x)'))),
          ]),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'act-12-1',
      tab: 'concept',
      code: 'Activity 12.1 (Hard)',
      shortLabel: 'Act 12.1: ∞ Functions',
      titleEn: 'Activity 12.1 (Hard) — Infinitely Many Functions in y² − x = 0',
      titleBi: '活动 12.1 (思考题) — y² − x = 0 竟藏着无穷多个函数！',
      eqText: 'y^2 - x = 0',
      eqAst: EQ('y^2 - x = 0'),
      branchModes: [
        { id: 'piece2', labelEn: '2-Clause Jump (x=4)', labelBi: '2段跳变 (x=4)' },
        { id: 'piece3', labelEn: '3-Clause Example', labelBi: '3段跳变示例' },
        { id: 'all', labelEn: 'Full Curve y²=x', labelBi: '完整曲线' },
      ],
      defaultBranchMode: 'piece2',
      layers: [
        {
          kind: 'direct',
          termStr: '[f(x)]² − x = 0',
          xrayStr: '(±√x)² − x = 0',
          ruleEn: 'Piecewise Switching',
          ruleBi: '任意位置切换正负支',
          outerEn: 'Both (+√x)² and (−√x)² equal x!',
          outerBi: '无论选 +√x 还是 −√x，平方后都等于 x',
          innerEn: 'Every x ≥ 0 still has ONLY 1 y-value',
          innerBi: '每个 x 仍只对应唯一 y，满足函数定义！',
          resultY: 'Infinitely many choices of switch point c',
          resultFx: '切换点 c 有无穷多种 → 无穷多个函数',
        },
      ],
      curve: {
        eqAst: EQ('y^2 - x = 0'),
        xRange: [-1, 7.5],
        yRange: [-3.2, 3.2],
        defaultPoint: { x: 4, y: 2 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Activity 12.1 · Given Piecewise f(x)',
          badgeBi: '活动 12.1 · 给定分段函数 f(x)',
          ruleColor: 'primary',
          titleEn: 'Why is this jumping piecewise function ALSO implicitly defined by y² − x = 0?',
          titleBi: '为什么这个在 x = 4 处从上支跳到下支的分段函数，也是 y² − x = 0 隐式定义的？',
          hintEn: 'Tip: Switch to "Board + Graph" view to see this jumping curve!',
          hintBi: '提示：切换「板书 + 图像联动」即可直观看到这条在 x = 4 处跳变的曲线！',
          ast: piecewiseNode(textMath('f(x)', 'aigc'), [
            { expr: P('sqrt(x)'), cond: '0 ≤ x ≤ 4' },
            { expr: neg(P('sqrt(x)')), cond: 'x > 4' },
          ]),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Vertical Line Test',
          badgeBi: '第 1 步 · 验证满足函数定义',
          ruleColor: 'aigc',
          titleEn: 'Every x ≥ 0 falls into exactly ONE clause ⇒ outputs exactly ONE value of y',
          titleBi: '对任意 x ≥ 0，区间 [0, 4] 与 (4, ∞) 互不重叠 ⇒ 每个 x 只输出唯一一个 y 值 ✓',
          hintEn: 'Notice f(4) = +√4 = 2 (closed dot), while for x > 4 it jumps to −√x (open dot at (4, −2)).',
          hintBi: '在 x = 4 处取实心点 (4, 2)，x > 4 处从空心点 (4, −2) 沿下支继续。',
          ast: multiLineNode([
            eqNode(textMath('0 ≤ x ≤ 4 : [f(x)]² − x', 'primary'), textMath('(√x)² − x = x − x = 0  ✓', 'success')),
            eqNode(textMath('x > 4 : [f(x)]² − x', 'danger'), textMath('(−√x)² − x = x − x = 0  ✓', 'success')),
          ]),
        },
        {
          stage: 'group',
          badgeEn: 'Step 2 · Generalise → ∞ Functions',
          badgeBi: '第 2 步 · 推广得出无穷多个隐函数',
          ruleColor: 'warning',
          titleEn: 'Replace 4 with ANY switch point c > 0 ⇒ infinitely many implicitly defined functions!',
          titleBi: '把切换点 4 换成任意正实数 c > 0，每一个 c 都给出一个不同的合法函数 ⇒ 共无穷多个！',
          hintEn: 'Even more generally, at EVERY x > 0 we could independently pick +√x or −√x.',
          hintBi: '更一般地，对任意 c > 0 都能构造不同函数 f_c(x)，因此隐式定义的函数有无穷多个。',
          ast: piecewiseNode(textMath('f_c(x)', 'warning'), [
            { expr: P('sqrt(x)'), cond: '0 ≤ x ≤ c   (any c > 0)' },
            { expr: neg(P('sqrt(x)')), cond: 'x > c' },
          ]),
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Step 3 · 3-Clause Example',
          badgeBi: '✓ 第 3 步 · 三段式函数示例',
          ruleColor: 'success',
          titleEn: 'A 3-clause function implicitly defined by y² − x = 0 (switches at x = 1 and x = 4)',
          titleBi: '教材追问：写出一个三段式隐函数（例如在 x = 1 和 x = 4 处各切换一次符号）',
          hintEn: 'Every clause squares to x, so [f(x)]² − x = 0 holds identically for all x ≥ 0!',
          hintBi: '三段平方后全都等于 x，因此处处满足 y² − x = 0！（在图像中可点「3段跳变示例」查看）',
          ast: piecewiseNode(textMath('f(x)', 'success'), [
            { expr: P('sqrt(x)'), cond: '0 ≤ x ≤ 1' },
            { expr: neg(P('sqrt(x)')), cond: '1 < x ≤ 4' },
            { expr: P('sqrt(x)'), cond: 'x > 4' },
          ]),
          unlockAnatomy: true,
        },
      ],
    },

    // ==================== 12.1.1 IMPLICIT DIFFERENTIATION ====================
    {
      id: 'ex-12-3',
      tab: 'implicit',
      code: 'Example 12.3',
      shortLabel: 'Ex 12.3: y − x² = 0',
      titleEn: 'Example 12.3 — First Implicit Derivative (y − x² = 0)',
      titleBi: '例题 12.3 — 隐函数求导入门 (y − x² = 0)',
      eqText: 'y - x^2 = 0',
      eqAst: EQ('y - x^2 = 0'),
      layers: extractYLayersFromEquation(EQ('y - x^2 = 0')),
      curve: {
        eqAst: EQ('y - x^2 = 0'),
        xRange: [-3.5, 3.5],
        yRange: [-1.5, 6.5],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.3 · Given',
          badgeBi: '例题 12.3 · 原方程',
          ruleColor: 'primary',
          titleEn: 'Following on from Example 12.1, find dy/dx for y − x² = 0 without solving first',
          titleBi: '承接例 12.1：不先解出 y，直接对 y − x² = 0 求 dy/dx',
          hintEn: 'Assume y = f(x) is some function of x, then differentiate both sides w.r.t. x.',
          hintBi: '核心假设：y 本身就是 x 的函数 y = f(x)，直接两边同时对 x 求导。',
          ast: EQ('y - x^2 = 0'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Spot y = f(x)',
          badgeBi: '第 1 步 · 将 y 视作独立函数 f(x)',
          ruleColor: 'aigc',
          titleEn: 'See y as f(x): its derivative w.r.t. x is simply dy/dx = f′(x)',
          titleBi: '透视方程：y 就是 f(x)，它对 x 求导就是 f′(x)（即 dy/dx）',
          hintEn: 'Try toggling the "y ↔ f(x) X-Ray" button (hotkey F) at any time!',
          hintBi: '随时可按快捷键 F 或右侧「y ↔ f(x) 透视」切换两种写法对比！',
          ast: EQ('y - x^2 = 0'),
          highlightY: true,
          forceXrayOnStep: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Apply d/dx to Both Sides',
          badgeBi: '第 2 步 · 两边同时对 x 求导',
          ruleColor: 'warning',
          titleEn: 'Apply d/dx to every term on both sides',
          titleBi: '给等式左右两边每一项套上 d/dx[ · ]',
          hintEn: 'What is d/dx[y]? What is d/dx[x²]? What is d/dx[0]?',
          hintBi: '逐项提问：d/dx[y] = ?   d/dx[x²] = ?   d/dx[0] = ?',
          ast: eqNode(bin('-', diffOp(varY()), diffOp(P('x^2'))), diffOp(num(0))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 3 · Differentiate Terms',
          badgeBi: '第 3 步 · 展开每一项的导数',
          ruleColor: 'danger',
          titleEn: 'd/dx[y] = dy/dx,  d/dx[x²] = 2x,  d/dx[0] = 0',
          titleBi: '展开求导：y 求导得 dy/dx，x² 求导得 2x，常数 0 求导得 0',
          hintEn: 'Now simply isolate dy/dx.',
          hintBi: '接下来只需移项即可解出 dy/dx。',
          ast: eqNode(bin('-', dydxNode(), P('2x')), num(0)),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 移项解出 dy/dx',
          ruleColor: 'success',
          titleEn: 'dy/dx = 2x — agrees completely with solving y = x² first!',
          titleBi: '解得 dy/dx = 2x —— 与先解出 y = x² 再求导的结果完全一致！✓',
          hintEn: 'Next in Example 12.4: what happens when y is INSIDE y²?',
          hintBi: '下一题例 12.4 是全章最核心的一步：当 y 藏在 y² 里面时怎么办？',
          ast: eqNode(dydxNode(), P('2x')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'ex-12-4',
      tab: 'implicit',
      code: 'Example 12.4',
      shortLabel: 'Ex 12.4: y² − x = 0',
      titleEn: 'Example 12.4 — Chain Rule on y² (y² − x = 0)',
      titleBi: '例题 12.4 — 链式法则精髓：y² 是复合函数！(y² − x = 0)',
      eqText: 'y^2 - x = 0',
      eqAst: EQ('y^2 - x = 0'),
      layers: extractYLayersFromEquation(EQ('y^2 - x = 0')),
      curve: {
        eqAst: EQ('y^2 - x = 0'),
        xRange: [-1, 5.5],
        yRange: [-2.8, 2.8],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.4 · Given',
          badgeBi: '例题 12.4 · 原方程',
          ruleColor: 'primary',
          titleEn: 'Following on from Example 12.2, find dy/dx for y² − x = 0',
          titleBi: '承接例 12.2：对 y² − x = 0 求隐函数导数 dy/dx',
          hintEn: 'Careful! Why is d/dx[y²] NOT simply 2y?',
          hintBi: '灵魂拷问：为什么 d/dx[y²] 绝对不能只写成 2y？！',
          ast: EQ('y^2 - x = 0'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Composite X-Ray: y² = [f(x)]²',
          badgeBi: '第 1 步 · 透视复合层：y² 就是 [f(x)]²',
          ruleColor: 'aigc',
          titleEn: 'y² is a COMPOSITE function: outer (□)² wrapping inner function y = f(x)!',
          titleBi: '关键本质：y 本身是 x 的函数 f(x)，所以 y² = [f(x)]² 是双层复合函数！',
          hintEn: 'Outer layer: (□)² → 2(□)   |   Inner layer: f(x) → f′(x) = dy/dx',
          hintBi: '外层壳：(□)² → 2(□)   |   内层核：y = f(x) → 必须再乘 f′(x) 即 dy/dx！',
          ast: EQ('y^2 - x = 0'),
          highlightY: true,
          forceXrayOnStep: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Apply d/dx to Both Sides',
          badgeBi: '第 2 步 · 两边逐项对 x 求导',
          ruleColor: 'warning',
          titleEn: 'Differentiate both sides with respect to x',
          titleBi: '等式两边每一项同时施加 d/dx[ · ]',
          hintEn: 'Differentiate y² using Chain Rule, x w.r.t. x gives 1, constant 0 gives 0.',
          hintBi: 'y² 用链式法则，x 对 x 求导得 1，常数 0 求导得 0。',
          ast: eqNode(bin('-', diffOp(P('y^2')), diffOp(varX())), diffOp(num(0))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 3 · Chain Rule on y²',
          badgeBi: '第 3 步 · 链式法则展开：2y · dy/dx',
          ruleColor: 'danger',
          titleEn: 'd/dx[y²] = 2y · dy/dx   (Outer derivative 2y × Inner derivative dy/dx)',
          titleBi: '外层求导 2y × 内层求导 dy/dx，得到 2y · dy/dx − 1 = 0',
          hintEn: 'Compare with d/dx[(f(x))²] = 2f(x) · f′(x) — press F to toggle!',
          hintBi: '这就是熟悉的 [f(x)]² 求导 = 2f(x)f′(x)！按 F 键切换查看。',
          ast: eqNode(bin('-', bin('*', P('2y'), dydxNode()), num(1)), num(0)),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 4 · Move Constant to RHS',
          badgeBi: '第 4 步 · 移项把 −1 移到右边',
          ruleColor: 'primary',
          titleEn: 'Add 1 to both sides to isolate the dy/dx term',
          titleBi: '两边加 1，把含 dy/dx 的项单独留在左边',
          hintEn: 'Now divide both sides by 2y.',
          hintBi: '最后一步：两边同除以系数 2y。',
          ast: eqNode(bin('*', P('2y'), dydxNode()), num(1)),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 解出 dy/dx = 1/(2y)',
          ruleColor: 'success',
          titleEn: 'dy/dx = 1/(2y) — ONE formula works for ALL branches simultaneously!',
          titleBi: '解得 dy/dx = 1/(2y) —— 甚至没求出 f(x) 是什么，就同时拿到了所有分支的导数公式！',
          hintEn: 'Notice the derivative depends on y: for x = 1, we need to know whether we mean (1, 1) or (1, −1) → See Activity 12.2!',
          hintBi: '导数同时取决于点坐标 y：同一个 x = 1 处上下两点斜率相反 → 详见下一题 Activity 12.2！',
          ast: eqNode(dydxNode(), bin('/', num(1), P('2y'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'act-12-2',
      tab: 'implicit',
      code: 'Activity 12.2 (Hard?)',
      shortLabel: 'Act 12.2: (1,1) & (1,−1)',
      titleEn: 'Activity 12.2 — Gradients at (1, 1) and (1, −1) on y² − x = 0',
      titleBi: '活动 12.2 — 验证同 x 不同 y 两点的切线斜率 (1, 1) 与 (1, −1)',
      eqText: 'y^2 - x = 0',
      eqAst: EQ('y^2 - x = 0'),
      presetPoints: [
        { label: '(1, 1)', x: 1, y: 1 },
        { label: '(1, −1)', x: 1, y: -1 },
        { label: '(4, 2)', x: 4, y: 2 },
        { label: '(4, −2)', x: 4, y: -2 },
      ],
      layers: [
        {
          kind: 'chain',
          termStr: 'dy/dx = 1/(2y)',
          xrayStr: "f'(x) = 1/(2f(x))",
          ruleEn: 'Point-Dependent Slope',
          ruleBi: '斜率依赖具体点 (x, y)',
          outerEn: 'At (1, 1): y = +1 → slope = +1/2',
          outerBi: '上支点 (1, 1)：y = +1 → 斜率 +1/2',
          innerEn: 'At (1, −1): y = −1 → slope = −1/2',
          innerBi: '下支点 (1, −1)：y = −1 → 斜率 −1/2',
          resultY: 'Matches ±1/(2√x) at x = 1 ✓',
          resultFx: '与显式分支导数 ±1/(2√x) 完全吻合 ✓',
        },
      ],
      curve: {
        eqAst: EQ('y^2 - x = 0'),
        xRange: [-1, 5.5],
        yRange: [-2.8, 2.8],
        defaultPoint: { x: 1, y: 1 },
        dualPoints: [{ x: 1, y: 1 }, { x: 1, y: -1 }],
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Activity 12.2 · Problem',
          badgeBi: '活动 12.2 · 题目',
          ruleColor: 'primary',
          titleEn: 'Verify (1, 1) and (1, −1) lie on y² − x = 0, find gradients, and verify via explicit branches',
          titleBi: '验证 (1, 1) 与 (1, −1) 都在 y² − x = 0 上，求两点斜率，并用显式分支验证',
          hintEn: 'Switch to "Board + Graph" to see both tangent lines at x = 1 simultaneously!',
          hintBi: '切换「板书 + 图像联动」可直观对比 x = 1 处上下两点的切线！',
          ast: EQ('y^2 - x = 0'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Verify Points on Curve',
          badgeBi: '第 1 步 · 代入方程验证两点都在曲线上',
          ruleColor: 'aigc',
          titleEn: 'Substitute (1, 1) and (1, −1) into y² − x = 0',
          titleBi: '分别将 (1, 1) 和 (1, −1) 代入左式 y² − x 检验是否等于 0',
          hintEn: 'Both points share the same x = 1 but sit on opposite branches of the parabola.',
          hintBi: '两点横坐标相同（x = 1），分别位于抛物线的上半支和下半支。',
          ast: multiLineNode([
            eqNode(textMath('At (1, 1) :  1² − 1', 'primary'), textMath('0  ✓', 'success')),
            eqNode(textMath('At (1, −1) :  (−1)² − 1', 'danger'), textMath('0  ✓', 'success')),
          ]),
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 2 · Substitute into dy/dx = 1/(2y)',
          badgeBi: '第 2 步 · 代入隐函数导数 dy/dx = 1/(2y)',
          ruleColor: 'warning',
          titleEn: 'Plug y = 1 and y = −1 into the implicit derivative from Example 12.4',
          titleBi: '利用例 12.4 推出的 dy/dx = 1/(2y)，分别代入 y = 1 与 y = −1',
          hintEn: 'Notice why specifying ONLY "x = 1" is ambiguous — you MUST know y!',
          hintBi: '这解释了为什么隐函数求斜率不能只给 x = 1，必须给出具体坐标点 (x, y)！',
          ast: multiLineNode([
            eqNode(textMath('At (1, 1) :  dy/dx', 'primary'), bin('/', num(1), num(2))),
            eqNode(textMath('At (1, −1) :  dy/dx', 'danger'), neg(bin('/', num(1), num(2)))),
          ]),
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Step 3 · Verify with Explicit Branches',
          badgeBi: '✓ 第 3 步 · 用显式函数 ±√x 求导交叉验证',
          ruleColor: 'success',
          titleEn: 'Differentiating f₁(x) = x^(1/2) and f₂(x) = −x^(1/2) directly gives the exact same slopes!',
          titleBi: '用幂函数求导直接算上下两支的导数，在 x = 1 处得到完全一样的 +1/2 与 −1/2 ✓',
          hintEn: 'Upper branch goes up (+1/2), lower branch goes down (−1/2) symmetrically.',
          hintBi: '上支递增（斜率 +1/2），下支递减（斜率 −1/2），关于 x 轴完全对称！',
          ast: multiLineNode([
            eqNode(textMath('f₁(x) = √x  ⇒  f₁′(x) = 1/(2√x)  ⇒  f₁′(1)', 'primary'), bin('/', num(1), num(2))),
            eqNode(textMath('f₂(x) = −√x  ⇒  f₂′(x) = −1/(2√x)  ⇒  f₂′(1)', 'danger'), neg(bin('/', num(1), num(2)))),
          ]),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'ex-12-5',
      tab: 'implicit',
      code: 'Example 12.5',
      shortLabel: 'Ex 12.5: y + eʸ = x³',
      titleEn: 'Example 12.5 — Factoring dy/dx (y + eʸ = x³)',
      titleBi: '例题 12.5 — 指数复合与提取公因式 (y + eʸ = x³)',
      eqText: 'y + e^y = x^3',
      eqAst: EQ('y + e^y = x^3'),
      layers: extractYLayersFromEquation(EQ('y + e^y = x^3')),
      curve: {
        eqAst: EQ('y + e^y = x^3'),
        xRange: [-2.5, 3.5],
        yRange: [-3.5, 3.5],
        defaultPoint: { x: 1, y: 0 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.5 · Given',
          badgeBi: '例题 12.5 · 原方程',
          ruleColor: 'primary',
          titleEn: 'Given y + eʸ = x³, find dy/dx',
          titleBi: '已知 y + eʸ = x³，求 dy/dx',
          hintEn: 'Impossible to solve algebraically for y in elementary functions — implicit differentiation is our ONLY route!',
          hintBi: '注意：此方程无法用初等代数解出 y = f(x)！隐函数求导是唯一出路。',
          ast: EQ('y + e^y = x^3'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Spot y = f(x) in eʸ',
          badgeBi: '第 1 步 · 透视复合层：eʸ 就是 e^(f(x))',
          ruleColor: 'aigc',
          titleEn: 'y is f(x), and eʸ = e^(f(x)) is a composite function with outer e^□ and inner f(x)',
          titleBi: '方程中有两处 y：独立的 y = f(x)，以及复合函数 eʸ = e^(f(x))',
          hintEn: 'Both terms will generate a dy/dx when differentiated w.r.t. x!',
          hintBi: '这意味着求导后会出现两个含 dy/dx 的项，后面需要提取公因式！',
          ast: EQ('y + e^y = x^3'),
          highlightY: true,
          forceXrayOnStep: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Apply d/dx to Both Sides',
          badgeBi: '第 2 步 · 两边逐项套上 d/dx',
          ruleColor: 'warning',
          titleEn: 'Apply d/dx to each term on LHS and RHS',
          titleBi: '两边每一项分别对 x 求导',
          hintEn: 'Check each term before revealing: d/dx[y] = ?,  d/dx[eʸ] = ?,  d/dx[x³] = ?',
          hintBi: '展开前先口算每一项：d/dx[y] = ?   d/dx[eʸ] = ?   d/dx[x³] = ?',
          ast: eqNode(bin('+', diffOp(varY()), diffOp(P('e^y'))), diffOp(P('x^3'))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 3 · Chain Rule on eʸ',
          badgeBi: '第 3 步 · 链式法则展开求导',
          ruleColor: 'danger',
          titleEn: 'd/dx[eʸ] = eʸ · dy/dx  (Outer e^□ stays eʸ, times inner derivative dy/dx)',
          titleBi: 'eʸ 求导得 eʸ · dy/dx（外层 e^□ 不变 × 内层 y 对 x 的导数 dy/dx）',
          hintEn: 'Notice dy/dx appears TWICE on the left-hand side — how do we combine them?',
          hintBi: '等号左边出现了两个 dy/dx！下一步代数变形：提取公因式 dy/dx。',
          ast: eqNode(bin('+', dydxNode(), bin('*', P('e^y'), dydxNode())), P('3x^2')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 4 · Factor Out dy/dx',
          badgeBi: '第 4 步 · 提取公因式 dy/dx',
          ruleColor: 'aigc',
          titleEn: 'Factor dy/dx out of  1·dy/dx + eʸ·dy/dx  to get (1 + eʸ) dy/dx',
          titleBi: '注意第一项 dy/dx 的隐藏系数是 1！提取公因式得 (1 + eʸ) · dy/dx = 3x²',
          hintEn: 'Common student slip: forgetting the "1" when factoring dy/dx out of dy/dx + eʸ(dy/dx)!',
          hintBi: '常见易错点：别把第一项提走 dy/dx 后留下的「1」漏掉！',
          ast: eqNode(bin('*', P('1 + e^y'), dydxNode()), P('3x^2')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Divide by (1 + eʸ)',
          badgeBi: '✓ 最终结果 · 两边同除以 (1 + eʸ)',
          ruleColor: 'success',
          titleEn: 'Divide both sides by (1 + eʸ) — note 1 + eʸ > 1 > 0 always!',
          titleBi: '两边同除以 (1 + eʸ) 解出 dy/dx（且因为 eʸ > 0，分母永不为 0！）',
          hintEn: 'Full algebraic chain complete: Spot y=f(x) → d/dx → Chain Rule → Factor → Divide.',
          hintBi: '完美收官：识别 y=f(x) → 两边求导 → 链式法则 → 提取公因式 → 除系数！',
          ast: eqNode(dydxNode(), bin('/', P('3x^2'), P('1 + e^y'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'ex-12-6',
      tab: 'implicit',
      code: 'Example 12.6',
      shortLabel: 'Ex 12.6: xy + eʸ = x³',
      titleEn: 'Example 12.6 — Product Rule + Chain Rule (xy + eʸ = x³)',
      titleBi: '例题 12.6 — 乘法法则 + 链式法则混合 (xy + eʸ = x³)',
      eqText: 'x*y + e^y = x^3',
      eqAst: EQ('x*y + e^y = x^3'),
      layers: extractYLayersFromEquation(EQ('x*y + e^y = x^3')),
      curve: {
        eqAst: EQ('x*y + e^y = x^3'),
        xRange: [-2.5, 3.5],
        yRange: [-3.5, 3.5],
        defaultPoint: { x: 1, y: 0 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.6 · Given',
          badgeBi: '例题 12.6 · 原方程',
          ruleColor: 'primary',
          titleEn: 'Given xy + eʸ = x³, find dy/dx',
          titleBi: '已知 xy + eʸ = x³，求 dy/dx',
          hintEn: 'Compare with Example 12.5: y has become xy! Why does that change the differentiation rule?',
          hintBi: '对比上一题例 12.5：第一项从 y 变成了 xy！这会触发什么新法则？',
          ast: EQ('x*y + e^y = x^3'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Spot Product x·f(x) & Composite e^(f(x))',
          badgeBi: '第 1 步 · 识别乘法项 x·f(x) 与复合项 e^(f(x))',
          ruleColor: 'aigc',
          titleEn: 'xy = x · f(x) is a PRODUCT of two functions of x! Must use Product Rule!',
          titleBi: '透视结构：xy = x · f(x) 是两个关于 x 的函数相乘 ⇒ 必须用乘法法则 (uv)′ = u′v + uv′！',
          hintEn: 'Product Rule on xy: u = x (u′ = 1), v = y (v′ = dy/dx). Chain Rule on eʸ: eʸ · dy/dx.',
          hintBi: '千万别把 xy 直接求导成 y 或 x·dy/dx！它是 u = x 和 v = y(x) 的乘积。',
          ast: EQ('x*y + e^y = x^3'),
          highlightY: true,
          forceXrayOnStep: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Apply d/dx to Both Sides',
          badgeBi: '第 2 步 · 两边逐项套上 d/dx',
          ruleColor: 'warning',
          titleEn: 'Apply d/dx term-by-term to both sides',
          titleBi: '方程左右两边逐项套上 d/dx[ · ]',
          hintEn: 'Ready to expand d/dx[xy] with Product Rule and d/dx[eʸ] with Chain Rule.',
          hintBi: '准备展开：第一项用乘法法则，第二项用链式法则，右边用幂函数法则。',
          ast: eqNode(bin('+', diffOp(P('x*y')), diffOp(P('e^y'))), diffOp(P('x^3'))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 3 · Product Rule + Chain Rule',
          badgeBi: '第 3 步 · 展开乘法法则与链式法则',
          ruleColor: 'danger',
          titleEn: 'd/dx[xy] = (1)(y) + (x)(dy/dx), and d/dx[eʸ] = eʸ · dy/dx',
          titleBi: '展开得：(1)(y) + (x)(dy/dx) + eʸ · dy/dx = 3x²',
          hintEn: 'Look closely: the term "y" does NOT have dy/dx attached to it!',
          hintBi: '仔细看代数结构：第一项 y 不含 dy/dx，后两项含有 dy/dx，需要移项分家！',
          ast: eqNode(
            bin('+', bin('+', bin('*', num(1), varY()), bin('*', varX(), dydxNode())), bin('*', P('e^y'), dydxNode())),
            P('3x^2')
          ),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 4 · Move y to RHS (Separate dy/dx)',
          badgeBi: '第 4 步 · 移项归类（把 y 移到右边）',
          ruleColor: 'primary',
          titleEn: 'Keep dy/dx terms on LHS; subtract y from both sides',
          titleBi: '含 dy/dx 的项留在左边，不含 dy/dx 的 +y 移到右边变 −y',
          hintEn: 'LHS now contains ONLY terms multiplied by dy/dx.',
          hintBi: '现在等号左边每一项都带着 dy/dx，可以提取公因式了！',
          ast: eqNode(
            bin('+', bin('*', varX(), dydxNode()), bin('*', P('e^y'), dydxNode())),
            P('3x^2 - y')
          ),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 5 · Factor Out dy/dx',
          badgeBi: '第 5 步 · 提取公因式 dy/dx',
          ruleColor: 'aigc',
          titleEn: 'Factor dy/dx out of x(dy/dx) + eʸ(dy/dx) ⇒ (x + eʸ) dy/dx = 3x² − y',
          titleBi: '提取公因式 dy/dx，合并系数得 (x + eʸ) · dy/dx = 3x² − y',
          hintEn: 'One final division step to isolate dy/dx.',
          hintBi: '最后一步：两边同除以 (x + eʸ)。',
          ast: eqNode(bin('*', P('x + e^y'), dydxNode()), P('3x^2 - y')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 除系数解出 dy/dx',
          ruleColor: 'success',
          titleEn: 'Divide both sides by (x + eʸ) to obtain dy/dx = (3x² − y) / (x + eʸ)',
          titleBi: '两边同除以 (x + eʸ)，得到最终导数 dy/dx = (3x² − y) / (x + eʸ)',
          hintEn: 'This 6-step pipeline (Spot → d/dx → Rules → Group → Factor → Divide) solves EVERY implicit differentiation problem!',
          hintBi: '完整六步标准流（透视 → 求导 → 法则 → 移项 → 提公因式 → 除系数）适用于所有隐函数求导题！',
          ast: eqNode(dydxNode(), bin('/', P('3x^2 - y'), P('x + e^y'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'ex-12-7',
      tab: 'implicit',
      code: 'Example 12.7',
      shortLabel: 'Ex 12.7: x = sin(y)',
      titleEn: 'Example 12.7 — Trig Composite sin(y) (x = sin y)',
      titleBi: '例题 12.7 — 三角复合层：sin(y) 的隐函数求导 (x = sin y)',
      eqText: 'x = sin(y)',
      eqAst: EQ('x = sin(y)'),
      layers: extractYLayersFromEquation(EQ('x = sin(y)')),
      curve: {
        eqAst: EQ('x = sin(y)'),
        xRange: [-1.8, 1.8],
        yRange: [-3.5, 3.5],
        defaultPoint: { x: 0.5, y: Number((Math.PI / 6).toFixed(4)) },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.7 · Given',
          badgeBi: '例题 12.7 · 原方程',
          ruleColor: 'primary',
          titleEn: 'Given x = sin(y), find dy/dx',
          titleBi: '已知 x = sin(y)，求 dy/dx',
          hintEn: 'Notice y is INSIDE sin(·)! What function is hidden inside the sine?',
          hintBi: '注意 y 藏在 sin(·) 括号里面！先别跳步，看清它的复合结构。',
          ast: EQ('x = sin(y)'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Composite X-Ray: sin(y) = sin(f(x))',
          badgeBi: '第 1 步 · 透视复合层：sin(y) 就是 sin(f(x))',
          ruleColor: 'aigc',
          titleEn: 'sin(y) is the composition of outer sin(□) and inner function y = f(x)!',
          titleBi: '把 y 视作独立函数 f(x)，sin(y) 就是标准复合函数 sin(f(x))！',
          hintEn: 'Outer layer: sin(□) → cos(□)   |   Inner layer: y = f(x) → · dy/dx',
          hintBi: '外层 sin(□) → cos(□)，内层 y = f(x) → 乘上 dy/dx！',
          ast: EQ('x = sin(y)'),
          highlightY: true,
          forceXrayOnStep: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Apply d/dx to Both Sides',
          badgeBi: '第 2 步 · 两边同时对 x 求导',
          ruleColor: 'warning',
          titleEn: 'Apply d/dx to both sides of x = sin(y)',
          titleBi: '方程两边同时套上 d/dx[ · ]',
          hintEn: 'LHS: d/dx[x] = 1.   RHS: apply Chain Rule to sin(y)!',
          hintBi: '左边 d/dx[x] = 1；右边对 sin(y) 用链式法则！',
          ast: eqNode(diffOp(varX()), diffOp(P('sin(y)'))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 3 · Chain Rule on sin(y)',
          badgeBi: '第 3 步 · 链式法则展开：1 = cos(y) · dy/dx',
          ruleColor: 'danger',
          titleEn: '1 = cos(y) · dy/dx   (Outer cos(y) × Inner dy/dx)',
          titleBi: '左边得 1，右边外层 cos(y) 乘以内层 dy/dx，得到 1 = cos(y) · dy/dx',
          hintEn: 'Now divide both sides by cos(y) to isolate dy/dx.',
          hintBi: '下一步：两边同除以 cos(y) 解出 dy/dx。',
          ast: eqNode(num(1), bin('*', P('cos(y)'), dydxNode())),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 解出 dy/dx = 1 / cos(y)',
          ruleColor: 'success',
          titleEn: 'dy/dx = 1 / cos(y) — connects directly to Unit 11 inverse trig derivative!',
          titleBi: '解得 dy/dx = 1 / cos(y) —— 这正是上一章反三角求导公式的隐函数证明！（见下一题 Activity 12.3）',
          hintEn: 'How do we convert 1/cos(y) back into terms of x? Click Activity 12.3!',
          hintBi: '怎么把 1/cos(y) 换回只含 x 的表达式？点下一题 Activity 12.3 一步步推导！',
          ast: eqNode(dydxNode(), bin('/', num(1), P('cos(y)'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'act-12-3',
      tab: 'implicit',
      code: 'Activity 12.3',
      shortLabel: 'Act 12.3: d/dx[sin⁻¹ x]',
      titleEn: 'Activity 12.3 — Deduce d/dx[sin⁻¹(x)] = 1/√(1 − x²)',
      titleBi: '活动 12.3 — 推导反三角导数 d/dx[sin⁻¹(x)] = 1/√(1 − x²)',
      eqText: 'x = sin(y)',
      eqAst: EQ('x = sin(y)'),
      layers: [
        {
          kind: 'chain',
          termStr: 'y = sin⁻¹(x)',
          xrayStr: 'x = sin(y)',
          ruleEn: 'Inverse Trig Bridge',
          ruleBi: '反函数转隐函数求导',
          outerEn: 'From Ex 12.7: dy/dx = 1/cos(y)',
          outerBi: '由例 12.7 已得 dy/dx = 1/cos(y)',
          innerEn: 'Use sin²y + cos²y = 1 & cos(y) ≥ 0',
          innerBi: '由恒等式 cos²y = 1 − sin²y = 1 − x²',
          resultY: 'dy/dx = 1 / √(1 − x²)',
          resultFx: 'd/dx[sin⁻¹(x)] = 1 / √(1 − x²)',
        },
      ],
      curve: {
        eqAst: EQ('x = sin(y)'),
        xRange: [-1.6, 1.6],
        yRange: [-2.0, 2.0],
        defaultPoint: { x: 0.5, y: Number((Math.PI / 6).toFixed(4)) },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Activity 12.3 · Starting Point',
          badgeBi: '活动 12.3 · 承接例 12.7',
          ruleColor: 'primary',
          titleEn: 'x = sin(y) means y = sin⁻¹(x) for −1 ≤ x ≤ 1 (principal range −π/2 ≤ y ≤ π/2)',
          titleBi: 'x = sin(y) 等价于 y = sin⁻¹(x)（主值范围 −π/2 ≤ y ≤ π/2），由例 12.7 已知：',
          hintEn: 'Goal: express cos(y) in terms of x to deduce our Unit 11 formula!',
          hintBi: '目标：消去 y，把 cos(y) 改写成关于 x 的代数式！',
          ast: eqNode(dydxNode(), bin('/', num(1), P('cos(y)'))),
          highlightDydx: true,
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Pythagorean Identity',
          badgeBi: '第 1 步 · 平方关系恒等式',
          ruleColor: 'aigc',
          titleEn: 'Recall sin²(y) + cos²(y) = 1, rearrange for cos²(y)',
          titleBi: '利用恒等式 sin²(y) + cos²(y) = 1，移项解出 cos²(y)',
          hintEn: 'We know sin(y) = x!',
          hintBi: '别忘了原方程告诉我们 sin(y) = x！',
          ast: eqNode(P('cos^2(y)'), P('1 - sin^2(y)')),
          highlightY: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 2 · Substitute sin(y) = x',
          badgeBi: '第 2 步 · 代回 sin(y) = x',
          ruleColor: 'warning',
          titleEn: 'Replace sin(y) with x to get cos²(y) = 1 − x²',
          titleBi: '把 sin(y) 换成 x，得到 cos²(y) = 1 − x²',
          hintEn: 'Wait: taking square root gives ±√(1 − x²). Why MUST we pick the POSITIVE sign?',
          hintBi: '关键追问：开根号有正负两个符号 ±√(1 − x²)，为什么这里只能取正号？',
          ast: eqNode(P('cos^2(y)'), P('1 - x^2')),
          highlightY: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 3 · Principal Range Sign Check',
          badgeBi: '第 3 步 · 主值区间定正负号',
          ruleColor: 'primary',
          titleEn: 'Since y = sin⁻¹(x) ∈ [−π/2, π/2], cos(y) ≥ 0 everywhere on this interval!',
          titleBi: '因为 y = sin⁻¹(x) ∈ [−π/2, π/2]，在此区间内 cos(y) ≥ 0，故取正平方根：',
          hintEn: 'Therefore cos(y) = +√(1 − x²) for −1 ≤ x ≤ 1.',
          hintBi: '因此对所有 −1 ≤ x ≤ 1，都有 cos(y) = +√(1 − x²)！',
          ast: eqNode(P('cos(y)'), P('sqrt(1 - x^2)')),
          highlightY: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Substitute into dy/dx',
          badgeBi: '✓ 最终结论 · 代回导数公式',
          ruleColor: 'success',
          titleEn: 'Substituting cos(y) = √(1 − x²) recovers d/dx[sin⁻¹(x)] = 1/√(1 − x²)  (−1 < x < 1)',
          titleBi: '代回 dy/dx = 1/cos(y)，完美推出反三角求导公式！（−1 < x < 1）✓',
          hintEn: 'Implicit differentiation turns inverse function derivatives into 3-line algebra!',
          hintBi: '用隐函数求导，反函数的导数只需 3 行代数就能从头推出来！',
          ast: eqNode(diffOp(P('sin^-1(x)')), bin('/', num(1), P('sqrt(1 - x^2)'))),
          unlockAnatomy: true,
        },
      ],
    },

    // ==================== 12.1.2 LOGARITHMIC DIFFERENTIATION ====================
    {
      id: 'ex-12-8',
      tab: 'logdiff',
      code: 'Example 12.8',
      shortLabel: 'Ex 12.8: y = aˣ',
      titleEn: 'Example 12.8 — Logarithmic Differentiation (f(x) = aˣ)',
      titleBi: '例题 12.8 — 对数求导法入门：f(x) = aˣ (a > 0, a ≠ 1)',
      eqText: 'y = a^x',
      eqAst: EQ('y = a^x'),
      layers: [
        {
          kind: 'chain',
          termStr: 'ln(y)',
          xrayStr: 'ln(f(x))',
          ruleEn: 'Chain Rule (Log)',
          ruleBi: '链式法则 · 对数复合核心',
          outerEn: 'Outer: ln(□) → 1/□ = 1/y',
          outerBi: '外层 ln(□) 求导 → 1/y',
          innerEn: 'Inner: y = f(x) → · dy/dx',
          innerBi: '内层 y = f(x) 求导 → × dy/dx',
          resultY: '(1/y) · dy/dx',
          resultFx: "f'(x) / f(x)",
        },
      ],
      curve: {
        eqAst: EQ('y = a^x'),
        xRange: [-3, 3.5],
        yRange: [-0.5, 8],
        defaultPoint: { x: 1, y: 2 },
        paramNote: 'a = 2',
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.8 · Given',
          badgeBi: '例题 12.8 · 题目',
          ruleColor: 'primary',
          titleEn: 'Find the derivative of f(x) = aˣ (a > 0, a ≠ 1) using logarithmic differentiation',
          titleBi: '用对数求导法求 f(x) = aˣ（a > 0, a ≠ 1）的导数',
          hintEn: 'Power rule does NOT apply because x is in the exponent! Let y = aˣ and bring x down using ln.',
          hintBi: '注意：变量 x 在指数上，不能用幂函数法则！先设 y = aˣ，用对数把指数拉下来。',
          ast: EQ('y = a^x'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Take ln of Both Sides',
          badgeBi: '第 1 步 · 两边同时取自然对数 ln',
          ruleColor: 'aigc',
          titleEn: 'Take the natural logarithm of both sides (valid since aˣ > 0)',
          titleBi: '等式两边同时取自然对数 ln（因为 y = aˣ > 0，对数恒有定义）',
          hintEn: 'Now apply the power law for logarithms: ln(aˣ) = x · ln(a).',
          hintBi: '下一步使用对数幂法则：ln(aˣ) = x · ln(a)。',
          ast: eqNode(P('ln(y)'), P('ln(a^x)')),
          highlightY: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 2 · Log Power Law',
          badgeBi: '第 2 步 · 对数幂法则拉下指数 x',
          ruleColor: 'warning',
          titleEn: 'Use ln(aˣ) = x ln(a) — notice ln(a) is just a CONSTANT!',
          titleBi: '把指数 x 拉下来：ln(y) = x·ln(a)，注意 ln(a) 只是一个普通常数！',
          hintEn: 'Look at the LHS: ln(y) = ln(f(x)) is a composite function!',
          hintBi: '看左边：ln(y) = ln(f(x)) 是一个复合函数，现在可以用隐函数求导了！',
          ast: eqNode(P('ln(y)'), bin('*', varX(), P('ln(a)'))),
          highlightY: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 3 · Apply d/dx to Both Sides',
          badgeBi: '第 3 步 · 两边同时对 x 求导',
          ruleColor: 'warning',
          titleEn: 'Differentiate both sides implicitly with respect to x',
          titleBi: '对 ln(y) = x·ln(a) 两边同时施加 d/dx[ · ]',
          hintEn: 'LHS: Chain Rule on ln(y).   RHS: derivative of (constant)·x is just the constant ln(a)!',
          hintBi: '左边对 ln(y) 用链式法则；右边 (常数)·x 求导只剩常数 ln(a)！',
          ast: eqNode(diffOp(P('ln(y)')), diffOp(bin('*', varX(), P('ln(a)')))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 4 · Chain Rule on ln(y)',
          badgeBi: '第 4 步 · 链式法则展开：(1/y)·dy/dx = ln(a)',
          ruleColor: 'danger',
          titleEn: 'd/dx[ln(y)] = (1/y) · dy/dx  (Outer 1/y × Inner dy/dx)',
          titleBi: '外层 ln(□) 求导得 1/y，乘以内层 dy/dx，得到 (1/y)·dy/dx = ln(a)',
          hintEn: 'Remember this super-useful pattern: d/dx[ln(f(x))] = f′(x)/f(x)!',
          hintBi: '记住这个黄金结构：d/dx[ln(y)] = (1/y)·dy/dx，即 f′(x)/f(x)！',
          ast: eqNode(bin('*', bin('/', num(1), varY()), dydxNode()), P('ln(a)')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 5 · Multiply Both Sides by y',
          badgeBi: '第 5 步 · 两边同乘 y 解出 dy/dx',
          ruleColor: 'primary',
          titleEn: 'Multiply both sides by y to isolate dy/dx',
          titleBi: '两边同乘 y，把 dy/dx 单独留在左边：dy/dx = y·ln(a)',
          hintEn: 'Don’t stop here! We know y = aˣ explicitly — substitute it back!',
          hintBi: '最后一步别忘了：把原来的 y = aˣ 代回结果！',
          ast: eqNode(dydxNode(), bin('*', varY(), P('ln(a)'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Substitute Back y = aˣ',
          badgeBi: '✓ 最终结果 · 代回 y = aˣ',
          ruleColor: 'success',
          titleEn: 'Since y = f(x) = aˣ, we obtain f′(x) = aˣ ln(a)!',
          titleBi: '代回 y = aˣ，得到最终导数 f′(x) = aˣ ln(a) ✓',
          hintEn: 'Next in Example 12.9: what if BOTH base AND exponent are x, i.e. f(x) = xˣ?',
          hintBi: '下一题例 12.9 升级挑战：当底数和指数全都是 x（f(x) = xˣ）时怎么求导？',
          ast: eqNode(textMath("f'(x)", 'success'), bin('*', P('a^x'), P('ln(a)'))),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'ex-12-9',
      tab: 'logdiff',
      code: 'Example 12.9',
      shortLabel: 'Ex 12.9: y = xˣ',
      titleEn: 'Example 12.9 — Logarithmic Differentiation (f(x) = xˣ)',
      titleBi: '例题 12.9 — 经典名题：xˣ 的对数求导法 (x > 0)',
      eqText: 'y = x^x',
      eqAst: EQ('y = x^x'),
      layers: [
        {
          kind: 'chain',
          termStr: 'ln(y)',
          xrayStr: 'ln(f(x))',
          ruleEn: 'Chain Rule on LHS',
          ruleBi: '左边：对数复合链式法则',
          outerEn: 'Outer: ln(□) → 1/y',
          outerBi: '外层 ln(□) → 1/y',
          innerEn: 'Inner: y = f(x) → · dy/dx',
          innerBi: '内层 y = f(x) → × dy/dx',
          resultY: '(1/y) · dy/dx',
          resultFx: "f'(x) / f(x)",
        },
        {
          kind: 'product',
          termStr: 'x · ln(x)',
          xrayStr: 'x · ln(x)',
          ruleEn: 'Product Rule on RHS',
          ruleBi: '右边：乘法法则',
          outerEn: 'u = x (u′ = 1)',
          outerBi: 'u = x → u′ = 1',
          innerEn: 'v = ln(x) (v′ = 1/x)',
          innerBi: 'v = ln(x) → v′ = 1/x',
          resultY: 'ln(x) + 1',
          resultFx: 'ln(x) + 1',
        },
      ],
      curve: {
        eqAst: EQ('y = x^x'),
        xRange: [-0.2, 2.8],
        yRange: [-0.2, 5.5],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Example 12.9 · Given',
          badgeBi: '例题 12.9 · 题目',
          ruleColor: 'primary',
          titleEn: 'For x > 0, find the derivative of f(x) = xˣ',
          titleBi: '当 x > 0 时，求 f(x) = xˣ 的导数',
          hintEn: 'TRAP WARNING: Neither Power Rule (x·x^(x−1)) nor Exp Rule (xˣ ln x) works! Both base & exponent vary!',
          hintBi: '头号陷阱：既不能用幂法则，也不能用指数法则，因为底数和指数都在变！必须先取 ln！',
          ast: EQ('y = x^x'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Take ln of Both Sides',
          badgeBi: '第 1 步 · 两边同时取自然对数 ln',
          ruleColor: 'aigc',
          titleEn: 'Let y = xˣ (y > 0 for x > 0), then take ln of both sides',
          titleBi: '设 y = xˣ（x > 0 时 y > 0），等式两边同时取 ln',
          hintEn: 'Next: pull the exponent x down in front of ln(x).',
          hintBi: '下一步用对数幂法则，把右上角的指数 x 拉到前面！',
          ast: eqNode(P('ln(y)'), P('ln(x^x)')),
          highlightY: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 2 · Log Power Law',
          badgeBi: '第 2 步 · 对数幂法则化成乘积',
          ruleColor: 'warning',
          titleEn: 'ln(y) = x · ln(x) — now the RHS is a simple PRODUCT of x and ln(x)!',
          titleBi: '化简为 ln(y) = x · ln(x) —— 棘手的指数瞬间变成了普通的乘法！',
          hintEn: 'LHS: composite ln(f(x)) → Chain Rule.   RHS: x · ln(x) → Product Rule.',
          hintBi: '左边 ln(y) 用链式法则，右边 x·ln(x) 用乘法法则！',
          ast: eqNode(P('ln(y)'), bin('*', varX(), P('ln(x)'))),
          highlightY: true,
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 3 · Apply d/dx to Both Sides',
          badgeBi: '第 3 步 · 两边同时对 x 求导',
          ruleColor: 'warning',
          titleEn: 'Apply d/dx to both sides of ln(y) = x ln(x)',
          titleBi: '等式两边同时套上 d/dx[ · ]',
          hintEn: 'Pause and write out Product Rule on x·ln(x): (1)(ln x) + (x)(1/x).',
          hintBi: '展开前先默算：左边 (1/y)·dy/dx，右边乘法法则 (1)·ln(x) + x·(1/x)。',
          ast: eqNode(diffOp(P('ln(y)')), diffOp(bin('*', varX(), P('ln(x)')))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 4 · Chain Rule (LHS) + Product Rule (RHS)',
          badgeBi: '第 4 步 · 左链式 + 右乘法展开',
          ruleColor: 'danger',
          titleEn: '(1/y) · dy/dx = (1)(ln x) + (x)(1/x)',
          titleBi: '左边链式法则得 (1/y)·dy/dx，右边乘法法则得 (1)·ln(x) + x·(1/x)',
          hintEn: 'Notice x · (1/x) cancels neatly to 1!',
          hintBi: '注意右边 x · (1/x) 可以约分变成 1！',
          ast: eqNode(
            bin('*', bin('/', num(1), varY()), dydxNode()),
            bin('+', bin('*', num(1), P('ln(x)')), bin('*', varX(), bin('/', num(1), varX())))
          ),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 5 · Simplify RHS',
          badgeBi: '第 5 步 · 约分化简右边',
          ruleColor: 'primary',
          titleEn: 'Simplify x · (1/x) = 1 to get (1/y) · dy/dx = ln(x) + 1',
          titleBi: '化简右边得到 (1/y)·dy/dx = ln(x) + 1',
          hintEn: 'Multiply both sides by y to isolate dy/dx.',
          hintBi: '下一步：两边同乘 y。',
          ast: eqNode(bin('*', bin('/', num(1), varY()), dydxNode()), P('ln(x) + 1')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 6 · Multiply by y',
          badgeBi: '第 6 步 · 两边同乘 y 解出 dy/dx',
          ruleColor: 'aigc',
          titleEn: 'dy/dx = y(ln(x) + 1)',
          titleBi: '两边同乘 y，得到 dy/dx = y(ln(x) + 1)',
          hintEn: 'Final step: replace y with xˣ!',
          hintBi: '最后一步：把 y 替换回 xˣ！',
          ast: eqNode(dydxNode(), bin('*', varY(), P('ln(x) + 1'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Substitute Back y = xˣ',
          badgeBi: '✓ 最终结果 · 代回 y = xˣ',
          ruleColor: 'success',
          titleEn: 'f′(x) = xˣ (ln(x) + 1)  for x > 0',
          titleBi: '代回 y = xˣ，得到最终答案 f′(x) = xˣ (ln(x) + 1) ✓',
          hintEn: 'Bonus takeaway (end of 12.1.2): d/dx[ln(f(x))] = f′(x)/f(x) — key to Unit 12.2 integration!',
          hintBi: '章末重要伏笔：d/dx[ln(f(x))] = f′(x)/f(x)，下一节积分会立刻用到它！',
          ast: eqNode(textMath("f'(x)", 'success'), bin('*', P('x^x'), P('ln(x) + 1'))),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'act-12-4',
      tab: 'logdiff',
      code: 'Activity 12.4',
      shortLabel: 'Act 12.4: xˣ = e^(x ln x)',
      titleEn: 'Activity 12.4 — Alternative Method: Rewrite xˣ = e^(x ln x)',
      titleBi: '活动 12.4 — 另一种方法：改写为 xˣ = e^(x ln x) 直接求导',
      eqText: 'y = x^x',
      eqAst: EQ('y = x^x'),
      layers: [
        {
          kind: 'chain',
          termStr: 'e^(x ln x)',
          xrayStr: 'e^(u(x))',
          ruleEn: 'Direct Chain + Product',
          ruleBi: '直接链式 + 乘法法则',
          outerEn: 'Outer: e^(u) → e^(x ln x)',
          outerBi: '外层 e^(u) 求导 → e^(x ln x)',
          innerEn: 'Inner: u = x ln x → ln(x) + 1',
          innerBi: '内层 x ln x 求导 → ln(x) + 1',
          resultY: 'e^(x ln x)(ln x + 1) = xˣ(ln x + 1)',
          resultFx: 'xˣ(ln(x) + 1) — 与对数求导法一致 ✓',
        },
      ],
      curve: {
        eqAst: EQ('y = x^x'),
        xRange: [-0.2, 2.8],
        yRange: [-0.2, 5.5],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Activity 12.4 · Question',
          badgeBi: '活动 12.4 · 题目',
          ruleColor: 'primary',
          titleEn: 'Explain why xˣ = e^(x ln x) for x > 0, and hence differentiate directly',
          titleBi: '解释为什么 xˣ = e^(x ln x)（x > 0），并用链式与乘法法则直接求导',
          hintEn: 'Key identity: e^(ln A) = A for any A > 0.',
          hintBi: '核心恒等式：指数与对数互逆，对任意 A > 0 有 A = e^(ln A)。',
          ast: eqNode(P('x^x'), P('e^(x*ln(x))')),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Why xˣ = e^(x ln x)?',
          badgeBi: '第 1 步 · 证明指数对数恒等变形',
          ruleColor: 'aigc',
          titleEn: 'Since x > 0, x = e^(ln x); raising both sides to the power x gives (e^(ln x))ˣ = e^(x ln x)',
          titleBi: '因为 x = e^(ln x)，两边同时取 x 次方，再用幂的乘方律 (eᵃ)ᵇ = eᵃᵇ：',
          hintEn: 'Now the base is the constant e, so standard Chain Rule applies directly!',
          hintBi: '改写后底数变成了常数 e，可以直接套用链式法则了！',
          ast: eqNode(P('x^x'), eqNode(bin('^', P('e^(ln(x))'), varX()), P('e^(x*ln(x))'))),
        },
        {
          stage: 'apply_ddx',
          badgeEn: 'Step 2 · Apply Chain Rule to e^(x ln x)',
          badgeBi: '第 2 步 · 对 e^(x ln x) 使用链式法则',
          ruleColor: 'warning',
          titleEn: 'Outer e^u stays e^(x ln x), multiplied by d/dx[x ln(x)]',
          titleBi: '外层 e^u 求导不变，再乘以内层指数 x·ln(x) 的导数',
          hintEn: 'Next: differentiate x·ln(x) using Product Rule.',
          hintBi: '下一步用乘法法则展开 d/dx[x·ln(x)]。',
          ast: eqNode(diffOp(P('e^(x*ln(x))')), bin('*', P('e^(x*ln(x))'), diffOp(bin('*', varX(), P('ln(x)'))))),
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 3 · Product Rule on x ln(x)',
          badgeBi: '第 3 步 · 乘法法则展开内层导数',
          ruleColor: 'danger',
          titleEn: 'd/dx[x ln(x)] = (1)ln(x) + x(1/x) = ln(x) + 1',
          titleBi: '展开内层导数：(1)·ln(x) + x·(1/x) = ln(x) + 1',
          hintEn: 'Finally substitute e^(x ln x) back as xˣ.',
          hintBi: '最后把 e^(x ln x) 换回原来的 xˣ 即可！',
          ast: eqNode(diffOp(P('x^x')), bin('*', P('e^(x*ln(x))'), P('ln(x) + 1'))),
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Restore xˣ',
          badgeBi: '✓ 最终结果 · 换回 xˣ',
          ruleColor: 'success',
          titleEn: 'd/dx[xˣ] = xˣ (ln(x) + 1) — exact match with Example 12.9!',
          titleBi: '换回 xˣ 得 xˣ(ln(x) + 1) —— 与例 12.9 对数求导法完全一致！✓',
          hintEn: 'Both methods are two views of the exact same algebra: logarithmic differentiation shines when y is implicit (like Ex 12.3)!',
          hintBi: '两种方法殊途同归；遇到像习题 12.3 的 y = xʸ 这种隐式幂指方程时，对数求导法更无敌！',
          ast: eqNode(diffOp(P('x^x')), bin('*', P('x^x'), P('ln(x) + 1'))),
          unlockAnatomy: true,
        },
      ],
    },

    // ==================== EXERCISES 12.1 – 12.3 ====================
    {
      id: 'exer-12-1-i',
      tab: 'exercises',
      code: 'Exercise 12.1(i)',
      shortLabel: '12.1(i) y³+y²+y+x²+x=1',
      titleEn: 'Exercise 12.1(i) — Polynomial Implicit (y³ + y² + y + x² + x = 1)',
      titleBi: '习题 12.1(i) — 多项式隐函数求导 (y³ + y² + y + x² + x = 1)',
      eqText: 'y^3 + y^2 + y + x^2 + x = 1',
      eqAst: EQ('y^3 + y^2 + y + x^2 + x = 1'),
      layers: extractYLayersFromEquation(EQ('y^3 + y^2 + y + x^2 + x = 1')),
      curve: {
        eqAst: EQ('y^3 + y^2 + y + x^2 + x = 1'),
        xRange: [-3.5, 2.5],
        yRange: [-2.5, 2.5],
        defaultPoint: { x: 0, y: 0.5437 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Exercise 12.1(i) · Given',
          badgeBi: '习题 12.1(i) · 原方程',
          ruleColor: 'primary',
          titleEn: 'Use implicit differentiation to find dy/dx when y³ + y² + y + x² + x = 1',
          titleBi: '用隐函数求导法求 dy/dx：y³ + y² + y + x² + x = 1',
          hintEn: 'Spot all three y-layers: y³, y², and y!',
          hintBi: '先找全方程里的三处含 y 项：y³、y² 和 y！',
          ast: EQ('y^3 + y^2 + y + x^2 + x = 1'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Spot y = f(x) Layers',
          badgeBi: '第 1 步 · 识别三处 y = f(x) 复合层',
          ruleColor: 'aigc',
          titleEn: 'Every y-term is a composite of y = f(x): [f(x)]³ + [f(x)]² + f(x) + x² + x = 1',
          titleBi: '把 y 视作独立函数 f(x)：三个 y 项求导后都会乘出 dy/dx！',
          hintEn: 'Remember d/dx[1] = 0 on the right-hand side!',
          hintBi: '特别注意等号右边的常数 1 求导后变成 0！',
          ast: EQ('y^3 + y^2 + y + x^2 + x = 1'),
          highlightY: true,
          forceXrayOnStep: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 2 · Differentiate Both Sides w.r.t. x',
          badgeBi: '第 2 步 · 逐项应用链式法则求导',
          ruleColor: 'danger',
          titleEn: '3y²(dy/dx) + 2y(dy/dx) + 1(dy/dx) + 2x + 1 = 0',
          titleBi: '逐项求导得：3y²·dy/dx + 2y·dy/dx + dy/dx + 2x + 1 = 0',
          hintEn: 'Next: move +(2x + 1) to the RHS and factor out dy/dx.',
          hintBi: '下一步：把不含 dy/dx 的 2x + 1 移到右边！',
          ast: eqNode(
            bin('+', bin('+', bin('+', bin('+', bin('*', P('3y^2'), dydxNode()), bin('*', P('2y'), dydxNode())), dydxNode()), P('2x')), num(1)),
            num(0)
          ),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 3 · Move & Factor Out dy/dx',
          badgeBi: '第 3 步 · 移项并提取公因式 dy/dx',
          ruleColor: 'aigc',
          titleEn: '(3y² + 2y + 1) dy/dx = −(2x + 1)',
          titleBi: '左边提取 dy/dx（别漏了 +1），右边变成 −(2x + 1)',
          hintEn: 'Divide both sides by (3y² + 2y + 1).',
          hintBi: '最后两边同除以 (3y² + 2y + 1)。',
          ast: eqNode(bin('*', P('3y^2 + 2y + 1'), dydxNode()), neg(P('2x + 1'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 解出 dy/dx',
          ruleColor: 'success',
          titleEn: 'dy/dx = −(2x + 1) / (3y² + 2y + 1)',
          titleBi: '解得 dy/dx = −(2x + 1) / (3y² + 2y + 1) ✓',
          hintEn: 'Notice discriminant of 3y²+2y+1 is 4 − 12 < 0, so the denominator is strictly positive everywhere!',
          hintBi: '小彩蛋：3y² + 2y + 1 的判别式 Δ < 0，所以分母恒正，曲线处处光滑无垂直切线！',
          ast: eqNode(dydxNode(), neg(bin('/', P('2x + 1'), P('3y^2 + 2y + 1')))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'exer-12-1-ii',
      tab: 'exercises',
      code: 'Exercise 12.1(ii)',
      shortLabel: '12.1(ii) y²+2xy+x²=1',
      titleEn: 'Exercise 12.1(ii) — Surprise Cancellation (y² + 2xy + x² = 1)',
      titleBi: '习题 12.1(ii) — 约分惊喜：y² + 2xy + x² = 1',
      eqText: 'y^2 + 2*x*y + x^2 = 1',
      eqAst: EQ('y^2 + 2*x*y + x^2 = 1'),
      layers: extractYLayersFromEquation(EQ('y^2 + 2*x*y + x^2 = 1')),
      curve: {
        eqAst: EQ('y^2 + 2*x*y + x^2 = 1'),
        xRange: [-3.5, 3.5],
        yRange: [-3.5, 3.5],
        defaultPoint: { x: 0, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Exercise 12.1(ii) · Given',
          badgeBi: '习题 12.1(ii) · 原方程',
          ruleColor: 'primary',
          titleEn: 'Use implicit differentiation to find dy/dx when y² + 2xy + x² = 1',
          titleBi: '用隐函数求导法求 dy/dx：y² + 2xy + x² = 1',
          hintEn: 'Watch out for the middle term 2xy — Product Rule!',
          hintBi: '注意中间项 2xy 含有 x 与 y 相乘，必须用乘法法则！',
          ast: EQ('y^2 + 2*x*y + x^2 = 1'),
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 1 · Chain Rule + Product Rule',
          badgeBi: '第 1 步 · 两边对 x 求导（链式 + 乘法）',
          ruleColor: 'danger',
          titleEn: '2y(dy/dx) + 2(y + x·dy/dx) + 2x = 0',
          titleBi: '逐项求导得：2y·dy/dx + 2y + 2x·dy/dx + 2x = 0',
          hintEn: 'Divide the whole equation by 2, then group dy/dx terms on LHS!',
          hintBi: '先两边约去 2，再把含 dy/dx 的项放左边，其余移到右边。',
          ast: eqNode(
            bin('+', bin('+', bin('+', bin('*', P('2y'), dydxNode()), P('2y')), bin('*', P('2x'), dydxNode())), P('2x')),
            num(0)
          ),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 2 · Group & Factor Out dy/dx',
          badgeBi: '第 2 步 · 移项并提取公因式 dy/dx',
          ruleColor: 'aigc',
          titleEn: '2(y + x) dy/dx = −2(x + y)',
          titleBi: '提取公因式得：2(y + x)·dy/dx = −2(x + y)',
          hintEn: 'Look! Both sides have the EXACT SAME factor (x + y) — and since (x+y)² = 1, x + y = ±1 ≠ 0!',
          hintBi: '惊喜！两边都有完全相同的因子 2(x + y)，且原方程 (x+y)² = 1 保证了 x + y ≠ 0！',
          ast: eqNode(bin('*', bin('*', num(2), P('y + x')), dydxNode()), neg(bin('*', num(2), P('x + y')))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Simplify to −1!',
          badgeBi: '✓ 最终结果 · 约分竟等于常数 −1！',
          ruleColor: 'success',
          titleEn: 'dy/dx = −1! Why? Because y² + 2xy + x² = (x + y)² = 1 is TWO parallel lines y = −x ± 1!',
          titleBi: '约分后竟得 dy/dx = −1！几何真相：原方程即 (x+y)² = 1，是两条斜率恒为 −1 的平行直线！',
          hintEn: 'Switch to "Board + Graph" to see the two parallel straight lines!',
          hintBi: '切换「板书 + 图像联动」立刻看到这两条平行直线 y = −x + 1 和 y = −x − 1！',
          ast: eqNode(dydxNode(), num(-1)),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'exer-12-2-i',
      tab: 'exercises',
      code: 'Exercise 12.2(i)',
      shortLabel: '12.2(i) e^(xy) = x',
      titleEn: 'Exercise 12.2(i) — Nested Chain+Product (e^(xy) = x)',
      titleBi: '习题 12.2(i) — 嵌套链式+乘法并显式验证 (e^(xy) = x)',
      eqText: 'e^(x*y) = x',
      eqAst: EQ('e^(x*y) = x'),
      layers: extractYLayersFromEquation(EQ('e^(x*y) = x')),
      curve: {
        eqAst: EQ('e^(x*y) = x'),
        xRange: [0.1, 5.5],
        yRange: [-3, 2],
        defaultPoint: { x: 1, y: 0 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Exercise 12.2(i) · Given',
          badgeBi: '习题 12.2(i) · 原方程',
          ruleColor: 'primary',
          titleEn: 'Find dy/dx for e^(xy) = x implicitly, then verify by solving explicitly for y',
          titleBi: '对 e^(xy) = x 隐式求导，再解出显式 y(x) 交叉验证',
          hintEn: 'Outer layer: e^(□).   Inner layer: u = x·y (which needs Product Rule!).',
          hintBi: '双层套娃：外层 e^(□) 用链式法则，内层 xy 用乘法法则！',
          ast: EQ('e^(x*y) = x'),
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 1 · Chain Rule + Product Rule',
          badgeBi: '第 1 步 · 外层指数 × 内层乘法法则',
          ruleColor: 'danger',
          titleEn: 'e^(xy) · (y + x · dy/dx) = 1',
          titleBi: '外层 e^(xy) 不变，乘以内层 xy 的导数 (y + x·dy/dx)，右边 x 求导得 1',
          hintEn: 'Smart shortcut: original equation says e^(xy) = x! Or expand directly first.',
          hintBi: '接下来既可以直接展开移项，也可以直接把 e^(xy) 替换成 x（超简洁）！',
          ast: eqNode(bin('*', P('e^(x*y)'), bin('+', varY(), bin('*', varX(), dydxNode()))), num(1)),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 2 · Isolate dy/dx',
          badgeBi: '第 2 步 · 展开移项并解出 dy/dx',
          ruleColor: 'primary',
          titleEn: 'y·e^(xy) + x·e^(xy)(dy/dx) = 1  ⇒  dy/dx = (1 − y·e^(xy)) / (x·e^(xy))',
          titleBi: '移项除以系数 x·e^(xy)，再用原方程 e^(xy) = x 化简：',
          hintEn: 'Substitute e^(xy) = x into numerator and denominator!',
          hintBi: '代入原方程 e^(xy) = x，分子分母瞬间大化简！',
          ast: eqNode(dydxNode(), bin('/', bin('-', num(1), P('x*y')), P('x^2'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Step 3 · Explicit Verification',
          badgeBi: '✓ 第 3 步 · 显式解出 y = (ln x)/x 交叉验证',
          ruleColor: 'success',
          titleEn: 'Explicitly: xy = ln(x) ⇒ y = ln(x)/x ⇒ Quotient Rule gives (1 − ln x)/x² = (1 − xy)/x² ✓',
          titleBi: '显式解法：两边取 ln 得 y = ln(x)/x，用除法法则得 (1 − ln x)/x²；因 ln x = xy，完全一致 ✓',
          hintEn: 'Implicit and explicit differentiation match identically!',
          hintBi: '隐式求导与显式求导两种路径完全等价！',
          ast: multiLineNode([
            eqNode(varY(), bin('/', P('ln(x)'), varX())),
            eqNode(dydxNode(), bin('/', bin('-', num(1), P('ln(x)')), P('x^2'))),
          ]),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'exer-12-2-ii',
      tab: 'exercises',
      code: 'Exercise 12.2(ii)',
      shortLabel: '12.2(ii) ln(x+y) = x',
      titleEn: 'Exercise 12.2(ii) — Log Composite (ln(x + y) = x)',
      titleBi: '习题 12.2(ii) — 对数复合层并显式验证 (ln(x + y) = x)',
      eqText: 'ln(x + y) = x',
      eqAst: EQ('ln(x + y) = x'),
      layers: extractYLayersFromEquation(EQ('ln(x + y) = x')),
      curve: {
        eqAst: EQ('ln(x + y) = x'),
        xRange: [-2.5, 2.5],
        yRange: [-1, 6],
        defaultPoint: { x: 0, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Exercise 12.2(ii) · Given',
          badgeBi: '习题 12.2(ii) · 原方程',
          ruleColor: 'primary',
          titleEn: 'Find dy/dx for ln(x + y) = x implicitly, then verify explicitly',
          titleBi: '对 ln(x + y) = x 隐式求导，再解出显式 y(x) 验证',
          hintEn: 'Outer layer: ln(□) → 1/□.   Inner layer: u = x + y → 1 + dy/dx.',
          hintBi: '外层 ln(□) → 1/(x + y)，内层 x + y 求导得 1 + dy/dx！',
          ast: EQ('ln(x + y) = x'),
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 1 · Chain Rule on ln(x + y)',
          badgeBi: '第 1 步 · 链式法则展开求导',
          ruleColor: 'danger',
          titleEn: '(1 / (x + y)) · (1 + dy/dx) = 1',
          titleBi: '两边对 x 求导得：[1 / (x + y)] · (1 + dy/dx) = 1',
          hintEn: 'Multiply both sides by (x + y) to clear the fraction!',
          hintBi: '两边同乘分母 (x + y) 去分母！',
          ast: eqNode(bin('*', bin('/', num(1), P('x + y')), bin('+', num(1), dydxNode())), num(1)),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 2 · Multiply & Isolate dy/dx',
          badgeBi: '第 2 步 · 去分母并移项解出 dy/dx',
          ruleColor: 'primary',
          titleEn: '1 + dy/dx = x + y  ⇒  dy/dx = x + y − 1',
          titleBi: '得 1 + dy/dx = x + y，移项直接解出 dy/dx = x + y − 1',
          hintEn: 'Now check explicitly: exponentiate both sides of ln(x + y) = x!',
          hintBi: '现在显式验证：对原方程两边取 e 指数！',
          ast: eqNode(dydxNode(), P('x + y - 1')),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Step 3 · Explicit Verification',
          badgeBi: '✓ 第 3 步 · 显式解出 y = eˣ − x 验证',
          ruleColor: 'success',
          titleEn: 'x + y = eˣ ⇒ y = eˣ − x ⇒ dy/dx = eˣ − 1 = (x + y) − 1 ✓',
          titleBi: '显式解法：x + y = eˣ ⇒ y = eˣ − x ⇒ dy/dx = eˣ − 1，又 eˣ = x + y，完全吻合 ✓',
          hintEn: 'Both forms eˣ − 1 and x + y − 1 are identical along the curve!',
          hintBi: '沿曲线上每一点，x + y − 1 与 eˣ − 1 恒等！',
          ast: multiLineNode([
            eqNode(varY(), P('e^x - x')),
            eqNode(dydxNode(), P('e^x - 1')),
          ]),
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'exer-12-3-i',
      tab: 'exercises',
      code: 'Exercise 12.3(i)',
      shortLabel: '12.3(i) x = yˣ',
      titleEn: 'Exercise 12.3(i) — Logarithmic Diff (x = yˣ)',
      titleBi: '习题 12.3(i) — 隐式对数求导法 (x = yˣ)',
      eqText: 'x = y^x',
      eqAst: EQ('x = y^x'),
      layers: [
        {
          kind: 'product',
          termStr: 'x · ln(y)',
          xrayStr: 'x · ln(f(x))',
          ruleEn: 'Product + Chain Rule',
          ruleBi: '乘法法则 + 对数链式法则',
          outerEn: 'u = x (u′ = 1)',
          outerBi: '左因子 u = x → u′ = 1',
          innerEn: 'v = ln(y) (v′ = (1/y)·dy/dx)',
          innerBi: '右因子 v = ln(y) → v′ = (1/y)·dy/dx',
          resultY: 'ln(y) + (x/y)·dy/dx',
          resultFx: "ln(f(x)) + x·f'(x)/f(x)",
        },
      ],
      curve: {
        eqAst: EQ('x = y^x'),
        xRange: [0.1, 4.5],
        yRange: [0.1, 2.5],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Exercise 12.3(i) · Given',
          badgeBi: '习题 12.3(i) · 原方程',
          ruleColor: 'primary',
          titleEn: 'Use logarithmic differentiation to find dy/dx when x = yˣ  (x, y > 0)',
          titleBi: '用对数求导法求 dy/dx：x = yˣ（x, y > 0）',
          hintEn: 'Take ln of both sides first to bring the exponent x down!',
          hintBi: '第一步：两边取自然对数 ln，把指数 x 拉下来！',
          ast: EQ('x = y^x'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Take ln & Power Law',
          badgeBi: '第 1 步 · 两边取 ln 并用幂法则',
          ruleColor: 'aigc',
          titleEn: 'ln(x) = ln(yˣ) = x · ln(y)',
          titleBi: '两边取 ln 得 ln(x) = x · ln(y)',
          hintEn: 'RHS is a PRODUCT of x and composite ln(y) = ln(f(x))!',
          hintBi: '右边是 x 与复合函数 ln(y) 的乘积，求导时「乘法 + 链式」齐上阵！',
          ast: eqNode(P('ln(x)'), bin('*', varX(), P('ln(y)'))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 2 · Differentiate Both Sides w.r.t. x',
          badgeBi: '第 2 步 · 两边对 x 求导（右乘法+链式）',
          ruleColor: 'danger',
          titleEn: '1/x = (1)ln(y) + x · (1/y) · dy/dx',
          titleBi: '左边得 1/x，右边得 ln(y) + (x/y) · dy/dx',
          hintEn: 'Subtract ln(y) from both sides to isolate the dy/dx term.',
          hintBi: '把 ln(y) 移到等号另一侧！',
          ast: eqNode(bin('/', num(1), varX()), bin('+', P('ln(y)'), bin('*', bin('/', varX(), varY()), dydxNode()))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'group',
          badgeEn: 'Step 3 · Isolate (x/y)·dy/dx',
          badgeBi: '第 3 步 · 移项并通分',
          ruleColor: 'primary',
          titleEn: '(x/y) · dy/dx = 1/x − ln(y) = (1 − x ln y) / x',
          titleBi: '移项通分得：(x/y) · dy/dx = (1 − x ln y) / x',
          hintEn: 'Multiply both sides by y/x (and note x ln y = ln x if you wish to simplify further).',
          hintBi: '两边同乘 y/x 即可解出 dy/dx（也可顺手把 x ln y 换成 ln x）。',
          ast: eqNode(bin('*', bin('/', varX(), varY()), dydxNode()), bin('/', bin('-', num(1), bin('*', varX(), P('ln(y)'))), varX())),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 解出 dy/dx',
          ruleColor: 'success',
          titleEn: 'dy/dx = y(1 − x ln y) / x²  =  y(1 − ln x) / x²',
          titleBi: '解得 dy/dx = y(1 − x ln y) / x²（代回 x ln y = ln x 即得 y(1 − ln x) / x²）✓',
          hintEn: 'Notice how cleanly x ln y = ln x simplifies the numerator!',
          hintBi: '利用第一步的 ln x = x ln y 代换，答案极其清爽！',
          ast: eqNode(dydxNode(), bin('/', bin('*', varY(), bin('-', num(1), P('ln(x)'))), P('x^2'))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },

    {
      id: 'exer-12-3-ii',
      tab: 'exercises',
      code: 'Exercise 12.3(ii)',
      shortLabel: '12.3(ii) y = xʸ',
      titleEn: 'Exercise 12.3(ii) — Logarithmic Diff (y = xʸ)',
      titleBi: '习题 12.3(ii) — 隐式对数求导法 (y = xʸ)',
      eqText: 'y = x^y',
      eqAst: EQ('y = x^y'),
      layers: [
        {
          kind: 'chain',
          termStr: 'ln(y)',
          xrayStr: 'ln(f(x))',
          ruleEn: 'Chain Rule on LHS',
          ruleBi: '左边：ln(y) 链式法则',
          outerEn: 'Outer: ln(□) → 1/y',
          outerBi: '外层 ln(□) → 1/y',
          innerEn: 'Inner: y → · dy/dx',
          innerBi: '内层 y → × dy/dx',
          resultY: '(1/y) · dy/dx',
          resultFx: "f'(x)/f(x)",
        },
        {
          kind: 'product',
          termStr: 'y · ln(x)',
          xrayStr: 'f(x) · ln(x)',
          ruleEn: 'Product Rule on RHS',
          ruleBi: '右边：y(x)·ln(x) 乘法法则',
          outerEn: 'u = y (u′ = dy/dx)',
          outerBi: 'u = y → u′ = dy/dx',
          innerEn: 'v = ln(x) (v′ = 1/x)',
          innerBi: 'v = ln(x) → v′ = 1/x',
          resultY: 'ln(x)·dy/dx + y/x',
          resultFx: "f'(x)ln(x) + f(x)/x",
        },
      ],
      curve: {
        eqAst: EQ('y = x^y'),
        xRange: [0.1, 2.5],
        yRange: [0.1, 4.5],
        defaultPoint: { x: 1, y: 1 },
      },
      steps: [
        {
          stage: 'given',
          badgeEn: 'Exercise 12.3(ii) · Given',
          badgeBi: '习题 12.3(ii) · 原方程',
          ruleColor: 'primary',
          titleEn: 'Use logarithmic differentiation to find dy/dx when y = xʸ  (x, y > 0)',
          titleBi: '用对数求导法求 dy/dx：y = xʸ（x, y > 0）',
          hintEn: 'y appears in BOTH the LHS and the EXPONENT! Take ln of both sides first.',
          hintBi: 'y 同时出现在左边和指数上！先两边取 ln 把指数 y 拉下来。',
          ast: EQ('y = x^y'),
        },
        {
          stage: 'spot_y',
          badgeEn: 'Step 1 · Take ln & Power Law',
          badgeBi: '第 1 步 · 两边取 ln 拉下指数 y',
          ruleColor: 'aigc',
          titleEn: 'ln(y) = y · ln(x)',
          titleBi: '两边取 ln 并用对数幂法则得：ln(y) = y · ln(x)',
          hintEn: 'Both sides contain y = f(x)! Expect dy/dx on BOTH sides after differentiating.',
          hintBi: '等号左右两边都含有 y = f(x)，求导后两边都会出现 dy/dx！',
          ast: eqNode(P('ln(y)'), bin('*', varY(), P('ln(x)'))),
          highlightY: true,
        },
        {
          stage: 'differentiate',
          badgeEn: 'Step 2 · Chain Rule (LHS) + Product Rule (RHS)',
          badgeBi: '第 2 步 · 两边同时对 x 求导',
          ruleColor: 'danger',
          titleEn: '(1/y) · dy/dx = ln(x) · dy/dx + y/x',
          titleBi: '左边链式法则得 (1/y)·dy/dx，右边乘法法则得 ln(x)·dy/dx + y/x',
          hintEn: 'Now collect BOTH dy/dx terms on the LHS!',
          hintBi: '把右边的 ln(x)·dy/dx 移到左边合并！',
          ast: eqNode(
            bin('*', bin('/', num(1), varY()), dydxNode()),
            bin('+', bin('*', P('ln(x)'), dydxNode()), bin('/', varY(), varX()))
          ),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'factor',
          badgeEn: 'Step 3 · Collect & Factor Out dy/dx',
          badgeBi: '第 3 步 · 移项并提取公因式 dy/dx',
          ruleColor: 'aigc',
          titleEn: '(1/y − ln x) · dy/dx = y/x  ⇒  ((1 − y ln x)/y) · dy/dx = y/x',
          titleBi: '移项提取 dy/dx 并通分得：[(1 − y ln x) / y] · dy/dx = y / x',
          hintEn: 'Multiply both sides by y / (1 − y ln x)!',
          hintBi: '两边同乘 y / (1 − y ln x) 即可解出 dy/dx！',
          ast: eqNode(bin('*', bin('/', bin('-', num(1), bin('*', varY(), P('ln(x)'))), varY()), dydxNode()), bin('/', varY(), varX())),
          highlightDydx: true,
          unlockAnatomy: true,
        },
        {
          stage: 'final',
          isFinal: true,
          badgeEn: '✓ Final · Isolate dy/dx',
          badgeBi: '✓ 最终结果 · 解出 dy/dx',
          ruleColor: 'success',
          titleEn: 'dy/dx = y² / (x(1 − y ln x))  =  y² / (x(1 − ln y))',
          titleBi: '解得 dy/dx = y² / [x(1 − y ln x)]（又 y ln x = ln y，即 y² / [x(1 − ln y)]）✓',
          hintEn: 'Master-level algebraic cleanup using y ln x = ln y!',
          hintBi: '结合第一步的 ln y = y ln x 化简，形式非常优美！',
          ast: eqNode(dydxNode(), bin('/', P('y^2'), bin('*', varX(), bin('-', num(1), P('ln(y)'))))),
          highlightDydx: true,
          unlockAnatomy: true,
        },
      ],
    },
  ];
}

export const UNIT12_LIBRARY = makeUnit12Library();

export function getUnit12LessonById(id) {
  return UNIT12_LIBRARY.find((item) => item.id === id) || UNIT12_LIBRARY[0];
}
