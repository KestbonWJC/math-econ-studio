// core/math-parser.js — Safe zero-dependency math expression parser for f(x)
// Supports +, -, *, /, ^, (), implicit multiplication (2x, 3(x-1), 2sin(x)), constants pi/e, and standard functions.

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
  pi: Math.PI,
  e: Math.E,
};

function tokenize(input) {
  const tokens = [];
  const s = input.replace(/\s+/g, '').replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/²/g, '^2').replace(/³/g, '^3');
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
      } else if (CONSTS[lower] !== undefined) {
        tokens.push({ type: 'num', value: CONSTS[lower] });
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

    if (ch === '|') {
      // Support |...| as abs(...) when paired cleanly — simple heuristic
      throw new Error('Use abs(...) instead of |...|');
    }

    throw new Error(`Unexpected character: "${ch}"`);
  }

  // Insert implicit multiplication tokens: 2x, 2(x+1), x(x-4), (x-1)(x+2), 2sin(x), xsin(x)
  const out = [];
  for (let k = 0; k < tokens.length; k++) {
    const cur = tokens[k];
    const prev = out[out.length - 1];
    if (prev) {
      const prevIsVal = prev.type === 'num' || prev.type === 'var' || prev.type === 'rparen';
      const curStartsVal = cur.type === 'var' || cur.type === 'fn' || cur.type === 'lparen' || cur.type === 'num';
      if (prevIsVal && curStartsVal) {
        out.push({ type: 'op', value: '*' });
      }
    }
    out.push(cur);
  }

  return out;
}

export function compileMathExpr(rawExpr) {
  const trimmed = String(rawExpr || '').trim();
  if (!trimmed) {
    return { fn: null, error: 'Expression is empty' };
  }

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
        // Right-associative; unary allowed in exponent like x^-2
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
      if (tok.type === 'var') {
        consume();
        return { kind: 'var' };
      }
      if (tok.type === 'fn') {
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

    function evalAst(node, x) {
      switch (node.kind) {
        case 'num': return node.value;
        case 'var': return x;
        case 'neg': return -evalAst(node.arg, x);
        case 'call': return FUNCS[node.name](evalAst(node.arg, x));
        case 'bin': {
          const l = evalAst(node.left, x);
          const r = evalAst(node.right, x);
          if (node.op === '+') return l + r;
          if (node.op === '-') return l - r;
          if (node.op === '*') return l * r;
          if (node.op === '/') return r === 0 ? NaN : l / r;
          if (node.op === '^') return Math.pow(l, r);
        }
      }
      return NaN;
    }

    return {
      fn: (x) => evalAst(ast, x),
      error: null,
    };
  } catch (err) {
    return { fn: null, error: err.message || 'Invalid expression' };
  }
}
