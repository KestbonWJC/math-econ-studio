// core/symbolic-substitution.js
// Symbolic Integration by Substitution Engine + Structural Decomposition & Feasibility Verifier
// + Complete Unit 12.2 Textbook Lesson Library (Activities 12.9–12.15, Exercises 12.4–12.5 & Counterexamples)
//
// Pedagogical focus:
// 1. Decompose any integrand into k · f(g(x)) · g'(x) and verify whether u = g(x) eliminates x cleanly.
// 2. Support Template Builder mode where teacher specifies f(u), g(x), and optional scaling factor k.
// 3. Support arbitrary integrand input (with optional manual trial u = g(x) and optional definite limits [a, b]).
// 4. Diagnose WHY non-substitution integrals fail (e.g. 1/(1+x^2), sin(x^2), x*e^x) with transparent proofs.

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
export const varNode = (name = 'x') => ({ kind: 'var', name });
export const neg = (arg) => ({ kind: 'neg', arg });
export const bin = (op, left, right) => ({ kind: 'bin', op, left, right });
export const call = (name, arg) => ({ kind: 'call', name, arg });
export const eqNode = (left, right) => ({ kind: 'eq', left, right });
export const arrowNode = (left, right, label = null) => ({ kind: 'arrow', left, right, label });
export const diffFrac = (top = 'du', bottom = 'dx') => ({ kind: 'diffFrac', top, bottom });
export const diffOp = (arg, variable = 'x') => ({ kind: 'diffOp', arg, variable });
export const integralNode = (integrand, variable = 'x', lower = null, upper = null) => ({
  kind: 'integral',
  integrand,
  variable,
  lower,
  upper,
});
export const evalBarNode = (expr, lower, upper) => ({ kind: 'evalBar', expr, lower, upper });
export const highlightNode = (role, node) => ({ kind: 'highlight', role, node });
export const cancelNode = (node) => ({ kind: 'cancel', node });
export const plusCNode = (expr) => bin('+', expr, { kind: 'var', name: 'c' });
export const textMath = (text, accent = null) => ({ kind: 'text', text, accent });
export const multiLineNode = (lines) => ({ kind: 'multiline', lines });
export const diffSym = (variable = 'x') => ({ kind: 'diffSym', variable }); // dx or du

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

export function stripHighlight(n) {
  if (!n || typeof n !== 'object') return n;
  if (n.kind === 'highlight' || n.kind === 'cancel') return stripHighlight(n.node);
  const out = {};
  for (const [k, v] of Object.entries(n)) {
    out[k] = Array.isArray(v) ? v.map(stripHighlight) : (v && typeof v === 'object' ? stripHighlight(v) : v);
  }
  return out;
}

export function containsVar(n, varName = 'x') {
  if (!n) return false;
  if (n.kind === 'var') return n.name === varName;
  if (n.kind === 'highlight' || n.kind === 'cancel') return containsVar(n.node, varName);
  if (n.arg && containsVar(n.arg, varName)) return true;
  if (n.left && containsVar(n.left, varName)) return true;
  if (n.right && containsVar(n.right, varName)) return true;
  if (n.integrand && containsVar(n.integrand, varName)) return true;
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

export function astKey(n) {
  if (!n) return '';
  switch (n.kind) {
    case 'num': return `#${fmtNum(n.value)}`;
    case 'const': return `$${n.symbol}`;
    case 'var': return `@${n.name}`;
    case 'neg': return `(-${astKey(n.arg)})`;
    case 'call': return `${n.name}(${astKey(n.arg)})`;
    case 'bin': return `(${astKey(n.left)}${n.op}${astKey(n.right)})`;
    case 'highlight': return astKey(n.node);
    case 'cancel': return astKey(n.node);
    default: return JSON.stringify(n);
  }
}

export function astEqual(a, b) {
  return astKey(a) === astKey(b);
}

export function astSize(n) {
  if (!n) return 0;
  if (n.kind === 'num' || n.kind === 'const' || n.kind === 'var') return 1;
  if (n.kind === 'neg' || n.kind === 'call') return 1 + astSize(n.arg);
  if (n.kind === 'bin') return 1 + astSize(n.left) + astSize(n.right);
  if (n.kind === 'highlight' || n.kind === 'cancel') return astSize(n.node);
  return 1;
}

// ============================================================
// Rational Number Helper (exact clean fractions for constants)
// ============================================================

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

export function toExactFraction(val, maxDen = 64) {
  if (!Number.isFinite(val)) return null;
  if (Math.abs(val) < 1e-10) return { p: 0, q: 1 };
  const sign = val < 0 ? -1 : 1;
  const absVal = Math.abs(val);
  for (let q = 1; q <= maxDen; q++) {
    const p = Math.round(absVal * q);
    if (Math.abs(absVal - p / q) < 1e-7) {
      const g = gcd(p, q);
      return { p: sign * (p / g), q: q / g };
    }
  }
  return null;
}

export function numToAst(val) {
  if (!Number.isFinite(val)) return num(0);
  if (Math.abs(val) < 1e-10) return num(0);
  const frac = toExactFraction(val, 64);
  if (frac) {
    if (frac.q === 1) {
      return frac.p < 0 ? neg(num(-frac.p)) : num(frac.p);
    }
    const base = bin('/', num(Math.abs(frac.p)), num(frac.q));
    return frac.p < 0 ? neg(base) : base;
  }
  return val < 0 ? neg(num(Number((-val).toFixed(4)))) : num(Number(val.toFixed(4)));
}

// ============================================================
// Recursive-Descent Expression Parser (supports x, u, trig^n, implicit *)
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
      } else if (lower === 'dx' || lower === 'du') {
        // Gracefully ignore trailing dx / du if pasted by user
        i = j;
        continue;
      } else {
        // Split implicit variable chains like "ex", "ax", "xu"
        for (let k = 0; k < word.length; k++) {
          const c = word[k].toLowerCase();
          if (c === 'e') {
            tokens.push({ type: 'const', symbol: 'e', value: Math.E, text: 'e' });
          } else if (c === 'x' || c === 'u') {
            tokens.push({ type: 'var', name: c, text: c });
          } else if (c === 'a' || c === 'b' || c === 'k') {
            tokens.push({ type: 'var', name: c, text: c });
          } else {
            throw new Error(`Unknown symbol: "${word}"`);
          }
        }
      }
      i = j;
      continue;
    }
    if ('+-*/^()|'.includes(ch)) {
      if (ch === '|') {
        // Skip or handle |...| later if needed
        tokens.push({ type: 'op', op: ch, text: ch });
      } else if (ch === '(') {
        tokens.push({ type: 'lparen', text: '(' });
      } else if (ch === ')') {
        tokens.push({ type: 'rparen', text: ')' });
      } else {
        tokens.push({ type: 'op', op: ch, text: ch });
      }
      i++;
      continue;
    }
    throw new Error(`Unexpected character: "${ch}"`);
  }

  // Insert implicit multiplication tokens carefully (preserving sin^2(x), sin^-1(x))
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    if (prev) {
      const prevIsVal =
        prev.type === 'num' ||
        prev.type === 'var' ||
        prev.type === 'const' ||
        prev.type === 'rparen';
      const curStartsVal =
        cur.type === 'num' ||
        cur.type === 'var' ||
        cur.type === 'const' ||
        cur.type === 'func' ||
        cur.type === 'lparen';

      const prev2 = out[out.length - 2];
      const prev3 = out[out.length - 3];
      const prev4 = out[out.length - 4];
      const isFuncPowArg =
        prev.type === 'num' &&
        (cur.type === 'lparen' || cur.type === 'var' || cur.type === 'const') &&
        ((prev2?.type === 'op' && prev2.op === '^' && prev3?.type === 'func') ||
          (prev2?.type === 'op' &&
            prev2.op === '-' &&
            prev3?.type === 'op' &&
            prev3.op === '^' &&
            prev4?.type === 'func'));

      if (prevIsVal && curStartsVal && !isFuncPowArg) {
        out.push({ type: 'op', op: '*', text: '*' });
      }
    }
    out.push(cur);
  }
  return out;
}

export function parseExpr(raw) {
  const cleaned = String(raw || '')
    .replace(/^\s*∫\s*/u, '')
    .replace(/\s*d[xu]\s*$/i, '')
    .trim();
  if (!cleaned) throw new Error('Expression is empty');
  const tokens = tokenize(cleaned);
  let pos = 0;

  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek().op === '+' || peek().op === '-')) {
      const op = consume().op;
      const right = parseMulDiv();
      left = bin(op, left, right);
    }
    return left;
  }

  function parseMulDiv() {
    let left = parseUnary();
    while (peek()?.type === 'op' && (peek().op === '*' || peek().op === '/')) {
      const op = consume().op;
      const right = parseUnary();
      left = bin(op, left, right);
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && peek().op === '+') {
      consume();
      return parseUnary();
    }
    if (peek()?.type === 'op' && peek().op === '-') {
      consume();
      return neg(parseUnary());
    }
    return parsePow();
  }

  function parsePow() {
    let base = parsePrimary();
    if (peek()?.type === 'op' && peek().op === '^') {
      consume();
      const exp = parseUnary();
      base = bin('^', base, exp);
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw new Error('Unexpected end of expression');

    if (t.type === 'num') {
      consume();
      return num(t.value);
    }
    if (t.type === 'const') {
      consume();
      return symConst(t.symbol, t.value);
    }
    if (t.type === 'var') {
      consume();
      return varNode(t.name);
    }
    if (t.type === 'func') {
      consume();
      let powerExp = null;
      if (peek()?.type === 'op' && peek().op === '^') {
        consume();
        if (peek()?.type === 'op' && peek().op === '-') {
          consume();
          const n = consume();
          if (!n || n.type !== 'num') throw new Error('Expected exponent after ^-');
          powerExp = -n.value;
        } else if (peek()?.type === 'num') {
          powerExp = consume().value;
        } else if (peek()?.type === 'lparen') {
          consume();
          const innerExp = parseAddSub();
          if (peek()?.type !== 'rparen') throw new Error('Missing ) in function exponent');
          consume();
          const v = evalConstOnly(innerExp);
          if (v === null) throw new Error('Function exponent must be numeric');
          powerExp = v;
        } else {
          throw new Error('Expected exponent after function ^');
        }
      }

      let arg;
      if (peek()?.type === 'lparen') {
        consume();
        arg = parseAddSub();
        if (peek()?.type !== 'rparen') throw new Error(`Missing closing ")" for ${t.name}(...)`);
        consume();
      } else {
        arg = parsePrimary();
      }

      // Handle sin^-1(x), cos^-1(x), tan^-1(x)
      if (powerExp === -1 && (t.name === 'sin' || t.name === 'cos' || t.name === 'tan')) {
        return call(`a${t.name}`, arg);
      }

      const fnNode = t.name === 'exp' ? bin('^', symConst('e', Math.E), arg) : call(t.name, arg);
      if (powerExp !== null) {
        return bin('^', fnNode, numToAst(powerExp));
      }
      return fnNode;
    }
    if (t.type === 'lparen') {
      consume();
      const expr = parseAddSub();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis ")"');
      consume();
      return expr;
    }
    throw new Error(`Unexpected token "${t.text}"`);
  }

  const ast = parseAddSub();
  if (pos < tokens.length) {
    throw new Error(`Unexpected token "${tokens[pos].text}"`);
  }
  return ast;
}

// ============================================================
// Evaluator
// ============================================================

export function evalAst(n, env = {}) {
  if (!n) return NaN;
  switch (n.kind) {
    case 'num': return n.value;
    case 'const': return n.value;
    case 'var': return env[n.name] !== undefined ? env[n.name] : NaN;
    case 'neg': return -evalAst(n.arg, env);
    case 'highlight':
    case 'cancel': return evalAst(n.node, env);
    case 'bin': {
      const a = evalAst(n.left, env);
      const b = evalAst(n.right, env);
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return Math.abs(b) < 1e-13 ? NaN : a / b;
        case '^': {
          if (a < 0 && Math.abs(b - Math.round(b)) > 1e-9) {
            // Check odd denominator rational power like x^(1/3)
            const f = toExactFraction(b, 16);
            if (f && f.q % 2 === 1) {
              return (f.p % 2 === 0 ? 1 : -1) * Math.pow(Math.abs(a), f.p / f.q);
            }
            return NaN;
          }
          return Math.pow(a, b);
        }
        default: return NaN;
      }
    }
    case 'call': {
      const v = evalAst(n.arg, env);
      if (!Number.isFinite(v)) return NaN;
      switch (n.name) {
        case 'sin': return Math.sin(v);
        case 'cos': return Math.cos(v);
        case 'tan': return Math.abs(Math.cos(v)) < 1e-10 ? NaN : Math.tan(v);
        case 'cot': return Math.abs(Math.sin(v)) < 1e-10 ? NaN : Math.cos(v) / Math.sin(v);
        case 'sec': return Math.abs(Math.cos(v)) < 1e-10 ? NaN : 1 / Math.cos(v);
        case 'cosec': return Math.abs(Math.sin(v)) < 1e-10 ? NaN : 1 / Math.sin(v);
        case 'asin': return Math.abs(v) <= 1 ? Math.asin(v) : NaN;
        case 'acos': return Math.abs(v) <= 1 ? Math.acos(v) : NaN;
        case 'atan': return Math.atan(v);
        case 'ln': return v > 1e-12 ? Math.log(v) : NaN;
        case 'exp': return Math.exp(v);
        case 'sqrt': return v >= 0 ? Math.sqrt(v) : NaN;
        case 'abs': return Math.abs(v);
        default: return NaN;
      }
    }
    default:
      return NaN;
  }
}

export function evalConstOnly(n) {
  if (!n) return null;
  if (containsVar(n, 'x') || containsVar(n, 'u') || containsVar(n, 'a') || containsVar(n, 'b') || containsVar(n, 'k')) {
    return null;
  }
  const v = evalAst(n, {});
  return Number.isFinite(v) ? v : null;
}

// ============================================================
// Simplifier & Symbolic Substitution Helpers
// ============================================================

export function extractNumericFactor(n) {
  if (!n) return { coeff: 1, core: num(1) };
  if (n.kind === 'num') return { coeff: n.value, core: num(1) };
  if (n.kind === 'neg') {
    const inner = extractNumericFactor(n.arg);
    return { coeff: -inner.coeff, core: inner.core };
  }
  if (n.kind === 'bin' && n.op === '*') {
    const L = extractNumericFactor(n.left);
    const R = extractNumericFactor(n.right);
    const coeff = L.coeff * R.coeff;
    if (isOne(L.core)) return { coeff, core: R.core };
    if (isOne(R.core)) return { coeff, core: L.core };
    return { coeff, core: bin('*', L.core, R.core) };
  }
  if (n.kind === 'bin' && n.op === '/') {
    const L = extractNumericFactor(n.left);
    const R = extractNumericFactor(n.right);
    const coeff = R.coeff !== 0 ? L.coeff / R.coeff : L.coeff;
    if (isOne(R.core)) return { coeff, core: L.core };
    return { coeff, core: bin('/', L.core, R.core) };
  }
  return { coeff: 1, core: n };
}

export function applyCoeff(coeff, core) {
  const extracted = extractNumericFactor(core);
  const totalCoeff = coeff * extracted.coeff;
  const cleanCore = extracted.core;
  if (Math.abs(totalCoeff) < EPS) return num(0);
  if (isOne(cleanCore)) return numToAst(totalCoeff);
  if (Math.abs(totalCoeff - 1) < EPS) return cleanCore;
  if (Math.abs(totalCoeff + 1) < EPS) return simplify(neg(cleanCore));

  const frac = toExactFraction(totalCoeff, 64);
  if (frac) {
    const absP = Math.abs(frac.p);
    const q = frac.q;
    let res;
    if (q === 1) {
      res = bin('*', num(absP), cleanCore);
    } else {
      res = bin('*', bin('/', num(absP), num(q)), cleanCore);
    }
    return frac.p < 0 ? neg(res) : res;
  }
  return totalCoeff < 0
    ? neg(bin('*', num(Number((-totalCoeff).toFixed(4))), cleanCore))
    : bin('*', num(Number(totalCoeff.toFixed(4))), cleanCore);
}

export function simplify(n) {
  if (!n || typeof n !== 'object') return n;
  if (n.kind === 'highlight') return highlightNode(n.role, simplify(n.node));
  if (n.kind === 'cancel') return cancelNode(simplify(n.node));
  if (n.kind === 'num' || n.kind === 'const' || n.kind === 'var') return n;

  if (n.kind === 'neg') {
    const a = simplify(n.arg);
    if (isZero(a)) return num(0);
    if (a.kind === 'neg') return a.arg;
    if (a.kind === 'num') return a.value < 0 ? num(-a.value) : neg(a);
    return neg(a);
  }

  if (n.kind === 'call') {
    const a = simplify(n.arg);
    if (n.name === 'exp') return simplify(bin('^', symConst('e', Math.E), a));
    if (n.name === 'ln' && isConstE(a)) return num(1);
    if (n.name === 'ln' && isOne(a)) return num(0);
    if (n.name === 'abs' && a.kind === 'num') return num(Math.abs(a.value));
    if (n.name === 'abs' && a.kind === 'call' && a.name === 'abs') return a;
    return call(n.name, a);
  }

  if (n.kind === 'bin') {
    const L = simplify(n.left);
    const R = simplify(n.right);

    if (n.op === '+') {
      if (isZero(L)) return R;
      if (isZero(R)) return L;
      if (L.kind === 'num' && R.kind === 'num') return numToAst(L.value + R.value);
      if (R.kind === 'neg') return simplify(bin('-', L, R.arg));
      if (L.kind === 'neg' && R.kind !== 'neg') return simplify(bin('-', R, L.arg));
      return bin('+', L, R);
    }

    if (n.op === '-') {
      if (isZero(R)) return L;
      if (isZero(L)) return simplify(neg(R));
      if (L.kind === 'num' && R.kind === 'num') return numToAst(L.value - R.value);
      if (R.kind === 'neg') return simplify(bin('+', L, R.arg));
      if (astEqual(L, R)) return num(0);
      return bin('-', L, R);
    }

    if (n.op === '*') {
      if (isZero(L) || isZero(R)) return num(0);
      if (isOne(L)) return R;
      if (isOne(R)) return L;
      if (isNegOne(L)) return simplify(neg(R));
      if (isNegOne(R)) return simplify(neg(L));
      if (L.kind === 'neg' && R.kind === 'neg') return simplify(bin('*', L.arg, R.arg));
      if (L.kind === 'neg') return simplify(neg(bin('*', L.arg, R)));
      if (R.kind === 'neg') return simplify(neg(bin('*', L, R.arg)));
      if (L.kind === 'num' && R.kind === 'num') return numToAst(L.value * R.value);
      // Fold numeric constants: (c * A) * d -> (c*d) * A
      if (R.kind === 'num' && L.kind !== 'num') return simplify(bin('*', R, L));
      if (L.kind === 'num' && R.kind === 'bin' && R.op === '*' && R.left.kind === 'num') {
        return simplify(bin('*', numToAst(L.value * R.left.value), R.right));
      }
      // Fold (p/q) * num
      if (L.kind === 'bin' && L.op === '/' && L.left.kind === 'num' && L.right.kind === 'num' && R.kind === 'num') {
        return numToAst((L.left.value / L.right.value) * R.value);
      }
      if (R.kind === 'bin' && R.op === '/' && R.left.kind === 'num' && R.right.kind === 'num' && L.kind === 'num') {
        return numToAst((R.left.value / R.right.value) * L.value);
      }
      // Fold A * (1/B) -> A/B and (1/B) * A -> A/B (when A is not a numeric fraction)
      const aIsNumFrac = L.kind === 'bin' && L.op === '/' && L.left.kind === 'num' && L.right.kind === 'num';
      const bIsNumFrac = R.kind === 'bin' && R.op === '/' && R.left.kind === 'num' && R.right.kind === 'num';
      if (!aIsNumFrac && R.kind === 'bin' && R.op === '/' && isOne(R.left)) {
        return simplify(bin('/', L, R.right));
      }
      if (!bIsNumFrac && L.kind === 'bin' && L.op === '/' && isOne(L.left)) {
        return simplify(bin('/', R, L.right));
      }
      // x * x^k -> x^(k+1)
      if (astEqual(L, R)) return simplify(bin('^', L, num(2)));
      return bin('*', L, R);
    }

    if (n.op === '/') {
      if (isZero(L)) return num(0);
      if (isOne(R)) return L;
      if (isNegOne(R)) return simplify(neg(L));
      if (astEqual(L, R)) return num(1);
      if (L.kind === 'neg' && R.kind === 'neg') return simplify(bin('/', L.arg, R.arg));
      if (L.kind === 'neg') return simplify(neg(bin('/', L.arg, R)));
      if (R.kind === 'neg') return simplify(neg(bin('/', L, R.arg)));
      if (L.kind === 'num' && R.kind === 'num') return numToAst(L.value / R.value);
      return bin('/', L, R);
    }

    if (n.op === '^') {
      if (isZero(R)) return num(1);
      if (isOne(R)) return L;
      if (isZero(L)) return num(0);
      if (isOne(L)) return num(1);
      if (L.kind === 'num' && R.kind === 'num' && Number.isInteger(R.value) && R.value >= 0 && R.value <= 8) {
        return numToAst(Math.pow(L.value, R.value));
      }
      if (L.kind === 'bin' && L.op === '^' && L.right.kind === 'num' && R.kind === 'num') {
        return simplify(bin('^', L.left, numToAst(L.right.value * R.value)));
      }
      return bin('^', L, R);
    }
  }
  return n;
}

export function replaceVar(n, fromVar, replacementAst) {
  if (!n) return n;
  if (n.kind === 'var' && n.name === fromVar) return cloneAst(replacementAst);
  if (n.kind === 'neg') return neg(replaceVar(n.arg, fromVar, replacementAst));
  if (n.kind === 'call') return call(n.name, replaceVar(n.arg, fromVar, replacementAst));
  if (n.kind === 'bin') {
    return bin(n.op, replaceVar(n.left, fromVar, replacementAst), replaceVar(n.right, fromVar, replacementAst));
  }
  if (n.kind === 'highlight') return highlightNode(n.role, replaceVar(n.node, fromVar, replacementAst));
  if (n.kind === 'cancel') return cancelNode(replaceVar(n.node, fromVar, replacementAst));
  return cloneAst(n);
}

// Replace occurrences of exact subtree `target` with `replacement`
function replaceSubtree(n, target, replacement) {
  if (!n) return n;
  if (astEqual(n, target)) return cloneAst(replacement);
  if (n.kind === 'neg') return neg(replaceSubtree(n.arg, target, replacement));
  if (n.kind === 'call') return call(n.name, replaceSubtree(n.arg, target, replacement));
  if (n.kind === 'bin') {
    return bin(
      n.op,
      replaceSubtree(n.left, target, replacement),
      replaceSubtree(n.right, target, replacement)
    );
  }
  return cloneAst(n);
}

// ============================================================
// Symbolic Differentiation d/d(varName)
// ============================================================

export function diffAst(n, v = 'x') {
  if (!n) return num(0);
  if (n.kind === 'highlight' || n.kind === 'cancel') return diffAst(n.node, v);
  if (n.kind === 'num' || n.kind === 'const') return num(0);
  if (n.kind === 'var') return n.name === v ? num(1) : num(0);
  if (n.kind === 'neg') return simplify(neg(diffAst(n.arg, v)));

  if (n.kind === 'bin') {
    const L = n.left;
    const R = n.right;
    const dL = diffAst(L, v);
    const dR = diffAst(R, v);
    switch (n.op) {
      case '+': return simplify(bin('+', dL, dR));
      case '-': return simplify(bin('-', dL, dR));
      case '*': return simplify(bin('+', bin('*', dL, R), bin('*', L, dR)));
      case '/': return simplify(bin('/', bin('-', bin('*', dL, R), bin('*', L, dR)), bin('^', R, num(2))));
      case '^': {
        const cR = evalConstOnly(R);
        if (cR !== null) {
          // Power rule: R * L^(R-1) * dL
          return simplify(bin('*', bin('*', numToAst(cR), bin('^', L, numToAst(cR - 1))), dL));
        }
        if (isConstE(L)) {
          return simplify(bin('*', cloneAst(n), dR));
        }
        const cL = evalConstOnly(L);
        if (cL !== null && cL > 0) {
          return simplify(bin('*', bin('*', cloneAst(n), call('ln', L)), dR));
        }
        // General f(x)^g(x)
        return simplify(bin('*', cloneAst(n), diffAst(bin('*', R, call('ln', L)), v)));
      }
      default: return num(0);
    }
  }

  if (n.kind === 'call') {
    const a = n.arg;
    const da = diffAst(a, v);
    switch (n.name) {
      case 'sin': return simplify(bin('*', call('cos', a), da));
      case 'cos': return simplify(neg(bin('*', call('sin', a), da)));
      case 'tan': return simplify(bin('*', bin('^', call('sec', a), num(2)), da));
      case 'cot': return simplify(neg(bin('*', bin('^', call('cosec', a), num(2)), da)));
      case 'sec': return simplify(bin('*', bin('*', call('sec', a), call('tan', a)), da));
      case 'cosec': return simplify(neg(bin('*', bin('*', call('cosec', a), call('cot', a)), da)));
      case 'ln': return simplify(bin('/', da, a));
      case 'exp': return simplify(bin('*', bin('^', symConst('e', Math.E), a), da));
      case 'sqrt': return simplify(bin('/', da, bin('*', num(2), call('sqrt', a))));
      case 'asin': return simplify(bin('/', da, call('sqrt', bin('-', num(1), bin('^', a, num(2))))));
      case 'acos': return simplify(neg(bin('/', da, call('sqrt', bin('-', num(1), bin('^', a, num(2)))))));
      case 'atan': return simplify(bin('/', da, bin('+', num(1), bin('^', a, num(2)))));
      case 'abs': return simplify(bin('*', bin('/', a, call('abs', a)), da));
      default: return num(0);
    }
  }
  return num(0);
}

// ============================================================
// Pretty Plain-Text String Formatter (for logs, labels, inputs)
// ============================================================

export function astToString(n) {
  if (!n) return '';
  switch (n.kind) {
    case 'num': return fmtNum(n.value);
    case 'const': return n.symbol;
    case 'var': return n.name;
    case 'neg': {
      const s = astToString(n.arg);
      return n.arg.kind === 'bin' && (n.arg.op === '+' || n.arg.op === '-') ? `-(${s})` : `-${s}`;
    }
    case 'call': {
      if (n.name === 'asin') return `sin⁻¹(${astToString(n.arg)})`;
      if (n.name === 'acos') return `cos⁻¹(${astToString(n.arg)})`;
      if (n.name === 'atan') return `tan⁻¹(${astToString(n.arg)})`;
      if (n.name === 'abs') return `|${astToString(n.arg)}|`;
      if (n.name === 'sqrt') return `√(${astToString(n.arg)})`;
      return `${n.name}(${astToString(n.arg)})`;
    }
    case 'bin': {
      const wrap = (child, op, isRight) => {
        const s = astToString(child);
        if (op === '^') {
          if (!isRight && (child.kind === 'bin' || child.kind === 'neg')) return `(${s})`;
          if (isRight && child.kind === 'bin') return `(${s})`;
        }
        if (op === '*' && child.kind === 'bin' && (child.op === '+' || child.op === '-')) return `(${s})`;
        if (op === '/' && child.kind === 'bin' && (child.op === '+' || child.op === '-' || (isRight && (child.op === '*' || child.op === '/')))) {
          return `(${s})`;
        }
        if (op === '-' && isRight && child.kind === 'bin' && (child.op === '+' || child.op === '-')) return `(${s})`;
        return s;
      };
      if (n.op === '^' && n.left.kind === 'call' && TRIG_FUNCS.has(n.left.name) && n.right.kind === 'num' && Number.isInteger(n.right.value) && n.right.value >= 2) {
        return `${n.left.name}^${n.right.value}(${astToString(n.left.arg)})`;
      }
      const ls = wrap(n.left, n.op, false);
      const rs = wrap(n.right, n.op, true);
      if (n.op === '+') return `${ls} + ${rs}`;
      if (n.op === '-') return `${ls} - ${rs}`;
      if (n.op === '*') {
        if (n.left.kind === 'num' && (n.right.kind === 'var' || n.right.kind === 'call' || (n.right.kind === 'bin' && n.right.op === '^'))) {
          return `${ls}${rs}`;
        }
        return `${ls}·${rs}`;
      }
      if (n.op === '/') return `${ls}/${rs}`;
      if (n.op === '^') return `${ls}^${rs}`;
      return `${ls}${n.op}${rs}`;
    }
    case 'highlight':
    case 'cancel':
      return astToString(n.node);
    case 'eq':
      return `${astToString(n.left)} = ${astToString(n.right)}`;
    case 'integral':
      return `∫ ${astToString(n.integrand)} d${n.variable}`;
    default:
      return '';
  }
}

// ============================================================
// Sample-Point Generator & Multi-Point Numerical Verification
// ============================================================

const PROBE_XS = [
  0.23, 0.41, 0.67, 0.89, 1.17, 1.43, 1.79, 2.13, 2.57, 3.11,
  -0.29, -0.53, -0.83, -1.27, -1.73, 0.13, 0.52, 0.77, 1.91, 2.84,
];

function getValidSamplePoints(astList, needed = 10) {
  const pts = [];
  for (const x of PROBE_XS) {
    let ok = true;
    for (const a of astList) {
      const v = evalAst(a, { x });
      if (!Number.isFinite(v) || Math.abs(v) > 1e7) {
        ok = false;
        break;
      }
    }
    if (ok) pts.push(x);
    if (pts.length >= needed) break;
  }
  return pts;
}

// Check if exprA(x) === k * exprB(x) across valid domain points; returns constant k or null
function checkConstantRatio(exprA, exprB) {
  const pts = getValidSamplePoints([exprA, exprB], 12);
  if (pts.length < 4) return null;
  let ratio = null;
  let nonZeroCount = 0;
  for (const x of pts) {
    const va = evalAst(exprA, { x });
    const vb = evalAst(exprB, { x });
    if (Math.abs(vb) < 1e-9) {
      if (Math.abs(va) > 1e-6) return null;
      continue;
    }
    const r = va / vb;
    if (!Number.isFinite(r)) return null;
    if (ratio === null) {
      ratio = r;
    } else {
      const tol = 1e-5 * Math.max(1, Math.abs(ratio));
      if (Math.abs(r - ratio) > tol) return null;
    }
    nonZeroCount++;
  }
  if (nonZeroCount < 3 || ratio === null || Math.abs(ratio) < 1e-10) return null;
  return ratio;
}

// Verify d/dx [F(x)] == I(x) numerically across domain points
export function verifyAntiderivative(F_ast, I_ast) {
  const pts = getValidSamplePoints([F_ast, I_ast], 10);
  if (pts.length < 3) return false;
  let checked = 0;
  for (const x of pts) {
    const h = 1e-5;
    const fPlus = evalAst(F_ast, { x: x + h });
    const fMinus = evalAst(F_ast, { x: x - h });
    const target = evalAst(I_ast, { x });
    if (!Number.isFinite(fPlus) || !Number.isFinite(fMinus) || !Number.isFinite(target)) continue;
    const numDeriv = (fPlus - fMinus) / (2 * h);
    const tol = 1e-3 * Math.max(1, Math.abs(target));
    if (Math.abs(numDeriv - target) > tol) return false;
    checked++;
  }
  return checked >= 3;
}

// ============================================================
// Elementary u-World Integrator (integrateInU)
// ============================================================

function unwrapAbsIfPositive(arg) {
  // Check if arg is strictly positive everywhere we test (e.g. 1 + x^2, 1 + e^x)
  // For pedagogical precision (matching Activity 12.12), keep |...| unless obviously always > 0
  if (arg.kind === 'bin' && arg.op === '+') {
    const posTerm = (t) =>
      (t.kind === 'num' && t.value > 0) ||
      (t.kind === 'bin' && t.op === '^' && isConstE(t.left)) ||
      (t.kind === 'bin' && t.op === '^' && t.right.kind === 'num' && Number.isInteger(t.right.value) && t.right.value % 2 === 0);
    if (posTerm(arg.left) && posTerm(arg.right)) {
      return arg; // strictly positive, no abs bars needed (e.g. ln(1+x^2), ln(1+e^x))
    }
  }
  return call('abs', arg);
}

// Detect if `expr` (in variable `u`) is a linear combination of integrable atomic u-forms
function splitAdditiveTerms(n) {
  if (!n) return [];
  if (n.kind === 'bin' && n.op === '+') {
    return [...splitAdditiveTerms(n.left), ...splitAdditiveTerms(n.right)];
  }
  if (n.kind === 'bin' && n.op === '-') {
    return [...splitAdditiveTerms(n.left), ...splitAdditiveTerms(simplify(neg(n.right)))];
  }
  return [n];
}

function isJustU(n) {
  return n && n.kind === 'var' && n.name === 'u';
}

// Match core atomic expression in u (returns { antideriv, ruleEn, ruleBi } or null)
function integrateAtomicU(expr) {
  const s = simplify(expr);
  const { coeff, core } = extractNumericFactor(s);
  if (Math.abs(coeff) < EPS) return { antideriv: num(0), ruleEn: 'Zero', ruleBi: '零函数' };

  const wrap = (anti, ruleEn, ruleBi) => ({
    antideriv: simplify(applyCoeff(coeff, anti)),
    ruleEn,
    ruleBi,
  });

  // 1. Constant: ∫ 1 du = u
  if (!containsVar(core, 'u')) {
    return wrap(bin('*', core, varNode('u')), 'Constant Rule: ∫ k du = ku', '常数积分：∫ k du = ku');
  }

  // 2. Just u: ∫ u du = (1/2) u^2
  if (isJustU(core)) {
    return wrap(bin('*', bin('/', num(1), num(2)), bin('^', varNode('u'), num(2))), 'Power Rule: ∫ u du = ½u²', '幂函数公式：∫ u du = ½u²');
  }

  // 3. u^p (p != -1) or u^(-1)
  if (core.kind === 'bin' && core.op === '^' && isJustU(core.left)) {
    const p = evalConstOnly(core.right);
    if (p !== null) {
      if (Math.abs(p + 1) < EPS) {
        return wrap(call('ln', call('abs', varNode('u'))), 'Logarithmic Integral: ∫ (1/u) du = ln|u|', '对数积分公式：∫ (1/u) du = ln|u|');
      }
      const np1 = p + 1;
      const anti = simplify(bin('*', numToAst(1 / np1), bin('^', varNode('u'), numToAst(np1))));
      return wrap(anti, `Power Rule: ∫ u^n du = u^(n+1)/(n+1)`, `幂函数公式：∫ u^n du = u^(n+1)/(n+1)`);
    }
  }

  // 4. sqrt(u) = u^(1/2)
  if (core.kind === 'call' && core.name === 'sqrt' && isJustU(core.arg)) {
    return wrap(
      bin('*', bin('/', num(2), num(3)), bin('^', varNode('u'), bin('/', num(3), num(2)))),
      'Power Rule: ∫ √u du = (2/3) u^(3/2)',
      '幂函数公式：∫ √u du = (2/3) u^(3/2)'
    );
  }

  // 5. 1 / u, 1 / u^p, 1 / sqrt(u), 1 / (1 + u^2), 1 / (a^2 + u^2), 1 / sqrt(1 - u^2)
  if (core.kind === 'bin' && core.op === '/' && isOne(core.left)) {
    const d = core.right;
    if (isJustU(d)) {
      return wrap(call('ln', call('abs', varNode('u'))), 'Logarithmic Integral: ∫ (1/u) du = ln|u|', '对数积分公式：∫ (1/u) du = ln|u|');
    }
    if (d.kind === 'call' && d.name === 'sqrt' && isJustU(d.arg)) {
      return wrap(bin('*', num(2), call('sqrt', varNode('u'))), 'Power Rule: ∫ (1/√u) du = 2√u', '幂函数公式：∫ (1/√u) du = 2√u');
    }
    if (d.kind === 'bin' && d.op === '^' && isJustU(d.left)) {
      const p = evalConstOnly(d.right);
      if (p !== null && Math.abs(p - 1) > EPS) {
        const newP = 1 - p;
        const anti = simplify(bin('*', numToAst(1 / newP), bin('^', varNode('u'), numToAst(newP))));
        return wrap(anti, 'Power Rule: ∫ u^(-n) du = u^(1-n)/(1-n)', '负幂函数公式：∫ u^(-n) du = u^(1-n)/(1-n)');
      }
    }
    // 1 / (a + u^2) or 1 / (u^2 + a)
    if (d.kind === 'bin' && d.op === '+') {
      const checkSumSq = (cNode, u2Node) => {
        const cVal = evalConstOnly(cNode);
        if (cVal !== null && cVal > 0 && u2Node.kind === 'bin' && u2Node.op === '^' && isJustU(u2Node.left) && isNum(u2Node.right, 2)) {
          const a = Math.sqrt(cVal);
          if (Math.abs(a - 1) < EPS) {
            return wrap(call('atan', varNode('u')), 'Inverse Trig: ∫ 1/(1+u²) du = tan⁻¹(u)', '反三角积分：∫ 1/(1+u²) du = tan⁻¹(u)');
          }
          const aAst = numToAst(a);
          return wrap(
            bin('*', bin('/', num(1), aAst), call('atan', bin('/', varNode('u'), aAst))),
            'Inverse Trig: ∫ 1/(a²+u²) du = (1/a) tan⁻¹(u/a)',
            '反三角积分：∫ 1/(a²+u²) du = (1/a) tan⁻¹(u/a)'
          );
        }
        return null;
      };
      const m1 = checkSumSq(d.left, d.right) || checkSumSq(d.right, d.left);
      if (m1) return m1;
    }
    // 1 / sqrt(a^2 - u^2)
    if (d.kind === 'call' && d.name === 'sqrt' && d.arg.kind === 'bin' && d.arg.op === '-') {
      const cVal = evalConstOnly(d.arg.left);
      const u2 = d.arg.right;
      if (cVal !== null && cVal > 0 && u2.kind === 'bin' && u2.op === '^' && isJustU(u2.left) && isNum(u2.right, 2)) {
        const a = Math.sqrt(cVal);
        if (Math.abs(a - 1) < EPS) {
          return wrap(call('asin', varNode('u')), 'Inverse Trig: ∫ 1/√(1−u²) du = sin⁻¹(u)', '反三角积分：∫ 1/√(1−u²) du = sin⁻¹(u)');
        }
        return wrap(call('asin', bin('/', varNode('u'), numToAst(a))), 'Inverse Trig: ∫ 1/√(a²−u²) du = sin⁻¹(u/a)', '反三角积分：∫ 1/√(a²−u²) du = sin⁻¹(u/a)');
      }
    }
    // 1 / cos^2(u) = sec^2(u), 1 / sin^2(u) = cosec^2(u)
    if (d.kind === 'bin' && d.op === '^' && isNum(d.right, 2) && d.left.kind === 'call' && isJustU(d.left.arg)) {
      if (d.left.name === 'cos') {
        return wrap(call('tan', varNode('u')), 'Standard Trig: ∫ sec²(u) du = tan(u)', '标准三角积分：∫ sec²(u) du = tan(u)');
      }
      if (d.left.name === 'sin') {
        return wrap(neg(call('cot', varNode('u'))), 'Standard Trig: ∫ cosec²(u) du = −cot(u)', '标准三角积分：∫ cosec²(u) du = −cot(u)');
      }
    }
  }

  // 6. Exponential: e^u, a^u
  if (core.kind === 'bin' && core.op === '^' && isJustU(core.right)) {
    if (isConstE(core.left)) {
      return wrap(bin('^', symConst('e', Math.E), varNode('u')), 'Exponential Integral: ∫ e^u du = e^u', '指数积分公式：∫ e^u du = e^u');
    }
    const baseVal = evalConstOnly(core.left);
    if (baseVal !== null && baseVal > 0 && Math.abs(baseVal - 1) > EPS) {
      return wrap(
        bin('/', cloneAst(core), call('ln', cloneAst(core.left))),
        'Exponential Integral: ∫ a^u du = a^u / ln(a)',
        '一般指数积分：∫ a^u du = a^u / ln(a)'
      );
    }
  }

  // 7. Standard trig functions of u (Unit 12.2, p. 153)
  if (core.kind === 'call' && isJustU(core.arg)) {
    switch (core.name) {
      case 'cos': return wrap(call('sin', varNode('u')), 'Standard Trig: ∫ cos(u) du = sin(u)', '标准三角积分：∫ cos(u) du = sin(u)');
      case 'sin': return wrap(neg(call('cos', varNode('u'))), 'Standard Trig: ∫ sin(u) du = −cos(u)', '标准三角积分：∫ sin(u) du = −cos(u)');
      case 'tan': return wrap(neg(call('ln', call('abs', call('cos', varNode('u'))))), 'Log-Trig Integral: ∫ tan(u) du = −ln|cos(u)|', '正切积分公式：∫ tan(u) du = −ln|cos(u)|');
      case 'cot': return wrap(call('ln', call('abs', call('sin', varNode('u')))), 'Log-Trig Integral: ∫ cot(u) du = ln|sin(u)|', '余切积分公式：∫ cot(u) du = ln|sin(u)|');
      default: break;
    }
  }

  // 8. sec^2(u) and cosec^2(u)
  if (core.kind === 'bin' && core.op === '^' && isNum(core.right, 2) && core.left.kind === 'call' && isJustU(core.left.arg)) {
    if (core.left.name === 'sec') {
      return wrap(call('tan', varNode('u')), 'Standard Trig: ∫ sec²(u) du = tan(u)', '标准三角积分：∫ sec²(u) du = tan(u)');
    }
    if (core.left.name === 'cosec') {
      return wrap(neg(call('cot', varNode('u'))), 'Standard Trig: ∫ cosec²(u) du = −cot(u)', '标准三角积分：∫ cosec²(u) du = −cot(u)');
    }
  }

  // 9. sec(u)tan(u) and cosec(u)cot(u)
  if (core.kind === 'bin' && core.op === '*' && core.left.kind === 'call' && core.right.kind === 'call' && isJustU(core.left.arg) && isJustU(core.right.arg)) {
    const names = [core.left.name, core.right.name].sort().join('+');
    if (names === 'sec+tan') {
      return wrap(call('sec', varNode('u')), 'Standard Trig: ∫ sec(u)tan(u) du = sec(u)', '标准三角积分：∫ sec(u)tan(u) du = sec(u)');
    }
    if (names === 'cosec+cot') {
      return wrap(neg(call('cosec', varNode('u'))), 'Standard Trig: ∫ cosec(u)cot(u) du = −cosec(u)', '标准三角积分：∫ cosec(u)cot(u) du = −cosec(u)');
    }
  }

  return null;
}

export function integrateInU(exprU) {
  // First try as a single atomic form
  const direct = integrateAtomicU(exprU);
  if (direct) return direct;

  // Try splitting additive terms (e.g., from linear back-substitution u^(3/2) - u^(1/2) or 1 - 1/u)
  const terms = splitAdditiveTerms(simplify(exprU));
  if (terms.length > 1) {
    const parts = [];
    for (const t of terms) {
      const r = integrateAtomicU(t);
      if (!r) return null;
      parts.push(r.antideriv);
    }
    let acc = parts[0];
    for (let i = 1; i < parts.length; i++) {
      acc = simplify(bin('+', acc, parts[i]));
    }
    return {
      antideriv: acc,
      ruleEn: 'Term-by-Term Standard Integration in u',
      ruleBi: '展开后对 u 逐项套用基本积分公式',
    };
  }
  return null;
}

// ============================================================
// Candidate Inner Function g(x) Extractor & Outer f(u) Matcher
// ============================================================

function collectCandidateInnerFunctions(ast) {
  const seen = new Set();
  const candidates = [];

  const add = (node, priority, reasonEn, reasonBi) => {
    if (!node) return;
    const s = simplify(node);
    if (!containsVar(s, 'x')) return;
    // Skip bare 'x' unless needed as fallback (u = x is trivial, not real substitution)
    if (s.kind === 'var' && s.name === 'x') return;
    // Avoid negative wrapper duplicates: prefer positive leading g(x)
    const canonical = s.kind === 'neg' ? s.arg : s;
    const key = astKey(canonical);
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ g: canonical, priority, reasonEn, reasonBi });
  };

  function walk(n, depth = 0) {
    if (!n) return;
    if (n.kind === 'call') {
      // Argument inside trig/ln/sqrt/exp: sin(x^2) -> x^2; sqrt(1+x^2) -> 1+x^2
      if (containsVar(n.arg, 'x') && !(n.arg.kind === 'var' && n.arg.name === 'x')) {
        add(n.arg, 100 - depth * 3, `Inside ${n.name}(...)`, `位于 ${n.name}(...) 内部`);
      }
      // The function itself as inner g(x): sin^2(x)*cos(x) -> u = sin(x); 1/(x*ln(x)) -> u = ln(x)
      if (n.name === 'sin' || n.name === 'cos' || n.name === 'ln' || n.name === 'tan' || n.name === 'sec') {
        add(n, 85 - depth * 3, `Function factor ${astToString(n)}`, `函数因子 ${astToString(n)}`);
      }
      if (n.name === 'sqrt') {
        // Prefer substituting inside sqrt first (priority 100), keep u = sqrt(...) as secondary alternative (priority 60)
        add(n, 60 - depth * 3, `Radical factor ${astToString(n)}`, `根式因子 ${astToString(n)}`);
      }
      // Special trig quotients: tan(A) -> cos(A), cot(A) -> sin(A)
      if (n.name === 'tan') {
        add(call('cos', n.arg), 82 - depth * 3, 'Denominator of tan = sin/cos', '将 tan 改写为 sin/cos 后的分母');
      }
      if (n.name === 'cot') {
        add(call('sin', n.arg), 82 - depth * 3, 'Denominator of cot = cos/sin', '将 cot 改写为 cos/sin 后的分母');
      }
      walk(n.arg, depth + 1);
      return;
    }

    if (n.kind === 'bin') {
      if (n.op === '/') {
        // Denominator is a prime candidate for g'(x)/g(x) -> ln|g(x)|!
        add(n.right, 96 - depth * 3, 'Denominator of fraction', '分母整体作为换元核心');
        // Also if denominator is product like x*ln(x), walk will collect ln(x)
        // If denominator is power like (1+x^2)^2 or sqrt(1+x^2), collect inner base too
        if (n.right.kind === 'bin' && n.right.op === '^') {
          add(n.right.left, 94 - depth * 3, 'Base inside denominator power', '分母幂函数的底数');
        }
        if (n.right.kind === 'call' && n.right.name === 'sqrt') {
          add(n.right.arg, 94 - depth * 3, 'Expression inside denominator √(...)', '分母根号内的表达式');
        }
      }
      if (n.op === '^') {
        if (isConstE(n.left)) {
          // e^(g(x)) -> candidate g(x) AND candidate e^(g(x))
          if (!(n.right.kind === 'var' && n.right.name === 'x')) {
            add(n.right, 95 - depth * 3, 'Exponent of e^(...)', '自然指数 e^(...) 的指数层');
          }
          add(n, 78 - depth * 3, 'Exponential factor e^(...)', '指数因子 e^(...)');
        } else {
          // Base of power: (x^2+1)^5 -> x^2+1; sin^2(x) -> sin(x)
          add(n.left, 92 - depth * 3, 'Base of power (...)', '幂函数的底数层');
          // Even power x^(2m) (m >= 2) -> x^m (for inverse trig like 2x/sqrt(1-x^4), 2x/(1+x^4))
          if (n.left.kind === 'var' && n.left.name === 'x' && n.right.kind === 'num' && Number.isInteger(n.right.value) && n.right.value >= 4 && n.right.value % 2 === 0) {
            add(bin('^', varNode('x'), num(n.right.value / 2)), 96 - depth * 3, `Square root of x^${n.right.value}`, `将 x^${n.right.value} 看作 (x^${n.right.value / 2})²`);
          }
        }
      }
      // Scaled square c * x^2 -> sqrt(c) * x (e.g. 1/(1 + 4x^2) -> u = 2x, 1/sqrt(1 - 9x^2) -> u = 3x)
      if (n.op === '*' && n.left.kind === 'num' && n.left.value > 0 && n.right.kind === 'bin' && n.right.op === '^' && n.right.left.kind === 'var' && n.right.left.name === 'x' && isNum(n.right.right, 2)) {
        const rootC = Math.sqrt(n.left.value);
        if (Math.abs(rootC - Math.round(rootC)) < EPS && rootC > 1) {
          add(bin('*', num(Math.round(rootC)), varNode('x')), 88 - depth * 3, `Linear scaling ${Math.round(rootC)}x for (${Math.round(rootC)}x)²`, `将 ${n.left.value}x² 改写为 (${Math.round(rootC)}x)²`);
        }
      }
      walk(n.left, depth + 1);
      walk(n.right, depth + 1);
    }
    if (n.kind === 'neg') walk(n.arg, depth + 1);
  }

  walk(ast, 0);
  candidates.sort((a, b) => b.priority - a.priority);
  return candidates;
}

// Catalog of canonical outer functions f(u) to match Q(x) = I(x) / g'(x) against f(g(x))
function buildCanonicalOuterTemplates() {
  const u = varNode('u');
  const templates = [
    { name: '1', f: num(1), complexity: 1 },
    { name: '1/u', f: bin('/', num(1), u), complexity: 2 },
    { name: 'u', f: u, complexity: 2 },
    { name: 'u^2', f: bin('^', u, num(2)), complexity: 3 },
    { name: 'u^3', f: bin('^', u, num(3)), complexity: 3 },
    { name: 'u^4', f: bin('^', u, num(4)), complexity: 3 },
    { name: 'u^5', f: bin('^', u, num(5)), complexity: 3 },
    { name: 'u^6', f: bin('^', u, num(6)), complexity: 3 },
    { name: 'sqrt(u)', f: call('sqrt', u), complexity: 3 },
    { name: '1/sqrt(u)', f: bin('/', num(1), call('sqrt', u)), complexity: 3 },
    { name: '1/u^2', f: bin('/', num(1), bin('^', u, num(2))), complexity: 3 },
    { name: '1/u^3', f: bin('/', num(1), bin('^', u, num(3))), complexity: 3 },
    { name: '1/u^4', f: bin('/', num(1), bin('^', u, num(4))), complexity: 3 },
    { name: 'sin(u)', f: call('sin', u), complexity: 3 },
    { name: 'cos(u)', f: call('cos', u), complexity: 3 },
    { name: 'tan(u)', f: call('tan', u), complexity: 4 },
    { name: 'cot(u)', f: call('cot', u), complexity: 4 },
    { name: 'sec^2(u)', f: bin('^', call('sec', u), num(2)), complexity: 4 },
    { name: 'cosec^2(u)', f: bin('^', call('cosec', u), num(2)), complexity: 4 },
    { name: 'sec(u)tan(u)', f: bin('*', call('sec', u), call('tan', u)), complexity: 5 },
    { name: 'cosec(u)cot(u)', f: bin('*', call('cosec', u), call('cot', u)), complexity: 5 },
    { name: 'e^u', f: bin('^', symConst('e', Math.E), u), complexity: 3 },
    { name: '1/(1+u^2)', f: bin('/', num(1), bin('+', num(1), bin('^', u, num(2)))), complexity: 4 },
    { name: '1/sqrt(1-u^2)', f: bin('/', num(1), call('sqrt', bin('-', num(1), bin('^', u, num(2))))), complexity: 4 },
  ];
  return templates;
}

const OUTER_TEMPLATES = buildCanonicalOuterTemplates();

// Also dynamically derive an outer f(u) directly by replacing g(x) -> u in the quotient or integrand
function tryStructuralReplaceOuter(integrand, g, gp) {
  // 1. Try direct AST substitution on integrand / gp when gp matches a factor
  const replacedIntegrand = simplify(replaceSubtree(integrand, g, varNode('u')));
  if (!containsVar(replacedIntegrand, 'x')) {
    // e.g., sin(2x) where g=2x, gp=2 (constant!) -> integrand becomes sin(u), ratio k = 1/gp
    const gpConst = evalConstOnly(gp);
    if (gpConst !== null && Math.abs(gpConst) > EPS) {
      return { f_u: replacedIntegrand, k: 1 / gpConst };
    }
  }

  // 2. Check all canonical outer templates f(u) by testing whether I(x) / g'(x) === k * f(g(x))!
  const quotient = bin('/', integrand, gp);
  for (const tpl of OUTER_TEMPLATES) {
    const fOfG = replaceVar(tpl.f, 'u', g);
    const k = checkConstantRatio(quotient, fOfG);
    if (k !== null) {
      // Make sure f(u) is non-trivial or genuinely integrates (for f(u)=1, g'(x) itself is integrand — skip unless user asked for it)
      if (tpl.name === '1') continue;
      return { f_u: cloneAst(tpl.f), k };
    }
  }

  // 3. Check fractional powers u^p for arbitrary power p present in integrand (e.g. (x^2+1)^(3/2) or (1+x)^7)
  const exponents = new Set();
  const gatherExp = (node) => {
    if (!node) return;
    if (node.kind === 'bin' && node.op === '^') {
      const p = evalConstOnly(node.right);
      if (p !== null && Math.abs(p) <= 20) {
        exponents.add(p);
        exponents.add(-p);
      }
    }
    if (node.arg) gatherExp(node.arg);
    if (node.left) gatherExp(node.left);
    if (node.right) gatherExp(node.right);
  };
  gatherExp(integrand);
  for (const p of exponents) {
    const fCand = p < 0 ? bin('/', num(1), bin('^', varNode('u'), numToAst(-p))) : bin('^', varNode('u'), numToAst(p));
    const fOfG = replaceVar(fCand, 'u', g);
    const k = checkConstantRatio(quotient, fOfG);
    if (k !== null) {
      return { f_u: simplify(fCand), k };
    }
  }

  // 4. Check a^u for any numeric base a in integrand (e.g. 2^(x^2) * 2x)
  const bases = new Set();
  const gatherBase = (node) => {
    if (!node) return;
    if (node.kind === 'bin' && node.op === '^') {
      const b = evalConstOnly(node.left);
      if (b !== null && b > 0 && Math.abs(b - 1) > EPS && Math.abs(b - Math.E) > 1e-4) {
        bases.add(b);
      }
    }
    if (node.arg) gatherBase(node.arg);
    if (node.left) gatherBase(node.left);
    if (node.right) gatherBase(node.right);
  };
  gatherBase(integrand);
  for (const b of bases) {
    const fCand = bin('^', numToAst(b), varNode('u'));
    const fOfG = replaceVar(fCand, 'u', g);
    const k = checkConstantRatio(quotient, fOfG);
    if (k !== null) {
      return { f_u: fCand, k };
    }
  }

  return null;
}

// Check if g(x) = a*x + b (linear), enabling algebraic back-substitution x = (u - b)/a
// Handles integrals like ∫ x * sqrt(x + 1) dx, ∫ x / (x + 1) dx, ∫ x * (2x - 1)^3 dx
function extractLinearCoefficients(g) {
  // Test linearity numerically via second derivative = 0 and extract a, b
  const g0 = evalAst(g, { x: 0 });
  const g1 = evalAst(g, { x: 1 });
  const g2 = evalAst(g, { x: 2 });
  const gm1 = evalAst(g, { x: -1 });
  if (![g0, g1, g2, gm1].every(Number.isFinite)) return null;
  const a = g1 - g0;
  const b = g0;
  if (Math.abs(a) < EPS) return null;
  if (Math.abs(g2 - (2 * a + b)) > 1e-6 || Math.abs(gm1 - (-a + b)) > 1e-6) return null;
  // Double-check at irrational point
  const gp = evalAst(g, { x: 0.731 });
  if (Math.abs(gp - (a * 0.731 + b)) > 1e-6) return null;
  return { a, b };
}

function tryLinearBackSubstitution(integrand, g, gp) {
  const lin = extractLinearCoefficients(g);
  if (!lin) return null;
  const { a, b } = lin;
  // x = (u - b) / a
  const xInU = simplify(bin('/', bin('-', varNode('u'), numToAst(b)), numToAst(a)));
  const rawU = simplify(bin('*', numToAst(1 / a), replaceVar(integrand, 'x', xInU)));

  // Try to expand common forms: (c1*u + c0) * u^p  or  (c1*u + c0) / u
  const expanded = expandLinearPowerInU(rawU);
  if (!expanded) return null;

  const integ = integrateInU(expanded);
  if (!integ) return null;
  const F_x = simplify(replaceVar(integ.antideriv, 'u', g));
  if (!verifyAntiderivative(F_x, integrand)) return null;

  return {
    mode: 'linear-backsub',
    g,
    gp,
    xInU,
    k: 1 / a,
    kAst: numToAst(1 / a),
    f_u: expanded,
    rawU,
    F_u: integ.antideriv,
    F_x,
    ruleEn: integ.ruleEn,
    ruleBi: integ.ruleBi,
  };
}

// Expand products/quotients of (A*u + B) with u^p or sqrt(u) into sum of power terms in u
function expandLinearPowerInU(exprU) {
  // Check if exprU is numerically equal to c1*u^p1 + c2*u^p2 (e.g., (u-1)*sqrt(u) = u^(3/2) - u^(1/2), or (u-1)/u = 1 - 1/u)
  const candidatePowers = [
    [1.5, 0.5],
    [0.5, -0.5],
    [0, -1],
    [-1, -2],
    [2, 1],
    [3, 2],
    [4, 3],
    [5, 4],
    [6, 5],
    [2.5, 1.5],
  ];
  const sampleU = [0.4, 0.9, 1.5, 2.3, 3.7, 5.1];
  const vals = sampleU.map((u) => evalAst(exprU, { u }));
  if (vals.some((v) => !Number.isFinite(v))) return null;

  for (const [p1, p2] of candidatePowers) {
    // Solve 2x2 linear system on first two sample points
    const u0 = sampleU[0], u1 = sampleU[1];
    const a11 = Math.pow(u0, p1), a12 = Math.pow(u0, p2);
    const a21 = Math.pow(u1, p1), a22 = Math.pow(u1, p2);
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-10) continue;
    const c1 = (vals[0] * a22 - vals[1] * a12) / det;
    const c2 = (a11 * vals[1] - a21 * vals[0]) / det;
    // Verify across all remaining points
    let match = true;
    for (let i = 2; i < sampleU.length; i++) {
      const pred = c1 * Math.pow(sampleU[i], p1) + c2 * Math.pow(sampleU[i], p2);
      if (Math.abs(pred - vals[i]) > 1e-5 * Math.max(1, Math.abs(vals[i]))) {
        match = false;
        break;
      }
    }
    if (match) {
      const term = (c, p) => {
        if (Math.abs(c) < 1e-8) return null;
        let core;
        if (Math.abs(p) < EPS) core = num(1);
        else if (Math.abs(p - 1) < EPS) core = varNode('u');
        else if (Math.abs(p + 1) < EPS) core = bin('/', num(1), varNode('u'));
        else core = bin('^', varNode('u'), numToAst(p));
        return simplify(applyCoeff(c, core));
      };
      const t1 = term(c1, p1);
      const t2 = term(c2, p2);
      if (t1 && t2) return simplify(bin('+', t1, t2));
      if (t1) return t1;
      if (t2) return t2;
    }
  }
  return null;
}

// ============================================================
// Build Color-Coded Decomposed Display Expression & Steps
// ============================================================

function makePrettyBackSub(F_u, g) {
  // Replace ln(|u|) with ln(g) if g is strictly positive (e.g., 1+x^2, 1+e^x)
  function walk(n) {
    if (!n) return n;
    if (n.kind === 'call' && n.name === 'ln' && n.arg.kind === 'call' && n.arg.name === 'abs' && isJustU(n.arg.arg)) {
      return call('ln', unwrapAbsIfPositive(cloneAst(g)));
    }
    if (n.kind === 'var' && n.name === 'u') return cloneAst(g);
    if (n.kind === 'neg') return neg(walk(n.arg));
    if (n.kind === 'call') return call(n.name, walk(n.arg));
    if (n.kind === 'bin') return bin(n.op, walk(n.left), walk(n.right));
    return cloneAst(n);
  }
  return simplify(walk(F_u));
}

function buildColoredDecompositionAst(f_u, g, gp, k) {
  const fOfGColored = replaceVar(f_u, 'u', highlightNode('inner', cloneAst(g)));
  const outerWrapped = highlightNode('outer', fOfGColored);
  const derivWrapped = highlightNode('deriv', cloneAst(gp));

  // Special clean display for logarithmic form f(u) = 1/u -> k · [g'(x)] / [g(x)]
  if (f_u.kind === 'bin' && f_u.op === '/' && isOne(f_u.left) && isJustU(f_u.right)) {
    const frac = bin('/', derivWrapped, highlightNode('inner', cloneAst(g)));
    if (Math.abs(k - 1) < EPS) return frac;
    return bin('*', highlightNode('const', numToAst(k)), frac);
  }

  // Product form: k · f(g(x)) · g'(x)
  const prod = bin('*', outerWrapped, derivWrapped);
  if (Math.abs(k - 1) < EPS) return prod;
  return bin('*', highlightNode('const', numToAst(k)), prod);
}

// Build exact pedagogical steps for a valid substitution solution
function buildSubstitutionSteps(integrand, sol, opts = {}) {
  const { limits = null, rewriteAst = null, rewriteNoteEn = null, rewriteNoteBi = null, customNote = null } = opts;
  const { g, gp, k, f_u, F_u, F_x, mode } = sol;
  const kAst = numToAst(k);
  const isExact = Math.abs(k - 1) < EPS;
  const lowerAst = limits?.lowerAst || null;
  const upperAst = limits?.upperAst || null;
  const isDefinite = Boolean(lowerAst && upperAst);

  const steps = [];

  // Step 0: Original problem (ZERO SPOILER!)
  steps.push({
    index: 0,
    tag: { en: 'Given Integral', bi: '原始积分题目' },
    rule: {
      en: isDefinite ? 'Definite Integral' : 'Indefinite Integral',
      bi: isDefinite ? '定积分' : '不定积分',
    },
    color: 'primary',
    expr: integralNode(cloneAst(integrand), 'x', lowerAst, upperAst),
    hint: {
      en: 'Pause before revealing Step 1: Can you spot an inner function g(x) whose derivative g′(x) (up to a constant) also appears inside the integral?',
      bi: '先别急着看下一步！引导思考：被积函数里藏着哪一个「内层函数 g(x)」？它的导数 g′(x)（或常数倍）是否也同时出现在里面？',
    },
  });

  // Optional Rewrite Step (e.g., tan(x) = sin(x)/cos(x), cot(x) = cos(x)/sin(x))
  if (rewriteAst) {
    steps.push({
      tag: { en: 'Rewrite as Quotient', bi: '恒等变形（化为商式）' },
      rule: { en: 'Trig Identity', bi: '三角商数恒等式' },
      color: 'warning',
      expr: eqNode(
        integralNode(cloneAst(integrand), 'x', lowerAst, upperAst),
        integralNode(cloneAst(rewriteAst), 'x', lowerAst, upperAst)
      ),
      hint: {
        en: rewriteNoteEn || 'Rewrite the integrand so the inner function and its derivative appear explicitly.',
        bi: rewriteNoteBi || '先做三角恒等变形，让「内层函数 g(x)」与「导数护航项 g′(x)」显露出来。',
      },
    });
  }

  // Step 1: Structural Decomposition (Reveal f(g(x)) · g'(x))
  if (mode === 'linear-backsub') {
    steps.push({
      tag: { en: 'Spot Linear Substitution', bi: '结构识别：线性反代换' },
      rule: { en: 'Extended u-Sub', bi: '线性反代换结构' },
      color: 'aigc',
      expr: multiLineNode([
        eqNode(highlightNode('inner', varNode('u')), highlightNode('inner', cloneAst(g))),
        eqNode(varNode('x'), sol.xInU),
      ]),
      hint: {
        en: `The extra x outside cannot cancel with g′(x) = ${astToString(gp)}, BUT because u = ${astToString(g)} is linear, we can solve x = ${astToString(sol.xInU)} and convert EVERY x cleanly into u!`,
        bi: `外面的 x 虽然不能与 g′(x) = ${astToString(gp)} 直接抵消，但因为内层 u = ${astToString(g)} 是线性函数，可以反解出 x = ${astToString(sol.xInU)}，把所有 x 彻底替换为 u！`,
      },
    });
  } else {
    const decompExpr = buildColoredDecompositionAst(f_u, g, gp, k);
    steps.push({
      tag: { en: 'Structure Check: f(g(x)) · g′(x)', bi: '结构检验与拆分：f(g(x)) · g′(x)' },
      rule: {
        en: isExact ? 'Exact Match (k = 1)' : `Constant Scale (k = ${astToString(kAst)})`,
        bi: isExact ? '精确匹配 (k = 1)' : `常数配平 (k = ${astToString(kAst)})`,
      },
      color: 'aigc',
      expr: integralNode(decompExpr, 'x', lowerAst, upperAst),
      hint: {
        en: isExact
          ? `Exact match! Outer f(u) = ${astToString(f_u)}, inner g(x) = ${astToString(g)}, and its exact derivative g′(x) = ${astToString(gp)} is right there!`
          : `Match up to constant k = ${astToString(kAst)}! Outer f(u) = ${astToString(f_u)}, inner g(x) = ${astToString(g)}, derivative g′(x) = ${astToString(gp)} — pull constant ${astToString(kAst)} outside!`,
        bi: isExact
          ? `完美匹配！外层函数 f(u) = ${astToString(f_u)}，内层核心 g(x) = ${astToString(g)}，导数护航项 g′(x) = ${astToString(gp)} 恰好就位（无需配常数）！`
          : `常数倍匹配！外层 f(u) = ${astToString(f_u)}，内层 g(x) = ${astToString(g)}，期望导数 g′(x) = ${astToString(gp)}；只需提取常数系数 k = ${astToString(kAst)} 即可完美凑齐！`,
      },
    });
  }

  // Step 2: Set Substitution u = g(x) & Differentiate du/dx = g'(x)
  const step2Lines = [
    arrowNode(
      eqNode(highlightNode('inner', varNode('u')), highlightNode('inner', cloneAst(g))),
      eqNode(diffFrac('du', 'dx'), highlightNode('deriv', cloneAst(gp)))
    ),
    isExact
      ? eqNode(highlightNode('deriv', diffSym('u')), bin('*', highlightNode('deriv', cloneAst(gp)), diffSym('x')))
      : eqNode(
          diffSym('x'),
          bin('/', highlightNode('deriv', diffSym('u')), highlightNode('deriv', cloneAst(gp)))
        ),
  ];

  let uLowerAst = null;
  let uUpperAst = null;
  if (isDefinite) {
    const uLoVal = evalAst(g, { x: evalAst(lowerAst, {}) });
    const uHiVal = evalAst(g, { x: evalAst(upperAst, {}) });
    uLowerAst = numToAst(uLoVal);
    uUpperAst = numToAst(uHiVal);
    step2Lines.push(
      textMath(
        `Limits:  x = ${astToString(lowerAst)} → u = ${astToString(uLowerAst)},   x = ${astToString(upperAst)} → u = ${astToString(uUpperAst)}`,
        'warning'
      )
    );
  }

  steps.push({
    tag: { en: 'Set Substitution u = g(x)', bi: '设元换元并求微分 du' },
    rule: { en: 'u = g(x), du = g′(x) dx', bi: '微分替换' },
    color: 'success',
    expr: multiLineNode(step2Lines),
    hint: {
      en: isDefinite
        ? 'Differentiate u = g(x) to convert dx into du, AND update the integration limits from x-bounds to u-bounds!'
        : `Let u = ${astToString(g)}. Differentiating gives du/dx = ${astToString(gp)}, so g′(x) dx turns directly into du.`,
      bi: isDefinite
        ? '对 u = g(x) 求导得到 du 与 dx 的关系，同时把定积分的上下限也一并换算成 u 的上下限！'
        : `令 u = ${astToString(g)}，求导得 du/dx = ${astToString(gp)}，从而把 dx 替换为 du / g′(x)（或直接凑微分 g′(x)dx = du）。`,
    },
  });

  // Step 3: Transform completely into the u-World (all x cancelled!)
  const uIntegrand = mode === 'linear-backsub'
    ? cloneAst(f_u)
    : cloneAst(f_u);

  let uIntegralExpr;
  if (mode === 'linear-backsub') {
    uIntegralExpr = integralNode(highlightNode('outer', uIntegrand), 'u', uLowerAst, uUpperAst);
  } else if (isExact) {
    uIntegralExpr = integralNode(highlightNode('outer', uIntegrand), 'u', uLowerAst, uUpperAst);
  } else {
    uIntegralExpr = bin(
      '*',
      highlightNode('const', cloneAst(kAst)),
      integralNode(highlightNode('outer', uIntegrand), 'u', uLowerAst, uUpperAst)
    );
  }

  steps.push({
    tag: { en: 'Transform to Pure u-Integral', bi: '代入消去全部 x（进入纯 u 世界）' },
    rule: { en: 'All x Eliminated ✓', bi: '全部 x 完美消去 ✓' },
    color: 'primary',
    expr: eqNode(
      integralNode(cloneAst(integrand), 'x', lowerAst, upperAst),
      uIntegralExpr
    ),
    hint: {
      en: 'Key checkpoint: NO variable x remains inside the integral! Everything is now a clean standard integral in u alone.',
      bi: '核心检验点：积分号里已经「彻底没有 x」了！原式成功化简为只含 u 的标准基本积分。',
    },
  });

  // Step 4: Integrate with respect to u
  const kF_u = mode === 'linear-backsub' ? cloneAst(F_u) : simplify(applyCoeff(k, F_u));
  if (isDefinite) {
    const valHi = evalAst(kF_u, { u: evalAst(uUpperAst, {}) });
    const valLo = evalAst(kF_u, { u: evalAst(uLowerAst, {}) });
    const diffVal = valHi - valLo;
    steps.push({
      tag: { en: 'Integrate in u & Apply u-Limits', bi: '对 u 求原函数并代入 u 上下限' },
      rule: { en: sol.ruleEn, bi: sol.ruleBi },
      color: 'warning',
      expr: eqNode(
        evalBarNode(kF_u, uLowerAst, uUpperAst),
        bin('-', simplify(replaceVar(kF_u, 'u', uUpperAst)), simplify(replaceVar(kF_u, 'u', uLowerAst)))
      ),
      hint: {
        en: 'For definite integrals, once limits are converted to u, you can evaluate directly in u without even substituting back to x!',
        bi: '定积分换元技巧：上下限换算成 u 之后，直接代入 u 的上下限相减即可，不需要再回代 x！',
      },
    });

    const exactValAst = simplify(bin('-', simplify(replaceVar(kF_u, 'u', uUpperAst)), simplify(replaceVar(kF_u, 'u', uLowerAst))));
    steps.push({
      tag: { en: 'Final Definite Value', bi: '最终定积分结果' },
      rule: { en: `≈ ${fmtNum(diffVal)}`, bi: `数值 ≈ ${fmtNum(diffVal)}` },
      color: 'success',
      isFinal: true,
      expr: eqNode(
        integralNode(cloneAst(integrand), 'x', lowerAst, upperAst),
        exactValAst
      ),
      hint: {
        en: customNote?.en || `Exact value simplified above (numerical value ≈ ${fmtNum(diffVal)}).`,
        bi: customNote?.bi || `定积分精确值如上（数值约为 ${fmtNum(diffVal)}）。`,
      },
    });
  } else {
    steps.push({
      tag: { en: 'Integrate with Respect to u', bi: '对 u 套用基本积分公式' },
      rule: { en: sol.ruleEn, bi: sol.ruleBi },
      color: 'warning',
      expr: plusCNode(kF_u),
      hint: {
        en: `Apply the standard rule (${sol.ruleEn}) and remember the arbitrary constant + c!`,
        bi: `套用标准公式（${sol.ruleBi}），别忘了不定积分必须加上任意常数 + c！`,
      },
    });

    // Step 5: Back-substitute u = g(x)
    steps.push({
      tag: { en: 'Back-Substitute u = g(x)', bi: '回代 u = g(x) 得到最终答案' },
      rule: { en: 'Final Answer', bi: '最终结果' },
      color: 'success',
      isFinal: true,
      expr: eqNode(
        integralNode(cloneAst(integrand), 'x'),
        plusCNode(cloneAst(F_x))
      ),
      hint: {
        en: customNote?.en || `Replace every u with ${astToString(g)} to express the final antiderivative back in terms of x.`,
        bi: customNote?.bi || `将结果中的 u 全部回代为 ${astToString(g)}，得到关于 x 的最终原函数。`,
      },
    });

    // Step 6: Chain Rule Reverse Check
    steps.push({
      tag: { en: 'Verify by Chain Rule (Reverse Check)', bi: '链式法则求导逆检验' },
      rule: { en: 'd/dx [F(g(x))] = f(g(x))·g′(x)', bi: '求导验证原函数' },
      color: 'primary',
      expr: eqNode(
        diffOp(plusCNode(cloneAst(F_x)), 'x'),
        cloneAst(integrand)
      ),
      hint: {
        en: 'Differentiating the answer via the Chain Rule reproduces the original integrand — proving integration by substitution is literally the Reverse Chain Rule!',
        bi: '对答案用链式法则求导，恰好还原出原始被积函数——这也印证了「换元积分法本质上就是链式法则的逆运算」！',
      },
    });
  }

  return steps;
}

// ============================================================
// Diagnostic Analyzer for Non-Substitution Integrals
// ============================================================

function checkDirectStandardInX(integrand) {
  const asU = replaceVar(integrand, 'x', varNode('u'));
  const res = integrateInU(asU);
  if (!res) return null;
  const F_x = makePrettyBackSub(res.antideriv, varNode('x'));
  if (!verifyAntiderivative(F_x, integrand)) return null;
  return {
    F_x,
    ruleEn: res.ruleEn.replace(/\bu\b/g, 'x'),
    ruleBi: res.ruleBi.replace(/\bu\b/g, 'x'),
  };
}

function buildDiagnosticFailure(integrand, candidates, manualU = null, limits = null) {
  const lowerAst = limits?.lowerAst || null;
  const upperAst = limits?.upperAst || null;
  const isDefinite = Boolean(lowerAst && upperAst);

  // 1. Check if it is actually a direct standard integral (e.g. 1/(1+x^2), 1/sqrt(1-x^2), sec^2(x))
  const directStd = checkDirectStandardInX(integrand);

  // 2. Build concrete failure proofs for top candidates (or manualU if provided)
  const testList = manualU
    ? [{ g: manualU, reasonEn: 'Your trial u = g(x)', reasonBi: '你手动尝试的 u = g(x)' }]
    : candidates.slice(0, 3);

  const failedAttempts = testList.map((cand) => {
    const gp = diffAst(cand.g, 'x');
    const leftover = simplify(bin('/', integrand, gp));
    return {
      g: cand.g,
      gp,
      leftover,
      reasonEn: cand.reasonEn,
      reasonBi: cand.reasonBi,
    };
  });

  // 3. Detect if adding g'(x) fixes it (e.g. sin(x^2) -> 2x*sin(x^2), 1/(1+x^2) -> 2x/(1+x^2), e^(x^2) -> 2x*e^(x^2))
  let suggestedFix = null;
  const topCand = failedAttempts[0];
  if (topCand && !isOne(topCand.gp) && containsVar(topCand.gp, 'x')) {
    const fixedExpr = simplify(bin('*', topCand.gp, integrand));
    const fixStr = astToString(fixedExpr);
    suggestedFix = {
      expr: fixedExpr,
      exprStr: fixStr,
      missingFactor: topCand.gp,
      missingStr: astToString(topCand.gp),
    };
  }

  // 4. Classify failure type
  let diagnosisType = 'non-elementary';
  let diagTitleEn = 'Cannot Eliminate x via u-Substitution';
  let diagTitleBi = '无法通过换元法消去全部 x';
  let diagAdviceEn = 'No inner function g(x) has its derivative g′(x) present as a constant-multiple factor.';
  let diagAdviceBi = '被积函数中找不到任何「内层函数 g(x)」使其导数 g′(x)（或常数倍）同时作为乘积因子出现。';

  if (directStd) {
    diagnosisType = 'standard-integral';
    diagTitleEn = 'No u-Substitution Needed → Use Direct Standard Integral!';
    diagTitleBi = '换元法不适用 → 这是「标准基本积分公式」！';
    diagAdviceEn = `Trying u = ${topCand ? astToString(topCand.g) : 'g(x)'} fails because g′(x) = ${topCand ? astToString(topCand.gp) : '…'} is missing. Instead, recognize it directly as: ${directStd.ruleEn}!`;
    diagAdviceBi = `若强行令 u = ${topCand ? astToString(topCand.g) : 'g(x)'}，因为缺少导数项 g′(x) = ${topCand ? astToString(topCand.gp) : '…'} 而无法消元；应直接套用标准公式：${directStd.ruleBi}！`;
  } else {
    // Heuristic for Integration by Parts: x * e^x, x * sin(x), x * cos(x), x * ln(x), ln(x)
    const str = astToString(integrand).toLowerCase();
    const looksLikeIBP =
      (integrand.kind === 'call' && integrand.name === 'ln' && integrand.arg.kind === 'var') ||
      (integrand.kind === 'bin' && integrand.op === '*' &&
        ((containsVar(integrand.left, 'x') && !containsVar(integrand.right, 'x') === false) &&
          (str.includes('e^x') || str.includes('sin(x)') || str.includes('cos(x)') || str.includes('ln(x)'))));
    if (looksLikeIBP) {
      diagnosisType = 'ibp';
      suggestedFix = null; // Don't suggest nonsensical g'(x) multiplication for IBP products
      diagTitleEn = 'u-Substitution Fails → Needs Integration by Parts!';
      diagTitleBi = '换元法失效 → 此类乘积需要「分部积分法 (IBP)」！';
      diagAdviceEn = 'Here the inner argument is simply x (derivative 1), leaving an unmatched extra x-factor. Use Integration by Parts (∫ u dv = uv − ∫ v du) instead.';
      diagAdviceBi = '这里内层自变量仅是 x（导数为 1），外面多出来的因子无法与 dx 凑微分；需要后续章节的「分部积分法」求解。';
    } else if (suggestedFix) {
      diagnosisType = 'missing-derivative';
      diagTitleEn = `Missing Derivative Escort g′(x) = ${suggestedFix.missingStr}!`;
      diagTitleBi = `缺少导数护航项 g′(x) = ${suggestedFix.missingStr}！`;
      diagAdviceEn = `Trying u = ${astToString(topCand.g)} gives du = (${suggestedFix.missingStr}) dx. Because ${suggestedFix.missingStr} is NOT in the integrand, x cannot cancel! (Click "Add Missing g′(x)" to see it unlock.)`;
      diagAdviceBi = `尝试令 u = ${astToString(topCand.g)}，需要导数护航项 g′(x) = ${suggestedFix.missingStr}。由于原题缺少该因子，替换后仍残留 x 无法消元！（可点击「补上缺失导数项」立刻对比演示。）`;
    }
  }

  // Build progressive diagnostic steps (still zero-spoiler!)
  const steps = [
    {
      index: 0,
      tag: { en: 'Given Integral', bi: '待检验积分题目' },
      rule: { en: isDefinite ? 'Definite Integral' : 'Feasibility Check', bi: isDefinite ? '定积分检验' : '换元可行性检验' },
      color: 'primary',
      expr: integralNode(cloneAst(integrand), 'x', lowerAst, upperAst),
      hint: {
        en: 'Ask the class first: Does this integral fit the f(g(x)) · g′(x) substitution pattern, or is something missing?',
        bi: '先别急着揭示结论！先请同学判断：这道题是否具备 f(g(x)) · g′(x) 的换元结构？如果强行换元会发生什么？',
      },
    },
  ];

  if (topCand) {
    steps.push({
      tag: { en: 'Attempt Candidate u = g(x)', bi: '尝试设元 u = g(x)' },
      rule: { en: 'Trial Substitution', bi: '试探性换元' },
      color: 'warning',
      expr: multiLineNode([
        eqNode(highlightNode('inner', varNode('u')), highlightNode('inner', cloneAst(topCand.g))),
        eqNode(diffFrac('du', 'dx'), highlightNode('deriv', cloneAst(topCand.gp))),
        eqNode(diffSym('x'), bin('/', diffSym('u'), highlightNode('deriv', cloneAst(topCand.gp)))),
      ]),
      hint: {
        en: `Natural guess: let u = ${astToString(topCand.g)}, so dx = du / (${astToString(topCand.gp)}). Let's substitute and see if x cancels!`,
        bi: `最自然的猜测：令 u = ${astToString(topCand.g)}，得 dx = du / (${astToString(topCand.gp)})。下面代入检验 x 能否完全消去！`,
      },
    });

    steps.push({
      tag: { en: 'Obstruction: x Fails to Cancel!', bi: '检验失败：x 无法消去！' },
      rule: { en: 'Structure Test FAILED ✗', bi: '换元结构检验不通过 ✗' },
      color: 'danger',
      expr: eqNode(
        integralNode(cloneAst(integrand), 'x', lowerAst, upperAst),
        integralNode(highlightNode('warn', cloneAst(topCand.leftover)), 'u', null, null)
      ),
      hint: {
        en: `Look! After replacing dx, the expression still contains the leftover factor involving x (cannot simplify to a pure function of u). So u = ${astToString(topCand.g)} DOES NOT WORK!`,
        bi: `看！代入后式子中仍然残留着无法消去的 x 项（不能化为只含 u 的积分），因此换元 u = ${astToString(topCand.g)} 宣告失败！`,
      },
    });
  }

  if (directStd) {
    if (isDefinite) {
      const valHi = evalAst(directStd.F_x, { x: evalAst(upperAst, {}) });
      const valLo = evalAst(directStd.F_x, { x: evalAst(lowerAst, {}) });
      const exactValAst = simplify(bin('-', simplify(replaceVar(directStd.F_x, 'x', upperAst)), simplify(replaceVar(directStd.F_x, 'x', lowerAst))));
      steps.push({
        tag: { en: 'Correct Method: Standard Integral!', bi: '正确解法：直接套用标准公式！' },
        rule: { en: directStd.ruleEn, bi: directStd.ruleBi },
        color: 'success',
        isFinal: true,
        expr: eqNode(
          evalBarNode(directStd.F_x, lowerAst, upperAst),
          exactValAst
        ),
        hint: {
          en: `${diagAdviceEn} Numerical value ≈ ${fmtNum(valHi - valLo)}.`,
          bi: `${diagAdviceBi} 数值约为 ${fmtNum(valHi - valLo)}。`,
        },
      });
    } else {
      steps.push({
        tag: { en: 'Correct Method: Standard Integral!', bi: '正确解法：直接套用标准公式！' },
        rule: { en: directStd.ruleEn, bi: directStd.ruleBi },
        color: 'success',
        isFinal: true,
        expr: eqNode(
          integralNode(cloneAst(integrand), 'x'),
          plusCNode(cloneAst(directStd.F_x))
        ),
        hint: {
          en: diagAdviceEn,
          bi: diagAdviceBi,
        },
      });
    }
  } else {
    steps.push({
      tag: { en: 'Diagnostic Verdict', bi: '结构检验诊断结论' },
      rule: { en: diagnosisType === 'ibp' ? 'Use IBP Instead' : 'Not u-Substitutable', bi: diagnosisType === 'ibp' ? '需用分部积分' : '不可用基本换元法' },
      color: 'danger',
      isFinal: true,
      expr: textMath(
        diagnosisType === 'ibp'
          ? '✗ Not f(g(x))·g′(x)  →  Requires Integration by Parts'
          : (suggestedFix
            ? `✗ Missing g′(x) = ${suggestedFix.missingStr}  (Cannot cancel x)`
            : '✗ No valid u = g(x) eliminates x'),
        'danger'
      ),
      hint: {
        en: diagAdviceEn,
        bi: diagAdviceBi,
      },
    });
  }

  return {
    solvable: false,
    diagnosisType,
    diagTitle: { en: diagTitleEn, bi: diagTitleBi },
    diagAdvice: { en: diagAdviceEn, bi: diagAdviceBi },
    directStandard: directStd,
    failedAttempts,
    suggestedFix,
    integrand,
    limits,
    steps,
    antiderivFx: directStd ? directStd.F_x : null,
  };
}

// ============================================================
// Main Universal Substitution Solver & Structural Verifier
// ============================================================

export function analyzeSubstitution(rawExpr, options = {}) {
  const { manualUStr = '', lowerStr = '', upperStr = '', rewriteAst = null, rewriteNote = null, customNote = null } = options;

  let integrand;
  try {
    integrand = simplify(parseExpr(rawExpr));
  } catch (err) {
    return { error: err.message || 'Invalid integrand expression' };
  }

  // Parse optional definite limits
  let limits = null;
  if (lowerStr.trim() && upperStr.trim()) {
    try {
      const lowerAst = simplify(parseExpr(lowerStr));
      const upperAst = simplify(parseExpr(upperStr));
      const loVal = evalAst(lowerAst, {});
      const hiVal = evalAst(upperAst, {});
      if (!Number.isFinite(loVal) || !Number.isFinite(hiVal)) {
        return { error: 'Definite limits must evaluate to real numbers' };
      }
      limits = { lowerAst, upperAst, loVal, hiVal };
    } catch (err) {
      return { error: `Invalid limits: ${err.message}` };
    }
  }

  // Parse optional manual u = g(x)
  let manualU = null;
  if (manualUStr.trim()) {
    try {
      manualU = simplify(parseExpr(manualUStr));
      if (!containsVar(manualU, 'x')) {
        return { error: 'Trial u = g(x) must depend on x' };
      }
    } catch (err) {
      return { error: `Invalid u = g(x): ${err.message}` };
    }
  }

  // Build candidate list
  const candidates = manualU
    ? [{ g: manualU, priority: 200, reasonEn: 'User-chosen u = g(x)', reasonBi: '手动指定的 u = g(x)' }]
    : collectCandidateInnerFunctions(integrand);

  const validSolutions = [];
  const seenSolKeys = new Set();

  for (const cand of candidates) {
    const g = cand.g;
    const gp = diffAst(g, 'x');
    if (isZero(gp)) continue;

    // 1. Standard f(g(x)) · g'(x) decomposition
    const match = tryStructuralReplaceOuter(integrand, g, gp);
    if (match) {
      const { f_u, k } = match;
      const integ = integrateInU(f_u);
      if (integ) {
        const kF_u = simplify(applyCoeff(k, integ.antideriv));
        const F_x = makePrettyBackSub(kF_u, g);
        if (verifyAntiderivative(F_x, integrand)) {
          const solKey = `${astKey(g)}|${astKey(f_u)}`;
          if (!seenSolKeys.has(solKey)) {
            seenSolKeys.add(solKey);
            const kFrac = toExactFraction(k, 64);
            const isCleanK = kFrac !== null && Math.abs(kFrac.p) <= 12 && kFrac.q <= 12;
            const radicalPenalty = g.kind === 'call' && g.name === 'sqrt' ? 28 : 0;
            const score =
              (Math.abs(k - 1) < EPS ? 40 : (Math.abs(k + 1) < EPS ? 32 : (isCleanK ? 26 : 5))) +
              cand.priority * 0.4 -
              astSize(f_u) * 2 -
              radicalPenalty;
            validSolutions.push({
              mode: 'standard',
              g,
              gp,
              k,
              kAst: numToAst(k),
              f_u,
              F_u: integ.antideriv,
              F_x,
              ruleEn: integ.ruleEn,
              ruleBi: integ.ruleBi,
              reasonEn: cand.reasonEn,
              reasonBi: cand.reasonBi,
              score,
            });
          }
        }
      }
    }

    // 2. Linear back-substitution fallback (e.g. x * sqrt(x+1), x / (x+1))
    if (validSolutions.length === 0 || manualU) {
      const linSol = tryLinearBackSubstitution(integrand, g, gp);
      if (linSol) {
        const solKey = `lin|${astKey(g)}`;
        if (!seenSolKeys.has(solKey)) {
          seenSolKeys.add(solKey);
          validSolutions.push({
            ...linSol,
            reasonEn: cand.reasonEn,
            reasonBi: cand.reasonBi,
            score: 15,
          });
        }
      }
    }
  }

  if (validSolutions.length > 0) {
    validSolutions.sort((a, b) => b.score - a.score);
    const solutionsWithSteps = validSolutions.slice(0, 3).map((sol) => ({
      ...sol,
      steps: buildSubstitutionSteps(integrand, sol, {
        limits,
        rewriteAst,
        rewriteNoteEn: rewriteNote?.en,
        rewriteNoteBi: rewriteNote?.bi,
        customNote,
      }),
    }));

    return {
      solvable: true,
      integrand,
      limits,
      solutions: solutionsWithSteps,
      primary: solutionsWithSteps[0],
      antiderivFx: solutionsWithSteps[0].F_x,
    };
  }

  // No valid substitution found -> produce rich diagnostic failure proof!
  return buildDiagnosticFailure(integrand, candidates, manualU, limits);
}

// ============================================================
// Template Builder: Construct f(g(x)) · g'(x) from User Parts
// ============================================================

export function buildFromTemplate({ outerStr = 'sin(u)', innerStr = 'x^2', constStr = '1', corruptEscort = false }) {
  let f_u, g, kAst;
  try {
    f_u = simplify(parseExpr(outerStr));
    if (!containsVar(f_u, 'u')) {
      return { error: 'Outer function f(u) must contain variable u (e.g. sin(u), 1/u, u^2, e^u)' };
    }
  } catch (err) {
    return { error: `Invalid f(u): ${err.message}` };
  }

  try {
    g = simplify(parseExpr(innerStr));
    if (!containsVar(g, 'x')) {
      return { error: 'Inner function g(x) must contain variable x (e.g. x^2, 1+x^3, sin(x))' };
    }
  } catch (err) {
    return { error: `Invalid g(x): ${err.message}` };
  }

  try {
    kAst = simplify(parseExpr(constStr || '1'));
    const kVal = evalConstOnly(kAst);
    if (kVal === null || Math.abs(kVal) < EPS) {
      return { error: 'Constant factor k must be a non-zero number' };
    }
  } catch (err) {
    return { error: `Invalid constant k: ${err.message}` };
  }

  const gp = diffAst(g, 'x');
  const fOfG = simplify(replaceVar(f_u, 'u', g));

  // If corruptEscort is true, drop g'(x) to demonstrate why substitution breaks without g'(x)!
  const assembled = corruptEscort
    ? simplify(bin('*', kAst, fOfG))
    : simplify(bin('*', bin('*', kAst, fOfG), gp));

  const assembledStr = astToString(assembled);
  const analysis = analyzeSubstitution(assembledStr, {
    manualUStr: corruptEscort ? '' : astToString(g),
  });

  return {
    ...analysis,
    templateMeta: {
      f_u,
      g,
      gp,
      kAst,
      corruptEscort,
      assembled,
      assembledStr,
    },
  };
}

// ============================================================
// Unit 12.2 Curated Textbook Lesson Library (pp. 155–158)
// ============================================================

export const UNIT12_SUB_LIBRARY = [
  // ---- Tab 1: Trig Substitution (Activity 12.9, 12.10, 12.11, Exercise 12.5) ----
  {
    id: 'act-12-9-i',
    tab: 'trig',
    code: 'Act 12.9 (i)',
    badge: 'p.155',
    title: { en: 'Activity 12.9 (i): Exact Match', bi: 'Activity 12.9 (i)：精确匹配 sin(x²)·2x' },
    expr: '2*x*sin(x^2)',
    preferredU: 'x^2',
    xRange: [-2.8, 2.8],
    pedagogicalNote: {
      en: 'Textbook p.155: ∫ sin(g(x))·g′(x) dx = −cos(g(x)) + c. Here g(x) = x² and its exact derivative g′(x) = 2x sits right outside!',
      bi: '教材 p.155 核心范例：内层 g(x) = x² 的导数 g′(x) = 2x 恰好原封不动地乘在外面，是换元积分最标准的「精确匹配」。',
    },
  },
  {
    id: 'act-12-9-ii',
    tab: 'trig',
    code: 'Act 12.9 (ii)',
    badge: 'p.155',
    title: { en: 'Activity 12.9 (ii): Constant Scaling', bi: 'Activity 12.9 (ii)：常数配平 sin(2x)' },
    expr: 'sin(2*x)',
    preferredU: '2*x',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Textbook p.155: g(x) = 2x has constant derivative g′(x) = 2. We can always supply a missing CONSTANT (½ · 2), never a missing variable x!',
      bi: '教材 p.155：内层 g(x) = 2x 的导数是常数 2。记住铁律：缺少「常数」可以随时乘除配平（提取 ½），缺少「变量 x」则绝对不行！',
    },
  },
  {
    id: 'act-12-9-iii',
    tab: 'trig',
    code: 'Act 12.9 (iii)',
    badge: 'p.155',
    title: { en: 'Activity 12.9 (iii): Linear Shift', bi: 'Activity 12.9 (iii)：线性内层 sin(2x+3)' },
    expr: 'sin(2*x + 3)',
    preferredU: '2*x + 3',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Textbook p.155: Adding +3 inside g(x) = 2x + 3 does NOT change g′(x) = 2! Thus ∫ sin(ax + b) dx = −(1/a) cos(ax + b) + c.',
      bi: '教材 p.155：常数平移 +3 求导后消失，g′(x) 仍是 2，由此推导出教材重要推论 ∫ sin(ax+b) dx = −(1/a)cos(ax+b) + c。',
    },
  },
  {
    id: 'exer-12-5-i',
    tab: 'trig',
    code: 'Exer 12.5 (i)',
    badge: 'p.158',
    title: { en: 'Exercise 12.5 (i): Quadratic Inner', bi: 'Exercise 12.5 (i)：多项式内层 (2x+1)cos(x²+x+3)' },
    expr: '(2*x + 1)*cos(x^2 + x + 3)',
    preferredU: 'x^2 + x + 3',
    xRange: [-2.5, 2.0],
    pedagogicalNote: {
      en: 'Textbook p.158: Even with a full quadratic x² + x + 3 inside cos(...), its derivative 2x + 1 appears as an exact factor outside!',
      bi: '教材 p.158：虽然 cos 内部是二次三项式 x² + x + 3，但外面乘着的 (2x+1) 恰好是它的完整导数，换元后瞬间坍缩为 ∫ cos(u) du！',
    },
  },
  {
    id: 'act-12-10-i',
    tab: 'trig',
    code: 'Act 12.10 (i)',
    badge: 'p.156',
    title: { en: 'Activity 12.10 (i): Trig Power sin²x cos x', bi: 'Activity 12.10 (i)：三角幂函数 sin²(x)cos(x)' },
    expr: 'sin^2(x)*cos(x)',
    preferredU: 'sin(x)',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Textbook p.156: Think of sin²(x) as [sin(x)]² — outer power f(u) = u², inner g(x) = sin(x), derivative escort g′(x) = cos(x)!',
      bi: '教材 p.156：把 sin²(x) 看成复合结构 [sin(x)]²！外层幂函数 f(u) = u²，内层 g(x) = sin(x)，导数 cos(x) 就在旁边护航。',
    },
  },
  {
    id: 'act-12-10-ii',
    tab: 'trig',
    code: 'Act 12.10 (ii)',
    badge: 'p.156',
    title: { en: 'Activity 12.10 (ii): Negative Sign Trap', bi: 'Activity 12.10 (ii)：负号陷阱 cos²(x)sin(x)' },
    expr: 'cos^2(x)*sin(x)',
    preferredU: 'cos(x)',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Textbook p.156: Watch the sign! Since d/dx[cos(x)] = −sin(x), setting u = cos(x) brings out a minus sign (k = −1).',
      bi: '教材 p.156 易错点：因为 (cos x)′ = −sin x，令 u = cos(x) 时必须提取负号 k = −1，结果为 −⅓ cos³(x) + c！',
    },
  },
  {
    id: 'act-12-11',
    tab: 'trig',
    code: 'Act 12.11 ★',
    badge: 'p.156',
    title: { en: 'Activity 12.11: Two Valid Substitutions!', bi: 'Activity 12.11 ★：一题双解 sin(x)cos(x)' },
    expr: 'sin(x)*cos(x)',
    preferredU: '',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Textbook p.156: Both u = sin(x) → ½sin²(x)+c₁ AND u = cos(x) → −½cos²(x)+c₂ work! Why are they the same? Because ½sin²(x) − (−½cos²(x)) = ½(sin²x + cos²x) = ½ (a constant)! Switch choices on canvas to compare!',
      bi: '教材 p.156 经典思考题：u = sin(x) 得 ½sin²(x)+c₁，u = cos(x) 得 −½cos²(x)+c₂！两式相差 ½(sin²x+cos²x) = ½（纯常数，吸收进 +c 中）。可在画布右上角切换两种解法对比！',
    },
  },

  // ---- Tab 2: Logarithmic Substitution g'(x)/g(x) (Activity 12.13, 12.14, Exercise 12.5(iii)) ----
  {
    id: 'act-12-13-i',
    tab: 'log',
    code: 'Act 12.13 (i)',
    badge: 'p.156',
    title: { en: 'Activity 12.13 (i): Exact g′/g Form', bi: 'Activity 12.13 (i)：经典对数型 3x²/(1+x³)' },
    expr: '3*x^2/(1 + x^3)',
    preferredU: '1 + x^3',
    xRange: [-0.8, 2.5],
    pedagogicalNote: {
      en: 'Textbook p.156: Whenever the numerator is the derivative of the denominator, let u = denominator → ∫ (1/u) du = ln|u| + c.',
      bi: '教材 p.156 对数型主线：分子 3x² 恰好是分母 1+x³ 的导数！令 u = 分母，积分瞬间变为 ∫ (1/u) du = ln|u| + c。',
    },
  },
  {
    id: 'act-12-13-ii',
    tab: 'log',
    code: 'Act 12.13 (ii)',
    badge: 'p.156',
    title: { en: 'Activity 12.13 (ii): Exponential Denominator', bi: 'Activity 12.13 (ii)：指数分母 e^x/(1+e^x)' },
    expr: 'e^x/(1 + e^x)',
    preferredU: '1 + e^x',
    xRange: [-3, 3],
    pedagogicalNote: {
      en: 'Textbook p.156: Since 1 + e^x > 0 for all real x, the absolute value bars can be dropped: ln(1 + e^x) + c!',
      bi: '教材 p.156：令 u = 1 + e^x，导数恰为分子 e^x；又因 1 + e^x 恒大于 0，最终答案可省去绝对值写成 ln(1 + e^x) + c。',
    },
  },
  {
    id: 'act-12-13-iii',
    tab: 'log',
    code: 'Act 12.13 (iii) ★',
    badge: 'p.156',
    title: { en: 'Activity 12.13 (iii): Hidden 1/x Factor', bi: 'Activity 12.13 (iii) ★：隐蔽导数 1/(x ln x)' },
    expr: '1/(x*ln(x))',
    preferredU: 'ln(x)',
    xRange: [1.15, 5.5],
    pedagogicalNote: {
      en: 'Textbook p.156 ("may require a little thought..."): Rewrite 1/(x ln x) as (1/x) / ln(x)! Then g(x) = ln(x) and g′(x) = 1/x → ln|ln(x)| + c!',
      bi: '教材 p.156 巧思题：把 1/(x ln x) 拆成 (1/x) · (1/ln x)！把 1/x 识别为 ln(x) 的导数，即可得到双重对数 ln|ln(x)| + c！',
    },
  },
  {
    id: 'act-12-14-i',
    tab: 'log',
    code: 'Act 12.14 (i)',
    badge: 'p.156',
    title: { en: 'Activity 12.14 (i): ∫ tan(x) dx', bi: 'Activity 12.14 (i)：正切积分 ∫ tan(x) dx' },
    expr: 'tan(x)',
    preferredU: 'cos(x)',
    rewriteStr: 'sin(x)/cos(x)',
    rewriteNote: {
      en: 'Write tan(x) = sin(x)/cos(x) so the denominator u = cos(x) has derivative −sin(x) sitting in the numerator!',
      bi: '先将 tan(x) 改写为 sin(x)/cos(x)，分母 u = cos(x) 的导数 −sin(x) 就在分子上！',
    },
    xRange: [-1.25, 1.25],
    pedagogicalNote: {
      en: 'Textbook p.156: −ln|cos(x)| + c is identically equal to ln|sec(x)| + c (comparing with Activity 12.5)!',
      bi: '教材 p.156：结果 −ln|cos(x)| + c 由对数性质等价于 ln|sec(x)| + c，与 Activity 12.5 完美呼应！',
    },
  },
  {
    id: 'act-12-14-ii',
    tab: 'log',
    code: 'Act 12.14 (ii)',
    badge: 'p.156',
    title: { en: 'Activity 12.14 (ii): ∫ cot(x) dx', bi: 'Activity 12.14 (ii)：余切积分 ∫ cot(x) dx' },
    expr: 'cot(x)',
    preferredU: 'sin(x)',
    rewriteStr: 'cos(x)/sin(x)',
    rewriteNote: {
      en: 'Write cot(x) = cos(x)/sin(x): now the numerator cos(x) is the exact derivative of the denominator u = sin(x)!',
      bi: '先将 cot(x) 改写为 cos(x)/sin(x)，分子 cos(x) 恰好是分母 u = sin(x) 的精确导数！',
    },
    xRange: [0.3, 2.85],
    pedagogicalNote: {
      en: 'Textbook p.156: Exact match with u = sin(x) gives ln|sin(x)| + c (no negative sign needed here!).',
      bi: '教材 p.156：令 u = sin(x) 为精确匹配（无需负号），直接得出 ln|sin(x)| + c。',
    },
  },
  {
    id: 'exer-12-5-iii',
    tab: 'log',
    code: 'Exer 12.5 (iii)',
    badge: 'p.158',
    title: { en: 'Exercise 12.5 (iii): sin(x)/(1+cos x)', bi: 'Exercise 12.5 (iii)：sin(x)/(1+cos x)' },
    expr: 'sin(x)/(1 + cos(x))',
    preferredU: '1 + cos(x)',
    xRange: [-2.6, 2.6],
    pedagogicalNote: {
      en: 'Textbook p.158: Let u = 1 + cos(x) → du = −sin(x) dx. Watch the negative sign: −ln|1 + cos(x)| + c!',
      bi: '教材 p.158：令 u = 1 + cos(x)，求导得 du = −sin(x) dx，记得提出负号得到 −ln|1 + cos(x)| + c！',
    },
  },

  // ---- Tab 3: Contrast & Feasibility Diagnostic (Act 12.15, Exer 12.4, Counterexamples) ----
  {
    id: 'act-12-15-i',
    tab: 'compare',
    code: 'Act 12.15 (i) ✅',
    badge: 'p.157',
    title: { en: 'Act 12.15 (i): 2x/(1+x²) — Sub Works!', bi: 'Act 12.15 (i) ✅：有 2x 护航 → 换元得 ln' },
    expr: '2*x/(1 + x^2)',
    preferredU: '1 + x^2',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Compare carefully with Act 12.15 (ii)! Because the numerator contains 2x = d/dx(1 + x²), u-substitution works cleanly and gives ln(1 + x²) + c.',
      bi: '与下一题 Act 12.15 (ii) 强烈对比！因为分子有 2x 恰好匹配分母导数，换元法顺利解出 ln(1 + x²) + c。',
    },
  },
  {
    id: 'act-12-15-ii',
    tab: 'compare',
    code: 'Act 12.15 (ii) ❌',
    badge: 'p.157',
    title: { en: 'Act 12.15 (ii): 1/(1+x²) — Sub Fails!', bi: 'Act 12.15 (ii) ❌：缺少 2x → 换元失败，改用 tan⁻¹' },
    expr: '1/(1 + x^2)',
    preferredU: '',
    xRange: [-3.5, 3.5],
    pedagogicalNote: {
      en: 'Textbook p.157 ("Observe how different the answers are!"): Removing x from the numerator breaks u = 1 + x² completely — instead it is the inverse trig standard integral tan⁻¹(x) + c!',
      bi: '教材 p.157 灵魂对比：分子少了 x，强行令 u = 1 + x² 会残留 1/(2x) 消不掉！它不是换元题，而是标准反三角积分 tan⁻¹(x) + c！',
    },
  },
  {
    id: 'exer-12-4-ii',
    tab: 'compare',
    code: 'Exer 12.4 (ii) ✅',
    badge: 'p.158',
    title: { en: 'Exer 12.4 (ii): Definite Sub [0, √3]', bi: 'Exer 12.4 (ii) 定积分换元：∫₀^√3 2x/(1+x²) dx' },
    expr: '2*x/(1 + x^2)',
    preferredU: '1 + x^2',
    lowerStr: '0',
    upperStr: 'sqrt(3)',
    xRange: [-0.8, 2.6],
    pedagogicalNote: {
      en: 'Textbook p.158: Definite integral with substitution! As x goes from 0 to √3, u = 1 + x² goes from 1 to 4 → ln(4) − ln(1) = ln(4) = 2 ln(2).',
      bi: '教材 p.158 定积分换元演示：x 从 0 到 √3 时，新变量 u = 1+x² 自动换限为 1 到 4，直接算得 ln(4) ≈ 1.3863！',
    },
  },
  {
    id: 'exer-12-4-iii',
    tab: 'compare',
    code: 'Exer 12.4 (iii) ❌',
    badge: 'p.158',
    title: { en: 'Exer 12.4 (iii): Definite tan⁻¹ [0, √3]', bi: 'Exer 12.4 (iii) 定积分对比：∫₀^√3 1/(1+x²) dx' },
    expr: '1/(1 + x^2)',
    preferredU: '',
    lowerStr: '0',
    upperStr: 'sqrt(3)',
    xRange: [-0.8, 2.6],
    pedagogicalNote: {
      en: 'Textbook p.158: Same limits [0, √3], no 2x in numerator → tan⁻¹(√3) − tan⁻¹(0) = π/3 ≈ 1.0472!',
      bi: '教材 p.158 对比：同样上下限 [0, √3]，少了 2x 后改用反三角公式，结果为 tan⁻¹(√3) − tan⁻¹(0) = π/3 ≈ 1.0472！',
    },
  },
  {
    id: 'trap-sin-x2',
    tab: 'compare',
    code: 'Trap 1 ❌',
    badge: 'Counterexample',
    title: { en: 'Counterexample: ∫ sin(x²) dx (No 2x!)', bi: '反例诊断 1 ❌：∫ sin(x²) dx（缺少导数 2x）' },
    expr: 'sin(x^2)',
    preferredU: '',
    xRange: [-2.8, 2.8],
    pedagogicalNote: {
      en: 'Compare with Activity 12.9 (i)! Without the x-factor outside, u = x² leaves 1/(2x) = 1/(2√u) — this Fresnel integral has NO elementary antiderivative!',
      bi: '与 Act 12.9(i) 对比：外面少了变量 x，令 u = x² 后多出 1/(2x) 无法消元——此菲涅耳积分甚至没有初等原函数！',
    },
  },
  {
    id: 'trap-x-ex',
    tab: 'compare',
    code: 'Trap 2 ❌',
    badge: 'Counterexample',
    title: { en: 'Counterexample: ∫ x·e^x dx (Needs IBP)', bi: '反例诊断 2 ❌：∫ x·e^x dx（需用分部积分）' },
    expr: 'x*e^x',
    preferredU: '',
    xRange: [-2.5, 2.0],
    pedagogicalNote: {
      en: 'Compare ∫ x·e^(x²) dx (u = x² works!) vs ∫ x·e^x dx (inner x has derivative 1, so the extra x does NOT cancel — needs Integration by Parts!).',
      bi: '经典辨析：∫ x·e^(x²) dx 可以换元（因 x² 导数是 2x），但 ∫ x·e^x dx 指数只是 x（导数为 1），外面的 x 消不掉，必须改用分部积分！',
    },
  },
];

export function getUnit12SubLessonById(id) {
  return UNIT12_SUB_LIBRARY.find((l) => l.id === id) || UNIT12_SUB_LIBRARY[0];
}
