// core/symbolic-diff.js — General Symbolic Differentiation & Step-by-Step Rule Engine
// Supports all 6 trigonometric functions (sin, cos, tan, cot, sec, cosec/csc),
// inverse trigonometric functions (sin^-1/arcsin, cos^-1/arccos, tan^-1/arctan, etc.),
// shorthand trig powers (cos^2(x), sec^2(x)), exp/e^u, ln/log, sqrt, powers,
// and traces every differentiation rule (Sum/Diff, Constant Multiple, Power, Product, Quotient, Chain, Trig, Inverse Trig, Exp/Log)
// plus algebraic & trigonometric identity simplification and numerical cross-verification.

const EPS = 1e-9;

const TRIG_FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'cosec']);
const INV_TRIG_MAP = {
  sin: 'asin',
  cos: 'acos',
  tan: 'atan',
  cot: 'acot',
  sec: 'asec',
  cosec: 'acsc',
};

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
  acot: 'acot',
  arccot: 'acot',
  asec: 'asec',
  arcsec: 'asec',
  acsc: 'acsc',
  arccsc: 'acsc',
  acosec: 'acsc',
  arccosec: 'acsc',
  ln: 'ln',
  log: 'log',
  exp: 'exp',
  sqrt: 'sqrt',
  cbrt: 'cbrt',
  abs: 'abs',
};

const CONSTS = {
  pi: { value: Math.PI, symbol: 'π' },
  e: { value: Math.E, symbol: 'e' },
};

const EVAL_FUNCS = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  cot: (v) => {
    const s = Math.sin(v);
    return Math.abs(s) < 1e-10 ? NaN : Math.cos(v) / s;
  },
  sec: (v) => {
    const c = Math.cos(v);
    return Math.abs(c) < 1e-10 ? NaN : 1 / c;
  },
  cosec: (v) => {
    const s = Math.sin(v);
    return Math.abs(s) < 1e-10 ? NaN : 1 / s;
  },
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  acot: (v) => Math.PI / 2 - Math.atan(v),
  asec: (v) => (Math.abs(v) < 1 ? NaN : Math.acos(1 / v)),
  acsc: (v) => (Math.abs(v) < 1 ? NaN : Math.asin(1 / v)),
  ln: (v) => (v <= 0 ? NaN : Math.log(v)),
  log: (v) => (v <= 0 ? NaN : Math.log10(v)),
  exp: Math.exp,
  sqrt: (v) => (v < 0 ? NaN : Math.sqrt(v)),
  cbrt: Math.cbrt,
  abs: Math.abs,
};

export const TRIG_FORMULAS = [
  { id: 'trig_sin', fn: 'sin(x)', dfn: 'cos(x)', ruleKey: 'trig_sin' },
  { id: 'trig_cos', fn: 'cos(x)', dfn: '−sin(x)', ruleKey: 'trig_cos' },
  { id: 'trig_tan', fn: 'tan(x)', dfn: 'sec²(x)', ruleKey: 'trig_tan' },
  { id: 'trig_cot', fn: 'cot(x)', dfn: '−cosec²(x)', dfnUs: '−csc²(x)', ruleKey: 'trig_cot' },
  { id: 'trig_sec', fn: 'sec(x)', dfn: 'sec(x)tan(x)', ruleKey: 'trig_sec' },
  { id: 'trig_cosec', fn: 'cosec(x)', fnUs: 'csc(x)', dfn: '−cosec(x)cot(x)', dfnUs: '−csc(x)cot(x)', ruleKey: 'trig_cosec' },
];

export const INV_TRIG_FORMULAS = [
  { id: 'inv_asin', fn: 'sin⁻¹(x)', fnUs: 'arcsin(x)', dfn: '1 / √(1 − x²)', ruleKey: 'inv_asin' },
  { id: 'inv_acos', fn: 'cos⁻¹(x)', fnUs: 'arccos(x)', dfn: '−1 / √(1 − x²)', ruleKey: 'inv_acos' },
  { id: 'inv_atan', fn: 'tan⁻¹(x)', fnUs: 'arctan(x)', dfn: '1 / (1 + x²)', ruleKey: 'inv_atan' },
];

export const RULE_CATALOG = {
  sum_diff: {
    id: 'sum_diff',
    color: 'primary',
    nameEn: 'Sum / Difference Rule',
    nameBi: '和差求导法则 (Sum/Diff)',
    formula: '(u ± v)′ = u′ ± v′',
  },
  const_multiple: {
    id: 'const_multiple',
    color: 'muted',
    nameEn: 'Constant Multiple Rule',
    nameBi: '常数倍法则 (Const Multiple)',
    formula: '(c·u)′ = c·u′',
  },
  constant: {
    id: 'constant',
    color: 'muted',
    nameEn: 'Constant Rule',
    nameBi: '常数求导法则 (Constant)',
    formula: '(c)′ = 0',
  },
  power: {
    id: 'power',
    color: 'primary',
    nameEn: 'Power Rule',
    nameBi: '幂函数求导法则 (Power Rule)',
    formula: '(xⁿ)′ = n·xⁿ⁻¹',
  },
  product: {
    id: 'product',
    color: 'warning',
    nameEn: 'Product Rule',
    nameBi: '乘法求导法则 (Product Rule)',
    formula: '(u·v)′ = u′v + uv′',
  },
  quotient: {
    id: 'quotient',
    color: 'danger',
    nameEn: 'Quotient Rule',
    nameBi: '除法求导法则 (Quotient Rule)',
    formula: '(u/v)′ = (u′v − uv′) / v²',
  },
  chain: {
    id: 'chain',
    color: 'aigc',
    nameEn: 'Chain Rule',
    nameBi: '链式法则 (Chain Rule)',
    formula: '[g(u)]′ = g′(u) · du/dx',
  },
  trig_sin: {
    id: 'trig_sin',
    color: 'success',
    nameEn: 'Trig Formula: sin',
    nameBi: '三角公式: (sin u)′ = cos u',
    formula: 'd/du [sin(u)] = cos(u)',
  },
  trig_cos: {
    id: 'trig_cos',
    color: 'success',
    nameEn: 'Trig Formula: cos',
    nameBi: '三角公式: (cos u)′ = −sin u',
    formula: 'd/du [cos(u)] = −sin(u)',
  },
  trig_tan: {
    id: 'trig_tan',
    color: 'success',
    nameEn: 'Trig Formula: tan',
    nameBi: '三角公式: (tan u)′ = sec²u',
    formula: 'd/du [tan(u)] = sec²(u)',
  },
  trig_cot: {
    id: 'trig_cot',
    color: 'success',
    nameEn: 'Trig Formula: cot',
    nameBi: '三角公式: (cot u)′ = −cosec²u',
    formula: 'd/du [cot(u)] = −cosec²(u)',
  },
  trig_sec: {
    id: 'trig_sec',
    color: 'success',
    nameEn: 'Trig Formula: sec',
    nameBi: '三角公式: (sec u)′ = sec u tan u',
    formula: 'd/du [sec(u)] = sec(u)tan(u)',
  },
  trig_cosec: {
    id: 'trig_cosec',
    color: 'success',
    nameEn: 'Trig Formula: cosec',
    nameBi: '三角公式: (cosec u)′ = −cosec u cot u',
    formula: 'd/du [cosec(u)] = −cosec(u)cot(u)',
  },
  inv_asin: {
    id: 'inv_asin',
    color: 'aigc',
    nameEn: 'Inverse Trig: sin⁻¹',
    nameBi: '反三角公式: (sin⁻¹u)′',
    formula: 'd/du [sin⁻¹(u)] = 1 / √(1 − u²)',
  },
  inv_acos: {
    id: 'inv_acos',
    color: 'aigc',
    nameEn: 'Inverse Trig: cos⁻¹',
    nameBi: '反三角公式: (cos⁻¹u)′',
    formula: 'd/du [cos⁻¹(u)] = −1 / √(1 − u²)',
  },
  inv_atan: {
    id: 'inv_atan',
    color: 'aigc',
    nameEn: 'Inverse Trig: tan⁻¹',
    nameBi: '反三角公式: (tan⁻¹u)′',
    formula: 'd/du [tan⁻¹(u)] = 1 / (1 + u²)',
  },
  inv_acot: {
    id: 'inv_acot',
    color: 'aigc',
    nameEn: 'Inverse Trig: cot⁻¹',
    nameBi: '反三角公式: (cot⁻¹u)′',
    formula: 'd/du [cot⁻¹(u)] = −1 / (1 + u²)',
  },
  inv_asec: {
    id: 'inv_asec',
    color: 'aigc',
    nameEn: 'Inverse Trig: sec⁻¹',
    nameBi: '反三角公式: (sec⁻¹u)′',
    formula: 'd/du [sec⁻¹(u)] = 1 / (|u|√(u² − 1))',
  },
  inv_acsc: {
    id: 'inv_acsc',
    color: 'aigc',
    nameEn: 'Inverse Trig: cosec⁻¹',
    nameBi: '反三角公式: (cosec⁻¹u)′',
    formula: 'd/du [cosec⁻¹(u)] = −1 / (|u|√(u² − 1))',
  },
  exp: {
    id: 'exp',
    color: 'primary',
    nameEn: 'Exponential Rule',
    nameBi: '指数求导公式 (eᵘ)′ = eᵘ',
    formula: 'd/du [eᵘ] = eᵘ',
  },
  exp_base: {
    id: 'exp_base',
    color: 'primary',
    nameEn: 'General Exponential Rule',
    nameBi: '一般指数公式 (aᵘ)′ = aᵘ ln a',
    formula: 'd/du [aᵘ] = aᵘ · ln(a)',
  },
  log_ln: {
    id: 'log_ln',
    color: 'primary',
    nameEn: 'Natural Log Rule',
    nameBi: '自然对数公式 (ln u)′ = 1/u',
    formula: 'd/du [ln(u)] = 1 / u',
  },
  log_10: {
    id: 'log_10',
    color: 'primary',
    nameEn: 'Common Log Rule',
    nameBi: '常用对数公式 (log₁₀u)′',
    formula: 'd/du [log(u)] = 1 / (u·ln 10)',
  },
  sqrt_rule: {
    id: 'sqrt_rule',
    color: 'primary',
    nameEn: 'Square Root / Power Rule',
    nameBi: '根式求导法则 (√u)′',
    formula: 'd/du [√u] = 1 / (2√u)',
  },
  log_diff: {
    id: 'log_diff',
    color: 'danger',
    nameEn: 'Logarithmic Differentiation',
    nameBi: '对数求导法 (uᵛ)′',
    formula: '(uᵛ)′ = uᵛ(v′ ln u + v·u′/u)',
  },
  simplify_alg: {
    id: 'simplify_alg',
    color: 'muted',
    nameEn: 'Algebraic Simplification',
    nameBi: '代数化简与合并同类项',
    formula: 'Combine coefficients, fractions & like terms',
  },
  simplify_trig: {
    id: 'simplify_trig',
    color: 'success',
    nameEn: 'Trig / Inverse-Trig Identity',
    nameBi: '三角恒等式化简',
    formula: 'sin/cos = tan, cos/sin = cot, sec(cos⁻¹x) = 1/x',
  },
};

// ---------- Helpers ----------

const isNum = (n) => n && n.kind === 'num';
const isZero = (n) => isNum(n) && Math.abs(n.value) < EPS;
const isOne = (n) => isNum(n) && Math.abs(n.value - 1) < EPS;
const isNegOne = (n) => isNum(n) && Math.abs(n.value + 1) < EPS;

function numNode(v) {
  if (Math.abs(v) < EPS) return { kind: 'num', value: 0 };
  const r = Math.round(v * 1e6) / 1e6;
  return r < 0 ? { kind: 'neg', arg: { kind: 'num', value: -r } } : { kind: 'num', value: r };
}

function rawNum(v) {
  const r = Math.abs(v) < EPS ? 0 : Math.round(v * 1e6) / 1e6;
  return { kind: 'num', value: r };
}

function constE() {
  return { kind: 'const', symbol: 'e', value: Math.E };
}

export function fmtNum(n) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 1e-9) return '0';
  const r = Math.round(n * 10000) / 10000;
  if (Number.isInteger(r)) return String(r);
  return r.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

const SUPERSCRIPTS = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '-': '⁻', '−': '⁻',
};

function toSup(str) {
  return String(str).split('').map((c) => SUPERSCRIPTS[c] || c).join('');
}

export function cloneAst(node) {
  if (!node) return null;
  if (node.kind === 'bin') {
    return { kind: 'bin', op: node.op, left: cloneAst(node.left), right: cloneAst(node.right) };
  }
  if (node.kind === 'neg' || node.kind === 'diff') {
    return { kind: node.kind, arg: cloneAst(node.arg) };
  }
  if (node.kind === 'call') {
    return { kind: 'call', name: node.name, arg: cloneAst(node.arg) };
  }
  return { ...node };
}

export function dependsOnX(node) {
  if (!node) return false;
  if (node.kind === 'var') return true;
  if (node.kind === 'num' || node.kind === 'const') return false;
  if (node.kind === 'neg' || node.kind === 'call' || node.kind === 'diff') return dependsOnX(node.arg);
  if (node.kind === 'bin') return dependsOnX(node.left) || dependsOnX(node.right);
  return false;
}

export function hasDiffNode(node) {
  if (!node) return false;
  if (node.kind === 'diff') return true;
  if (node.kind === 'neg' || node.kind === 'call') return hasDiffNode(node.arg);
  if (node.kind === 'bin') return hasDiffNode(node.left) || hasDiffNode(node.right);
  return false;
}

function getNumericValue(node) {
  if (!node) return null;
  if (node.kind === 'num') return node.value;
  if (node.kind === 'neg') {
    const v = getNumericValue(node.arg);
    return v === null ? null : -v;
  }
  if (node.kind === 'bin' && node.op === '/') {
    const l = getNumericValue(node.left);
    const r = getNumericValue(node.right);
    if (l !== null && r !== null && Math.abs(r) > EPS) return l / r;
  }
  return null;
}

// ---------- Tokenizer & Parser ----------

function tokenize(input) {
  const tokens = [];
  let s = String(input || '')
    .replace(/\s+/g, '')
    .replace(/−/g, '-')
    .replace(/–/g, '-')
    .replace(/×/g, '*')
    .replace(/·/g, '*')
    .replace(/÷/g, '/')
    .replace(/π/g, 'pi')
    .replace(/⁻¹/g, '^-1')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/⁴/g, '^4')
    .replace(/√/g, 'sqrt')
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
      } else if (CONSTS[lower]) {
        tokens.push({ type: 'const', value: CONSTS[lower].value, symbol: CONSTS[lower].symbol });
      } else if (FUNC_ALIASES[lower]) {
        tokens.push({ type: 'fn', value: FUNC_ALIASES[lower] });
      } else if (lower.startsWith('x') && FUNC_ALIASES[lower.slice(1)]) {
        // Convenience: xsin(x) -> x * sin(x)
        tokens.push({ type: 'var', value: 'x' });
        tokens.push({ type: 'fn', value: FUNC_ALIASES[lower.slice(1)] });
      } else {
        throw new Error(`Unknown function or variable: "${id}"`);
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

  // Insert implicit multiplication tokens (2x, x sin(x), sin(x)cos(x), e^x tan(x), 3(x+1))
  // Carefully preserve shorthand trig powers & inverse trig like cos^2(x), sin^-1(3x), sin^(-1)(3x)
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    if (prev) {
      let skipForTrigPow = false;
      if (cur.type === 'lparen') {
        const n = out.length;
        // Pattern: fn ^ num (
        if (n >= 3 && out[n - 1].type === 'num' && out[n - 2].type === 'op' && out[n - 2].value === '^' && out[n - 3].type === 'fn' && TRIG_FUNCS.has(out[n - 3].value)) {
          skipForTrigPow = true;
        }
        // Pattern: fn ^ - num (
        if (n >= 4 && out[n - 1].type === 'num' && out[n - 2].type === 'op' && out[n - 2].value === '-' && out[n - 3].type === 'op' && out[n - 3].value === '^' && out[n - 4].type === 'fn' && TRIG_FUNCS.has(out[n - 4].value)) {
          skipForTrigPow = true;
        }
        // Pattern: fn ^ ( ... ) (
        if (n >= 4 && out[n - 1].type === 'rparen') {
          let depth = 0;
          let j = n - 1;
          for (; j >= 0; j--) {
            if (out[j].type === 'rparen') depth++;
            else if (out[j].type === 'lparen') {
              depth--;
              if (depth === 0) break;
            }
          }
          if (j >= 2 && out[j - 1].type === 'op' && out[j - 1].value === '^' && out[j - 2].type === 'fn' && TRIG_FUNCS.has(out[j - 2].value)) {
            skipForTrigPow = true;
          }
        }
      }

      const prevIsVal = prev.type === 'num' || prev.type === 'var' || prev.type === 'const' || prev.type === 'rparen';
      const curStartsVal =
        cur.type === 'var' ||
        cur.type === 'const' ||
        cur.type === 'fn' ||
        cur.type === 'lparen' ||
        cur.type === 'num';
      if (prevIsVal && curStartsVal && !skipForTrigPow) {
        out.push({ type: 'op', value: '*' });
      }
    }
    out.push(cur);
  }

  return out;
}

export function parseDiffExpr(rawExpr) {
  const trimmed = String(rawExpr || '').trim();
  if (!trimmed) return { ast: null, error: 'Expression is empty' };

  try {
    const tokens = tokenize(trimmed);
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
      if (tok.type === 'fn') {
        const name = consume().value;

        // Handle shorthand trig powers like cos^2(x) AND inverse notation like sin^-1(3x) or sin^(-1)(3x)
        if (TRIG_FUNCS.has(name) && peek() && peek().type === 'op' && peek().value === '^') {
          consume(); // '^'
          let expNode;
          if (peek() && peek().type === 'lparen') {
            consume();
            expNode = parseExpr();
            if (!peek() || peek().type !== 'rparen') throw new Error(`Missing ")" in ${name}^(...)`);
            consume();
          } else {
            // Parse unary number exponent like -1 or 2
            let neg = false;
            if (peek() && peek().type === 'op' && peek().value === '-') {
              consume();
              neg = true;
            }
            if (!peek() || peek().type !== 'num') {
              throw new Error(`Expected exponent after ${name}^`);
            }
            const val = consume().value;
            expNode = neg ? { kind: 'neg', arg: { kind: 'num', value: val } } : { kind: 'num', value: val };
          }

          if (!peek() || peek().type !== 'lparen') {
            throw new Error(`Expected "(" after ${name}^...`);
          }
          consume();
          const arg = parseExpr();
          if (!peek() || peek().type !== 'rparen') {
            throw new Error(`Missing ")" for ${name}(...)`);
          }
          consume();

          const expVal = getNumericValue(expNode);
          if (expVal !== null && Math.abs(expVal + 1) < EPS && INV_TRIG_MAP[name]) {
            return { kind: 'call', name: INV_TRIG_MAP[name], arg };
          }
          return {
            kind: 'bin',
            op: '^',
            left: { kind: 'call', name, arg },
            right: expNode,
          };
        }

        if (!peek() || peek().type !== 'lparen') {
          throw new Error(`Expected "(" after ${name}`);
        }
        consume();
        const arg = parseExpr();
        if (!peek() || peek().type !== 'rparen') {
          throw new Error(`Missing ")" for ${name}(...)`);
        }
        consume();

        // Normalize exp(u) -> e^u for clean textbook presentation
        if (name === 'exp') {
          return { kind: 'bin', op: '^', left: constE(), right: arg };
        }
        return { kind: 'call', name, arg };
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

export function evalDiffAst(node, x) {
  if (!node) return NaN;
  switch (node.kind) {
    case 'num': return node.value;
    case 'const': return node.value;
    case 'var': return x;
    case 'neg': return -evalDiffAst(node.arg, x);
    case 'call': {
      const fn = EVAL_FUNCS[node.name];
      return fn ? fn(evalDiffAst(node.arg, x)) : NaN;
    }
    case 'bin': {
      const l = evalDiffAst(node.left, x);
      const r = evalDiffAst(node.right, x);
      if (node.op === '+') return l + r;
      if (node.op === '-') return l - r;
      if (node.op === '*') return l * r;
      if (node.op === '/') return Math.abs(r) < 1e-12 ? NaN : l / r;
      if (node.op === '^') return Math.pow(l, r);
      return NaN;
    }
    default: return NaN;
  }
}

// ---------- Canonical Text Serialization (for equality, sorting & fallback display) ----------

export function formatFuncName(name, notation = 'uk') {
  if (notation === 'us') {
    const usMap = {
      cosec: 'csc',
      asin: 'arcsin',
      acos: 'arccos',
      atan: 'arctan',
      acot: 'arccot',
      asec: 'arcsec',
      acsc: 'arccsc',
    };
    return usMap[name] || name;
  }
  const ukMap = {
    cosec: 'cosec',
    asin: 'sin⁻¹',
    acos: 'cos⁻¹',
    atan: 'tan⁻¹',
    acot: 'cot⁻¹',
    asec: 'sec⁻¹',
    acsc: 'cosec⁻¹',
  };
  return ukMap[name] || name;
}

function needsParens(child, parentOp, isRight = false) {
  if (!child) return false;
  if (parentOp === '^') {
    if (isRight) return false;
    return child.kind === 'bin' || child.kind === 'neg' || child.kind === 'diff';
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

export function astToText(node, notation = 'uk') {
  if (!node) return '';
  switch (node.kind) {
    case 'num': return fmtNum(node.value);
    case 'const': return node.symbol;
    case 'var': return 'x';
    case 'neg': {
      const inner = astToText(node.arg, notation);
      return needsParens(node.arg, 'neg') ? `−(${inner})` : `−${inner}`;
    }
    case 'diff':
      return `d/dx[${astToText(node.arg, notation)}]`;
    case 'call': {
      if (node.name === 'sqrt') return `√(${astToText(node.arg, notation)})`;
      if (node.name === 'abs') return `|${astToText(node.arg, notation)}|`;
      return `${formatFuncName(node.name, notation)}(${astToText(node.arg, notation)})`;
    }
    case 'bin': {
      // Shorthand trig power display: (sec(x))^2 -> sec²(x)
      if (
        node.op === '^' &&
        node.left.kind === 'call' &&
        TRIG_FUNCS.has(node.left.name) &&
        isNum(node.right) &&
        Number.isInteger(node.right.value) &&
        node.right.value >= 2 &&
        node.right.value <= 9
      ) {
        return `${formatFuncName(node.left.name, notation)}${toSup(node.right.value)}(${astToText(node.left.arg, notation)})`;
      }

      const lStr = astToText(node.left, notation);
      const rStr = astToText(node.right, notation);
      const l = needsParens(node.left, node.op, false) ? `(${lStr})` : lStr;
      const r = needsParens(node.right, node.op, true) ? `(${rStr})` : rStr;

      if (node.op === '+') return `${l} + ${r}`;
      if (node.op === '-') return `${l} − ${r}`;
      if (node.op === '/') return `${l} / ${r}`;
      if (node.op === '^') {
        const expNum = getNumericValue(node.right);
        if (expNum !== null && Number.isInteger(expNum)) {
          return `${l}${toSup(expNum)}`;
        }
        const needExpParens = node.right.kind === 'bin' || node.right.kind === 'neg';
        return `${l}^${needExpParens ? `(${rStr})` : rStr}`;
      }
      if (node.op === '*') {
        if (node.right.kind === 'neg' || rStr.startsWith('−')) {
          return `${l}·(${rStr})`;
        }
        const rightStartsSimpleVar =
          node.right.kind === 'var' ||
          node.right.kind === 'const' ||
          (node.right.kind === 'bin' && node.right.op === '^' && node.right.left.kind === 'var') ||
          (node.right.kind === 'bin' && node.right.op === '*' && (node.right.left.kind === 'var' || (node.right.left.kind === 'bin' && node.right.left.op === '^' && node.right.left.left.kind === 'var')));
        const canOmitDot =
          (isNum(node.left) && (rightStartsSimpleVar || node.right.kind === 'call' || (node.right.kind === 'bin' && node.right.op === '^'))) ||
          (node.left.kind === 'var' && node.right.kind === 'call');
        if (canOmitDot) {
          if (node.left.kind === 'var' && node.right.kind === 'call') return `${l} ${r}`;
          return `${l}${r}`;
        }
        return `${l}·${r}`;
      }
    }
  }
  return '';
}

// ---------- Algebraic & Trigonometric Simplifier ----------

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

function flattenMul(node, out = []) {
  if (node.kind === 'bin' && node.op === '*') {
    flattenMul(node.left, out);
    flattenMul(node.right, out);
  } else {
    out.push(node);
  }
  return out;
}

function factorSortRank(node) {
  if (node.kind === 'num') return 0;
  if (node.kind === 'const') return 1;
  if (node.kind === 'var') return 2;
  if (node.kind === 'bin' && node.op === '^' && node.left.kind === 'var') return 3;
  if (node.kind === 'call' && TRIG_FUNCS.has(node.name)) return 4;
  if (node.kind === 'bin' && node.op === '^' && node.left.kind === 'call' && TRIG_FUNCS.has(node.left.name)) return 5;
  if (node.kind === 'call' && node.name === 'ln') return 6;
  if (node.kind === 'bin' && node.op === '^' && node.left.kind === 'const' && node.left.symbol === 'e') return 7;
  if (node.kind === 'call') return 8;
  if (node.kind === 'diff') return 12;
  return 9;
}

function splitBaseAndExp(node) {
  if (node.kind === 'bin' && node.op === '^') {
    const ev = getNumericValue(node.right);
    if (ev !== null) return { base: node.left, exp: ev };
  }
  return { base: node, exp: 1 };
}

function buildFactorPower(base, exp) {
  if (Math.abs(exp) < EPS) return rawNum(1);
  if (Math.abs(exp - 1) < EPS) return base;
  return { kind: 'bin', op: '^', left: base, right: numNode(exp) };
}

function buildProductFromFactors(coeff, factors) {
  if (Math.abs(coeff) < EPS) return rawNum(0);

  // Merge identical factor bases (e.g. x * x -> x^2, sec(x) * sec(x) -> sec^2(x))
  const merged = [];
  const map = new Map();
  for (const f of factors) {
    const { base, exp } = splitBaseAndExp(f);
    const key = astToText(base);
    if (map.has(key)) {
      map.get(key).exp += exp;
    } else {
      const entry = { key, base, exp };
      map.set(key, entry);
      merged.push(entry);
    }
  }

  const posFactors = [];
  const negFactors = [];
  for (const m of merged) {
    if (Math.abs(m.exp) < EPS) continue;
    if (m.exp > 0) posFactors.push(buildFactorPower(m.base, m.exp));
    else negFactors.push(buildFactorPower(m.base, -m.exp));
  }

  // Sort factors canonically so cos(x)*sin(x) === sin(x)*cos(x)
  const sortFn = (a, b) => {
    const ra = factorSortRank(a);
    const rb = factorSortRank(b);
    if (ra !== rb) return ra - rb;
    return astToText(a).localeCompare(astToText(b));
  };
  posFactors.sort(sortFn);
  negFactors.sort(sortFn);

  const absC = Math.abs(coeff);
  const isNeg = coeff < 0;

  let numPart = null;
  if (posFactors.length === 0) {
    numPart = rawNum(absC);
  } else {
    let prod = posFactors[0];
    for (let i = 1; i < posFactors.length; i++) {
      prod = { kind: 'bin', op: '*', left: prod, right: posFactors[i] };
    }
    numPart = Math.abs(absC - 1) < EPS ? prod : { kind: 'bin', op: '*', left: rawNum(absC), right: prod };
  }

  if (negFactors.length > 0) {
    let denPart = negFactors[0];
    for (let i = 1; i < negFactors.length; i++) {
      denPart = { kind: 'bin', op: '*', left: denPart, right: negFactors[i] };
    }
    const frac = { kind: 'bin', op: '/', left: numPart, right: denPart };
    return isNeg ? { kind: 'neg', arg: frac } : frac;
  }

  return isNeg ? { kind: 'neg', arg: numPart } : numPart;
}

function splitCoeffAndBody(node) {
  if (isNum(node)) return { coeff: node.value, body: null };
  if (node.kind === 'neg') {
    const inner = splitCoeffAndBody(node.arg);
    return { coeff: -inner.coeff, body: inner.body };
  }
  if (node.kind === 'bin' && node.op === '*') {
    if (isNum(node.left)) {
      const inner = splitCoeffAndBody(node.right);
      return { coeff: node.left.value * inner.coeff, body: inner.body };
    }
    if (isNum(node.right)) {
      const inner = splitCoeffAndBody(node.left);
      return { coeff: node.right.value * inner.coeff, body: inner.body };
    }
  }
  return { coeff: 1, body: node };
}

function rebuildAddChain(rawTerms) {
  let constSum = 0;
  const groups = [];
  const keyMap = new Map();

  for (const item of rawTerms) {
    const { coeff, body } = splitCoeffAndBody(item.node);
    const signedCoeff = item.sign * coeff;
    if (!body) {
      constSum += signedCoeff;
    } else {
      const key = astToText(body);
      if (keyMap.has(key)) {
        keyMap.get(key).coeff += signedCoeff;
      } else {
        const entry = { key, coeff: signedCoeff, body };
        keyMap.set(key, entry);
        groups.push(entry);
      }
    }
  }

  const parts = [];
  for (const g of groups) {
    if (Math.abs(g.coeff) < EPS) continue;
    const absC = Math.abs(g.coeff);
    const termNode = Math.abs(absC - 1) < EPS
      ? g.body
      : { kind: 'bin', op: '*', left: rawNum(absC), right: g.body };
    parts.push({ sign: g.coeff >= 0 ? 1 : -1, node: termNode });
  }
  if (Math.abs(constSum) >= EPS) {
    parts.push({ sign: constSum >= 0 ? 1 : -1, node: rawNum(Math.abs(constSum)) });
  }

  if (parts.length === 0) return rawNum(0);

  // If first part is negative and second part is positive (e.g. -x^2 + 1), rewrite as 1 - x^2!
  if (parts.length === 2 && parts[0].sign < 0 && parts[1].sign > 0) {
    const tmp = parts[0];
    parts[0] = parts[1];
    parts[1] = tmp;
  }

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

function gcdInt(a, b) {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function cancelFraction(numNodeIn, denNodeIn) {
  // Pull signs
  let sign = 1;
  let num = numNodeIn;
  let den = denNodeIn;
  while (num.kind === 'neg') { sign = -sign; num = num.arg; }
  while (den.kind === 'neg') { sign = -sign; den = den.arg; }

  // Flatten multiplicative factors on both sides
  const numRaw = flattenMul(num);
  const denRaw = flattenMul(den);

  let nCoeff = 1;
  const nMap = new Map();
  const nOrder = [];
  for (const f of numRaw) {
    let cur = f;
    while (cur.kind === 'neg') { sign = -sign; cur = cur.arg; }
    if (isNum(cur)) { nCoeff *= cur.value; continue; }
    const { base, exp } = splitBaseAndExp(cur);
    const key = astToText(base);
    if (nMap.has(key)) nMap.get(key).exp += exp;
    else {
      const e = { key, base, exp };
      nMap.set(key, e);
      nOrder.push(e);
    }
  }

  let dCoeff = 1;
  const dMap = new Map();
  const dOrder = [];
  for (const f of denRaw) {
    let cur = f;
    while (cur.kind === 'neg') { sign = -sign; cur = cur.arg; }
    if (isNum(cur)) { dCoeff *= cur.value; continue; }
    const { base, exp } = splitBaseAndExp(cur);
    const key = astToText(base);
    if (dMap.has(key)) dMap.get(key).exp += exp;
    else {
      const e = { key, base, exp };
      dMap.set(key, e);
      dOrder.push(e);
    }
  }

  if (Math.abs(nCoeff) < EPS) return rawNum(0);

  // Reduce integer coefficients by GCD
  if (Number.isInteger(nCoeff) && Number.isInteger(dCoeff) && dCoeff !== 0) {
    const g = gcdInt(nCoeff, dCoeff);
    nCoeff /= g;
    dCoeff /= g;
  } else if (Math.abs(dCoeff) > EPS) {
    const q = nCoeff / dCoeff;
    if (Number.isInteger(Math.round(q * 1000) / 1000) && Math.abs(q - Math.round(q)) < 1e-6) {
      nCoeff = Math.round(q);
      dCoeff = 1;
    }
  }

  // Cancel matching symbolic bases (e.g. sec(x)*tan(x) / sec(x) -> tan(x))
  for (const ne of nOrder) {
    if (dMap.has(ne.key)) {
      const de = dMap.get(ne.key);
      const cancel = Math.min(ne.exp, de.exp);
      if (cancel > 0) {
        ne.exp -= cancel;
        de.exp -= cancel;
      }
    }
  }

  const finalN = nOrder.filter((e) => Math.abs(e.exp) > EPS).map((e) => buildFactorPower(e.base, e.exp));
  const finalD = dOrder.filter((e) => Math.abs(e.exp) > EPS).map((e) => buildFactorPower(e.base, e.exp));

  const nBuilt = buildProductFromFactors(nCoeff, finalN);
  const dBuilt = buildProductFromFactors(dCoeff, finalD);

  if (isOne(dBuilt)) {
    return sign < 0 ? { kind: 'neg', arg: nBuilt } : nBuilt;
  }
  const frac = { kind: 'bin', op: '/', left: nBuilt, right: dBuilt };
  return sign < 0 ? { kind: 'neg', arg: frac } : frac;
}

// Combine (a/d) ± b into (a ± b*d) / d when `d` is a single radical or simple factor (crucial for Ex 11.5!)
function combineFractionSum(node) {
  if (node.kind !== 'bin' || (node.op !== '+' && node.op !== '-')) return node;
  const terms = flattenAdd(node);
  if (terms.length !== 2) return node;

  const getFrac = (t) => {
    if (t.node.kind === 'bin' && t.node.op === '/') {
      return { sign: t.sign, num: t.node.left, den: t.node.right, isFrac: true };
    }
    return { sign: t.sign, num: t.node, den: rawNum(1), isFrac: false };
  };
  const a = getFrac(terms[0]);
  const b = getFrac(terms[1]);

  // Only combine if one has a radical denominator and the other matches it or is non-fraction (like -x^2/sqrt(1-x^2) - sqrt(1-x^2))
  if (a.isFrac && !b.isFrac && a.den.kind === 'call' && a.den.name === 'sqrt') {
    const newNum = rebuildAddChain([
      { sign: a.sign, node: a.num },
      { sign: b.sign, node: simplifyAlgOnce({ kind: 'bin', op: '*', left: b.num, right: a.den }) },
    ]);
    return { kind: 'bin', op: '/', left: newNum, right: a.den };
  }
  if (!a.isFrac && b.isFrac && b.den.kind === 'call' && b.den.name === 'sqrt') {
    const newNum = rebuildAddChain([
      { sign: a.sign, node: simplifyAlgOnce({ kind: 'bin', op: '*', left: a.num, right: b.den }) },
      { sign: b.sign, node: b.num },
    ]);
    return { kind: 'bin', op: '/', left: newNum, right: b.den };
  }
  if (a.isFrac && b.isFrac && astToText(a.den) === astToText(b.den)) {
    const newNum = rebuildAddChain([
      { sign: a.sign, node: a.num },
      { sign: b.sign, node: b.num },
    ]);
    return { kind: 'bin', op: '/', left: newNum, right: a.den };
  }
  return node;
}

function simplifyAlgOnce(node) {
  if (!node) return null;
  if (node.kind === 'num') {
    return node.value < 0 ? { kind: 'neg', arg: rawNum(-node.value) } : rawNum(node.value);
  }
  if (node.kind === 'var' || node.kind === 'const') return node;
  if (node.kind === 'diff') return { kind: 'diff', arg: simplifyAlgOnce(node.arg) };

  if (node.kind === 'call') {
    const arg = simplifyAlgOnce(node.arg);
    if (node.name === 'abs' && arg.kind === 'neg') {
      return { kind: 'call', name: 'abs', arg: arg.arg };
    }
    return { kind: 'call', name: node.name, arg };
  }

  if (node.kind === 'neg') {
    const a = simplifyAlgOnce(node.arg);
    if (isZero(a)) return rawNum(0);
    if (a.kind === 'neg') return a.arg;
    if (a.kind === 'bin' && (a.op === '+' || a.op === '-')) {
      const flipped = flattenAdd(a, -1, []);
      return rebuildAddChain(flipped);
    }
    return { kind: 'neg', arg: a };
  }

  if (node.kind === 'bin') {
    const l = simplifyAlgOnce(node.left);
    const r = simplifyAlgOnce(node.right);

    if (node.op === '+' || node.op === '-') {
      const terms = flattenAdd({ kind: 'bin', op: node.op, left: l, right: r });
      return rebuildAddChain(terms);
    }

    if (node.op === '*') {
      if (isZero(l) || isZero(r)) return rawNum(0);
      if (isOne(l)) return r;
      if (isOne(r)) return l;

      // Flatten product, hoisting negations and combining fractions: (a/b) * (c/d) -> (a*c)/(b*d)
      const rawFactors = flattenMul({ kind: 'bin', op: '*', left: l, right: r });
      let sign = 1;
      let coeff = 1;
      const numFactors = [];
      const denFactors = [];

      for (const f of rawFactors) {
        let cur = f;
        while (cur.kind === 'neg') { sign = -sign; cur = cur.arg; }
        if (isZero(cur)) return rawNum(0);
        if (isNum(cur)) {
          coeff *= cur.value;
        } else if (cur.kind === 'bin' && cur.op === '/') {
          let fn = cur.left;
          let fd = cur.right;
          while (fn.kind === 'neg') { sign = -sign; fn = fn.arg; }
          while (fd.kind === 'neg') { sign = -sign; fd = fd.arg; }
          numFactors.push(...flattenMul(fn));
          denFactors.push(...flattenMul(fd));
        } else {
          numFactors.push(cur);
        }
      }

      // Special clean simplification: sqrt(u) * sqrt(u) -> u
      const cleanedNum = [];
      for (const nf of numFactors) {
        if (nf.kind === 'call' && nf.name === 'sqrt') {
          const matchIdx = cleanedNum.findIndex((x) => x.kind === 'call' && x.name === 'sqrt' && astToText(x.arg) === astToText(nf.arg));
          if (matchIdx >= 0) {
            cleanedNum.splice(matchIdx, 1, cloneAst(nf.arg));
            continue;
          }
        }
        cleanedNum.push(nf);
      }

      const builtNum = buildProductFromFactors(sign * coeff, cleanedNum);
      if (denFactors.length > 0) {
        const builtDen = buildProductFromFactors(1, denFactors);
        return cancelFraction(builtNum, builtDen);
      }
      return builtNum;
    }

    if (node.op === '/') {
      if (isZero(l)) return rawNum(0);
      if (isOne(r)) return l;
      if (isNegOne(r)) return simplifyAlgOnce({ kind: 'neg', arg: l });

      // Combine radical fraction sum in numerator if present (e.g. (-x^2/sqrt(1-x^2) - sqrt(1-x^2)) / x^2)
      const lComb = combineFractionSum(l);

      // Flatten nested fractions: (a/b) / c -> a / (b*c), a / (b/c) -> (a*c) / b
      if (lComb.kind === 'bin' && lComb.op === '/') {
        const newDen = simplifyAlgOnce({ kind: 'bin', op: '*', left: lComb.right, right: r });
        return cancelFraction(lComb.left, newDen);
      }
      if (lComb.kind === 'neg' && lComb.arg.kind === 'bin' && lComb.arg.op === '/') {
        const newDen = simplifyAlgOnce({ kind: 'bin', op: '*', left: lComb.arg.right, right: r });
        return cancelFraction({ kind: 'neg', arg: lComb.arg.left }, newDen);
      }
      if (r.kind === 'bin' && r.op === '/') {
        const newNum = simplifyAlgOnce({ kind: 'bin', op: '*', left: lComb, right: r.right });
        return cancelFraction(newNum, r.left);
      }

      return cancelFraction(lComb, r);
    }

    if (node.op === '^') {
      if (isZero(r)) return rawNum(1);
      if (isOne(r)) return l;
      const lVal = getNumericValue(l);
      const rVal = getNumericValue(r);
      if (lVal !== null && rVal !== null && Number.isInteger(rVal) && rVal >= 0 && rVal <= 6) {
        return numNode(Math.pow(lVal, rVal));
      }

      // (sqrt(u))^2 -> u
      if (l.kind === 'call' && l.name === 'sqrt' && rVal !== null && Math.abs(rVal - 2) < EPS) {
        return l.arg;
      }

      // (-u)^n for integer n
      if (l.kind === 'neg' && rVal !== null && Number.isInteger(rVal)) {
        const p = simplifyAlgOnce({ kind: 'bin', op: '^', left: l.arg, right: r });
        return Math.abs(rVal) % 2 === 0 ? p : simplifyAlgOnce({ kind: 'neg', arg: p });
      }

      // (u^a)^b -> u^(a*b) for clean integer exponents (e.g. (x^2)^2 -> x^4)
      if (l.kind === 'bin' && l.op === '^' && rVal !== null && Number.isInteger(rVal)) {
        const innerExp = getNumericValue(l.right);
        if (innerExp !== null && Number.isInteger(innerExp)) {
          return simplifyAlgOnce({ kind: 'bin', op: '^', left: l.left, right: numNode(innerExp * rVal) });
        }
      }

      // (c * u)^n -> c^n * u^n for small integer n (e.g. (3x)^2 -> 9x^2, (10x)^2 -> 100x^2)
      if (l.kind === 'bin' && l.op === '*' && rVal !== null && Number.isInteger(rVal) && rVal >= 2 && rVal <= 4) {
        const sc = splitCoeffAndBody(l);
        if (sc.body && Math.abs(sc.coeff - 1) > EPS) {
          const cPow = Math.pow(sc.coeff, rVal);
          return simplifyAlgOnce({
            kind: 'bin',
            op: '*',
            left: numNode(cPow),
            right: { kind: 'bin', op: '^', left: sc.body, right: r },
          });
        }
      }

      // (a / b)^n -> a^n / b^n for small positive integer n (e.g. (1/x)^2 -> 1/x^2)
      if (l.kind === 'bin' && l.op === '/' && rVal !== null && Number.isInteger(rVal) && rVal >= 2 && rVal <= 4) {
        return simplifyAlgOnce({
          kind: 'bin',
          op: '/',
          left: simplifyAlgOnce({ kind: 'bin', op: '^', left: l.left, right: r }),
          right: simplifyAlgOnce({ kind: 'bin', op: '^', left: l.right, right: r }),
        });
      }

      // u^(-n) -> 1 / u^n for clean display
      if (rVal !== null && rVal < 0 && Number.isInteger(rVal)) {
        return simplifyAlgOnce({
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: simplifyAlgOnce({ kind: 'bin', op: '^', left: l, right: rawNum(-rVal) }),
        });
      }

      return { kind: 'bin', op: '^', left: l, right: r };
    }
  }

  return node;
}

export function simplifyAlgebraic(ast) {
  let cur = cloneAst(ast);
  for (let pass = 0; pass < 6; pass++) {
    const next = simplifyAlgOnce(cur);
    if (astToText(next) === astToText(cur)) return next;
    cur = next;
  }
  return cur;
}

// ---------- Trigonometric & Inverse-Trig Identity Simplifier ----------

function simplifyTrigOnce(node, notes) {
  if (!node) return null;
  if (node.kind === 'neg') return { kind: 'neg', arg: simplifyTrigOnce(node.arg, notes) };
  if (node.kind === 'diff') return { kind: 'diff', arg: simplifyTrigOnce(node.arg, notes) };

  if (node.kind === 'call') {
    const arg = simplifyTrigOnce(node.arg, notes);

    // Direct trig(invTrig(u)) identities (e.g., Exercise 11.5: sec(cos^-1(x)) = 1/x!)
    if (arg.kind === 'call') {
      const outer = node.name;
      const inner = arg.name;
      const u = arg.arg;
      const uTxt = astToText(u);

      if (outer === 'sin' && inner === 'asin') {
        notes.add(`sin(sin⁻¹(${uTxt})) = ${uTxt}`);
        return cloneAst(u);
      }
      if (outer === 'cos' && inner === 'acos') {
        notes.add(`cos(cos⁻¹(${uTxt})) = ${uTxt}`);
        return cloneAst(u);
      }
      if (outer === 'tan' && inner === 'atan') {
        notes.add(`tan(tan⁻¹(${uTxt})) = ${uTxt}`);
        return cloneAst(u);
      }
      if (outer === 'sec' && inner === 'acos') {
        notes.add(`sec(cos⁻¹(${uTxt})) = 1 / ${uTxt}`);
        return { kind: 'bin', op: '/', left: rawNum(1), right: cloneAst(u) };
      }
      if (outer === 'cosec' && inner === 'asin') {
        notes.add(`cosec(sin⁻¹(${uTxt})) = 1 / ${uTxt}`);
        return { kind: 'bin', op: '/', left: rawNum(1), right: cloneAst(u) };
      }
      if (outer === 'cot' && inner === 'atan') {
        notes.add(`cot(tan⁻¹(${uTxt})) = 1 / ${uTxt}`);
        return { kind: 'bin', op: '/', left: rawNum(1), right: cloneAst(u) };
      }
      if ((outer === 'sin' && inner === 'acos') || (outer === 'cos' && inner === 'asin')) {
        notes.add(`${outer}(${formatFuncName(inner)}(${uTxt})) = √(1 − (${uTxt})²)`);
        return {
          kind: 'call',
          name: 'sqrt',
          arg: { kind: 'bin', op: '-', left: rawNum(1), right: { kind: 'bin', op: '^', left: cloneAst(u), right: rawNum(2) } },
        };
      }
      if (outer === 'sec' && inner === 'atan') {
        notes.add(`sec(tan⁻¹(${uTxt})) = √(1 + (${uTxt})²)`);
        return {
          kind: 'call',
          name: 'sqrt',
          arg: { kind: 'bin', op: '+', left: rawNum(1), right: { kind: 'bin', op: '^', left: cloneAst(u), right: rawNum(2) } },
        };
      }
    }
    return { kind: 'call', name: node.name, arg };
  }

  if (node.kind === 'bin') {
    const l = simplifyTrigOnce(node.left, notes);
    const r = simplifyTrigOnce(node.right, notes);

    // Quotient trig identities: cos(u)/sin(u) -> cot(u), sin(u)/cos(u) -> tan(u)
    if (node.op === '/') {
      const ln = l.kind === 'neg' ? l.arg : l;
      const isNeg = l.kind === 'neg';
      if (ln.kind === 'call' && r.kind === 'call' && astToText(ln.arg) === astToText(r.arg)) {
        const uTxt = astToText(ln.arg);
        if (ln.name === 'cos' && r.name === 'sin') {
          notes.add(`cos(${uTxt}) / sin(${uTxt}) = cot(${uTxt})`);
          const res = { kind: 'call', name: 'cot', arg: cloneAst(ln.arg) };
          return isNeg ? { kind: 'neg', arg: res } : res;
        }
        if (ln.name === 'sin' && r.name === 'cos') {
          notes.add(`sin(${uTxt}) / cos(${uTxt}) = tan(${uTxt})`);
          const res = { kind: 'call', name: 'tan', arg: cloneAst(ln.arg) };
          return isNeg ? { kind: 'neg', arg: res } : res;
        }
      }
      // Also handle scalar multiple: (c * cos(u)) / sin(u) -> c * cot(u)
      const sc = splitCoeffAndBody(l);
      if (sc.body && sc.body.kind === 'call' && r.kind === 'call' && astToText(sc.body.arg) === astToText(r.arg)) {
        const uTxt = astToText(r.arg);
        if (sc.body.name === 'cos' && r.name === 'sin') {
          notes.add(`cos(${uTxt}) / sin(${uTxt}) = cot(${uTxt})`);
          return buildProductFromFactors(sc.coeff, [{ kind: 'call', name: 'cot', arg: cloneAst(r.arg) }]);
        }
        if (sc.body.name === 'sin' && r.name === 'cos') {
          notes.add(`sin(${uTxt}) / cos(${uTxt}) = tan(${uTxt})`);
          return buildProductFromFactors(sc.coeff, [{ kind: 'call', name: 'tan', arg: cloneAst(r.arg) }]);
        }
      }
    }

    // Pythagorean identity: sin^2(u) + cos^2(u) -> 1
    if (node.op === '+') {
      const isTrigSq = (n, fn) =>
        n.kind === 'bin' && n.op === '^' && n.left.kind === 'call' && n.left.name === fn &&
        isNum(n.right) && Math.abs(n.right.value - 2) < EPS;
      if (
        (isTrigSq(l, 'sin') && isTrigSq(r, 'cos') && astToText(l.left.arg) === astToText(r.left.arg)) ||
        (isTrigSq(l, 'cos') && isTrigSq(r, 'sin') && astToText(l.left.arg) === astToText(r.left.arg))
      ) {
        const uTxt = astToText(l.left.arg);
        notes.add(`sin²(${uTxt}) + cos²(${uTxt}) = 1`);
        return rawNum(1);
      }
    }

    return { kind: 'bin', op: node.op, left: l, right: r };
  }

  return node;
}

function simplifyTrigIdentities(ast) {
  const notes = new Set();
  const transformed = simplifyTrigOnce(ast, notes);
  const cleaned = simplifyAlgebraic(transformed);
  return { ast: cleaned, notes: Array.from(notes) };
}

// ---------- Differentiation Wave Expander ----------

function isSimplePolyTerm(node) {
  if (!dependsOnX(node)) return true;
  if (node.kind === 'var') return true;
  if (node.kind === 'neg') return isSimplePolyTerm(node.arg);
  if (node.kind === 'bin' && node.op === '*') {
    return (!dependsOnX(node.left) && isSimplePolyTerm(node.right)) ||
      (!dependsOnX(node.right) && isSimplePolyTerm(node.left));
  }
  if (node.kind === 'bin' && node.op === '^') {
    return node.left.kind === 'var' && getNumericValue(node.right) !== null;
  }
  return false;
}

function isSimpleLinearOrPoly(node) {
  if (node.kind === 'bin' && (node.op === '+' || node.op === '-')) {
    return isSimpleLinearOrPoly(node.left) && isSimpleLinearOrPoly(node.right);
  }
  return isSimplePolyTerm(node);
}

function diffSimplePolyDirectly(node, usedRules, details, notation) {
  const origTxt = astToText(node, notation);
  const terms = flattenAdd(node);
  const derivTerms = [];
  let hasPower = false;
  let hasConst = false;

  for (const t of terms) {
    const n = t.node;
    if (!dependsOnX(n)) {
      hasConst = true;
      continue;
    }
    const { coeff, body } = splitCoeffAndBody(n);
    const c = t.sign * coeff;
    if (!body) {
      hasConst = true;
      continue;
    }
    if (body.kind === 'var') {
      hasPower = true;
      derivTerms.push({ sign: c >= 0 ? 1 : -1, node: rawNum(Math.abs(c)) });
    } else if (body.kind === 'bin' && body.op === '^' && body.left.kind === 'var') {
      const exp = getNumericValue(body.right);
      hasPower = true;
      const newC = c * exp;
      const newExp = exp - 1;
      const base = Math.abs(newExp) < EPS ? rawNum(1) : buildFactorPower({ kind: 'var' }, newExp);
      derivTerms.push({ sign: newC >= 0 ? 1 : -1, node: buildProductFromFactors(Math.abs(newC), isOne(base) ? [] : [base]) });
    }
  }

  if (terms.length > 1) usedRules.add('sum_diff');
  if (hasPower) usedRules.add('power');
  if (hasConst) usedRules.add('constant');
  const res = rebuildAddChain(derivTerms);
  details.push(`d/dx[${origTxt}] = ${astToText(res, notation)}`);
  return res;
}

function outerCallDerivative(name, u) {
  const uC = () => cloneAst(u);
  switch (name) {
    case 'sin':
      return { rule: 'trig_sin', expr: { kind: 'call', name: 'cos', arg: uC() } };
    case 'cos':
      return { rule: 'trig_cos', expr: { kind: 'neg', arg: { kind: 'call', name: 'sin', arg: uC() } } };
    case 'tan':
      return { rule: 'trig_tan', expr: { kind: 'bin', op: '^', left: { kind: 'call', name: 'sec', arg: uC() }, right: rawNum(2) } };
    case 'cot':
      return { rule: 'trig_cot', expr: { kind: 'neg', arg: { kind: 'bin', op: '^', left: { kind: 'call', name: 'cosec', arg: uC() }, right: rawNum(2) } } };
    case 'sec':
      return {
        rule: 'trig_sec',
        expr: {
          kind: 'bin',
          op: '*',
          left: { kind: 'call', name: 'sec', arg: uC() },
          right: { kind: 'call', name: 'tan', arg: uC() },
        },
      };
    case 'cosec':
      return {
        rule: 'trig_cosec',
        expr: {
          kind: 'neg',
          arg: {
            kind: 'bin',
            op: '*',
            left: { kind: 'call', name: 'cosec', arg: uC() },
            right: { kind: 'call', name: 'cot', arg: uC() },
          },
        },
      };
    case 'asin':
      return {
        rule: 'inv_asin',
        expr: {
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: { kind: 'call', name: 'sqrt', arg: { kind: 'bin', op: '-', left: rawNum(1), right: { kind: 'bin', op: '^', left: uC(), right: rawNum(2) } } },
        },
      };
    case 'acos':
      return {
        rule: 'inv_acos',
        expr: {
          kind: 'neg',
          arg: {
            kind: 'bin',
            op: '/',
            left: rawNum(1),
            right: { kind: 'call', name: 'sqrt', arg: { kind: 'bin', op: '-', left: rawNum(1), right: { kind: 'bin', op: '^', left: uC(), right: rawNum(2) } } },
          },
        },
      };
    case 'atan':
      return {
        rule: 'inv_atan',
        expr: {
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: { kind: 'bin', op: '+', left: rawNum(1), right: { kind: 'bin', op: '^', left: uC(), right: rawNum(2) } },
        },
      };
    case 'acot':
      return {
        rule: 'inv_acot',
        expr: {
          kind: 'neg',
          arg: {
            kind: 'bin',
            op: '/',
            left: rawNum(1),
            right: { kind: 'bin', op: '+', left: rawNum(1), right: { kind: 'bin', op: '^', left: uC(), right: rawNum(2) } },
          },
        },
      };
    case 'asec':
      return {
        rule: 'inv_asec',
        expr: {
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: {
            kind: 'bin',
            op: '*',
            left: { kind: 'call', name: 'abs', arg: uC() },
            right: { kind: 'call', name: 'sqrt', arg: { kind: 'bin', op: '-', left: { kind: 'bin', op: '^', left: uC(), right: rawNum(2) }, right: rawNum(1) } },
          },
        },
      };
    case 'acsc':
      return {
        rule: 'inv_acsc',
        expr: {
          kind: 'neg',
          arg: {
            kind: 'bin',
            op: '/',
            left: rawNum(1),
            right: {
              kind: 'bin',
              op: '*',
              left: { kind: 'call', name: 'abs', arg: uC() },
              right: { kind: 'call', name: 'sqrt', arg: { kind: 'bin', op: '-', left: { kind: 'bin', op: '^', left: uC(), right: rawNum(2) }, right: rawNum(1) } },
            },
          },
        },
      };
    case 'ln':
      return { rule: 'log_ln', expr: { kind: 'bin', op: '/', left: rawNum(1), right: uC() } };
    case 'log':
      return {
        rule: 'log_10',
        expr: {
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: { kind: 'bin', op: '*', left: uC(), right: { kind: 'call', name: 'ln', arg: rawNum(10) } },
        },
      };
    case 'sqrt':
      return {
        rule: 'sqrt_rule',
        expr: {
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: { kind: 'bin', op: '*', left: rawNum(2), right: { kind: 'call', name: 'sqrt', arg: uC() } },
        },
      };
    case 'cbrt':
      return {
        rule: 'power',
        expr: {
          kind: 'bin',
          op: '/',
          left: rawNum(1),
          right: { kind: 'bin', op: '*', left: rawNum(3), right: { kind: 'bin', op: '^', left: uC(), right: { kind: 'bin', op: '/', left: rawNum(2), right: rawNum(3) } } },
        },
      };
    case 'abs':
      return {
        rule: 'power',
        expr: { kind: 'bin', op: '/', left: uC(), right: { kind: 'call', name: 'abs', arg: uC() } },
      };
    default:
      return { rule: 'power', expr: rawNum(0) };
  }
}

function expandDiffNode(arg, isTopLevel, usedRules, details, notation) {
  // 1. Constant
  if (!dependsOnX(arg)) {
    usedRules.add('constant');
    return rawNum(0);
  }

  // 2. Variable x
  if (arg.kind === 'var') {
    usedRules.add('power');
    return rawNum(1);
  }

  // 3. Nested linear/polynomial inner derivative (e.g. d/dx[3x+4] inside Chain Rule) -> evaluate cleanly in 1 step
  if (!isTopLevel && isSimpleLinearOrPoly(arg)) {
    return diffSimplePolyDirectly(arg, usedRules, details, notation);
  }

  // 4. Negation -u
  if (arg.kind === 'neg') {
    usedRules.add('const_multiple');
    return { kind: 'neg', arg: { kind: 'diff', arg: cloneAst(arg.arg) } };
  }

  // 5. Sum / Difference
  if (arg.kind === 'bin' && (arg.op === '+' || arg.op === '-')) {
    usedRules.add('sum_diff');
    return {
      kind: 'bin',
      op: arg.op,
      left: { kind: 'diff', arg: cloneAst(arg.left) },
      right: { kind: 'diff', arg: cloneAst(arg.right) },
    };
  }

  // 6. Product u * v
  if (arg.kind === 'bin' && arg.op === '*') {
    const lDep = dependsOnX(arg.left);
    const rDep = dependsOnX(arg.right);
    if (!lDep && rDep) {
      if (isSimplePolyTerm(arg.right)) {
        return diffSimplePolyDirectly(arg, usedRules, details, notation);
      }
      usedRules.add('const_multiple');
      return { kind: 'bin', op: '*', left: cloneAst(arg.left), right: { kind: 'diff', arg: cloneAst(arg.right) } };
    }
    if (lDep && !rDep) {
      if (isSimplePolyTerm(arg.left)) {
        return diffSimplePolyDirectly(arg, usedRules, details, notation);
      }
      usedRules.add('const_multiple');
      return { kind: 'bin', op: '*', left: cloneAst(arg.right), right: { kind: 'diff', arg: cloneAst(arg.left) } };
    }
    usedRules.add('product');
    details.push(`u = ${astToText(arg.left, notation)},  v = ${astToText(arg.right, notation)}`);
    return {
      kind: 'bin',
      op: '+',
      left: { kind: 'bin', op: '*', left: { kind: 'diff', arg: cloneAst(arg.left) }, right: cloneAst(arg.right) },
      right: { kind: 'bin', op: '*', left: cloneAst(arg.left), right: { kind: 'diff', arg: cloneAst(arg.right) } },
    };
  }

  // 7. Quotient u / v
  if (arg.kind === 'bin' && arg.op === '/') {
    const lDep = dependsOnX(arg.left);
    const rDep = dependsOnX(arg.right);
    if (!rDep) {
      usedRules.add('const_multiple');
      return { kind: 'bin', op: '/', left: { kind: 'diff', arg: cloneAst(arg.left) }, right: cloneAst(arg.right) };
    }
    usedRules.add('quotient');
    details.push(`u = ${astToText(arg.left, notation)},  v = ${astToText(arg.right, notation)}`);
    if (!lDep) {
      // (c/v)' = (-c * v') / v^2 via Quotient Rule (u' = 0)
      return {
        kind: 'bin',
        op: '/',
        left: { kind: 'neg', arg: { kind: 'bin', op: '*', left: cloneAst(arg.left), right: { kind: 'diff', arg: cloneAst(arg.right) } } },
        right: { kind: 'bin', op: '^', left: cloneAst(arg.right), right: rawNum(2) },
      };
    }
    return {
      kind: 'bin',
      op: '/',
      left: {
        kind: 'bin',
        op: '-',
        left: { kind: 'bin', op: '*', left: { kind: 'diff', arg: cloneAst(arg.left) }, right: cloneAst(arg.right) },
        right: { kind: 'bin', op: '*', left: cloneAst(arg.left), right: { kind: 'diff', arg: cloneAst(arg.right) } },
      },
      right: { kind: 'bin', op: '^', left: cloneAst(arg.right), right: rawNum(2) },
    };
  }

  // 8. Power u ^ v
  if (arg.kind === 'bin' && arg.op === '^') {
    const u = arg.left;
    const v = arg.right;
    const uDep = dependsOnX(u);
    const vDep = dependsOnX(v);

    // Case A: u^n (constant exponent)
    if (uDep && !vDep) {
      const nVal = getNumericValue(v);
      const newExp = nVal !== null ? numNode(nVal - 1) : { kind: 'bin', op: '-', left: cloneAst(v), right: rawNum(1) };
      const powerPart = {
        kind: 'bin',
        op: '*',
        left: cloneAst(v),
        right: isOne(newExp) ? cloneAst(u) : (isZero(newExp) ? rawNum(1) : { kind: 'bin', op: '^', left: cloneAst(u), right: newExp }),
      };

      if (u.kind === 'var') {
        usedRules.add('power');
        return simplifyAlgebraic(powerPart);
      }
      usedRules.add('chain');
      usedRules.add('power');
      details.push(`g(u) = u${nVal !== null && Number.isInteger(nVal) ? toSup(nVal) : '^n'},  u = ${astToText(u, notation)}`);
      return {
        kind: 'bin',
        op: '*',
        left: powerPart,
        right: { kind: 'diff', arg: cloneAst(u) },
      };
    }

    // Case B: e^v or a^v (constant base)
    if (!uDep && vDep) {
      const isEuler = u.kind === 'const' && u.symbol === 'e';
      const baseDeriv = isEuler
        ? cloneAst(arg)
        : { kind: 'bin', op: '*', left: cloneAst(arg), right: { kind: 'call', name: 'ln', arg: cloneAst(u) } };
      const ruleId = isEuler ? 'exp' : 'exp_base';

      if (v.kind === 'var') {
        usedRules.add(ruleId);
        return baseDeriv;
      }
      usedRules.add('chain');
      usedRules.add(ruleId);
      details.push(`g(u) = ${isEuler ? 'eᵘ' : `${astToText(u, notation)}ᵘ`},  u = ${astToText(v, notation)}`);
      return {
        kind: 'bin',
        op: '*',
        left: baseDeriv,
        right: { kind: 'diff', arg: cloneAst(v) },
      };
    }

    // Case C: u(x)^v(x) logarithmic differentiation
    usedRules.add('log_diff');
    details.push(`u = ${astToText(u, notation)},  v = ${astToText(v, notation)}`);
    return {
      kind: 'bin',
      op: '*',
      left: cloneAst(arg),
      right: {
        kind: 'bin',
        op: '+',
        left: { kind: 'bin', op: '*', left: { kind: 'diff', arg: cloneAst(v) }, right: { kind: 'call', name: 'ln', arg: cloneAst(u) } },
        right: {
          kind: 'bin',
          op: '/',
          left: { kind: 'bin', op: '*', left: cloneAst(v), right: { kind: 'diff', arg: cloneAst(u) } },
          right: cloneAst(u),
        },
      },
    };
  }

  // 9. Function call fn(u)
  if (arg.kind === 'call') {
    const u = arg.arg;
    const { rule, expr } = outerCallDerivative(arg.name, u);
    if (u.kind === 'var') {
      usedRules.add(rule);
      return expr;
    }
    usedRules.add('chain');
    usedRules.add(rule);
    details.push(`g(u) = ${formatFuncName(arg.name, notation)}(u),  u = ${astToText(u, notation)}`);
    return {
      kind: 'bin',
      op: '*',
      left: expr,
      right: { kind: 'diff', arg: cloneAst(u) },
    };
  }

  return rawNum(0);
}

function expandOneWave(node, isTopLevel, usedRules, details, notation) {
  if (!node) return null;
  if (node.kind === 'diff') {
    return expandDiffNode(node.arg, isTopLevel, usedRules, details, notation);
  }
  if (node.kind === 'neg') {
    return { kind: 'neg', arg: expandOneWave(node.arg, false, usedRules, details, notation) };
  }
  if (node.kind === 'call') {
    return { kind: 'call', name: node.name, arg: expandOneWave(node.arg, false, usedRules, details, notation) };
  }
  if (node.kind === 'bin') {
    return {
      kind: 'bin',
      op: node.op,
      left: expandOneWave(node.left, false, usedRules, details, notation),
      right: expandOneWave(node.right, false, usedRules, details, notation),
    };
  }
  return cloneAst(node);
}

// Gentle cleanup between waves (only drops obvious *1, +0, -0 without prematurely collapsing structure)
function lightCleanup(node) {
  if (!node) return null;
  if (node.kind === 'diff') return { kind: 'diff', arg: node.arg };
  if (node.kind === 'neg') {
    const a = lightCleanup(node.arg);
    if (isZero(a)) return rawNum(0);
    if (a.kind === 'neg') return a.arg;
    return { kind: 'neg', arg: a };
  }
  if (node.kind === 'call') {
    return { kind: 'call', name: node.name, arg: lightCleanup(node.arg) };
  }
  if (node.kind === 'bin') {
    const l = lightCleanup(node.left);
    const r = lightCleanup(node.right);
    if (node.op === '+') {
      if (isZero(l)) return r;
      if (isZero(r)) return l;
    }
    if (node.op === '-') {
      if (isZero(r)) return l;
      if (isZero(l)) return lightCleanup({ kind: 'neg', arg: r });
    }
    if (node.op === '*') {
      if (isZero(l) || isZero(r)) return rawNum(0);
      if (isOne(l)) return r;
      if (isOne(r)) return l;
    }
    if (node.op === '^') {
      if (isOne(r)) return l;
      if (isZero(r)) return rawNum(1);
    }
    return { kind: 'bin', op: node.op, left: l, right: r };
  }
  return node;
}

// ---------- Numerical Cross-Verification ----------

export function verifyDerivativeNumerically(origAst, derivAst) {
  const candidates = [0.37, 0.52, 0.23, 0.71, 1.17, 1.43, -0.37, 2.13, 0.15, 0.82];
  const h = 1e-5;
  for (const x0 of candidates) {
    const fPlus = evalDiffAst(origAst, x0 + h);
    const fMinus = evalDiffAst(origAst, x0 - h);
    const f0 = evalDiffAst(origAst, x0);
    const sym = evalDiffAst(derivAst, x0);
    if (Number.isFinite(f0) && Number.isFinite(fPlus) && Number.isFinite(fMinus) && Number.isFinite(sym)) {
      const num = (fPlus - fMinus) / (2 * h);
      if (Number.isFinite(num) && Math.abs(num) < 1e6 && Math.abs(sym) < 1e6) {
        const err = Math.abs(num - sym);
        const rel = err / Math.max(1, Math.abs(num));
        return {
          checked: true,
          ok: rel < 1e-3 || err < 1e-3,
          testX: x0,
          numericVal: num,
          symbolicVal: sym,
          error: err,
        };
      }
    }
  }
  return { checked: false, ok: true, testX: null, numericVal: NaN, symbolicVal: NaN, error: 0 };
}

// ---------- Main Public API: Step-by-Step Symbolic Differentiation ----------

export function differentiateWithSteps(rawExpr, { notation = 'uk' } = {}) {
  const parsed = parseDiffExpr(rawExpr);
  if (parsed.error || !parsed.ast) {
    return {
      error: parsed.error || 'Invalid expression',
      origAst: null,
      finalAst: null,
      steps: [],
      rulesSummary: [],
      verification: { checked: false, ok: false },
    };
  }

  const origAst = parsed.ast;
  const steps = [];
  const allRulesUsed = new Set();

  // Step 0: Setup d/dx[ f(x) ]
  let cur = { kind: 'diff', arg: cloneAst(origAst) };
  steps.push({
    index: 0,
    kind: 'setup',
    labelEn: 'Given',
    labelBi: '原函数与求导目标',
    prefix: "f'(x) =",
    ast: cloneAst(cur),
    text: astToText(cur, notation),
    rules: [],
    details: [],
  });

  // Expand differentiation waves until no d/dx[...] remains (max 10 waves safety cap)
  let wave = 0;
  while (hasDiffNode(cur) && wave < 10) {
    wave++;
    const usedRules = new Set();
    const details = [];
    const expanded = expandOneWave(cur, wave === 1, usedRules, details, notation);
    cur = lightCleanup(expanded);

    const ruleObjs = Array.from(usedRules).map((id) => RULE_CATALOG[id]).filter(Boolean);
    usedRules.forEach((id) => allRulesUsed.add(id));

    steps.push({
      index: steps.length,
      kind: 'diff',
      labelEn: `Step ${steps.length}`,
      labelBi: `第 ${steps.length} 步`,
      prefix: '=',
      ast: cloneAst(cur),
      text: astToText(cur, notation),
      rules: ruleObjs,
      details,
    });
  }

  // Algebraic Simplification Step (only if visibly cleaner)
  const algSimplified = simplifyAlgebraic(cur);
  const prevText = astToText(cur, notation);
  const algText = astToText(algSimplified, notation);
  if (algText !== prevText) {
    allRulesUsed.add('simplify_alg');
    steps.push({
      index: steps.length,
      kind: 'simplify',
      labelEn: `Step ${steps.length}`,
      labelBi: `第 ${steps.length} 步 · 代数化简`,
      prefix: '=',
      ast: cloneAst(algSimplified),
      text: algText,
      rules: [RULE_CATALOG.simplify_alg],
      details: [],
    });
    cur = algSimplified;
  }

  // Trig / Inverse-Trig Identity Simplification Step (only if an identity fired)
  const trigRes = simplifyTrigIdentities(cur);
  const trigText = astToText(trigRes.ast, notation);
  if (trigRes.notes.length > 0 && trigText !== astToText(cur, notation)) {
    allRulesUsed.add('simplify_trig');
    steps.push({
      index: steps.length,
      kind: 'trig-simplify',
      labelEn: `Step ${steps.length}`,
      labelBi: `第 ${steps.length} 步 · 三角恒等化简`,
      prefix: '=',
      ast: cloneAst(trigRes.ast),
      text: trigText,
      rules: [RULE_CATALOG.simplify_trig],
      details: trigRes.notes,
    });
    cur = trigRes.ast;
  }

  // Mark last step as final answer
  if (steps.length > 1) {
    steps[steps.length - 1].isFinal = true;
  }

  const verification = verifyDerivativeNumerically(origAst, cur);

  return {
    error: null,
    origAst,
    origText: astToText(origAst, notation),
    finalAst: cur,
    finalText: astToText(cur, notation),
    steps,
    rulesSummary: Array.from(allRulesUsed),
    verification,
  };
}
