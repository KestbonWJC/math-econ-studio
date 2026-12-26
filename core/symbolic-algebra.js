// core/symbolic-algebra.js — Zero-dependency Symbolic Substitution, Simplification & Expansion Engine
// Supports arbitrary f(x) base expressions AND arbitrary symbolic transformations containing f(...),
// e.g. f(2x), 3f(x-1)+2, -f(-x), f(x^2)+1, 1/2 f(x+2), abs(f(x)), etc.

const FUNCS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  abs: Math.abs,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  ln: Math.log,
  log: (v) => Math.log10(v),
  exp: Math.exp,
  floor: Math.floor,
  ceil: Math.ceil,
  sign: Math.sign,
};

const CONSTS = {
  pi: { value: Math.PI, symbol: 'π' },
  e: { value: Math.E, symbol: 'e' },
};

const SUPERSCRIPTS = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '-': '⁻', '−': '⁻',
};

function toSuperscript(str) {
  return String(str).split('').map((c) => SUPERSCRIPTS[c] || c).join('');
}

export function fmtNum(n) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 1e-9) return '0';
  const r = Math.round(n * 1000) / 1000;
  if (Number.isInteger(r)) return String(r);
  return r.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Formats common A-Level fractions cleanly (e.g. 0.5 -> 1/2, 0.333... -> 1/3, 0.25 -> 1/4)
 * Returns { num, den, isFrac, text } for both text and vertical fraction rendering.
 */
export function toNiceFraction(val, maxDen = 12) {
  if (!Number.isFinite(val)) return { isFrac: false, text: '—', sign: 1, num: 0, den: 1 };
  if (Math.abs(val) < 1e-7) return { isFrac: false, text: '0', sign: 1, num: 0, den: 1 };
  const sign = val < 0 ? -1 : 1;
  const abs = Math.abs(val);
  const nearestInt = Math.round(abs);
  if (Math.abs(abs - nearestInt) < 1e-4) {
    return {
      isFrac: false,
      sign,
      num: nearestInt,
      den: 1,
      text: (sign < 0 ? '−' : '') + String(nearestInt),
    };
  }
  for (let d = 2; d <= maxDen; d++) {
    const n = Math.round(abs * d);
    if (n > 0 && Math.abs(abs - n / d) < 1e-3) {
      const g = gcd(n, d);
      const rn = n / g;
      const rd = d / g;
      if (rd === 1) {
        return { isFrac: false, sign, num: rn, den: 1, text: (sign < 0 ? '−' : '') + String(rn) };
      }
      return {
        isFrac: true,
        sign,
        num: rn,
        den: rd,
        text: (sign < 0 ? '−' : '') + `${rn}/${rd}`,
      };
    }
  }
  const s = fmtNum(abs);
  return { isFrac: false, sign, num: abs, den: 1, text: (sign < 0 ? '−' : '') + s };
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

// ---------- Tokenizer & Parser (supports optional `f(...)` calls) ----------

function tokenize(input, allowF = false) {
  const tokens = [];
  const s = String(input || '')
    .replace(/\s+/g, '')
    .replace(/−/g, '-')
    .replace(/–/g, '-')
    .replace(/×/g, '*')
    .replace(/·/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')');

  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let num = '';
      let dots = 0;
      while (i < s.length && ((s[i] >= '0' && s[i] <= '9') || s[i] === '.')) {
        if (s[i] === '.') dots++;
        if (dots > 1) throw new Error('Invalid number format');
        num += s[i++];
      }
      tokens.push({ type: 'num', value: parseFloat(num) });
      continue;
    }

    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      let id = '';
      while (i < s.length && ((s[i] >= 'a' && s[i] <= 'z') || (s[i] >= 'A' && s[i] <= 'Z'))) {
        id += s[i++];
      }
      const lower = id.toLowerCase();
      if (lower === 'x') {
        tokens.push({ type: 'var', value: 'x' });
      } else if (allowF && lower === 'f') {
        tokens.push({ type: 'fcall', value: 'f' });
      } else if (CONSTS[lower]) {
        tokens.push({ type: 'const', value: CONSTS[lower].value, symbol: CONSTS[lower].symbol });
      } else if (FUNCS[lower]) {
        tokens.push({ type: 'fn', value: lower });
      } else {
        throw new Error(`Unknown identifier: "${id}"`);
      }
      continue;
    }

    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: ch === '(' ? 'lparen' : 'rparen', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character: "${ch}"`);
  }

  // Insert implicit multiplication: 2x, 2f(x), x(x-4), (x-1)(x+2), 2sin(x), 1/2 f(x)
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    if (prev) {
      const prevIsVal = prev.type === 'num' || prev.type === 'var' || prev.type === 'const' || prev.type === 'rparen';
      const curStartsVal =
        cur.type === 'var' ||
        cur.type === 'const' ||
        cur.type === 'fn' ||
        cur.type === 'fcall' ||
        cur.type === 'lparen' ||
        cur.type === 'num';
      if (prevIsVal && curStartsVal) {
        out.push({ type: 'op', value: '*' });
      }
    }
    out.push(cur);
  }
  return out;
}

export function parseExprAst(rawExpr, { allowF = false } = {}) {
  const trimmed = String(rawExpr || '').trim();
  if (!trimmed) return { ast: null, error: 'Expression is empty' };
  try {
    const tokens = tokenize(trimmed, allowF);
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    function parseExpr() {
      let node = parseTerm();
      while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const right = parseTerm();
        node = { kind: 'bin', op, left: node, right };
      }
      return node;
    }

    function parseTerm() {
      let node = parseUnary();
      while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
        const op = consume().value;
        const right = parseUnary();
        node = { kind: 'bin', op, left: node, right };
      }
      return node;
    }

    function parseUnary() {
      if (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
        const op = consume().value;
        const arg = parseUnary();
        return op === '-' ? { kind: 'neg', arg } : arg;
      }
      return parsePower();
    }

    function parsePower() {
      let base = parsePrimary();
      if (peek() && peek().type === 'op' && peek().value === '^') {
        consume();
        const exp = parseUnary();
        return { kind: 'bin', op: '^', left: base, right: exp };
      }
      return base;
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end of expression');
      if (tok.type === 'num') {
        consume();
        return { kind: 'num', value: tok.value };
      }
      if (tok.type === 'const') {
        consume();
        return { kind: 'const', value: tok.value, symbol: tok.symbol };
      }
      if (tok.type === 'var') {
        consume();
        return { kind: 'var' };
      }
      if (tok.type === 'fn' || tok.type === 'fcall') {
        const kind = tok.type === 'fcall' ? 'fcall' : 'call';
        const name = consume().value;
        if (!peek() || peek().type !== 'lparen') {
          throw new Error(`Expected "(" after ${name}`);
        }
        consume();
        const arg = parseExpr();
        if (!peek() || peek().type !== 'rparen') {
          throw new Error(`Missing ")" for ${name}(...)`);
        }
        consume();
        return kind === 'fcall' ? { kind: 'fcall', arg } : { kind: 'call', name, arg };
      }
      if (tok.type === 'lparen') {
        consume();
        const inner = parseExpr();
        if (!peek() || peek().type !== 'rparen') {
          throw new Error('Missing closing ")"');
        }
        consume();
        return inner;
      }
      throw new Error(`Unexpected token "${tok.value}"`);
    }

    const ast = parseExpr();
    if (pos < tokens.length) {
      throw new Error(`Unexpected token "${tokens[pos].value}"`);
    }
    return { ast, error: null };
  } catch (err) {
    return { ast: null, error: err.message || 'Invalid expression' };
  }
}

export function evalAst(node, x, baseFn = null) {
  if (!node) return NaN;
  switch (node.kind) {
    case 'num': return node.value;
    case 'const': return node.value;
    case 'var': return x;
    case 'neg': return -evalAst(node.arg, x, baseFn);
    case 'sub': return evalAst(node.inner, x, baseFn);
    case 'wrap': return evalAst(node.inner, x, baseFn);
    case 'call': return FUNCS[node.name](evalAst(node.arg, x, baseFn));
    case 'fcall': {
      const innerVal = evalAst(node.arg, x, baseFn);
      return baseFn ? baseFn(innerVal) : NaN;
    }
    case 'bin': {
      const l = evalAst(node.left, x, baseFn);
      const r = evalAst(node.right, x, baseFn);
      if (node.op === '+') return l + r;
      if (node.op === '-') return l - r;
      if (node.op === '*') return l * r;
      if (node.op === '/') return Math.abs(r) < 1e-9 ? NaN : l / r;
      if (node.op === '^') return Math.pow(l, r);
      return NaN;
    }
    default: return NaN;
  }
}

export function astHasFCall(node) {
  if (!node) return false;
  if (node.kind === 'fcall') return true;
  if (node.arg && astHasFCall(node.arg)) return true;
  if (node.inner && astHasFCall(node.inner)) return true;
  if (node.left && astHasFCall(node.left)) return true;
  if (node.right && astHasFCall(node.right)) return true;
  return false;
}

// ---------- AST Clone & Substitution ----------

function cloneAst(node) {
  if (!node) return null;
  if (node.kind === 'bin') {
    return { kind: 'bin', op: node.op, left: cloneAst(node.left), right: cloneAst(node.right) };
  }
  if (node.kind === 'neg' || node.kind === 'fcall') {
    return { kind: node.kind, arg: cloneAst(node.arg) };
  }
  if (node.kind === 'call') {
    return { kind: 'call', name: node.name, arg: cloneAst(node.arg) };
  }
  if (node.kind === 'sub' || node.kind === 'wrap') {
    return { kind: node.kind, inner: cloneAst(node.inner) };
  }
  return { ...node };
}

function substituteVar(baseAst, replacementAst) {
  if (!baseAst) return null;
  if (baseAst.kind === 'var') {
    if (replacementAst.kind === 'var') return { kind: 'var' };
    return { kind: 'sub', inner: cloneAst(replacementAst) };
  }
  if (baseAst.kind === 'bin') {
    return {
      kind: 'bin',
      op: baseAst.op,
      left: substituteVar(baseAst.left, replacementAst),
      right: substituteVar(baseAst.right, replacementAst),
    };
  }
  if (baseAst.kind === 'neg') {
    return { kind: 'neg', arg: substituteVar(baseAst.arg, replacementAst) };
  }
  if (baseAst.kind === 'call') {
    return { kind: 'call', name: baseAst.name, arg: substituteVar(baseAst.arg, replacementAst) };
  }
  return cloneAst(baseAst);
}

/**
 * Replaces every f(arg) in transformAst with baseAst(x := arg).
 * Wraps substituted multi-term f(...) in `wrap` brackets `[ ... ]` when surrounded by outer ops,
 * so students immediately see the exact boundary of f(...) during substitution!
 */
function expandFCalls(transformAst, baseAst, parentOp = null) {
  if (!transformAst) return null;
  if (transformAst.kind === 'fcall') {
    const subbedArg = expandFCalls(transformAst.arg, baseAst, 'call');
    const body = substituteVar(baseAst, subbedArg);
    const isMultiTerm = body.kind === 'bin' && (body.op === '+' || body.op === '-');
    const isQuotOrProd = body.kind === 'bin' && (body.op === '*' || body.op === '/');
    const needBracket =
      parentOp !== null &&
      parentOp !== 'call' &&
      (isMultiTerm || body.kind === 'neg' || (isQuotOrProd && (parentOp === '*' || parentOp === '/' || parentOp === '^' || parentOp === 'neg')));
    if (needBracket) {
      return { kind: 'wrap', inner: body };
    }
    return body;
  }
  if (transformAst.kind === 'bin') {
    return {
      kind: 'bin',
      op: transformAst.op,
      left: expandFCalls(transformAst.left, baseAst, transformAst.op),
      right: expandFCalls(transformAst.right, baseAst, transformAst.op),
    };
  }
  if (transformAst.kind === 'neg') {
    return { kind: 'neg', arg: expandFCalls(transformAst.arg, baseAst, 'neg') };
  }
  if (transformAst.kind === 'call') {
    return { kind: 'call', name: transformAst.name, arg: expandFCalls(transformAst.arg, baseAst, 'call') };
  }
  return cloneAst(transformAst);
}

function stripTags(node) {
  if (!node) return null;
  if (node.kind === 'sub' || node.kind === 'wrap') return stripTags(node.inner);
  if (node.kind === 'bin') {
    return { kind: 'bin', op: node.op, left: stripTags(node.left), right: stripTags(node.right) };
  }
  if (node.kind === 'neg' || node.kind === 'fcall') {
    return { kind: node.kind, arg: stripTags(node.arg) };
  }
  if (node.kind === 'call') {
    return { kind: 'call', name: node.name, arg: stripTags(node.arg) };
  }
  return { ...node };
}

// ---------- AST Simplifier (preserves vertex/factored structure cleanly!) ----------

const EPS = 1e-9;
const isNum = (n) => n && n.kind === 'num';
const isZero = (n) => isNum(n) && Math.abs(n.value) < EPS;
const isOne = (n) => isNum(n) && Math.abs(n.value - 1) < EPS;
const isNegOne = (n) => isNum(n) && Math.abs(n.value + 1) < EPS;
const numNode = (v) => (Math.abs(v) < EPS ? { kind: 'num', value: 0 } : { kind: 'num', value: Math.round(v * 1e6) / 1e6 });

// Flatten additive chain into [{ sign: +1|-1, node }]
function flattenAdd(node, sign = 1, out = []) {
  if (node.kind === 'bin' && node.op === '+') {
    flattenAdd(node.left, sign, out);
    flattenAdd(node.right, sign, out);
  } else if (node.kind === 'bin' && node.op === '-') {
    flattenAdd(node.left, sign, out);
    flattenAdd(node.right, -sign, out);
  } else if (node.kind === 'neg') {
    flattenAdd(node.arg, -sign, out);
  } else {
    out.push({ sign, node });
  }
  return out;
}

function splitCoeffAndBase(node) {
  if (isNum(node)) return { coeff: node.value, base: null };
  if (node.kind === 'neg') {
    const inner = splitCoeffAndBase(node.arg);
    return { coeff: -inner.coeff, base: inner.base };
  }
  if (node.kind === 'bin' && node.op === '*') {
    if (isNum(node.left)) {
      const inner = splitCoeffAndBase(node.right);
      return { coeff: node.left.value * inner.coeff, base: inner.base };
    }
    if (isNum(node.right)) {
      const inner = splitCoeffAndBase(node.left);
      return { coeff: node.right.value * inner.coeff, base: inner.base };
    }
  }
  return { coeff: 1, base: node };
}

function buildScaled(coeff, base) {
  if (!base) return numNode(coeff);
  if (Math.abs(coeff) < EPS) return numNode(0);
  if (Math.abs(coeff - 1) < EPS) return base;
  if (Math.abs(coeff + 1) < EPS) return { kind: 'neg', arg: base };
  if (coeff < 0) return { kind: 'neg', arg: { kind: 'bin', op: '*', left: numNode(-coeff), right: base } };
  return { kind: 'bin', op: '*', left: numNode(coeff), right: base };
}

function simplifyOnce(raw) {
  const node = stripTags(raw);
  if (!node) return null;

  if (node.kind === 'num') {
    if (node.value < 0) return { kind: 'neg', arg: numNode(-node.value) };
    return numNode(node.value);
  }
  if (node.kind === 'var' || node.kind === 'const') return node;

  if (node.kind === 'call') {
    const arg = simplifyOnce(node.arg);
    if (node.name === 'abs' && arg.kind === 'neg') {
      return { kind: 'call', name: 'abs', arg: arg.arg };
    }
    return { kind: 'call', name: node.name, arg };
  }

  if (node.kind === 'neg') {
    const a = simplifyOnce(node.arg);
    if (isZero(a)) return numNode(0);
    if (a.kind === 'neg') return a.arg;
    // Distribute minus across addition/subtraction so -(2(x-1)^2 - 1) -> -2(x-1)^2 + 1
    if (a.kind === 'bin' && (a.op === '+' || a.op === '-')) {
      const flipped = flattenAdd(a, -1, []);
      return rebuildAddChain(flipped);
    }
    return { kind: 'neg', arg: a };
  }

  if (node.kind === 'bin') {
    const l = simplifyOnce(node.left);
    const r = simplifyOnce(node.right);

    if (node.op === '+' || node.op === '-') {
      const terms = flattenAdd({ kind: 'bin', op: node.op, left: l, right: r });
      return rebuildAddChain(terms);
    }

    if (node.op === '*') {
      if (isZero(l) || isZero(r)) return numNode(0);
      if (isOne(l)) return r;
      if (isOne(r)) return l;
      if (isNegOne(l)) return simplifyOnce({ kind: 'neg', arg: r });
      if (isNegOne(r)) return simplifyOnce({ kind: 'neg', arg: l });

      // Constant * Constant
      if (isNum(l) && isNum(r)) return numNode(l.value * r.value);

      // Negation hoisting
      if (l.kind === 'neg' && r.kind === 'neg') return simplifyOnce({ kind: 'bin', op: '*', left: l.arg, right: r.arg });
      if (l.kind === 'neg') return simplifyOnce({ kind: 'neg', arg: simplifyOnce({ kind: 'bin', op: '*', left: l.arg, right: r }) });
      if (r.kind === 'neg') return simplifyOnce({ kind: 'neg', arg: simplifyOnce({ kind: 'bin', op: '*', left: l, right: r.arg }) });

      // Constant * (a / b) -> (c*a) / b
      if (isNum(l) && r.kind === 'bin' && r.op === '/') {
        return simplifyOnce({ kind: 'bin', op: '/', left: simplifyOnce({ kind: 'bin', op: '*', left: l, right: r.left }), right: r.right });
      }
      if (isNum(r) && l.kind === 'bin' && l.op === '/') {
        return simplifyOnce({ kind: 'bin', op: '/', left: simplifyOnce({ kind: 'bin', op: '*', left: r, right: l.left }), right: l.right });
      }

      // Distribute outer constant over sum/diff: e.g. 2 * ((x - 1)^2 - 1) -> 2(x - 1)^2 - 2
      if (isNum(l) && r.kind === 'bin' && (r.op === '+' || r.op === '-')) {
        const terms = flattenAdd(r, 1, []).map((t) => ({
          sign: t.sign,
          node: simplifyOnce({ kind: 'bin', op: '*', left: l, right: t.node }),
        }));
        return rebuildAddChain(terms);
      }
      if (isNum(r) && l.kind === 'bin' && (l.op === '+' || l.op === '-')) {
        const terms = flattenAdd(l, 1, []).map((t) => ({
          sign: t.sign,
          node: simplifyOnce({ kind: 'bin', op: '*', left: r, right: t.node }),
        }));
        return rebuildAddChain(terms);
      }

      // Combine scalar factors: c1 * (c2 * u) -> (c1*c2) * u
      const sl = splitCoeffAndBase(l);
      const sr = splitCoeffAndBase(r);
      if (!sl.base && sr.base) return buildScaled(sl.coeff * sr.coeff, sr.base);
      if (sl.base && !sr.base) return buildScaled(sl.coeff * sr.coeff, sl.base);
      if (sl.base && sr.base && (Math.abs(sl.coeff - 1) > EPS || Math.abs(sr.coeff - 1) > EPS)) {
        return buildScaled(sl.coeff * sr.coeff, { kind: 'bin', op: '*', left: sl.base, right: sr.base });
      }

      return { kind: 'bin', op: '*', left: l, right: r };
    }

    if (node.op === '/') {
      if (isZero(l)) return numNode(0);
      if (isOne(r)) return l;
      if (isNegOne(r)) return simplifyOnce({ kind: 'neg', arg: l });
      if (isNum(l) && isNum(r) && Math.abs(r.value) > EPS) {
        // Keep clean division if integer or terminating decimal
        const q = l.value / r.value;
        if (Math.abs(q * 100 - Math.round(q * 100)) < 1e-5) return numNode(q);
      }
      return { kind: 'bin', op: '/', left: l, right: r };
    }

    if (node.op === '^') {
      if (isZero(r)) return numNode(1);
      if (isOne(r)) return l;
      if (isNum(l) && isNum(r)) return numNode(Math.pow(l.value, r.value));
      // (-u)^2 -> u^2, (-u)^3 -> -(u^3)
      if (l.kind === 'neg' && isNum(r) && Number.isInteger(r.value)) {
        const even = Math.abs(r.value) % 2 === 0;
        const p = simplifyOnce({ kind: 'bin', op: '^', left: l.arg, right: r });
        return even ? p : simplifyOnce({ kind: 'neg', arg: p });
      }
      // (c * x)^n -> c^n * x^n for small integer n
      if (isNum(r) && Number.isInteger(r.value) && r.value >= 2 && r.value <= 4) {
        const sb = splitCoeffAndBase(l);
        if (sb.base && sb.base.kind === 'var' && Math.abs(sb.coeff - 1) > EPS) {
          const cPow = Math.pow(sb.coeff, r.value);
          return buildScaled(cPow, { kind: 'bin', op: '^', left: sb.base, right: r });
        }
      }
      return { kind: 'bin', op: '^', left: l, right: r };
    }
  }
  return node;
}

function rebuildAddChain(rawTerms) {
  let constSum = 0;
  const groups = []; // { key, coeff, base }
  const keyMap = new Map();

  for (const item of rawTerms) {
    const { coeff, base } = splitCoeffAndBase(item.node);
    const signedCoeff = item.sign * coeff;
    if (!base) {
      constSum += signedCoeff;
    } else {
      const key = astToText(base);
      if (keyMap.has(key)) {
        keyMap.get(key).coeff += signedCoeff;
      } else {
        const entry = { key, coeff: signedCoeff, base };
        keyMap.set(key, entry);
        groups.push(entry);
      }
    }
  }

  const parts = [];
  for (const g of groups) {
    if (Math.abs(g.coeff) < EPS) continue;
    parts.push({ sign: g.coeff >= 0 ? 1 : -1, node: buildScaled(Math.abs(g.coeff), g.base) });
  }
  if (Math.abs(constSum) >= EPS) {
    parts.push({ sign: constSum >= 0 ? 1 : -1, node: numNode(Math.abs(constSum)) });
  }

  if (parts.length === 0) return numNode(0);

  let acc = parts[0].sign < 0 ? { kind: 'neg', arg: parts[0].node } : parts[0].node;
  for (let i = 1; i < parts.length; i++) {
    acc = {
      kind: 'bin',
      op: parts[i].sign >= 0 ? '+' : '-',
      left: acc,
      right: parts[i].node,
    };
  }
  return acc;
}

export function simplifyAst(ast) {
  let cur = stripTags(ast);
  for (let pass = 0; pass < 4; pass++) {
    const next = simplifyOnce(cur);
    if (astToText(next) === astToText(cur)) return next;
    cur = next;
  }
  return cur;
}

// ---------- Exact Polynomial Expander (up to degree 6) ----------

function polyAdd(a, b, sign = 1) {
  const len = Math.max(a.length, b.length);
  const out = new Array(len).fill(0);
  for (let i = 0; i < len; i++) {
    out[i] = (a[i] || 0) + sign * (b[i] || 0);
  }
  return trimPoly(out);
}

function polyMul(a, b, maxDeg = 6) {
  if (!a.length || !b.length) return [0];
  const deg = (a.length - 1) + (b.length - 1);
  if (deg > maxDeg) return null;
  const out = new Array(deg + 1).fill(0);
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      out[i + j] += a[i] * b[j];
    }
  }
  return trimPoly(out);
}

function trimPoly(p) {
  const out = p.map((c) => (Math.abs(c) < 1e-7 ? 0 : Math.round(c * 1e6) / 1e6));
  while (out.length > 1 && Math.abs(out[out.length - 1]) < 1e-7) out.pop();
  return out;
}

function astToPoly(node, maxDeg = 6) {
  if (!node) return null;
  if (node.kind === 'sub' || node.kind === 'wrap') return astToPoly(node.inner, maxDeg);
  if (node.kind === 'num') return [node.value];
  if (node.kind === 'var') return [0, 1];
  if (node.kind === 'neg') {
    const p = astToPoly(node.arg, maxDeg);
    return p ? p.map((c) => -c) : null;
  }
  if (node.kind === 'bin') {
    if (node.op === '+' || node.op === '-') {
      const l = astToPoly(node.left, maxDeg);
      const r = astToPoly(node.right, maxDeg);
      if (!l || !r) return null;
      return polyAdd(l, r, node.op === '+' ? 1 : -1);
    }
    if (node.op === '*') {
      const l = astToPoly(node.left, maxDeg);
      const r = astToPoly(node.right, maxDeg);
      if (!l || !r) return null;
      return polyMul(l, r, maxDeg);
    }
    if (node.op === '/') {
      const l = astToPoly(node.left, maxDeg);
      const r = astToPoly(node.right, maxDeg);
      if (!l || !r || r.length !== 1 || Math.abs(r[0]) < EPS) return null;
      return trimPoly(l.map((c) => c / r[0]));
    }
    if (node.op === '^') {
      const l = astToPoly(node.left, maxDeg);
      const r = astToPoly(node.right, maxDeg);
      if (!l || !r || r.length !== 1) return null;
      const exp = r[0];
      if (!Number.isInteger(exp) || exp < 0 || exp > maxDeg) return null;
      let acc = [1];
      for (let i = 0; i < exp; i++) {
        acc = polyMul(acc, l, maxDeg);
        if (!acc) return null;
      }
      return acc;
    }
  }
  return null;
}

function polyToText(poly) {
  if (!poly || !poly.length) return '0';
  let out = '';
  for (let deg = poly.length - 1; deg >= 0; deg--) {
    const c = poly[deg];
    if (Math.abs(c) < 1e-7) continue;
    const isNeg = c < 0;
    const absC = Math.abs(c);
    const frac = toNiceFraction(absC, 8);
    const coeffStr = frac.isFrac ? `(${frac.text})` : fmtNum(absC);

    let term = '';
    if (deg === 0) {
      term = frac.isFrac ? frac.text : fmtNum(absC);
    } else {
      const xPart = deg === 1 ? 'x' : `x${toSuperscript(deg)}`;
      if (Math.abs(absC - 1) < 1e-6) term = xPart;
      else term = `${coeffStr}${xPart}`;
    }

    if (!out) {
      out = isNeg ? `−${term}` : term;
    } else {
      out += isNeg ? ` − ${term}` : ` + ${term}`;
    }
  }
  return out || '0';
}

// ---------- Pretty Printer (Unicode Math + Optional Highlight Segments for Substitution) ----------

function prec(node) {
  if (!node) return 10;
  switch (node.kind) {
    case 'num':
    case 'var':
    case 'const':
    case 'call':
    case 'fcall':
    case 'sub':
    case 'wrap':
      return 5;
    case 'bin':
      if (node.op === '^') return 4;
      if (node.op === '*' || node.op === '/') return 2;
      return 1;
    case 'neg':
      return 3;
    default:
      return 5;
  }
}

function needsParens(child, parentOp, isRight = false) {
  if (!child || child.kind === 'sub' || child.kind === 'wrap') return false;
  if (parentOp === '^') {
    return child.kind === 'bin' || child.kind === 'neg';
  }
  if (parentOp === '*') {
    return child.kind === 'bin' && (child.op === '+' || child.op === '-');
  }
  if (parentOp === '/') {
    if (child.kind === 'bin' && (child.op === '+' || child.op === '-')) return true;
    if (isRight && child.kind === 'bin' && (child.op === '*' || child.op === '/')) return true;
    return false;
  }
  if (parentOp === '-' && isRight) {
    return child.kind === 'bin' && (child.op === '+' || child.op === '-');
  }
  if (parentOp === 'neg') {
    return child.kind === 'bin' && (child.op === '+' || child.op === '-');
  }
  return false;
}

function canImplicitMul(left, right) {
  if (!left || !right) return false;
  // Number before var, const, call, fcall, wrap, sub, parenthesized expr
  const lIsNum = left.kind === 'num';
  const rIsNum = right.kind === 'num' || (right.kind === 'bin' && right.op === '^' && right.left.kind === 'num');
  if (rIsNum) return false;
  if (lIsNum) return true;
  if (left.kind === 'var' && (right.kind === 'call' || right.kind === 'fcall' || right.kind === 'sub' || (right.kind === 'bin' && (right.op === '+' || right.op === '-')))) {
    return true;
  }
  if (left.kind === 'sub' && (right.kind === 'bin' && (right.op === '+' || right.op === '-'))) {
    return true;
  }
  if ((left.kind === 'bin' && (left.op === '+' || left.op === '-')) && (right.kind === 'bin' && (right.op === '+' || right.op === '-'))) {
    return true;
  }
  return false;
}

/**
 * Renders AST to an array of segments [{ text, highlight?: 'sub' | 'bracket' | null }]
 * so both HTML and Canvas can color-highlight the substituted argument (e.g. (2x) or (x + 1))!
 */
export function astToSegments(node, parentOp = null, isRight = false) {
  if (!node) return [];
  const segs = [];
  const push = (text, highlight = null) => {
    if (!text) return;
    if (segs.length && segs[segs.length - 1].highlight === highlight) {
      segs[segs.length - 1].text += text;
    } else {
      segs.push({ text, highlight });
    }
  };
  const append = (arr) => arr.forEach((s) => push(s.text, s.highlight));

  if (node.kind === 'num') {
    push(fmtNum(node.value));
    return segs;
  }
  if (node.kind === 'const') {
    push(node.symbol);
    return segs;
  }
  if (node.kind === 'var') {
    push('x');
    return segs;
  }
  if (node.kind === 'sub') {
    const innerSegs = astToSegments(node.inner);
    const innerText = innerSegs.map((s) => s.text).join('');
    // Wrap substituted expression in parentheses when needed for clarity (e.g. (2x)^2, ((x+1)-2))
    // Avoid redundant double-parens directly inside function calls like sin(3x) or |x + 1|
    const simpleAtom = node.inner.kind === 'var' || node.inner.kind === 'num';
    const insideFuncCall = parentOp === 'call';
    const wrapParen = !simpleAtom && !insideFuncCall && (parentOp !== null || node.inner.kind === 'bin' || node.inner.kind === 'neg');
    push(wrapParen ? `(${innerText})` : innerText, 'sub');
    return segs;
  }
  if (node.kind === 'wrap') {
    push('[ ', 'bracket');
    append(astToSegments(node.inner));
    push(' ]', 'bracket');
    return segs;
  }
  if (node.kind === 'neg') {
    push('−');
    const wrap = needsParens(node.arg, 'neg');
    if (wrap) push('(');
    append(astToSegments(node.arg, 'neg'));
    if (wrap) push(')');
    return segs;
  }
  if (node.kind === 'call') {
    if (node.name === 'abs') {
      push('|');
      append(astToSegments(node.arg, 'call'));
      push('|');
      return segs;
    }
    if (node.name === 'sqrt') {
      push('√(');
      append(astToSegments(node.arg, 'call'));
      push(')');
      return segs;
    }
    push(`${node.name}(`);
    append(astToSegments(node.arg, 'call'));
    push(')');
    return segs;
  }
  if (node.kind === 'fcall') {
    push('f(');
    append(astToSegments(node.arg));
    push(')');
    return segs;
  }
  if (node.kind === 'bin') {
    if (node.op === '+' || node.op === '-') {
      append(astToSegments(node.left, node.op, false));
      push(node.op === '+' ? ' + ' : ' − ');
      const wrapR = needsParens(node.right, node.op, true);
      if (wrapR) push('(');
      append(astToSegments(node.right, node.op, true));
      if (wrapR) push(')');
      return segs;
    }
    if (node.op === '*') {
      const wrapL = needsParens(node.left, '*', false);
      const wrapR = needsParens(node.right, '*', true);
      if (wrapL) push('(');
      append(astToSegments(node.left, '*', false));
      if (wrapL) push(')');

      const implicit = canImplicitMul(node.left, node.right) || wrapR;
      if (!implicit) {
        push(' · ');
      } else if (node.right.kind === 'call' && node.right.name !== 'abs' && node.right.name !== 'sqrt') {
        push(' ');
      }

      if (wrapR) push('(');
      append(astToSegments(node.right, '*', true));
      if (wrapR) push(')');
      return segs;
    }
    if (node.op === '/') {
      const wrapL = needsParens(node.left, '/', false);
      const wrapR = needsParens(node.right, '/', true);
      if (wrapL) push('(');
      append(astToSegments(node.left, '/', false));
      if (wrapL) push(')');
      push(' / ');
      if (wrapR) push('(');
      append(astToSegments(node.right, '/', true));
      if (wrapR) push(')');
      return segs;
    }
    if (node.op === '^') {
      const wrapL = needsParens(node.left, '^', false);
      if (wrapL) push('(');
      append(astToSegments(node.left, '^', false));
      if (wrapL) push(')');

      if (node.right.kind === 'num' && Number.isInteger(node.right.value) && node.right.value >= 0 && node.right.value <= 9) {
        push(toSuperscript(node.right.value));
      } else {
        push('^');
        const wrapR = node.right.kind === 'bin' || node.right.kind === 'neg';
        if (wrapR) push('(');
        append(astToSegments(node.right, '^', true));
        if (wrapR) push(')');
      }
      return segs;
    }
  }
  return segs;
}

export function astToText(node) {
  return astToSegments(node).map((s) => s.text).join('');
}

// ---------- High-Level Algebraic Derivation Pipeline ----------

/**
 * Builds canonical symbolic notation string for y = a·f(bx + p) + d
 */
export function buildParamTransformExpr(a, b, p, d) {
  const safeB = Math.abs(b) < 1e-4 ? 1 : b;
  // Build inside argument bx + p
  let inside = '';
  if (Math.abs(safeB - 1) < 1e-4) inside = 'x';
  else if (Math.abs(safeB + 1) < 1e-4) inside = '-x';
  else inside = `${fmtNum(safeB)}*x`;

  if (Math.abs(p) >= 1e-4) {
    inside += p > 0 ? ` + ${fmtNum(p)}` : ` - ${fmtNum(Math.abs(p))}`;
  }

  let body = `f(${inside})`;
  if (Math.abs(a + 1) < 1e-4) body = `-${body}`;
  else if (Math.abs(a - 1) >= 1e-4) body = `${fmtNum(a)}*${body}`;

  if (Math.abs(d) >= 1e-4) {
    body += d > 0 ? ` + ${fmtNum(d)}` : ` - ${fmtNum(Math.abs(d))}`;
  }
  return body;
}

/**
 * Given baseExpr (e.g. "(x - 2)^2 - 1") and transformExpr (e.g. "2*f(x + 1) + 3" or "f(2x)"),
 * generates:
 *  - evalTransformed(x): live numerical evaluator for plotting
 *  - origFormula: clean pretty f(x) string
 *  - origExpanded: expanded polynomial form of f(x) (if polynomial & different)
 *  - notation: pretty y = ... symbolic transformation string
 *  - steps: deduplicated pedagogical step-by-step derivation lines
 *      [{ tag: { en, bi }, prefix: 'y =' | '=', segments: [{ text, highlight }], text, isFinal }]
 *  - finalFormula: final simplified/expanded algebraic formula string
 *  - innerArgs: array of substituted arguments found in f(...) calls (e.g. ['2x'])
 */
export function buildAlgebraicDerivation(baseExpr, transformExpr) {
  const parsedBase = parseExprAst(baseExpr, { allowF: false });
  if (parsedBase.error) {
    return { error: `f(x): ${parsedBase.error}`, steps: [] };
  }
  const parsedTrans = parseExprAst(transformExpr, { allowF: true });
  if (parsedTrans.error) {
    return { error: `Transform: ${parsedTrans.error}`, steps: [] };
  }

  const baseAst = parsedBase.ast;
  const transAst = parsedTrans.ast;
  const baseFn = (x) => evalAst(baseAst, x, null);
  const evalTransformed = (x) => evalAst(transAst, x, baseFn);

  // Collect inner arguments of f(...) for student-friendly cue like "Replace x → 2x"
  const innerArgs = [];
  (function collect(n) {
    if (!n) return;
    if (n.kind === 'fcall') {
      const txt = astToText(n.arg);
      if (!innerArgs.includes(txt)) innerArgs.push(txt);
    }
    if (n.arg) collect(n.arg);
    if (n.left) collect(n.left);
    if (n.right) collect(n.right);
  })(transAst);

  const origFormula = astToText(baseAst);
  const origPoly = astToPoly(baseAst);
  const origExpanded = origPoly ? polyToText(origPoly) : null;

  const notationText = astToText(transAst);

  // Step 1: Symbolic form
  const steps = [
    {
      kind: 'notation',
      tag: { en: 'Transform', bi: '变换形式' },
      prefix: 'y =',
      segments: [{ text: notationText, highlight: null }],
      text: notationText,
      isFinal: false,
    },
  ];

  // Step 2: Direct Substitution (with highlighted substituted arguments & brackets)
  const subbedAst = expandFCalls(transAst, baseAst, null);
  const subbedSegs = astToSegments(subbedAst);
  const subbedText = subbedSegs.map((s) => s.text).join('');

  const subCue = innerArgs.length === 1 && innerArgs[0] !== 'x'
    ? { en: `Sub x → ${innerArgs[0]}`, bi: `代入 x → ${innerArgs[0]}` }
    : { en: 'Substitute f(x)', bi: '代入 f(x)' };

  if (subbedText !== notationText) {
    steps.push({
      kind: 'substitute',
      tag: subCue,
      prefix: '=',
      segments: subbedSegs,
      text: subbedText,
      isFinal: false,
    });
  }

  // If the transformation is literally the untouched identity f(x), do NOT rewrite or expand f(x)!
  const isIdentityTransform = notationText.replace(/\s+/g, '') === 'f(x)';
  if (!isIdentityTransform) {
    // Step 3: Structural Simplification (keeps vertex / rational / trig form crisp)
    const simpAst = simplifyAst(subbedAst);
    const simpText = astToText(simpAst);
    if (simpText !== subbedText && simpText !== notationText) {
      steps.push({
        kind: 'simplify',
        tag: { en: 'Simplify', bi: '化简整理' },
        prefix: '=',
        segments: [{ text: simpText, highlight: null }],
        text: simpText,
        isFinal: false,
      });
    }

    // Step 4: Expanded Polynomial Form (when expression is a polynomial and expanding changes it)
    const poly = astToPoly(simpAst);
    const expandedText = poly ? polyToText(poly) : null;
    if (expandedText && expandedText !== simpText && expandedText !== subbedText) {
      steps.push({
        kind: 'expand',
        tag: { en: 'Expand', bi: '展开最终式' },
        prefix: '=',
        segments: [{ text: expandedText, highlight: null }],
        text: expandedText,
        isFinal: false,
      });
    }
  }

  // Mark last step as final result
  if (steps.length > 0) {
    steps[steps.length - 1].isFinal = true;
  }

  const finalFormula = steps[steps.length - 1]?.text || origFormula;

  return {
    error: null,
    baseFn,
    evalTransformed,
    origFormula,
    origExpanded: origExpanded && origExpanded !== origFormula ? origExpanded : null,
    notation: notationText,
    innerArgs,
    hasFCall: astHasFCall(transAst),
    steps,
    finalFormula,
  };
}
