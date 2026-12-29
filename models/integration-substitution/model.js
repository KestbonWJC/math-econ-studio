// models/integration-substitution/model.js
// Unit 12.2: Integration by Substitution Interactive Teaching Studio
// - Zero-spoiler progressive step-by-step algebra reveal (always starts at Step 0 on load/switch!)
// - Live color-coded f(g(x)) · g'(x) Structural X-Ray (hotkey H or on-canvas pill)
// - Two structural modes requested for teaching:
//   (a) Template Builder: compose f(u), g(x), constant k -> live g'(x) & toggleable "Drop g'(x)" trap demo
//   (b) Auto-Decompose & Feasibility Verifier: enter ANY integrand (+ optional manual trial u = g(x) & definite limits)
//       to automatically extract f(g(x)) & g'(x) OR prove why x fails to cancel!
// - Full Unit 12.2 curriculum thread: trig & log substitution examples (Act 12.9–12.15, Exer 12.4–12.5 + traps)
// - Full-bleed Retina vector reflow zoom (two-finger pinch & Cmd +/-/0) + optional Area/Antiderivative split graph

import { getPalette, getLang } from '../../core/theme-i18n.js';
import {
  UNIT12_SUB_LIBRARY,
  getUnit12SubLessonById,
  analyzeSubstitution,
  buildFromTemplate,
  parseExpr,
  evalAst,
  astToString,
  fmtNum,
} from '../../core/symbolic-substitution.js';

const CUSTOM_INTS_KEY = 'mathecon_int_sub_custom_v1';

const TAB_DEFS = [
  { id: 'trig', en: '12.2 Trig', bi: '12.2 三角换元' },
  { id: 'log', en: '12.2 Log', bi: '12.2 对数换元' },
  { id: 'compare', en: 'Contrast', bi: '对比与反例' },
  { id: 'builder', en: 'f(g)·g′ Lab', bi: '结构构造' },
  { id: 'custom', en: 'Any ∫ f(x)', bi: '任意检验求解' },
];

const OUTER_CHIPS = [
  { label: 'sin(u)', val: 'sin(u)' },
  { label: 'cos(u)', val: 'cos(u)' },
  { label: '1/u', val: '1/u' },
  { label: 'u²', val: 'u^2' },
  { label: 'u³', val: 'u^3' },
  { label: 'e^u', val: 'e^u' },
  { label: 'sec²(u)', val: 'sec^2(u)' },
  { label: '√u', val: 'sqrt(u)' },
  { label: '1/√u', val: '1/sqrt(u)' },
];

const INNER_CHIPS = [
  { label: 'x²', val: 'x^2' },
  { label: '2x + 3', val: '2*x + 3' },
  { label: '1 + x³', val: '1 + x^3' },
  { label: 'sin(x)', val: 'sin(x)' },
  { label: 'cos(x)', val: 'cos(x)' },
  { label: 'ln(x)', val: 'ln(x)' },
  { label: '1 + e^x', val: '1 + e^x' },
  { label: 'x² + x + 3', val: 'x^2 + x + 3' },
];

const CUSTOM_SAMPLES = [
  { label: 'x·e^(x²)', expr: 'x*e^(x^2)', ok: true },
  { label: 'tan(x)·sec²(x)', expr: 'tan(x)*sec^2(x)', ok: true },
  { label: 'sin(ln x)/x', expr: 'sin(ln(x))/x', ok: true },
  { label: 'x·√(x+1)', expr: 'x*sqrt(x+1)', ok: true },
  { label: '2x/√(1−x⁴)', expr: '2*x/sqrt(1-x^4)', ok: true },
  { label: '1/(1+4x²)', expr: '1/(1+4*x^2)', ok: true },
  { label: 'e^(x²) ❌', expr: 'e^(x^2)', ok: false },
  { label: 'x·sin(x) ❌', expr: 'x*sin(x)', ok: false },
];

const KEYPAD_KEYS = [
  { label: 'x²', insert: 'x^2', back: 0 },
  { label: 'x³', insert: 'x^3', back: 0 },
  { label: 'sin()', insert: 'sin()', back: 1 },
  { label: 'cos()', insert: 'cos()', back: 1 },
  { label: 'tan()', insert: 'tan()', back: 1 },
  { label: 'sec²()', insert: 'sec^2()', back: 1 },
  { label: 'e^()', insert: 'e^()', back: 1 },
  { label: 'ln()', insert: 'ln()', back: 1 },
  { label: '√()', insert: 'sqrt()', back: 1 },
  { label: ' / ', insert: '/', back: 0 },
  { label: ' · ', insert: '*', back: 0 },
  { label: '( )', insert: '()', back: 1 },
];

const TRIG_FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'cosec']);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadCustomInts() {
  try {
    const raw = localStorage.getItem(CUSTOM_INTS_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomInts(list) {
  try {
    localStorage.setItem(CUSTOM_INTS_KEY, JSON.stringify(list));
  } catch { /* ignore */ }
}

function colorFromKey(colorKey, pal) {
  switch (colorKey) {
    case 'aigc': return pal.aigc;
    case 'warning': return pal.warning;
    case 'danger': return pal.danger;
    case 'success': return pal.success;
    case 'primary': return pal.primary;
    default: return pal.muted;
  }
}

function roleColor(role, pal) {
  switch (role) {
    case 'outer': return pal.primary;
    case 'inner': return pal.aigc;
    case 'deriv': return pal.success;
    case 'const': return pal.warning;
    case 'warn': return pal.danger;
    default: return pal.text;
  }
}

function hexToRgba(color, alpha) {
  if (!color || !color.startsWith('#')) return color;
  const h = color.slice(1);
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ============================================================
// High-DPI Canvas Mathematical Typesetting Engine (Integrals, Limits, Highlights, Fractions, Radicals)
// ============================================================

function mathFont(size, italic = false, bold = false) {
  return `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${size.toFixed(1)}px "Times New Roman", Georgia, serif`;
}

function isTrigPowerNode(node) {
  return (
    node &&
    node.kind === 'bin' &&
    node.op === '^' &&
    node.left.kind === 'call' &&
    TRIG_FUNCS.has(node.left.name) &&
    node.right.kind === 'num' &&
    Number.isInteger(node.right.value) &&
    node.right.value >= 2 &&
    node.right.value <= 9
  );
}

function unwrapHighlight(node) {
  let cur = node;
  while (cur && (cur.kind === 'highlight' || cur.kind === 'cancel')) cur = cur.node;
  return cur;
}

function needsParensRender(child, parentOp, isRight = false) {
  const raw = unwrapHighlight(child);
  if (!raw) return false;
  if (parentOp === '^') {
    if (isRight) return false;
    return raw.kind === 'bin' || raw.kind === 'neg';
  }
  if (parentOp === '*') {
    if (raw.kind === 'bin' && (raw.op === '+' || raw.op === '-')) return true;
    if (isRight && raw.kind === 'neg') return true;
    return false;
  }
  if (parentOp === '-' && isRight) {
    return raw.kind === 'bin' && (raw.op === '+' || raw.op === '-');
  }
  if (parentOp === 'neg') {
    return raw.kind === 'bin' && (raw.op === '+' || raw.op === '-');
  }
  return false;
}

function canOmitMulDot(left, right) {
  const L = unwrapHighlight(left);
  const R = unwrapHighlight(right);
  if (!L || !R) return false;
  if (R.kind === 'neg' || R.kind === 'integral' || L.kind === 'integral') return false;
  if (R.kind === 'diffSym') return false;
  if (L.kind === 'num') {
    if (R.kind === 'num') return false;
    if (R.kind === 'bin' && R.op === '/') return false;
    return (
      R.kind === 'var' ||
      R.kind === 'const' ||
      R.kind === 'call' ||
      (R.kind === 'bin' && (R.op === '^' || R.op === '*'))
    );
  }
  if (L.kind === 'var' && R.kind === 'call') return true;
  return false;
}

function measureMath(ctx, node, size, opts = {}) {
  const { colorXray = true } = opts;
  if (!node) return { w: 0, ascent: size * 0.72, descent: size * 0.24 };

  const mTxt = (txt, sz = size, italic = false, bold = false) => {
    ctx.font = mathFont(sz, italic, bold);
    return { w: ctx.measureText(txt).width, ascent: sz * 0.72, descent: sz * 0.24 };
  };

  if (node.kind === 'highlight') {
    const inner = measureMath(ctx, node.node, size, opts);
    if (!colorXray) return inner;
    const padX = Math.max(3, size * 0.14);
    return {
      w: inner.w + padX * 2,
      ascent: inner.ascent + 2.5,
      descent: inner.descent + 3,
    };
  }

  if (node.kind === 'cancel') {
    return measureMath(ctx, node.node, size, opts);
  }

  if (node.kind === 'num') return mTxt(fmtNum(node.value));
  if (node.kind === 'const') return mTxt(node.symbol, size, node.symbol === 'e');
  if (node.kind === 'var') return mTxt(node.name, size, true);
  if (node.kind === 'diffSym') {
    const dM = mTxt('d', size, false);
    const vM = mTxt(node.variable, size, true);
    return { w: dM.w + vM.w + 1, ascent: size * 0.72, descent: size * 0.24 };
  }

  if (node.kind === 'text') {
    ctx.font = `600 ${(size * 0.78).toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
    return { w: ctx.measureText(node.text).width, ascent: size * 0.72, descent: size * 0.26 };
  }

  if (node.kind === 'diffFrac') {
    const fsz = size * 0.82;
    const mTop = mTxt(node.top, fsz, false);
    const mBot = mTxt(node.bottom, fsz, false);
    const w = Math.max(mTop.w, mBot.w) + 8;
    const barOff = size * 0.28;
    return {
      w,
      ascent: barOff + 3 + mTop.ascent + mTop.descent,
      descent: Math.max(size * 0.26, mBot.ascent + mBot.descent + 3 - barOff),
    };
  }

  if (node.kind === 'diffOp') {
    const dFrac = measureMath(ctx, { kind: 'diffFrac', top: 'd', bottom: `d${node.variable || 'x'}` }, size, opts);
    const inner = measureMath(ctx, node.arg, size, opts);
    const brW = Math.max(6, size * 0.32);
    return {
      w: dFrac.w + size * 0.22 + brW * 2 + inner.w + 4,
      ascent: Math.max(dFrac.ascent, inner.ascent + 3),
      descent: Math.max(dFrac.descent, inner.descent + 3),
    };
  }

  if (node.kind === 'integral') {
    const intSymW = size * 0.62;
    const intAsc = size * 1.18;
    const intDesc = size * 0.72;
    let limW = 0;
    let limAsc = intAsc;
    let limDesc = intDesc;
    if (node.lower || node.upper) {
      const lsz = size * 0.58;
      const loM = node.lower ? measureMath(ctx, node.lower, lsz, opts) : { w: 0, ascent: 0, descent: 0 };
      const hiM = node.upper ? measureMath(ctx, node.upper, lsz, opts) : { w: 0, ascent: 0, descent: 0 };
      limW = Math.max(loM.w, hiM.w) + 4;
      limAsc = Math.max(intAsc, size * 0.88 + hiM.ascent);
      limDesc = Math.max(intDesc, size * 0.54 + loM.descent);
    }
    const rawInt = unwrapHighlight(node.integrand);
    const needPar = rawInt && rawInt.kind === 'bin' && (rawInt.op === '+' || rawInt.op === '-');
    const bodyM = measureMath(ctx, node.integrand, size, opts);
    const parW = needPar ? mTxt('(', size).w * 2 : 0;
    const dM = measureMath(ctx, { kind: 'diffSym', variable: node.variable || 'x' }, size, opts);
    return {
      w: intSymW + limW + size * 0.22 + parW + bodyM.w + size * 0.34 + dM.w,
      ascent: Math.max(limAsc, bodyM.ascent + 2),
      descent: Math.max(limDesc, bodyM.descent + 2),
    };
  }

  if (node.kind === 'evalBar') {
    const inner = measureMath(ctx, node.expr, size, opts);
    const lsz = size * 0.60;
    const loM = measureMath(ctx, node.lower, lsz, opts);
    const hiM = measureMath(ctx, node.upper, lsz, opts);
    const brW = Math.max(7, size * 0.34);
    return {
      w: brW * 2 + inner.w + 8 + Math.max(loM.w, hiM.w) + 4,
      ascent: Math.max(inner.ascent + 5, size * 0.85 + hiM.ascent),
      descent: Math.max(inner.descent + 5, size * 0.55 + loM.descent),
    };
  }

  if (node.kind === 'eq') {
    const L = measureMath(ctx, node.left, size, opts);
    const R = measureMath(ctx, node.right, size, opts);
    const op = mTxt(' = ');
    return {
      w: L.w + op.w + R.w,
      ascent: Math.max(L.ascent, R.ascent),
      descent: Math.max(L.descent, R.descent),
    };
  }

  if (node.kind === 'arrow') {
    const L = measureMath(ctx, node.left, size, opts);
    const R = measureMath(ctx, node.right, size, opts);
    const op = mTxt('  ⇒  ');
    return {
      w: L.w + op.w + R.w,
      ascent: Math.max(L.ascent, R.ascent),
      descent: Math.max(L.descent, R.descent),
    };
  }

  if (node.kind === 'multiline') {
    let maxW = 0;
    let totalH = 0;
    const gap = Math.max(7, size * 0.34);
    for (let i = 0; i < node.lines.length; i++) {
      const lm = measureMath(ctx, node.lines[i], size, opts);
      maxW = Math.max(maxW, lm.w);
      totalH += lm.ascent + lm.descent + (i > 0 ? gap : 0);
    }
    return { w: maxW, ascent: totalH * 0.52, descent: totalH * 0.48 };
  }

  if (node.kind === 'neg') {
    const minus = mTxt('−');
    const a = measureMath(ctx, node.arg, size, opts);
    const par = needsParensRender(node.arg, 'neg') ? mTxt('(').w * 2 : 0;
    return { w: minus.w + a.w + par, ascent: a.ascent, descent: a.descent };
  }

  if (node.kind === 'call') {
    if (node.name === 'sqrt') {
      const a = measureMath(ctx, node.arg, size, opts);
      const hookW = size * 0.58;
      return { w: hookW + a.w + 6, ascent: a.ascent + size * 0.24, descent: a.descent };
    }
    if (node.name === 'abs') {
      const a = measureMath(ctx, node.arg, size, opts);
      return { w: a.w + 12, ascent: a.ascent + 2, descent: a.descent + 2 };
    }
    if (node.name === 'asin' || node.name === 'acos' || node.name === 'atan') {
      const baseName = node.name.slice(1);
      const fnM = mTxt(baseName);
      const expM = mTxt('−1', size * 0.62);
      const pL = mTxt('(');
      const a = measureMath(ctx, node.arg, size, opts);
      const pR = mTxt(')');
      return {
        w: fnM.w + expM.w + 2 + pL.w + a.w + pR.w,
        ascent: Math.max(a.ascent, size * 0.48 + expM.ascent),
        descent: Math.max(a.descent, fnM.descent),
      };
    }
    const fnM = mTxt(node.name);
    const pL = mTxt('(');
    const a = measureMath(ctx, node.arg, size, opts);
    const pR = mTxt(')');
    return {
      w: fnM.w + pL.w + a.w + pR.w + 1,
      ascent: Math.max(fnM.ascent, a.ascent),
      descent: Math.max(fnM.descent, a.descent),
    };
  }

  if (node.kind === 'bin') {
    if (node.op === '/') {
      const fsz = size * 0.88;
      const numM = measureMath(ctx, node.left, fsz, opts);
      const denM = measureMath(ctx, node.right, fsz, opts);
      const pad = 10;
      const barOff = size * 0.28;
      return {
        w: Math.max(numM.w, denM.w) + pad,
        ascent: barOff + 4 + numM.ascent + numM.descent,
        descent: Math.max(size * 0.26, denM.ascent + denM.descent + 4 - barOff),
      };
    }

    if (isTrigPowerNode(node)) {
      const fnM = mTxt(node.left.name);
      const expM = measureMath(ctx, node.right, size * 0.64, opts);
      const pL = mTxt('(');
      const a = measureMath(ctx, node.left.arg, size, opts);
      const pR = mTxt(')');
      return {
        w: fnM.w + expM.w + 2 + pL.w + a.w + pR.w,
        ascent: Math.max(a.ascent, size * 0.46 + expM.ascent),
        descent: Math.max(a.descent, fnM.descent),
      };
    }

    if (node.op === '^') {
      const baseP = needsParensRender(node.left, '^', false);
      const baseM = measureMath(ctx, node.left, size, opts);
      const expM = measureMath(ctx, node.right, size * 0.66, opts);
      const parW = baseP ? mTxt('(').w * 2 : 0;
      const lift = Math.max(size * 0.44, baseM.ascent * 0.56);
      return {
        w: baseM.w + parW + expM.w + 2,
        ascent: Math.max(baseM.ascent, lift + expM.ascent),
        descent: baseM.descent,
      };
    }

    const pL = needsParensRender(node.left, node.op, false);
    const pR = needsParensRender(node.right, node.op, true);
    const L = measureMath(ctx, node.left, size, opts);
    const R = measureMath(ctx, node.right, size, opts);
    const parW = mTxt('(').w;
    let opW = 0;
    if (node.op === '+') opW = mTxt(' + ').w;
    else if (node.op === '-') opW = mTxt(' − ').w;
    else if (node.op === '*') {
      opW = canOmitMulDot(node.left, node.right) ? size * 0.08 : mTxt(' · ').w;
    }
    return {
      w: L.w + R.w + (pL ? parW * 2 : 0) + (pR ? parW * 2 : 0) + opW,
      ascent: Math.max(L.ascent, R.ascent),
      descent: Math.max(L.descent, R.descent),
    };
  }
  return mTxt('?');
}

function drawTallBracket(ctx, x, topY, botY, isLeft, color, lw = 1.6) {
  const hook = Math.min(7, (botY - topY) * 0.16);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isLeft) {
    ctx.moveTo(x + hook, topY);
    ctx.lineTo(x, topY);
    ctx.lineTo(x, botY);
    ctx.lineTo(x + hook, botY);
  } else {
    ctx.moveTo(x - hook, topY);
    ctx.lineTo(x, topY);
    ctx.lineTo(x, botY);
    ctx.lineTo(x - hook, botY);
  }
  ctx.stroke();
  ctx.restore();
}

function drawIntegralSign(ctx, x, baselineY, size, color) {
  const h = size * 1.92;
  const topY = baselineY - size * 1.15;
  const botY = topY + h;
  const cx = x + size * 0.30;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.8, size * 0.095);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + size * 0.24, topY + size * 0.08);
  ctx.bezierCurveTo(
    cx + size * 0.04, topY - size * 0.06,
    cx + size * 0.01, topY + h * 0.16,
    cx, topY + h * 0.50
  );
  ctx.bezierCurveTo(
    cx - size * 0.01, topY + h * 0.84,
    cx - size * 0.04, botY + size * 0.06,
    cx - size * 0.24, botY - size * 0.08
  );
  ctx.stroke();
  // Subtle serif terminal dots
  const dotR = Math.max(1.4, size * 0.07);
  ctx.beginPath();
  ctx.arc(cx + size * 0.24, topY + size * 0.09, dotR, 0, Math.PI * 2);
  ctx.arc(cx - size * 0.24, botY - size * 0.09, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawMath(ctx, node, x, baselineY, size, color, pal, opts = {}) {
  const { colorXray = true } = opts;
  if (!node) return 0;

  const dTxt = (txt, dx, dy, sz = size, italic = false, bold = false, col = color) => {
    ctx.font = mathFont(sz, italic, bold);
    ctx.fillStyle = col;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(txt, dx, dy);
    return ctx.measureText(txt).width;
  };

  if (node.kind === 'highlight') {
    if (!colorXray) {
      return drawMath(ctx, node.node, x, baselineY, size, color, pal, opts);
    }
    const accent = roleColor(node.role, pal);
    const innerM = measureMath(ctx, node.node, size, opts);
    const padX = Math.max(3, size * 0.14);
    const boxW = innerM.w + padX * 2;
    const boxY = baselineY - innerM.ascent - 2.5;
    const boxH = innerM.ascent + innerM.descent + 5;

    ctx.save();
    ctx.fillStyle = hexToRgba(accent, node.role === 'outer' ? 0.09 : 0.15);
    ctx.strokeStyle = hexToRgba(accent, node.role === 'outer' ? 0.42 : 0.62);
    ctx.lineWidth = node.role === 'outer' ? 1.15 : 1.35;
    roundRect(ctx, x, boxY, boxW, boxH, Math.min(7, size * 0.3));
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    drawMath(ctx, node.node, x + padX, baselineY, size, node.role === 'outer' ? color : accent, pal, opts);
    return boxW;
  }

  if (node.kind === 'cancel') {
    const m = measureMath(ctx, node.node, size, opts);
    drawMath(ctx, node.node, x, baselineY, size, pal.muted, pal, opts);
    ctx.save();
    ctx.strokeStyle = pal.danger;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 1, baselineY + m.descent * 0.4);
    ctx.lineTo(x + m.w + 1, baselineY - m.ascent * 0.85);
    ctx.stroke();
    ctx.restore();
    return m.w;
  }

  if (node.kind === 'num') return dTxt(fmtNum(node.value), x, baselineY);
  if (node.kind === 'const') return dTxt(node.symbol, x, baselineY, size, node.symbol === 'e');
  if (node.kind === 'var') return dTxt(node.name, x, baselineY, size, true);
  if (node.kind === 'diffSym') {
    let cx = x;
    cx += dTxt('d', cx, baselineY, size, false);
    cx += 1;
    cx += dTxt(node.variable, cx, baselineY, size, true);
    return cx - x;
  }

  if (node.kind === 'text') {
    ctx.save();
    ctx.font = `600 ${(size * 0.78).toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
    ctx.fillStyle = node.accent ? colorFromKey(node.accent, pal) : color;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(node.text, x, baselineY);
    const w = ctx.measureText(node.text).width;
    ctx.restore();
    return w;
  }

  if (node.kind === 'diffFrac') {
    const fsz = size * 0.82;
    ctx.font = mathFont(fsz, false);
    const topW = ctx.measureText(node.top).width;
    const botW = ctx.measureText(node.bottom).width;
    const w = Math.max(topW, botW) + 8;
    const barY = baselineY - size * 0.28;
    dTxt(node.top, x + (w - topW) / 2, barY - 3 - fsz * 0.16, fsz, false);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, size * 0.065);
    ctx.beginPath();
    ctx.moveTo(x + 2, barY);
    ctx.lineTo(x + w - 2, barY);
    ctx.stroke();
    ctx.restore();
    dTxt(node.bottom, x + (w - botW) / 2, barY + 3 + fsz * 0.74, fsz, false);
    return w;
  }

  if (node.kind === 'diffOp') {
    const opCol = pal.primary;
    let cx = x;
    cx += drawMath(ctx, { kind: 'diffFrac', top: 'd', bottom: `d${node.variable || 'x'}` }, cx, baselineY, size, opCol, pal, opts);
    cx += size * 0.22;
    const innerM = measureMath(ctx, node.arg, size, opts);
    const topY = baselineY - innerM.ascent - 3;
    const botY = baselineY + innerM.descent + 3;
    const brW = Math.max(6, size * 0.32);
    drawTallBracket(ctx, cx + 1, topY, botY, true, opCol, 1.5);
    cx += brW + 2;
    cx += drawMath(ctx, node.arg, cx, baselineY, size, color, pal, opts);
    cx += 2;
    drawTallBracket(ctx, cx + brW - 1, topY, botY, false, opCol, 1.5);
    cx += brW;
    return cx - x;
  }

  if (node.kind === 'integral') {
    let cx = x;
    const intSymW = size * 0.62;
    drawIntegralSign(ctx, cx, baselineY, size, color);
    cx += intSymW;

    if (node.lower || node.upper) {
      const lsz = size * 0.58;
      const loM = node.lower ? measureMath(ctx, node.lower, lsz, opts) : { w: 0 };
      const hiM = node.upper ? measureMath(ctx, node.upper, lsz, opts) : { w: 0 };
      const limW = Math.max(loM.w, hiM.w);
      if (node.upper) {
        drawMath(ctx, node.upper, cx + 2, baselineY - size * 0.88, lsz, pal.warning, pal, opts);
      }
      if (node.lower) {
        drawMath(ctx, node.lower, cx - size * 0.08, baselineY + size * 0.66, lsz, pal.warning, pal, opts);
      }
      cx += limW + 4;
    }

    cx += size * 0.22;
    const rawInt = unwrapHighlight(node.integrand);
    const needPar = rawInt && rawInt.kind === 'bin' && (rawInt.op === '+' || rawInt.op === '-');
    if (needPar) cx += dTxt('(', cx, baselineY);
    cx += drawMath(ctx, node.integrand, cx, baselineY, size, color, pal, opts);
    if (needPar) cx += dTxt(')', cx, baselineY);
    cx += size * 0.34;
    cx += drawMath(ctx, { kind: 'diffSym', variable: node.variable || 'x' }, cx, baselineY, size, color, pal, opts);
    return cx - x;
  }

  if (node.kind === 'evalBar') {
    const innerM = measureMath(ctx, node.expr, size, opts);
    const lsz = size * 0.60;
    const topY = baselineY - innerM.ascent - 5;
    const botY = baselineY + innerM.descent + 5;
    const brW = Math.max(7, size * 0.34);
    let cx = x;
    drawTallBracket(ctx, cx + 1, topY, botY, true, color, 1.6);
    cx += brW + 3;
    cx += drawMath(ctx, node.expr, cx, baselineY, size, color, pal, opts);
    cx += 3;
    drawTallBracket(ctx, cx + brW - 1, topY, botY, false, color, 1.6);
    cx += brW + 4;
    const loM = measureMath(ctx, node.lower, lsz, opts);
    const hiM = measureMath(ctx, node.upper, lsz, opts);
    drawMath(ctx, node.upper, cx, topY + hiM.ascent * 0.7, lsz, pal.warning, pal, opts);
    drawMath(ctx, node.lower, cx, botY + loM.descent * 0.5, lsz, pal.warning, pal, opts);
    cx += Math.max(loM.w, hiM.w) + 2;
    return cx - x;
  }

  if (node.kind === 'eq') {
    let cx = x;
    cx += drawMath(ctx, node.left, cx, baselineY, size, color, pal, opts);
    cx += dTxt(' = ', cx, baselineY);
    cx += drawMath(ctx, node.right, cx, baselineY, size, color, pal, opts);
    return cx - x;
  }

  if (node.kind === 'arrow') {
    let cx = x;
    cx += drawMath(ctx, node.left, cx, baselineY, size, color, pal, opts);
    cx += dTxt('  ⇒  ', cx, baselineY, size, false, false, pal.muted);
    cx += drawMath(ctx, node.right, cx, baselineY, size, color, pal, opts);
    return cx - x;
  }

  if (node.kind === 'multiline') {
    const totalM = measureMath(ctx, node, size, opts);
    const gap = Math.max(7, size * 0.34);
    let curTop = baselineY - totalM.ascent;
    let maxW = 0;
    for (let i = 0; i < node.lines.length; i++) {
      const lm = measureMath(ctx, node.lines[i], size, opts);
      const lineBase = curTop + lm.ascent;
      drawMath(ctx, node.lines[i], x, lineBase, size, color, pal, opts);
      maxW = Math.max(maxW, lm.w);
      curTop += lm.ascent + lm.descent + gap;
    }
    return maxW;
  }

  if (node.kind === 'neg') {
    let cx = x;
    cx += dTxt('−', cx, baselineY);
    const par = needsParensRender(node.arg, 'neg');
    if (par) cx += dTxt('(', cx, baselineY);
    cx += drawMath(ctx, node.arg, cx, baselineY, size, color, pal, opts);
    if (par) cx += dTxt(')', cx, baselineY);
    return cx - x;
  }

  if (node.kind === 'call') {
    if (node.name === 'sqrt') {
      const a = measureMath(ctx, node.arg, size, opts);
      const hookW = size * 0.58;
      const topY = baselineY - a.ascent - size * 0.16;
      const botY = baselineY + a.descent * 0.4;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.3, size * 0.065);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 1, baselineY - size * 0.22);
      ctx.lineTo(x + hookW * 0.34, baselineY - size * 0.28);
      ctx.lineTo(x + hookW * 0.62, botY);
      ctx.lineTo(x + hookW, topY);
      ctx.lineTo(x + hookW + a.w + 5, topY);
      ctx.stroke();
      ctx.restore();
      drawMath(ctx, node.arg, x + hookW + 2, baselineY, size, color, pal, opts);
      return hookW + a.w + 6;
    }
    if (node.name === 'abs') {
      const a = measureMath(ctx, node.arg, size, opts);
      const topY = baselineY - a.ascent - 1;
      const botY = baselineY + a.descent + 1;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.3, size * 0.065);
      ctx.beginPath();
      ctx.moveTo(x + 3, topY);
      ctx.lineTo(x + 3, botY);
      ctx.moveTo(x + a.w + 9, topY);
      ctx.lineTo(x + a.w + 9, botY);
      ctx.stroke();
      ctx.restore();
      drawMath(ctx, node.arg, x + 6, baselineY, size, color, pal, opts);
      return a.w + 12;
    }
    if (node.name === 'asin' || node.name === 'acos' || node.name === 'atan') {
      const baseName = node.name.slice(1);
      let cx = x;
      cx += dTxt(baseName, cx, baselineY);
      cx += dTxt('−1', cx + 1, baselineY - size * 0.44, size * 0.62);
      cx += 2;
      cx += dTxt('(', cx, baselineY);
      cx += drawMath(ctx, node.arg, cx, baselineY, size, color, pal, opts);
      cx += dTxt(')', cx, baselineY);
      return cx - x;
    }
    let cx = x;
    cx += dTxt(node.name, cx, baselineY);
    cx += dTxt('(', cx + 1, baselineY);
    cx += drawMath(ctx, node.arg, cx, baselineY, size, color, pal, opts);
    cx += dTxt(')', cx, baselineY);
    return cx - x;
  }

  if (node.kind === 'bin') {
    if (node.op === '/') {
      const fsz = size * 0.88;
      const numM = measureMath(ctx, node.left, fsz, opts);
      const denM = measureMath(ctx, node.right, fsz, opts);
      const w = Math.max(numM.w, denM.w) + 10;
      const barY = baselineY - size * 0.28;
      drawMath(ctx, node.left, x + (w - numM.w) / 2, barY - 4 - numM.descent, fsz, color, pal, opts);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.25, size * 0.065);
      ctx.beginPath();
      ctx.moveTo(x + 2, barY);
      ctx.lineTo(x + w - 2, barY);
      ctx.stroke();
      ctx.restore();
      drawMath(ctx, node.right, x + (w - denM.w) / 2, barY + 4 + denM.ascent, fsz, color, pal, opts);
      return w;
    }

    if (isTrigPowerNode(node)) {
      let cx = x;
      cx += dTxt(node.left.name, cx, baselineY);
      cx += drawMath(ctx, node.right, cx + 1, baselineY - size * 0.44, size * 0.64, color, pal, opts);
      cx += 2;
      cx += dTxt('(', cx, baselineY);
      cx += drawMath(ctx, node.left.arg, cx, baselineY, size, color, pal, opts);
      cx += dTxt(')', cx, baselineY);
      return cx - x;
    }

    if (node.op === '^') {
      const baseP = needsParensRender(node.left, '^', false);
      const baseM = measureMath(ctx, node.left, size, opts);
      const lift = Math.max(size * 0.44, baseM.ascent * 0.56);
      let cx = x;
      if (baseP) cx += dTxt('(', cx, baselineY);
      cx += drawMath(ctx, node.left, cx, baselineY, size, color, pal, opts);
      if (baseP) cx += dTxt(')', cx, baselineY);
      cx += drawMath(ctx, node.right, cx + 1.5, baselineY - lift, size * 0.66, color, pal, opts);
      return cx - x;
    }

    const pL = needsParensRender(node.left, node.op, false);
    const pR = needsParensRender(node.right, node.op, true);
    let cx = x;
    if (pL) cx += dTxt('(', cx, baselineY);
    cx += drawMath(ctx, node.left, cx, baselineY, size, color, pal, opts);
    if (pL) cx += dTxt(')', cx, baselineY);

    if (node.op === '+') cx += dTxt(' + ', cx, baselineY);
    else if (node.op === '-') cx += dTxt(' − ', cx, baselineY);
    else if (node.op === '*') {
      if (canOmitMulDot(node.left, node.right)) cx += size * 0.08;
      else cx += dTxt(' · ', cx, baselineY);
    }

    if (pR) cx += dTxt('(', cx, baselineY);
    cx += drawMath(ctx, node.right, cx, baselineY, size, color, pal, opts);
    if (pR) cx += dTxt(')', cx, baselineY);
    return cx - x;
  }
  return 0;
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapTextLines(ctx, text, maxW, maxLines = 4) {
  const str = String(text || '');
  if (!str) return [];
  const lines = [];
  let current = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const test = current + ch;
    if (ctx.measureText(test).width > maxW && current.length > 0) {
      let breakAt = current.length;
      if (/[a-zA-Z0-9]/.test(ch)) {
        const lastSpace = current.lastIndexOf(' ');
        if (lastSpace > current.length * 0.45) breakAt = lastSpace;
      }
      lines.push(current.slice(0, breakAt).trimEnd());
      current = current.slice(breakAt).trimStart() + ch;
      if (lines.length >= maxLines - 1) {
        let rest = current + str.slice(i + 1);
        while (rest.length > 1 && ctx.measureText(`${rest}…`).width > maxW) {
          rest = rest.slice(0, -1);
        }
        lines.push(rest.length < (current + str.slice(i + 1)).length ? `${rest}…` : rest);
        return lines;
      }
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// ============================================================
// Main Model Export
// ============================================================

export function createModel({ stageEl, controlsEl, toast, onViewportChange, setZoomPillVisible }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage-canvas';
  stageEl.innerHTML = '';
  stageEl.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  let customInts = loadCustomInts();

  const state = {
    tab: 'trig',
    lessonId: 'act-12-9-i',
    visibleStep: 0, // ALWAYS start at Step 0 — never spoil the answer!
    solutionIndex: 0, // For multi-solution integrals like Act 12.11 (u=sin x vs u=cos x)
    colorCodeXray: true,
    unlockXrayEarly: false,

    // Template Builder (2a): f(g(x)) · g'(x)
    tplOuter: 'sin(u)',
    tplInner: 'x^2',
    tplConst: '1',
    tplCorruptEscort: false,

    // Custom Integrand & Verifier (1 & 2b)
    customExpr: 'x*e^(x^2)',
    customManualU: '',
    useDefinite: false,
    lowerStr: '0',
    upperStr: '1',

    // Display & Layout
    viewMode: 'board', // 'board' | 'split'
    showXrayCard: true,
    showHints: true,
    showAntiderivBeforeFinal: false,
    constC: 0,
    probeX: 1.0,
    fontScale: 1.0,
  };

  let width = 800;
  let height = 600;
  let scrollY = 0;
  let maxScrollY = 0;
  let autoPlayTimer = null;
  let isDraggingProbe = false;
  let graphRect = null;
  let graphBounds = { xMin: -3, xMax: 3, yMin: -3, yMax: 3 };

  // On-canvas clickable hitboxes
  let hitboxes = [];

  const ZOOM_MIN = 0.55;
  const ZOOM_MAX = 2.40;

  let cachedAnalysisKey = null;
  let cachedAnalysis = null;

  function computeActiveBundle() {
    if (state.tab === 'builder') {
      const key = `builder|${state.tplOuter}|${state.tplInner}|${state.tplConst}|${state.tplCorruptEscort}`;
      if (key !== cachedAnalysisKey) {
        cachedAnalysisKey = key;
        cachedAnalysis = buildFromTemplate({
          outerStr: state.tplOuter,
          innerStr: state.tplInner,
          constStr: state.tplConst,
          corruptEscort: state.tplCorruptEscort,
        });
      }
      const en = getLang() === 'en';
      return {
        code: state.tplCorruptEscort ? 'Builder ❌' : 'f(g)·g′ Lab',
        badge: state.tplCorruptEscort ? 'g′(x) Removed!' : 'Template Mode',
        title: {
          en: state.tplCorruptEscort
            ? 'Template Lab: Missing g′(x) Stress Test'
            : 'Template Lab: Construct f(g(x)) · g′(x)',
          bi: state.tplCorruptEscort
            ? '结构构造沙盒：故意去掉 g′(x) 对比实验'
            : '换元结构构造器：f(g(x)) · g′(x)',
        },
        xRange: [-3, 3],
        pedagogicalNote: {
          en: state.tplCorruptEscort
            ? 'You removed g′(x)! Notice how the structural check immediately fails because x can no longer cancel.'
            : 'Every valid substitution integral has this 3-part DNA: outer f(u), inner g(x), and derivative escort g′(x). Toggle "Drop g′(x)" to prove why g′(x) is essential!',
          bi: state.tplCorruptEscort
            ? '你刚才故意去掉了导数护航项 g′(x)！立刻观察结构检验如何变红报警，直观向学生证明为什么缺少 g′(x) 就不能换元。'
            : '任何可换元积分都自带这套三段 DNA：外层 f(u) + 内层 g(x) + 导数护航项 g′(x)。可点击「去掉 g′(x)」实时对比演示！',
        },
        analysis: cachedAnalysis,
        isBuilder: true,
        en,
      };
    }

    if (state.tab === 'custom') {
      const key = `custom|${state.customExpr}|${state.customManualU}|${state.useDefinite}|${state.lowerStr}|${state.upperStr}`;
      if (key !== cachedAnalysisKey) {
        cachedAnalysisKey = key;
        cachedAnalysis = analyzeSubstitution(state.customExpr, {
          manualUStr: state.customManualU,
          lowerStr: state.useDefinite ? state.lowerStr : '',
          upperStr: state.useDefinite ? state.upperStr : '',
        });
      }
      return {
        code: 'Auto Verifier',
        badge: state.customManualU.trim() ? `Trial u = ${state.customManualU.trim()}` : 'Auto-Detect u',
        title: {
          en: 'Universal Substitution Solver & Structural Verifier',
          bi: '任意函数换元求解与结构可行性检验',
        },
        xRange: state.useDefinite && cachedAnalysis?.limits
          ? [Math.min(cachedAnalysis.limits.loVal, cachedAnalysis.limits.hiVal) - 1, Math.max(cachedAnalysis.limits.loVal, cachedAnalysis.limits.hiVal) + 1]
          : [-3.2, 3.2],
        pedagogicalNote: {
          en: 'Enter any integrand to automatically decompose f(g(x)) and g′(x), or type a custom trial u = g(x) to test whether x cancels cleanly.',
          bi: '输入任意函数，系统会自动拆分出 f(g(x)) 与 g′(x) 并检验换元可行性；也可以在左侧手动填一个试探 u = g(x) 现场检验！',
        },
        analysis: cachedAnalysis,
      };
    }

    // Curated Unit 12.2 lesson
    const lesson = getUnit12SubLessonById(state.lessonId);
    const key = `lesson|${lesson.id}`;
    if (key !== cachedAnalysisKey) {
      cachedAnalysisKey = key;
      let rewriteAst = null;
      if (lesson.rewriteStr) {
        try { rewriteAst = parseExpr(lesson.rewriteStr); } catch { /* ignore */ }
      }
      cachedAnalysis = analyzeSubstitution(lesson.expr, {
        manualUStr: lesson.preferredU || '',
        lowerStr: lesson.lowerStr || '',
        upperStr: lesson.upperStr || '',
        rewriteAst,
        rewriteNote: lesson.rewriteNote || null,
        customNote: lesson.pedagogicalNote,
      });
    }
    return {
      ...lesson,
      analysis: cachedAnalysis,
    };
  }

  function getActiveSteps(bundle) {
    const a = bundle.analysis;
    if (!a || a.error) return [];
    if (a.solvable) {
      const idx = Math.max(0, Math.min(state.solutionIndex, a.solutions.length - 1));
      return a.solutions[idx].steps || [];
    }
    return a.steps || [];
  }

  function getActiveSolution(bundle) {
    const a = bundle.analysis;
    if (!a || a.error || !a.solvable) return null;
    const idx = Math.max(0, Math.min(state.solutionIndex, a.solutions.length - 1));
    return a.solutions[idx];
  }

  function stopAutoPlay() {
    if (autoPlayTimer) {
      clearInterval(autoPlayTimer);
      autoPlayTimer = null;
    }
  }

  function syncStepControlsOnly() {
    const bundle = computeActiveBundle();
    const steps = getActiveSteps(bundle);
    const maxIdx = Math.max(0, steps.length - 1);
    const badge = controlsEl.querySelector('#sub-step-badge');
    if (badge) badge.textContent = `${Math.min(state.visibleStep, maxIdx)} / ${maxIdx}`;
    controlsEl.querySelectorAll('[data-jump-step]').forEach((btn) => {
      const idx = parseInt(btn.dataset.jumpStep, 10);
      btn.classList.toggle('active', idx === state.visibleStep);
      btn.classList.toggle('done', idx < state.visibleStep);
    });
    const nextBtn = controlsEl.querySelector('#sub-step-next');
    if (nextBtn) nextBtn.disabled = state.visibleStep >= maxIdx;
    const prevBtn = controlsEl.querySelector('#sub-step-prev');
    if (prevBtn) prevBtn.disabled = state.visibleStep <= 0;
  }

  function syncZoomSliderOnly() {
    const slider = controlsEl.querySelector('#sub-font-scale');
    if (slider) slider.value = String(state.fontScale);
    const label = slider?.closest('.ctrl-row')?.querySelector('.ctrl-label-line span:last-child');
    if (label) label.textContent = `${Math.round(state.fontScale * 100)}%`;
    setZoomPillVisible?.(Math.abs(state.fontScale - 1.0) > 0.015, Math.round(state.fontScale * 100));
  }

  function setZoomScale(nextScale, anchorY = height * 0.5, extraDy = 0) {
    const prev = state.fontScale;
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextScale));
    const ratio = clamped / prev;
    state.fontScale = clamped;
    scrollY = Math.max(0, (scrollY + anchorY) * ratio - anchorY + extraDy);
    syncZoomSliderOnly();
    draw();
    onViewportChange?.();
  }

  function stepNext() {
    stopAutoPlay();
    const bundle = computeActiveBundle();
    const steps = getActiveSteps(bundle);
    if (state.visibleStep < steps.length - 1) {
      state.visibleStep++;
      syncStepControlsOnly();
      draw();
      // Gently auto-scroll to keep newly revealed step in view
      if (maxScrollY > 0 && state.visibleStep >= 2) {
        scrollY = Math.min(maxScrollY, scrollY + 115 * state.fontScale);
        draw();
      }
    }
  }

  function stepPrev() {
    stopAutoPlay();
    if (state.visibleStep > 0) {
      state.visibleStep--;
      syncStepControlsOnly();
      draw();
    }
  }

  function stepReset() {
    stopAutoPlay();
    state.visibleStep = 0;
    state.unlockXrayEarly = false;
    scrollY = 0;
    syncStepControlsOnly();
    draw();
  }

  function stepShowAll() {
    stopAutoPlay();
    const bundle = computeActiveBundle();
    const steps = getActiveSteps(bundle);
    state.visibleStep = Math.max(0, steps.length - 1);
    syncStepControlsOnly();
    draw();
  }

  function toggleAutoPlay() {
    if (autoPlayTimer) {
      stopAutoPlay();
      renderControls();
      return;
    }
    const bundle = computeActiveBundle();
    const steps = getActiveSteps(bundle);
    if (state.visibleStep >= steps.length - 1) {
      state.visibleStep = 0;
      scrollY = 0;
      draw();
    }
    autoPlayTimer = setInterval(() => {
      const b = computeActiveBundle();
      const s = getActiveSteps(b);
      if (state.visibleStep < s.length - 1) {
        state.visibleStep++;
        syncStepControlsOnly();
        draw();
      } else {
        stopAutoPlay();
        renderControls();
      }
    }, 1800);
    renderControls();
  }

  function toggleColorXray() {
    state.colorCodeXray = !state.colorCodeXray;
    renderControls();
    draw();
  }

  function selectLesson(id) {
    stopAutoPlay();
    const lesson = getUnit12SubLessonById(id);
    state.tab = lesson.tab;
    state.lessonId = lesson.id;
    state.visibleStep = 0; // ZERO SPOILER!
    state.solutionIndex = 0;
    state.unlockXrayEarly = false;
    scrollY = 0;
    cachedAnalysisKey = null;
    if (lesson.xRange) {
      state.probeX = (lesson.xRange[0] + lesson.xRange[1]) * 0.5;
    }
    renderControls();
    draw();
  }

  function applySuggestedFix(fixedExprStr) {
    stopAutoPlay();
    state.tab = 'custom';
    state.customExpr = fixedExprStr;
    state.customManualU = '';
    state.useDefinite = false;
    state.visibleStep = 0; // Still zero-spoiler so teacher reveals it step-by-step!
    state.solutionIndex = 0;
    state.unlockXrayEarly = true; // Keep X-ray visible so the immediate green verdict pops!
    scrollY = 0;
    cachedAnalysisKey = null;
    renderControls();
    draw();
    toast?.(getLang() === 'en' ? `Loaded fixed integrand: ${fixedExprStr}` : `已补全导数护航项：${fixedExprStr}（可逐步演示！）`);
  }

  function setCustomIntegrand(exprStr, manualU = '') {
    stopAutoPlay();
    state.tab = 'custom';
    state.customExpr = exprStr;
    state.customManualU = manualU;
    state.visibleStep = 0;
    state.solutionIndex = 0;
    state.unlockXrayEarly = false;
    scrollY = 0;
    cachedAnalysisKey = null;
    renderControls();
    draw();
  }

  function insertAtCustomInput(insert, back = 0) {
    const input = controlsEl.querySelector('#sub-custom-input');
    if (!input) return;
    const start = input.selectionStart ?? state.customExpr.length;
    const end = input.selectionEnd ?? state.customExpr.length;
    const next = state.customExpr.slice(0, start) + insert + state.customExpr.slice(end);
    state.customExpr = next;
    state.visibleStep = 0;
    cachedAnalysisKey = null;
    input.value = next;
    input.focus();
    const caret = start + insert.length - back;
    input.setSelectionRange(caret, caret);
    syncStepControlsOnly();
    draw();
  }

  // ============================================================
  // Canvas Rendering: Board + Structure X-Ray Card + Split Area Graph
  // ============================================================

  function draw() {
    const pal = getPalette();
    const en = getLang() === 'en';
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 3);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Background
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    hitboxes = [];
    graphRect = null;

    const bundle = computeActiveBundle();
    const analysis = bundle.analysis;
    const scale = state.fontScale;
    const isSplit = state.viewMode === 'split' && width >= 700;
    const showXray = state.showXrayCard && !isSplit && width >= 760;

    const padX = Math.max(14, Math.min(24, width * 0.02));
    const rightColW = isSplit
      ? Math.max(280, Math.min(440, width * 0.40))
      : (showXray ? Math.max(255, Math.min(350, width * 0.305)) : 0);
    const boardW = rightColW > 0 ? width - rightColW - padX * 2.5 : width - padX * 2;
    const boardX = padX;

    // 1. Header Banner (pinned at top)
    const headerH = Math.round(Math.max(54, Math.min(68, 56 * Math.min(scale, 1.15))));
    drawHeaderBanner(ctx, boardX, 12, boardW, headerH, bundle, analysis, pal, en);

    // 2. Scrollable Algebra Step Board
    const boardTopY = 12 + headerH + 12;
    const boardClipH = height - boardTopY - 12;

    ctx.save();
    ctx.beginPath();
    ctx.rect(boardX - 4, boardTopY, boardW + 8, boardClipH);
    ctx.clip();

    if (!analysis || analysis.error) {
      drawErrorCard(ctx, boardX, boardTopY + 12, boardW, analysis?.error || 'Invalid input', pal, en);
      maxScrollY = 0;
      scrollY = 0;
    } else {
      const steps = getActiveSteps(bundle);
      const maxIdx = Math.max(0, steps.length - 1);
      const curVis = Math.min(state.visibleStep, maxIdx);
      const totalContentH = drawStepBoard(
        ctx,
        boardX,
        boardTopY - scrollY,
        boardW,
        steps,
        curVis,
        bundle,
        pal,
        en,
        scale,
        boardTopY,
        boardTopY + boardClipH
      );
      maxScrollY = Math.max(0, totalContentH - boardClipH + 28);
      if (scrollY > maxScrollY) {
        scrollY = maxScrollY;
      }
    }
    ctx.restore();

    // Scrollbar indicator if content overflows
    if (maxScrollY > 4) {
      const sbX = boardX + boardW + 3;
      const thumbRatio = boardClipH / (boardClipH + maxScrollY);
      const thumbH = Math.max(32, boardClipH * thumbRatio);
      const thumbY = boardTopY + (scrollY / maxScrollY) * (boardClipH - thumbH);
      ctx.save();
      ctx.fillStyle = hexToRgba(pal.muted, 0.28);
      roundRect(ctx, sbX, thumbY, 4, thumbH, 2);
      ctx.fill();
      ctx.restore();
    }

    // 3. Right Column: Structure X-Ray Panel OR Split Area/Antiderivative Graph
    if (rightColW > 0) {
      const rightX = boardX + boardW + padX * 0.9;
      const zoomPillActive = Math.abs(state.fontScale - 1.0) > 0.015;
      const rightTopY = zoomPillActive ? 48 : 12;
      const rightH = height - rightTopY - 12;
      if (isSplit) {
        drawSplitGraphPanel(ctx, rightX, rightTopY, rightColW, rightH, bundle, analysis, pal, en);
      } else if (showXray) {
        drawStructureXrayPanel(ctx, rightX, rightTopY, rightColW, rightH, bundle, analysis, pal, en);
      }
    }
  }

  function drawHeaderBanner(ctx, x, y, w, h, bundle, analysis, pal, en) {
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Left badge pill
    const badgeCol = analysis?.solvable === false ? pal.danger : pal.primary;
    ctx.font = '700 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
    const codeTxt = bundle.code || 'Unit 12.2';
    const badgeW = ctx.measureText(codeTxt).width + 18;
    ctx.fillStyle = hexToRgba(badgeCol, 0.14);
    roundRect(ctx, x + 12, y + 10, badgeW, 22, 11);
    ctx.fill();
    ctx.fillStyle = badgeCol;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(codeTxt, x + 21, y + 21);

    // Right-side interactive pills (Color X-Ray + Multi-solution switcher)
    let rightCursor = x + w - 12;

    // Color-Code X-Ray Toggle Pill
    const xrayLabel = en
      ? `🎨 Color X-Ray: ${state.colorCodeXray ? 'ON' : 'OFF'} [H]`
      : `🎨 结构染色: ${state.colorCodeXray ? '开' : '关'} [H]`;
    ctx.font = '600 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
    const xrayW = ctx.measureText(xrayLabel).width + 20;
    const xrayX = rightCursor - xrayW;
    const xrayY = y + (h - 26) / 2;
    ctx.fillStyle = state.colorCodeXray ? hexToRgba(pal.aigc, 0.16) : hexToRgba(pal.muted, 0.12);
    ctx.strokeStyle = state.colorCodeXray ? hexToRgba(pal.aigc, 0.55) : pal.cardBorder;
    ctx.lineWidth = 1.2;
    roundRect(ctx, xrayX, xrayY, xrayW, 26, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = state.colorCodeXray ? pal.aigc : pal.muted;
    ctx.textBaseline = 'middle';
    ctx.fillText(xrayLabel, xrayX + 10, xrayY + 13);
    hitboxes.push({
      x: xrayX, y: xrayY, w: xrayW, h: 26,
      onClick: toggleColorXray,
    });
    rightCursor = xrayX - 8;

    // Multi-solution switcher (e.g. Activity 12.11: u = sin(x) vs u = cos(x))
    if (analysis?.solvable && analysis.solutions.length > 1 && state.visibleStep >= 1) {
      for (let i = analysis.solutions.length - 1; i >= 0; i--) {
        const s = analysis.solutions[i];
        const lbl = `u = ${astToString(s.g)}`;
        ctx.font = '600 11px "Inter", "PingFang SC", system-ui, sans-serif';
        const pw = ctx.measureText(lbl).width + 16;
        const px = rightCursor - pw;
        if (px < x + badgeW + 130) break;
        const isAct = i === state.solutionIndex;
        ctx.fillStyle = isAct ? hexToRgba(pal.success, 0.18) : hexToRgba(pal.muted, 0.1);
        ctx.strokeStyle = isAct ? pal.success : pal.cardBorder;
        ctx.lineWidth = isAct ? 1.4 : 1;
        roundRect(ctx, px, xrayY, pw, 26, 13);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isAct ? pal.success : pal.text;
        ctx.fillText(lbl, px + 8, xrayY + 13);
        const targetIdx = i;
        hitboxes.push({
          x: px, y: xrayY, w: pw, h: 26,
          onClick: () => {
            state.solutionIndex = targetIdx;
            renderControls();
            draw();
          },
        });
        rightCursor = px - 6;
      }
    }

    // Title text (clamped so it never overlaps right pills)
    const titleX = x + 12 + badgeW + 10;
    const titleMaxW = Math.max(60, rightCursor - titleX - 8);
    const titleText = en ? bundle.title.en : bundle.title.bi;
    ctx.font = '700 14.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textBaseline = 'middle';
    let shownTitle = titleText;
    while (shownTitle.length > 4 && ctx.measureText(shownTitle).width > titleMaxW) {
      shownTitle = shownTitle.slice(0, -1);
    }
    if (shownTitle !== titleText) shownTitle += '…';
    ctx.fillText(shownTitle, titleX, y + 21);

    // Subtitle / Color legend strip on line 2 of banner
    const legendY = y + h - 14;
    ctx.font = '500 11px "Inter", "PingFang SC", system-ui, sans-serif';
    const items = [
      { col: pal.primary, txt: en ? '■ f(u) Outer' : '■ f(u) 外层' },
      { col: pal.aigc, txt: en ? '■ g(x) Inner u' : '■ g(x) 内层 u' },
      { col: pal.success, txt: en ? '■ g′(x) Escort' : '■ g′(x) 导数护航' },
      { col: pal.warning, txt: en ? '■ k Constant' : '■ k 常数配平' },
    ];
    let lx = x + 14;
    for (const it of items) {
      const iw = ctx.measureText(it.txt).width;
      if (lx + iw > rightCursor - 4) break;
      ctx.fillStyle = it.col;
      ctx.fillText(it.txt, lx, legendY);
      lx += iw + 12;
    }
    ctx.restore();
  }

  function drawErrorCard(ctx, x, y, w, errMsg, pal, en) {
    ctx.save();
    ctx.fillStyle = hexToRgba(pal.danger, 0.08);
    ctx.strokeStyle = hexToRgba(pal.danger, 0.5);
    ctx.lineWidth = 1.4;
    roundRect(ctx, x, y, w, 92, 14);
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 14px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.danger;
    ctx.textBaseline = 'top';
    ctx.fillText(en ? 'Expression Syntax Error' : '表达式格式有误', x + 16, y + 16);
    ctx.font = '500 13px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.text;
    ctx.fillText(String(errMsg), x + 16, y + 44);
    ctx.restore();
  }

  function drawStepBoard(ctx, x, startY, w, steps, curVis, bundle, pal, en, scale, clipTop, clipBot) {
    let curY = startY + 2;
    const baseMathSize = 23 * scale;
    const gapY = Math.max(10, 12 * Math.min(scale, 1.35));
    const cardPadX = Math.max(14, Math.min(24, 18 * Math.min(scale, 1.25)));
    const headerRowH = Math.round(28 * Math.min(scale, 1.25));
    const hintFontSize = Math.max(11.5, Math.min(18, 12.5 * Math.pow(scale, 0.72)));
    const hintLineH = Math.round(hintFontSize * 1.44);

    for (let i = 0; i <= curVis; i++) {
      const st = steps[i];
      if (!st) continue;
      const accent = colorFromKey(st.color, pal);
      const isCurrent = i === curVis;
      const isFinal = Boolean(st.isFinal);

      // Fit math expression width responsively inside card
      const availMathW = w - cardPadX * 2 - 12;
      let mathSz = baseMathSize;
      let m = measureMath(ctx, st.expr, mathSz, { colorXray: state.colorCodeXray });
      if (m.w > availMathW && m.w > 0) {
        mathSz = Math.max(13, mathSz * (availMathW / m.w));
        m = measureMath(ctx, st.expr, mathSz, { colorXray: state.colorCodeXray });
      }

      const mathBoxH = Math.max(38 * Math.min(scale, 1.2), m.ascent + m.descent + 16);

      // Wrap hint text cleanly across full card width
      let hintLines = [];
      if (state.showHints && st.hint) {
        const hintTxt = en ? st.hint.en : st.hint.bi;
        ctx.font = `500 ${hintFontSize.toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
        hintLines = wrapTextLines(ctx, hintTxt, w - cardPadX * 2 - 4, 4);
      }
      const hintBlockH = hintLines.length > 0 ? hintLines.length * hintLineH + 10 : 0;

      const cardH = headerRowH + mathBoxH + hintBlockH + 16;

      // Draw card if within visible clip region
      if (curY + cardH >= clipTop - 30 && curY <= clipBot + 30) {
        ctx.save();
        ctx.fillStyle = isFinal
          ? hexToRgba(accent, 0.08)
          : (isCurrent ? pal.card : hexToRgba(pal.card, 0.92));
        ctx.strokeStyle = isFinal
          ? hexToRgba(accent, 0.72)
          : (isCurrent ? hexToRgba(accent, 0.58) : pal.cardBorder);
        ctx.lineWidth = isFinal ? 2.0 : (isCurrent ? 1.6 : 1.0);
        roundRect(ctx, x, curY, w, cardH, 14);
        ctx.fill();
        ctx.stroke();

        // Left colored accent bar
        ctx.fillStyle = accent;
        roundRect(ctx, x, curY + 8, 4.5, cardH - 16, 2.5);
        ctx.fill();

        // Step index badge + title
        const tagFontSz = Math.max(11, Math.min(16, 12 * Math.pow(scale, 0.6)));
        ctx.font = `700 ${tagFontSz.toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
        const stepBadge = `Step ${i}`;
        const sbW = ctx.measureText(stepBadge).width + 14;
        const sbY = curY + 10;
        const sbH = Math.round(tagFontSz + 9);
        ctx.fillStyle = hexToRgba(accent, 0.15);
        roundRect(ctx, x + cardPadX, sbY, sbW, sbH, sbH / 2);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillText(stepBadge, x + cardPadX + 7, sbY + sbH / 2);

        // Rule pill on the right
        const ruleTxt = en ? st.rule.en : st.rule.bi;
        ctx.font = `600 ${Math.max(10.5, tagFontSz - 0.5).toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
        const ruleW = Math.min(w * 0.44, ctx.measureText(ruleTxt).width + 16);
        const ruleX = x + w - cardPadX - ruleW;
        ctx.fillStyle = hexToRgba(accent, 0.1);
        roundRect(ctx, ruleX, sbY, ruleW, sbH, 7);
        ctx.fill();
        ctx.fillStyle = accent;
        let clippedRule = ruleTxt;
        while (clippedRule.length > 4 && ctx.measureText(clippedRule).width > ruleW - 14) {
          clippedRule = clippedRule.slice(0, -1);
        }
        if (clippedRule !== ruleTxt) clippedRule += '…';
        ctx.fillText(clippedRule, ruleX + 8, sbY + sbH / 2);

        // Step tag label between badge and rule pill
        const tagTxt = en ? st.tag.en : st.tag.bi;
        const tagX = x + cardPadX + sbW + 9;
        const tagMaxW = Math.max(40, ruleX - tagX - 10);
        ctx.font = `700 ${tagFontSz.toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
        ctx.fillStyle = pal.text;
        let clippedTag = tagTxt;
        while (clippedTag.length > 4 && ctx.measureText(clippedTag).width > tagMaxW) {
          clippedTag = clippedTag.slice(0, -1);
        }
        if (clippedTag !== tagTxt) clippedTag += '…';
        ctx.fillText(clippedTag, tagX, sbY + sbH / 2);

        // Math expression centered-left inside card
        const mathCenterY = curY + headerRowH + 8 + mathBoxH / 2;
        const baselineY = mathCenterY + (m.ascent - m.descent) / 2;
        const mathX = x + cardPadX + Math.max(4, (availMathW - m.w) * 0.08);
        drawMath(ctx, st.expr, mathX, baselineY, mathSz, pal.text, pal, { colorXray: state.colorCodeXray });

        // Teaching hint lines below math
        if (hintLines.length > 0) {
          const hyStart = curY + headerRowH + mathBoxH + 12;
          ctx.strokeStyle = hexToRgba(pal.cardBorder, 0.85);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + cardPadX, hyStart - 5);
          ctx.lineTo(x + w - cardPadX, hyStart - 5);
          ctx.stroke();

          ctx.font = `500 ${hintFontSize.toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
          ctx.fillStyle = pal.muted;
          ctx.textBaseline = 'top';
          for (let li = 0; li < hintLines.length; li++) {
            ctx.fillText(hintLines[li], x + cardPadX, hyStart + li * hintLineH);
          }
        }
        ctx.restore();
      }

      curY += cardH + gapY;
    }

    // On-canvas "Reveal Next Step" CTA button (or completion strip)
    const remaining = steps.length - 1 - curVis;
    const ctaH = Math.round(44 * Math.min(scale, 1.2));
    if (remaining > 0) {
      if (curY + ctaH >= clipTop && curY <= clipBot) {
        ctx.save();
        ctx.fillStyle = hexToRgba(pal.primary, 0.12);
        ctx.strokeStyle = hexToRgba(pal.primary, 0.55);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([6, 4]);
        roundRect(ctx, x, curY, w, ctaH, 12);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        const nextStep = steps[curVis + 1];
        const nextLabel = en
          ? `▶  Reveal Step ${curVis + 1}: ${nextStep.tag.en}   (${remaining} left · Space / →)`
          : `▶  展开下一步 Step ${curVis + 1}：${nextStep.tag.bi}   (剩余 ${remaining} 步 · 空格 / →)`;
        ctx.font = `700 ${Math.max(12.5, Math.min(16, 13.5 * Math.pow(scale, 0.5))).toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
        ctx.fillStyle = pal.primary;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(nextLabel, x + w / 2, curY + ctaH / 2);
        ctx.restore();

        hitboxes.push({
          x,
          y: Math.max(curY, clipTop),
          w,
          h: Math.min(curY + ctaH, clipBot) - Math.max(curY, clipTop),
          onClick: stepNext,
        });
      }
      curY += ctaH + 10;
    } else if (steps.length > 0) {
      // Completed note strip
      const note = bundle.pedagogicalNote ? (en ? bundle.pedagogicalNote.en : bundle.pedagogicalNote.bi) : '';
      if (note) {
        ctx.font = `500 ${hintFontSize.toFixed(1)}px "Inter", "PingFang SC", system-ui, sans-serif`;
        const nLines = wrapTextLines(ctx, `💡 ${note}`, w - 28, 4);
        const nH = nLines.length * hintLineH + 18;
        if (curY + nH >= clipTop && curY <= clipBot) {
          ctx.save();
          ctx.fillStyle = hexToRgba(pal.success, 0.08);
          ctx.strokeStyle = hexToRgba(pal.success, 0.35);
          ctx.lineWidth = 1.1;
          roundRect(ctx, x, curY, w, nH, 12);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = pal.text;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          for (let li = 0; li < nLines.length; li++) {
            ctx.fillText(nLines[li], x + 14, curY + 9 + li * hintLineH);
          }
          ctx.restore();
        }
        curY += nH + 10;
      }
    }

    return curY - startY;
  }

  // ============================================================
  // Right-Hand "Structure X-Ray / 结构检验仪" Panel
  // ============================================================

  function drawStructureXrayPanel(ctx, x, y, w, h, bundle, analysis, pal, en) {
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.font = '700 13.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(en ? '🔬 Structure X-Ray Verifier' : '🔬 换元结构检验与拆解仪', x + 14, y + 14);

    ctx.font = '500 11px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.fillText(en ? 'Check: ∫ k · f(g(x)) · g′(x) dx' : '检验公式：∫ k · f(g(x)) · g′(x) dx', x + 14, y + 34);

    // Divider
    ctx.strokeStyle = pal.cardBorder;
    ctx.beginPath();
    ctx.moveTo(x + 12, y + 54);
    ctx.lineTo(x + w - 12, y + 54);
    ctx.stroke();

    if (!analysis || analysis.error) {
      ctx.font = '500 12.5px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.muted;
      ctx.fillText(en ? 'Fix syntax to run structural check.' : '修正表达式后自动运行结构检验。', x + 14, y + 70);
      ctx.restore();
      return;
    }

    // Zero-spoiler lock before Step 1 (unless builder mode or teacher clicked unlock)
    const isLocked = state.visibleStep < 1 && !state.unlockXrayEarly && state.tab !== 'builder';
    if (isLocked) {
      const lockY = y + 72;
      ctx.fillStyle = hexToRgba(pal.primary, 0.06);
      ctx.strokeStyle = hexToRgba(pal.primary, 0.28);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      roundRect(ctx, x + 14, lockY, w - 28, 175, 12);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillStyle = pal.primary;
      ctx.textAlign = 'center';
      ctx.fillText('🔒', x + w / 2, lockY + 22);

      ctx.font = '700 13px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.text;
      ctx.fillText(en ? 'Spoiler Shield Active' : '防剧透锁定中', x + w / 2, lockY + 56);

      ctx.font = '500 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.muted;
      const msg = en
        ? 'Ask students first: What is the inner function g(x), and is g′(x) present? Reveal Step 1 to unlock.'
        : '先让同学们找一找：内层函数 g(x) 是谁？导数护航项 g′(x) 在哪里？展开 Step 1 后自动解锁拆解卡。';
      const lines = wrapTextLines(ctx, msg, w - 54, 4);
      ctx.textAlign = 'left';
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], x + 27, lockY + 80 + i * 17);
      }

      // Small teacher override button
      const btnW = w - 64;
      const btnX = x + 32;
      const btnY = lockY + 136;
      ctx.fillStyle = hexToRgba(pal.primary, 0.14);
      ctx.strokeStyle = hexToRgba(pal.primary, 0.45);
      roundRect(ctx, btnX, btnY, btnW, 28, 8);
      ctx.fill();
      ctx.stroke();
      ctx.font = '600 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.primary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(en ? '👁 Peek Structure Early' : '👁 提前透视结构检验', x + w / 2, btnY + 14);
      hitboxes.push({
        x: btnX, y: btnY, w: btnW, h: 28,
        onClick: () => {
          state.unlockXrayEarly = true;
          draw();
        },
      });
      ctx.restore();
      return;
    }

    let cy = y + 66;
    const innerX = x + 14;
    const innerW = w - 28;

    if (analysis.solvable) {
      const sol = getActiveSolution(bundle);
      const isExact = Math.abs(sol.k - 1) < 1e-9;

      // Verdict pill
      ctx.fillStyle = hexToRgba(pal.success, 0.13);
      ctx.strokeStyle = hexToRgba(pal.success, 0.55);
      ctx.lineWidth = 1.3;
      roundRect(ctx, innerX, cy, innerW, 44, 10);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 12.5px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.success;
      ctx.textBaseline = 'top';
      ctx.fillText(
        sol.mode === 'linear-backsub'
          ? (en ? '✅ EXTENDED u-SUB (Linear)' : '✅ 可换元（线性反代换）')
          : (isExact
            ? (en ? '✅ VALID u-SUB (Exact Match)' : '✅ 完美通过换元结构检验')
            : (en ? `✅ VALID u-SUB (Scale k = ${astToString(sol.kAst)})` : `✅ 可换元（需配平常数 k = ${astToString(sol.kAst)}）`)),
        innerX + 10,
        cy + 8
      );
      ctx.font = '500 11px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.text;
      ctx.fillText(
        en ? 'All x-factors cancel cleanly into pure u!' : '全部 x 因子可彻底消去，化为纯 u 积分！',
        innerX + 10,
        cy + 25
      );
      cy += 54;

      // 3-Part Decomposition Blueprint Cards
      const drawPartCard = (label, roleKey, astNode, subtitle) => {
        const col = roleColor(roleKey, pal);
        let sz = 18.5;
        let m = measureMath(ctx, astNode, sz, { colorXray: false });
        if (m.w > innerW - 24 && m.w > 0) {
          sz = Math.max(12, sz * ((innerW - 24) / m.w));
          m = measureMath(ctx, astNode, sz, { colorXray: false });
        }
        const mathH = Math.max(24, m.ascent + m.descent);
        ctx.font = '500 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
        const subLines = subtitle ? wrapTextLines(ctx, subtitle, innerW - 20, 2) : [];
        const subH = subLines.length > 0 ? subLines.length * 14 + 6 : 0;
        const boxH = Math.max(70, 28 + mathH + 10 + subH + 6);
        if (cy + boxH > y + h - 8) return;

        ctx.fillStyle = hexToRgba(col, 0.08);
        ctx.strokeStyle = hexToRgba(col, 0.42);
        ctx.lineWidth = 1.2;
        roundRect(ctx, innerX, cy, innerW, boxH, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 11px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = col;
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.fillText(label, innerX + 10, cy + 8);

        const mathBaseY = cy + 28 + m.ascent;
        drawMath(ctx, astNode, innerX + 12, mathBaseY, sz, pal.text, pal, { colorXray: false });

        if (subLines.length > 0) {
          ctx.font = '500 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
          ctx.fillStyle = pal.muted;
          ctx.textBaseline = 'top';
          ctx.textAlign = 'left';
          const subStartY = cy + 28 + mathH + 10;
          for (let si = 0; si < subLines.length; si++) {
            ctx.fillText(subLines[si], innerX + 10, subStartY + si * 14);
          }
        }
        cy += boxH + 10;
      };

      drawPartCard(
        en ? '1. OUTER FUNCTION  f(u)' : '1. 外层函数  f(u)',
        'outer',
        sol.f_u,
        en ? sol.ruleEn : sol.ruleBi
      );

      drawPartCard(
        en ? '2. INNER FUNCTION  u = g(x)' : '2. 内层函数  u = g(x)',
        'inner',
        sol.g,
        en ? sol.reasonEn : sol.reasonBi
      );

      drawPartCard(
        en ? '3. DERIVATIVE ESCORT  g′(x) = du/dx' : '3. 导数护航项  g′(x) = du/dx',
        'deriv',
        sol.gp,
        isExact
          ? (en ? 'Ratio R(x)/g′(x) = 1 (exact match!)' : '比值 R(x)/g′(x) = 1（精确匹配！）')
          : (en ? `Ratio R(x)/g′(x) = ${astToString(sol.kAst)} (constant ✓)` : `比值 R(x)/g′(x) = ${astToString(sol.kAst)}（纯常数，可提取 ✓）`)
      );

      // Alternative substitutions hint (e.g., Activity 12.11)
      if (analysis.solutions.length > 1 && cy + 44 < y + h - 8) {
        ctx.fillStyle = hexToRgba(pal.warning, 0.1);
        ctx.strokeStyle = hexToRgba(pal.warning, 0.4);
        roundRect(ctx, innerX, cy, innerW, 44, 9);
        ctx.fill();
        ctx.stroke();
        ctx.font = '700 11px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.warning;
        ctx.fillText(
          en ? `✨ ${analysis.solutions.length} Valid Substitutions Found!` : `✨ 发现 ${analysis.solutions.length} 种合法换元拆法！`,
          innerX + 10,
          cy + 8
        );
        ctx.font = '500 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.text;
        ctx.fillText(
          en ? 'Click u = ... pills in header to compare.' : '点击顶栏 u = ... 按钮可现场切换对比。',
          innerX + 10,
          cy + 25
        );
      }
    } else {
      // Diagnostic Failure Panel!
      ctx.fillStyle = hexToRgba(pal.danger, 0.12);
      ctx.strokeStyle = hexToRgba(pal.danger, 0.55);
      ctx.lineWidth = 1.3;
      roundRect(ctx, innerX, cy, innerW, 56, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 12px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.danger;
      ctx.textBaseline = 'top';
      ctx.fillText(en ? '❌ u-SUBSTITUTION FAILS' : '❌ 换元结构检验不通过', innerX + 10, cy + 8);
      ctx.font = '600 11px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = pal.text;
      const tLines = wrapTextLines(ctx, en ? analysis.diagTitle.en : analysis.diagTitle.bi, innerW - 20, 2);
      for (let i = 0; i < tLines.length; i++) {
        ctx.fillText(tLines[i], innerX + 10, cy + 25 + i * 14);
      }
      cy += 66;

      // Failed candidates list
      for (const att of analysis.failedAttempts.slice(0, 2)) {
        if (cy + 82 > y + h - 50) break;
        ctx.fillStyle = hexToRgba(pal.muted, 0.08);
        ctx.strokeStyle = pal.cardBorder;
        ctx.lineWidth = 1;
        roundRect(ctx, innerX, cy, innerW, 78, 10);
        ctx.fill();
        ctx.stroke();

        ctx.font = '700 11px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.aigc;
        ctx.fillText(en ? `Tried u = ${astToString(att.g)}` : `尝试设 u = ${astToString(att.g)}`, innerX + 10, cy + 8);

        ctx.font = '500 11px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.muted;
        ctx.fillText(`g′(x) = ${astToString(att.gp)}`, innerX + 10, cy + 26);

        ctx.font = '600 11px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.danger;
        const failLine = en
          ? `Leftover I(x)/g′(x) still depends on x!`
          : `代入后 I(x)/g′(x) 仍含 x，无法消元！`;
        ctx.fillText(failLine, innerX + 10, cy + 44);

        ctx.font = '500 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.text;
        const leftStr = astToString(att.leftover);
        ctx.fillText(`= ${leftStr.length > 26 ? `${leftStr.slice(0, 25)}…` : leftStr}`, innerX + 10, cy + 60);
        cy += 86;
      }

      // Diagnosis advice card
      ctx.font = '500 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
      const advLines = wrapTextLines(ctx, en ? analysis.diagAdvice.en : analysis.diagAdvice.bi, innerW - 20, 5);
      const advH = advLines.length * 16 + 18;
      if (cy + advH < y + h - 48) {
        ctx.fillStyle = hexToRgba(pal.warning, 0.12);
        ctx.strokeStyle = hexToRgba(pal.warning, 0.5);
        roundRect(ctx, innerX, cy, innerW, advH, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.text;
        for (let i = 0; i < advLines.length; i++) {
          ctx.fillText(advLines[i], innerX + 10, cy + 9 + i * 16);
        }
        cy += advH + 10;
      }

      // One-click classroom contrast button: Add missing g'(x)!
      if (analysis.suggestedFix && cy + 40 < y + h - 8) {
        const btnH = 38;
        ctx.fillStyle = hexToRgba(pal.success, 0.16);
        ctx.strokeStyle = pal.success;
        ctx.lineWidth = 1.4;
        roundRect(ctx, innerX, cy, innerW, btnH, 10);
        ctx.fill();
        ctx.stroke();
        ctx.font = '700 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
        ctx.fillStyle = pal.success;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fixLabel = en
          ? `✨ Add Missing ${analysis.suggestedFix.missingStr} & Solve!`
          : `✨ 补上导数 ${analysis.suggestedFix.missingStr} 立刻对比！`;
        ctx.fillText(fixLabel, innerX + innerW / 2, cy + btnH / 2);

        const targetExpr = analysis.suggestedFix.exprStr;
        hitboxes.push({
          x: innerX, y: cy, w: innerW, h: btnH,
          onClick: () => applySuggestedFix(targetExpr),
        });
      }
    }

    ctx.restore();
  }

  // ============================================================
  // Optional Split View: Integrand + Area + Antiderivative Graph
  // ============================================================

  function drawSplitGraphPanel(ctx, x, y, w, h, bundle, analysis, pal, en) {
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 13px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(
      en ? '📊 Integrand & Antiderivative Graph' : '📊 被积函数面积与原函数图像联动',
      x + 14,
      y + 12
    );

    if (!analysis || analysis.error) {
      ctx.restore();
      return;
    }

    const steps = getActiveSteps(bundle);
    const revealF = state.showAntiderivBeforeFinal || state.visibleStep >= Math.max(1, steps.length - 2);
    const hasF = Boolean(analysis.antiderivFx);

    // Plot box
    const px = x + 14;
    const py = y + 38;
    const pw = w - 28;
    const ph = h - 98;
    graphRect = { x: px, y: py, w: pw, h: ph };

    const [xMin, xMax] = bundle.xRange || [-3.2, 3.2];
    // Estimate safe yRange
    let yLo = -2, yHi = 2;
    const samples = 120;
    for (let i = 0; i <= samples; i++) {
      const xv = xMin + (i / samples) * (xMax - xMin);
      const y1 = evalAst(analysis.integrand, { x: xv });
      if (Number.isFinite(y1) && Math.abs(y1) < 12) {
        yLo = Math.min(yLo, y1);
        yHi = Math.max(yHi, y1);
      }
      if (revealF && hasF) {
        const y2 = evalAst(analysis.antiderivFx, { x: xv }) + state.constC;
        if (Number.isFinite(y2) && Math.abs(y2) < 12) {
          yLo = Math.min(yLo, y2);
          yHi = Math.max(yHi, y2);
        }
      }
    }
    const yPad = Math.max(0.6, (yHi - yLo) * 0.16);
    graphBounds = { xMin, xMax, yMin: yLo - yPad, yMax: yHi + yPad };

    const toSX = (xv) => px + ((xv - graphBounds.xMin) / (graphBounds.xMax - graphBounds.xMin)) * pw;
    const toSY = (yv) => py + ph - ((yv - graphBounds.yMin) / (graphBounds.yMax - graphBounds.yMin)) * ph;

    // Clip to plot box
    ctx.save();
    roundRect(ctx, px, py, pw, ph, 10);
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.strokeStyle = pal.cardBorder;
    ctx.stroke();
    ctx.clip();

    // Grid & Axes
    ctx.strokeStyle = hexToRgba(pal.muted, 0.14);
    ctx.lineWidth = 1;
    for (let gx = Math.ceil(xMin); gx <= Math.floor(xMax); gx++) {
      const sx = toSX(gx);
      ctx.beginPath();
      ctx.moveTo(sx, py);
      ctx.lineTo(sx, py + ph);
      ctx.stroke();
    }
    for (let gy = Math.ceil(graphBounds.yMin); gy <= Math.floor(graphBounds.yMax); gy++) {
      const sy = toSY(gy);
      ctx.beginPath();
      ctx.moveTo(px, sy);
      ctx.lineTo(px + pw, sy);
      ctx.stroke();
    }
    // Main axes
    ctx.strokeStyle = hexToRgba(pal.text, 0.38);
    ctx.lineWidth = 1.2;
    const ax0 = toSX(0);
    const ay0 = toSY(0);
    if (ax0 >= px && ax0 <= px + pw) {
      ctx.beginPath();
      ctx.moveTo(ax0, py);
      ctx.lineTo(ax0, py + ph);
      ctx.stroke();
    }
    if (ay0 >= py && ay0 <= py + ph) {
      ctx.beginPath();
      ctx.moveTo(px, ay0);
      ctx.lineTo(px + pw, ay0);
      ctx.stroke();
    }

    // Shaded area for definite integrals
    if (analysis.limits) {
      const a = analysis.limits.loVal;
      const b = analysis.limits.hiVal;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      ctx.beginPath();
      ctx.moveTo(toSX(lo), ay0);
      for (let i = 0; i <= 100; i++) {
        const xv = lo + (i / 100) * (hi - lo);
        const yv = evalAst(analysis.integrand, { x: xv });
        if (Number.isFinite(yv) && Math.abs(yv) < 50) {
          ctx.lineTo(toSX(xv), toSY(yv));
        }
      }
      ctx.lineTo(toSX(hi), ay0);
      ctx.closePath();
      ctx.fillStyle = hexToRgba(pal.primary, 0.22);
      ctx.fill();
    }

    // Plot curve helper
    const plotFn = (fn, col, lw = 2.2, dash = []) => {
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      let prevSY = null;
      const N = 220;
      for (let i = 0; i <= N; i++) {
        const xv = xMin + (i / N) * (xMax - xMin);
        const yv = fn(xv);
        if (!Number.isFinite(yv) || Math.abs(yv) > 40) {
          started = false;
          prevSY = null;
          continue;
        }
        const sx = toSX(xv);
        const sy = toSY(yv);
        if (prevSY !== null && Math.abs(sy - prevSY) > ph * 0.65) {
          started = false;
        }
        if (!started) {
          ctx.moveTo(sx, sy);
          started = true;
        } else {
          ctx.lineTo(sx, sy);
        }
        prevSY = sy;
      }
      ctx.stroke();
      ctx.restore();
    };

    // Integrand y = I(x)
    plotFn((xv) => evalAst(analysis.integrand, { x: xv }), pal.primary, 2.3);

    // Antiderivative y = F(x) + c (if revealed)
    if (revealF && hasF) {
      plotFn((xv) => evalAst(analysis.antiderivFx, { x: xv }) + state.constC, pal.success, 2.3);
    }

    // Interactive x0 probe line
    const pClamped = Math.max(xMin, Math.min(xMax, state.probeX));
    const psx = toSX(pClamped);
    ctx.strokeStyle = hexToRgba(pal.warning, 0.75);
    ctx.lineWidth = 1.3;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(psx, py);
    ctx.lineTo(psx, py + ph);
    ctx.stroke();
    ctx.setLineDash([]);

    const iVal = evalAst(analysis.integrand, { x: pClamped });
    if (Number.isFinite(iVal)) {
      ctx.fillStyle = pal.primary;
      ctx.beginPath();
      ctx.arc(psx, toSY(iVal), 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (revealF && hasF) {
      const fVal = evalAst(analysis.antiderivFx, { x: pClamped }) + state.constC;
      if (Number.isFinite(fVal)) {
        // Draw short tangent segment on F(x) with slope = I(x0)!
        if (Number.isFinite(iVal)) {
          const dx = (xMax - xMin) * 0.08;
          ctx.strokeStyle = pal.warning;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(toSX(pClamped - dx), toSY(fVal - iVal * dx));
          ctx.lineTo(toSX(pClamped + dx), toSY(fVal + iVal * dx));
          ctx.stroke();
        }
        ctx.fillStyle = pal.success;
        ctx.beginPath();
        ctx.arc(psx, toSY(fVal), 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Legend & Probe readout below graph
    const legY = py + ph + 10;
    ctx.font = '600 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.primary;
    ctx.fillText(`● I(x₀) = ${fmtNum(iVal)}`, px, legY);

    if (revealF && hasF) {
      const fVal = evalAst(analysis.antiderivFx, { x: pClamped }) + state.constC;
      ctx.fillStyle = pal.success;
      ctx.fillText(`● F(x₀)+c = ${fmtNum(fVal)}  (slope = I(x₀))`, px, legY + 18);
    } else if (hasF) {
      ctx.fillStyle = pal.muted;
      ctx.fillText(en ? '🔒 F(x) curve unlocks at final step' : '🔒 原函数曲线 F(x) 在最终步揭晓', px, legY + 18);
    } else {
      ctx.fillStyle = pal.danger;
      ctx.fillText(en ? 'No elementary closed-form F(x)' : '无初等原函数闭式解', px, legY + 18);
    }

    ctx.font = '500 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.fillText(
      en ? `Drag across graph · x₀ = ${fmtNum(pClamped)}` : `左右拖动图像探测点 · x₀ = ${fmtNum(pClamped)}`,
      px,
      legY + 36
    );
    ctx.restore();
  }

  // ============================================================
  // Event Handlers (Wheel, Click Hitboxes, Graph Probe Drag)
  // ============================================================

  function canvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onWheel(e) {
    if (e.ctrlKey || e.metaKey) return; // Handled by InkEngine pinch-zoom
    if (maxScrollY <= 0) return;
    e.preventDefault();
    scrollY = Math.max(0, Math.min(maxScrollY, scrollY + e.deltaY));
    draw();
    onViewportChange?.();
  }

  function updateProbeFromPointer(pt) {
    if (!graphRect) return;
    const t = Math.max(0, Math.min(1, (pt.x - graphRect.x) / graphRect.w));
    state.probeX = graphBounds.xMin + t * (graphBounds.xMax - graphBounds.xMin);
    draw();
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    const pt = canvasCoords(e);
    for (let i = hitboxes.length - 1; i >= 0; i--) {
      const hb = hitboxes[i];
      if (pt.x >= hb.x && pt.x <= hb.x + hb.w && pt.y >= hb.y && pt.y <= hb.y + hb.h) {
        hb.onClick();
        return;
      }
    }
    if (graphRect && pt.x >= graphRect.x && pt.x <= graphRect.x + graphRect.w && pt.y >= graphRect.y && pt.y <= graphRect.y + graphRect.h) {
      isDraggingProbe = true;
      canvas.setPointerCapture?.(e.pointerId);
      updateProbeFromPointer(pt);
    }
  }

  function onPointerMove(e) {
    const pt = canvasCoords(e);
    if (isDraggingProbe) {
      updateProbeFromPointer(pt);
      return;
    }
    let overHit = false;
    for (const hb of hitboxes) {
      if (pt.x >= hb.x && pt.x <= hb.x + hb.w && pt.y >= hb.y && pt.y <= hb.y + hb.h) {
        overHit = true;
        break;
      }
    }
    canvas.style.cursor = overHit ? 'pointer' : (graphRect && pt.x >= graphRect.x && pt.x <= graphRect.x + graphRect.w && pt.y >= graphRect.y && pt.y <= graphRect.y + graphRect.h ? 'ew-resize' : 'default');
  }

  function onPointerUp(e) {
    if (isDraggingProbe) {
      isDraggingProbe = false;
      canvas.releasePointerCapture?.(e.pointerId);
    }
  }

  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  function resize() {
    const rect = stageEl.getBoundingClientRect();
    width = Math.max(320, Math.floor(rect.width));
    height = Math.max(320, Math.floor(rect.height));
    draw();
  }

  // ============================================================
  // Left Sidebar Controls Renderer
  // ============================================================

  function renderControls() {
    const en = getLang() === 'en';
    const bundle = computeActiveBundle();
    const analysis = bundle.analysis;
    const steps = getActiveSteps(bundle);
    const maxIdx = Math.max(0, steps.length - 1);
    const tabLessons = UNIT12_SUB_LIBRARY.filter((l) => l.tab === state.tab);

    controlsEl.innerHTML = `
      <!-- 1. Zero-Spoiler Step Player -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>🎬 ${en ? 'Step-by-Step Board Reveal' : '分步推导播放器（防剧透）'}</span>
          <span class="ctrl-badge" id="sub-step-badge">${Math.min(state.visibleStep, maxIdx)} / ${maxIdx}</span>
        </div>

        <div class="btn-row">
          <button class="ctrl-btn" id="sub-step-reset" type="button" title="Reset [R]">⏮</button>
          <button class="ctrl-btn" id="sub-step-prev" type="button" ${state.visibleStep <= 0 ? 'disabled' : ''}>◀ ${en ? 'Prev' : '上一步'}</button>
          <button class="ctrl-btn primary" id="sub-step-next" type="button" ${state.visibleStep >= maxIdx ? 'disabled' : ''}>${en ? 'Next' : '下一步'} ▶</button>
          <button class="ctrl-btn" id="sub-step-all" type="button">${en ? 'All' : '全部'}</button>
        </div>

        <div class="btn-row" style="margin-top:6px;">
          <button class="ctrl-btn ${autoPlayTimer ? 'active' : ''}" id="sub-auto-play" type="button">
            ${autoPlayTimer ? (en ? '⏸ Pause' : '⏸ 暂停自动播放') : (en ? '▶ Auto-Step' : '▶ 自动逐步演示')}
          </button>
          <button class="ctrl-btn ${state.colorCodeXray ? 'active' : ''}" id="sub-xray-btn" type="button">
            🎨 ${en ? 'f(g)·g′ Color' : '结构染色 [H]'}
          </button>
        </div>

        ${steps.length > 0 ? `
          <div class="preset-grid" style="margin-top:8px;">
            ${steps.map((st, idx) => `
              <button class="preset-btn ${idx === state.visibleStep ? 'active' : ''} ${idx < state.visibleStep ? 'done' : ''}" data-jump-step="${idx}" type="button">
                ${idx}. ${escapeHtml(en ? st.tag.en : st.tag.bi)}
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>

      <!-- 2. Unit 12.2 Tabs + Lesson Selector / Builder / Custom Verifier -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>📚 ${en ? 'Unit 12.2 Mode & Lessons' : 'Unit 12.2 教材主线与检验工具'}</span>
        </div>

        <div class="preset-grid" style="margin-bottom:8px;">
          ${TAB_DEFS.map((t) => `
            <button class="preset-btn ${state.tab === t.id ? 'active' : ''}" data-tab="${t.id}" type="button">
              ${escapeHtml(en ? t.en : t.bi)}
            </button>
          `).join('')}
        </div>

        ${(state.tab === 'trig' || state.tab === 'log' || state.tab === 'compare') ? `
          <div class="preset-grid" style="grid-template-columns: 1fr;">
            ${tabLessons.map((l) => `
              <button class="preset-btn ${state.lessonId === l.id ? 'active' : ''}" data-lesson="${l.id}" type="button" style="text-align:left; justify-content:space-between; display:flex; align-items:center; gap:6px;">
                <span><strong>${escapeHtml(l.code)}</strong> · ${escapeHtml(l.expr)}</span>
                <span style="opacity:0.65; font-size:10px;">${escapeHtml(l.badge)}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}

        ${state.tab === 'builder' ? `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div class="ctrl-sub" style="margin-top:0;">
              ${en ? 'Compose ∫ k · f(g(x)) · g′(x) dx from building blocks:' : '按换元公式 ∫ k · f(g(x)) · g′(x) dx 自由拼装方程：'}
            </div>

            <label class="ctrl-label-line"><span>${en ? 'Outer function f(u)' : '外层函数 f(u)'}</span></label>
            <input type="text" id="sub-tpl-outer" class="ctrl-text-input" value="${escapeHtml(state.tplOuter)}" placeholder="sin(u), 1/u, u^2, e^u" />
            <div class="preset-grid">
              ${OUTER_CHIPS.map((c) => `<button class="preset-btn ${state.tplOuter === c.val ? 'active' : ''}" data-tpl-outer="${escapeHtml(c.val)}" type="button">${escapeHtml(c.label)}</button>`).join('')}
            </div>

            <label class="ctrl-label-line" style="margin-top:4px;"><span>${en ? 'Inner function g(x)' : '内层函数 u = g(x)'}</span></label>
            <input type="text" id="sub-tpl-inner" class="ctrl-text-input" value="${escapeHtml(state.tplInner)}" placeholder="x^2, 1+x^3, sin(x), ln(x)" />
            <div class="preset-grid">
              ${INNER_CHIPS.map((c) => `<button class="preset-btn ${state.tplInner === c.val ? 'active' : ''}" data-tpl-inner="${escapeHtml(c.val)}" type="button">${escapeHtml(c.label)}</button>`).join('')}
            </div>

            <div class="ctrl-row" style="margin-top:4px;">
              <label class="ctrl-label-line">
                <span>${en ? 'Constant factor k' : '常数倍数 k'}</span>
                <span>${analysis?.templateMeta ? `g′(x) = ${escapeHtml(astToString(analysis.templateMeta.gp))}` : ''}</span>
              </label>
              <input type="text" id="sub-tpl-const" class="ctrl-text-input" value="${escapeHtml(state.tplConst)}" placeholder="1, 1/2, -1, 3" />
            </div>

            <label class="toggle-switch-row" style="margin-top:2px; padding:6px 8px; border-radius:8px; background:rgba(239,68,68,0.08);">
              <span style="font-weight:600;">🧪 ${en ? 'Drop g′(x) (Show why substitution breaks!)' : '故意去掉 g′(x)（现场演示换元失效！）'}</span>
              <input type="checkbox" id="sub-tpl-corrupt" ${state.tplCorruptEscort ? 'checked' : ''} />
            </label>
          </div>
        ` : ''}

        ${state.tab === 'custom' ? `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <label class="ctrl-label-line"><span>${en ? 'Integrand I(x)  in  ∫ I(x) dx' : '输入任意被积函数 I(x)（自动拆分检验）'}</span></label>
            <input type="text" id="sub-custom-input" class="ctrl-text-input" value="${escapeHtml(state.customExpr)}" placeholder="e.g. 2x*sin(x^2), x*e^(x^2), 1/(1+x^2)" />

            <div class="preset-grid" style="grid-template-columns: repeat(4, 1fr);">
              ${KEYPAD_KEYS.map((k, idx) => `<button class="preset-btn" data-kidx="${idx}" type="button">${escapeHtml(k.label)}</button>`).join('')}
            </div>

            <label class="ctrl-label-line" style="margin-top:2px;">
              <span>${en ? 'Optional Trial u = g(x) (blank = Auto)' : '可选：手动试探 u = g(x)（留空则自动识别）'}</span>
            </label>
            <input type="text" id="sub-manual-u" class="ctrl-text-input" value="${escapeHtml(state.customManualU)}" placeholder="${en ? 'Auto-detect best g(x)' : '留空自动拆分，或输入如 cos(x)、1+x^2'}" />

            <label class="toggle-switch-row">
              <span>${en ? 'Definite Integral Limits [a, b]' : '启用定积分上下限 [a, b]（自动换限）'}</span>
              <input type="checkbox" id="sub-use-def" ${state.useDefinite ? 'checked' : ''} />
            </label>

            ${state.useDefinite ? `
              <div style="display:grid; grid-template-columns: 1fr 1fr; gap:6px;">
                <input type="text" id="sub-lower" class="ctrl-text-input" value="${escapeHtml(state.lowerStr)}" placeholder="a (e.g. 0)" />
                <input type="text" id="sub-upper" class="ctrl-text-input" value="${escapeHtml(state.upperStr)}" placeholder="b (e.g. sqrt(3))" />
              </div>
            ` : ''}

            <div class="btn-row">
              <button class="ctrl-btn primary" id="sub-run-custom" type="button">🔍 ${en ? 'Verify & Solve' : '立即检验并求解'}</button>
              <button class="ctrl-btn" id="sub-save-custom" type="button">⭐ ${en ? 'Save' : '收藏'}</button>
            </div>

            <div class="ctrl-sub">${en ? 'Quick test cases (including ❌ non-substitution traps):' : '快捷测试题（含 ❌ 不可换元反例）：'}</div>
            <div class="preset-grid">
              ${CUSTOM_SAMPLES.map((s) => `<button class="preset-btn ${state.customExpr === s.expr ? 'active' : ''}" data-cexpr="${escapeHtml(s.expr)}" type="button">${escapeHtml(s.label)}</button>`).join('')}
            </div>

            ${customInts.length > 0 ? `
              <div class="ctrl-sub">${en ? 'Saved Custom Integrals:' : '已收藏题目：'}</div>
              <div class="preset-grid" style="grid-template-columns: 1fr;">
                ${customInts.map((c, idx) => `
                  <button class="preset-btn" data-cexpr="${escapeHtml(c.expr)}" type="button" style="display:flex; justify-content:space-between; align-items:center;">
                    <span>${escapeHtml(c.label)}</span>
                    <span data-del-cint="${idx}" style="opacity:0.6; padding:0 4px;">✕</span>
                  </button>
                `).join('')}
              </div>
            ` : ''}
          </div>
        ` : ''}
      </div>

      <!-- 3. Stage & Teaching Options -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>👁️ ${en ? 'Stage & Teaching Options' : '舞台布局与教学显示选项'}</span>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.viewMode === 'board' ? 'active' : ''}" data-vmode="board" type="button">📋 ${en ? 'Board + X-Ray' : '板书 + 结构检验仪'}</button>
          <button class="preset-btn ${state.viewMode === 'split' ? 'active' : ''}" data-vmode="split" type="button">📊 ${en ? 'Board + Graph' : '板书 + 面积/原函数'}</button>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>${en ? 'Board Zoom / Font Size (⌘± or Pinch)' : '板书双指 / ⌘± 矢量缩放'}</span>
            <span>${Math.round(state.fontScale * 100)}%</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="sub-font-scale" min="${ZOOM_MIN}" max="${ZOOM_MAX}" step="0.05" value="${state.fontScale}" />
          </div>
        </div>

        ${state.viewMode === 'split' && !analysis?.limits ? `
          <div class="ctrl-row">
            <div class="ctrl-label-line">
              <span>${en ? 'Integration Constant (+ c)' : '任意常数 (+ c) 上下平移'}</span>
              <span>${fmtNum(state.constC)}</span>
            </div>
            <div class="ctrl-slider-line">
              <input type="range" id="sub-const-c" min="-3" max="3" step="0.25" value="${state.constC}" />
            </div>
          </div>
        ` : ''}

        <div class="display-toggle-group">
          <label class="toggle-switch-row">
            <span>${en ? 'Show Structure X-Ray panel on right' : '画布右侧显示「结构检验与拆解仪」'}</span>
            <input type="checkbox" id="sub-opt-xray" ${state.showXrayCard ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show teaching hints & common traps' : '每步下方显示教学提示与易错点'}</span>
            <input type="checkbox" id="sub-opt-hints" ${state.showHints ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show F(x) curve on graph before Final' : '最终步揭晓前也显示原函数 F(x) 曲线'}</span>
            <input type="checkbox" id="sub-opt-fcurve" ${state.showAntiderivBeforeFinal ? 'checked' : ''} />
          </label>
        </div>
      </div>
    `;

    // Wire events
    controlsEl.querySelector('#sub-step-reset')?.addEventListener('click', stepReset);
    controlsEl.querySelector('#sub-step-prev')?.addEventListener('click', stepPrev);
    controlsEl.querySelector('#sub-step-next')?.addEventListener('click', stepNext);
    controlsEl.querySelector('#sub-step-all')?.addEventListener('click', stepShowAll);
    controlsEl.querySelector('#sub-auto-play')?.addEventListener('click', toggleAutoPlay);
    controlsEl.querySelector('#sub-xray-btn')?.addEventListener('click', toggleColorXray);

    controlsEl.querySelectorAll('[data-jump-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopAutoPlay();
        state.visibleStep = parseInt(btn.dataset.jumpStep, 10);
        syncStepControlsOnly();
        draw();
      });
    });

    controlsEl.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab;
        if (nextTab === state.tab) return;
        stopAutoPlay();
        state.tab = nextTab;
        state.visibleStep = 0; // ZERO SPOILER!
        state.solutionIndex = 0;
        state.unlockXrayEarly = false;
        scrollY = 0;
        cachedAnalysisKey = null;
        if (nextTab === 'trig' || nextTab === 'log' || nextTab === 'compare') {
          const first = UNIT12_SUB_LIBRARY.find((l) => l.tab === nextTab);
          if (first) state.lessonId = first.id;
        }
        renderControls();
        draw();
      });
    });

    controlsEl.querySelectorAll('[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => selectLesson(btn.dataset.lesson));
    });

    // Template Builder bindings
    const tplOuterIn = controlsEl.querySelector('#sub-tpl-outer');
    const tplInnerIn = controlsEl.querySelector('#sub-tpl-inner');
    const tplConstIn = controlsEl.querySelector('#sub-tpl-const');
    const onTplChange = () => {
      stopAutoPlay();
      state.visibleStep = 0;
      state.solutionIndex = 0;
      scrollY = 0;
      cachedAnalysisKey = null;
      syncStepControlsOnly();
      draw();
    };
    tplOuterIn?.addEventListener('input', (e) => { state.tplOuter = e.target.value; onTplChange(); });
    tplInnerIn?.addEventListener('input', (e) => { state.tplInner = e.target.value; onTplChange(); });
    tplConstIn?.addEventListener('input', (e) => { state.tplConst = e.target.value; onTplChange(); });
    [tplOuterIn, tplInnerIn, tplConstIn].forEach((el) => {
      el?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); el.blur(); renderControls(); draw(); }
      });
    });

    controlsEl.querySelectorAll('[data-tpl-outer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tplOuter = btn.dataset.tplOuter;
        state.visibleStep = 0;
        cachedAnalysisKey = null;
        renderControls();
        draw();
      });
    });
    controlsEl.querySelectorAll('[data-tpl-inner]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tplInner = btn.dataset.tplInner;
        state.visibleStep = 0;
        cachedAnalysisKey = null;
        renderControls();
        draw();
      });
    });
    controlsEl.querySelector('#sub-tpl-corrupt')?.addEventListener('change', (e) => {
      state.tplCorruptEscort = e.target.checked;
      state.visibleStep = 0;
      cachedAnalysisKey = null;
      renderControls();
      draw();
    });

    // Custom Integrand & Verifier bindings
    const customIn = controlsEl.querySelector('#sub-custom-input');
    const manualUIn = controlsEl.querySelector('#sub-manual-u');
    const onCustomInput = () => {
      stopAutoPlay();
      state.visibleStep = 0;
      state.solutionIndex = 0;
      scrollY = 0;
      cachedAnalysisKey = null;
      syncStepControlsOnly();
      draw();
    };
    customIn?.addEventListener('input', (e) => { state.customExpr = e.target.value; onCustomInput(); });
    manualUIn?.addEventListener('input', (e) => { state.customManualU = e.target.value; onCustomInput(); });
    [customIn, manualUIn].forEach((el) => {
      el?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); el.blur(); renderControls(); draw(); }
      });
    });

    controlsEl.querySelector('#sub-use-def')?.addEventListener('change', (e) => {
      state.useDefinite = e.target.checked;
      state.visibleStep = 0;
      cachedAnalysisKey = null;
      renderControls();
      draw();
    });
    controlsEl.querySelector('#sub-lower')?.addEventListener('input', (e) => { state.lowerStr = e.target.value; onCustomInput(); });
    controlsEl.querySelector('#sub-upper')?.addEventListener('input', (e) => { state.upperStr = e.target.value; onCustomInput(); });

    controlsEl.querySelector('#sub-run-custom')?.addEventListener('click', () => {
      stopAutoPlay();
      state.visibleStep = 1; // Directly reveal Step 1 structural verdict when clicking Verify!
      state.unlockXrayEarly = true;
      cachedAnalysisKey = null;
      renderControls();
      draw();
    });

    controlsEl.querySelectorAll('[data-kidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = KEYPAD_KEYS[parseInt(btn.dataset.kidx, 10)];
        if (k) insertAtCustomInput(k.insert, k.back);
      });
    });

    controlsEl.querySelectorAll('[data-cexpr]').forEach((btn) => {
      btn.addEventListener('click', () => setCustomIntegrand(btn.dataset.cexpr, ''));
    });

    controlsEl.querySelectorAll('[data-del-cint]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.delCint, 10);
        customInts.splice(idx, 1);
        saveCustomInts(customInts);
        renderControls();
      });
    });

    controlsEl.querySelector('#sub-save-custom')?.addEventListener('click', () => {
      const expr = state.customExpr.trim();
      const b = computeActiveBundle();
      if (!expr || b.analysis?.error) {
        toast?.(en ? 'Fix expression error before saving' : '请先修正表达式再收藏');
        return;
      }
      if (!customInts.some((c) => c.expr === expr)) {
        customInts.unshift({ label: expr, expr });
        saveCustomInts(customInts);
      }
      renderControls();
      toast?.(en ? 'Integral saved' : '已收藏该积分题目');
    });

    // View & Display bindings
    controlsEl.querySelectorAll('[data-vmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewMode = btn.dataset.vmode;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelector('#sub-font-scale')?.addEventListener('input', (e) => {
      setZoomScale(parseFloat(e.target.value), height * 0.5);
    });

    controlsEl.querySelector('#sub-const-c')?.addEventListener('input', (e) => {
      state.constC = parseFloat(e.target.value);
      const lbl = e.target.closest('.ctrl-row')?.querySelector('.ctrl-label-line span:last-child');
      if (lbl) lbl.textContent = fmtNum(state.constC);
      draw();
    });

    controlsEl.querySelector('#sub-opt-xray')?.addEventListener('change', (e) => {
      state.showXrayCard = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#sub-opt-hints')?.addEventListener('change', (e) => {
      state.showHints = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#sub-opt-fcurve')?.addEventListener('change', (e) => {
      state.showAntiderivBeforeFinal = e.target.checked;
      draw();
    });
  }

  // Initial mount
  renderControls();
  resize();

  return {
    viewportAdapter: {
      wheelBehavior: 'scroll',
      screenToWorld: (sx, sy) => ({ x: sx / state.fontScale, y: (sy + scrollY) / state.fontScale }),
      worldToScreen: (wx, wy) => ({ x: wx * state.fontScale, y: wy * state.fontScale - scrollY }),
      zoomAt: (_sx, sy, factor) => setZoomScale(state.fontScale * factor, sy),
      panBy: (_dx, dy) => {
        if (maxScrollY <= 0) return;
        scrollY = Math.max(0, Math.min(maxScrollY, scrollY - dy));
        draw();
        onViewportChange?.();
      },
      panZoom: (_prevX, prevY, _curX, curY, factor) => {
        setZoomScale(state.fontScale * factor, curY, prevY - curY);
      },
      resetView: () => {
        state.fontScale = 1.0;
        scrollY = 0;
        syncZoomSliderOnly();
        draw();
        onViewportChange?.();
      },
      getZoomPercent: () => Math.round(state.fontScale * 100),
      isTransformed: () => Math.abs(state.fontScale - 1.0) > 0.015,
    },
    onResize: resize,
    onEnvChange: () => {
      renderControls();
      draw();
    },
    onKeyDown: (e) => {
      if (e.code === 'Space' || e.key === 'ArrowRight') {
        e.preventDefault();
        stepNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPrev();
      } else if (e.key.toLowerCase() === 'r') {
        stepReset();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        toggleColorXray();
      }
    },
    getState: () => ({ ...state }),
    setState: (saved) => {
      stopAutoPlay();
      if (saved && typeof saved === 'object') {
        Object.assign(state, saved);
        cachedAnalysisKey = null;
        scrollY = 0;
        renderControls();
        draw();
      }
    },
    destroy: () => {
      stopAutoPlay();
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
