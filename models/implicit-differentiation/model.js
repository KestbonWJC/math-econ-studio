// models/implicit-differentiation/model.js
// Unit 12: Implicit & Logarithmic Differentiation Interactive Teaching Studio
// - Core pedagogical focus: y is an independent function y = f(x), forming an inner layer
//   of composite functions such as y² = [f(x)]², sin(y) = sin(f(x)), e^y = e^(f(x)), ln(y) = ln(f(x)).
// - Zero-spoiler progressive step-by-step algebra reveal (always resets to Step 0 on problem switch!)
// - Live y ↔ f(x) X-Ray Toggle (hotkey F or header pill)
// - Step-aware "Composite Layer Anatomy" (剥洋葱外层×内层拆解卡) that never spoils unrevealed steps
// - Full coverage of Unit 12 Examples 12.1–12.9, Activities 12.1–12.4, Exercises 12.1–12.3 + Custom Equation Solver
// - Optional Split View with Marching-Squares Implicit Curve Plotter, Branch Switcher & Tangent Probe

import { getPalette, getLang } from '../../core/theme-i18n.js';
import {
  UNIT12_LIBRARY,
  getUnit12LessonById,
  differentiateImplicitEquation,
  evalAstXY,
  numericalImplicitSlope,
  fmtNum,
} from '../../core/symbolic-implicit.js';

const CUSTOM_EQS_KEY = 'mathecon_implicit_diff_custom_v1';

const TAB_DEFS = [
  { id: 'concept', en: '12.1 Concept', bi: '12.1 概念分支' },
  { id: 'implicit', en: '12.1.1 Implicit', bi: '12.1.1 隐函数' },
  { id: 'logdiff', en: '12.1.2 Log Diff', bi: '12.1.2 对数求导' },
  { id: 'exercises', en: 'Ex 12.1–12.3', bi: '习题 12.1–12.3' },
  { id: 'custom', en: 'Custom Eq', bi: '自定义方程' },
];

const CUSTOM_SAMPLES = [
  { label: 'x² + y² = 25', eq: 'x^2 + y^2 = 25' },
  { label: 'y² + sin(y) = x²', eq: 'y^2 + sin(y) = x^2' },
  { label: 'x³ + y³ = 3xy', eq: 'x^3 + y^3 = 3*x*y' },
  { label: 'cos(y) + xy = 2', eq: 'cos(y) + x*y = 2' },
  { label: 'e^y + y² = 4x', eq: 'e^y + y^2 = 4*x' },
];

const KEYPAD_KEYS = [
  { label: 'y', insert: 'y', back: 0 },
  { label: 'y²', insert: 'y^2', back: 0 },
  { label: 'y³', insert: 'y^3', back: 0 },
  { label: 'xy', insert: 'x*y', back: 0 },
  { label: 'sin(y)', insert: 'sin(y)', back: 0 },
  { label: 'cos(y)', insert: 'cos(y)', back: 0 },
  { label: 'e^y', insert: 'e^y', back: 0 },
  { label: 'ln(y)', insert: 'ln(y)', back: 0 },
  { label: 'x²', insert: 'x^2', back: 0 },
  { label: 'x³', insert: 'x^3', back: 0 },
  { label: ' = ', insert: ' = ', back: 0 },
  { label: ' + ', insert: ' + ', back: 0 },
];

const TRIG_FUNCS = new Set(['sin', 'cos', 'tan', 'cot', 'sec', 'cosec']);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function loadCustomEqs() {
  try {
    const raw = localStorage.getItem(CUSTOM_EQS_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomEqs(list) {
  try {
    localStorage.setItem(CUSTOM_EQS_KEY, JSON.stringify(list));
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
// High-DPI Canvas Mathematical Typesetting Engine (x, y, f(x), dy/dx, f'(x), =, d/dx[...], piecewise)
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

function needsParensRender(child, parentOp, isRight = false, xray = false) {
  if (!child) return false;
  if (parentOp === '^') {
    if (isRight) return false;
    if (xray && child.kind === 'varY') return false; // handled with square brackets [f(x)]^2
    return child.kind === 'bin' || child.kind === 'neg' || child.kind === 'diff';
  }
  if (parentOp === '*') {
    if (child.kind === 'bin' && (child.op === '+' || child.op === '-')) return true;
    if (isRight && child.kind === 'neg') return true;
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

function canOmitMulDot(left, right, xray = false) {
  if (!left || !right) return false;
  if (right.kind === 'neg' || right.kind === 'diff' || left.kind === 'diff') return false;
  if (right.kind === 'dydx' || left.kind === 'dydx') return false;
  if (left.kind === 'num') {
    if (right.kind === 'num') return false;
    if (right.kind === 'bin' && right.op === '/') return false;
    if (right.kind === 'varY' && xray) return false;
    return (
      right.kind === 'var' ||
      right.kind === 'varY' ||
      right.kind === 'const' ||
      right.kind === 'param' ||
      right.kind === 'call' ||
      (right.kind === 'bin' && (right.op === '^' || right.op === '*'))
    );
  }
  if (left.kind === 'var' && right.kind === 'varY' && !xray) return true;
  if (left.kind === 'var' && right.kind === 'call') return true;
  if (left.kind === 'varY' && !xray && right.kind === 'call') return true;
  return false;
}

function measureMath(ctx, node, size, opts = {}) {
  const { xray = false } = opts;
  if (!node) return { w: 0, ascent: size * 0.75, descent: size * 0.25 };

  const mTxt = (txt, sz = size, italic = false, bold = false) => {
    ctx.font = mathFont(sz, italic, bold);
    return { w: ctx.measureText(txt).width, ascent: sz * 0.72, descent: sz * 0.24 };
  };

  if (node.kind === 'num') return mTxt(fmtNum(node.value));
  if (node.kind === 'const') return mTxt(node.symbol, size, node.symbol === 'e');
  if (node.kind === 'var') return mTxt('x', size, true);
  if (node.kind === 'param') return mTxt(node.name, size, true);

  if (node.kind === 'varY') {
    if (xray) {
      const m = mTxt('f(x)', size, true, true);
      return { w: m.w + 10, ascent: m.ascent + 3, descent: m.descent + 3 };
    }
    const m = mTxt('y', size, true, !!opts.highlightY);
    return opts.highlightY
      ? { w: m.w + 8, ascent: m.ascent + 2, descent: m.descent + 2 }
      : m;
  }

  if (node.kind === 'dydx') {
    if (xray) {
      const m = mTxt("f'(x)", size, true, true);
      return { w: m.w + 10, ascent: m.ascent + 3, descent: m.descent + 3 };
    }
    const subSz = Math.max(11, size * 0.78);
    const dyM = mTxt('dy', subSz, true, true);
    const dxM = mTxt('dx', subSz, true, true);
    const w = Math.max(dyM.w, dxM.w) + 10;
    const barMid = size * 0.28;
    const ascent = barMid + 3 + dyM.ascent + dyM.descent;
    const descent = Math.max(size * 0.28, 3 + dxM.ascent + dxM.descent - barMid);
    return { w, ascent, descent };
  }

  if (node.kind === 'text') {
    ctx.font = `700 ${(size * 0.92).toFixed(1)}px "Times New Roman", -apple-system, "PingFang SC", serif`;
    return { w: ctx.measureText(node.text).width, ascent: size * 0.72, descent: size * 0.24 };
  }

  if (node.kind === 'pm') {
    const pm = mTxt('± ', size);
    const inner = measureMath(ctx, node.arg, size, opts);
    return { w: pm.w + inner.w, ascent: Math.max(pm.ascent, inner.ascent), descent: Math.max(pm.descent, inner.descent) };
  }

  if (node.kind === 'eq') {
    const lM = measureMath(ctx, node.left, size, opts);
    const rM = measureMath(ctx, node.right, size, opts);
    const eqW = mTxt('  =  ', size).w;
    return {
      w: lM.w + eqW + rM.w,
      ascent: Math.max(lM.ascent, rM.ascent, size * 0.72),
      descent: Math.max(lM.descent, rM.descent, size * 0.24),
    };
  }

  if (node.kind === 'multiline') {
    const lineGap = 10;
    let maxW = 0;
    let totalH = 0;
    node.lines.forEach((ln, idx) => {
      const m = measureMath(ctx, ln, size * 0.94, opts);
      maxW = Math.max(maxW, m.w);
      totalH += m.ascent + m.descent + (idx > 0 ? lineGap : 0);
    });
    return { w: maxW, ascent: totalH / 2, descent: totalH / 2 };
  }

  if (node.kind === 'piecewise') {
    const lhsM = measureMath(ctx, node.lhs, size, opts);
    const eqW = mTxt(' = ', size).w;
    const braceW = size * 0.65;
    const subSz = size * 0.92;
    const gap = 8;
    let maxExprW = 0;
    let maxCondW = 0;
    let totalH = 0;
    node.clauses.forEach((c, idx) => {
      const em = measureMath(ctx, c.expr, subSz, opts);
      ctx.font = `600 ${(subSz * 0.8).toFixed(1)}px "Times New Roman", -apple-system, sans-serif`;
      const cw = ctx.measureText(c.cond).width;
      maxExprW = Math.max(maxExprW, em.w);
      maxCondW = Math.max(maxCondW, cw);
      totalH += Math.max(subSz * 1.15, em.ascent + em.descent) + (idx > 0 ? gap : 0);
    });
    const colGap = 20;
    return {
      w: lhsM.w + eqW + braceW + 6 + maxExprW + colGap + maxCondW,
      ascent: Math.max(lhsM.ascent, totalH / 2),
      descent: Math.max(lhsM.descent, totalH / 2),
    };
  }

  if (node.kind === 'neg') {
    const minus = mTxt('−', size);
    const wrap = needsParensRender(node.arg, 'neg', false, xray);
    const inner = measureMath(ctx, node.arg, size, opts);
    const pw = wrap ? mTxt('(', size).w * 2 : 0;
    return {
      w: minus.w + pw + inner.w,
      ascent: Math.max(minus.ascent, inner.ascent),
      descent: Math.max(minus.descent, inner.descent),
    };
  }

  if (node.kind === 'diff') {
    const subSz = size * 0.74;
    const dM = mTxt('d', subSz, true, true);
    const dxM = mTxt('dx', subSz, true, true);
    const fracW = Math.max(dM.w, dxM.w) + 6;
    const fracAsc = dM.ascent + dM.descent + 4 + size * 0.26;
    const fracDesc = dxM.ascent + dxM.descent + 3 - size * 0.26;
    const inner = measureMath(ctx, node.arg, size, opts);
    const brkW = size * 0.32;
    return {
      w: fracW + 4 + brkW + 4 + inner.w + 4 + brkW,
      ascent: Math.max(fracAsc, inner.ascent + 3),
      descent: Math.max(fracDesc, inner.descent + 3),
    };
  }

  if (node.kind === 'call') {
    if (node.name === 'sqrt') {
      const inner = measureMath(ctx, node.arg, size * 0.94, opts);
      const radW = size * 0.62;
      return { w: radW + inner.w + 6, ascent: inner.ascent + 6, descent: Math.max(inner.descent, size * 0.24) };
    }
    const argM = measureMath(ctx, node.arg, size, opts);
    const pW = mTxt('(', size).w;
    if (node.name === 'asin' || node.name === 'acos' || node.name === 'atan') {
      const base = mTxt(node.name.slice(1), size);
      const sup = mTxt('−1', size * 0.65);
      return {
        w: base.w + sup.w + 1 + pW * 2 + argM.w + 2,
        ascent: Math.max(base.ascent, size * 0.44 + sup.ascent, argM.ascent + 2),
        descent: Math.max(base.descent, argM.descent + 2),
      };
    }
    const fnM = mTxt(node.name, size);
    return {
      w: fnM.w + 1 + pW * 2 + argM.w + 2,
      ascent: Math.max(fnM.ascent, argM.ascent + 2),
      descent: Math.max(fnM.descent, argM.descent + 2),
    };
  }

  if (node.kind === 'bin') {
    if (isTrigPowerNode(node)) {
      const fnM = mTxt(node.left.name, size);
      const supM = measureMath(ctx, node.right, size * 0.68, opts);
      const argM = measureMath(ctx, node.left.arg, size, opts);
      const pW = mTxt('(', size).w;
      return {
        w: fnM.w + supM.w + 1 + pW * 2 + argM.w + 2,
        ascent: Math.max(fnM.ascent, size * 0.42 + supM.ascent, argM.ascent + 2),
        descent: Math.max(fnM.descent, argM.descent + 2),
      };
    }

    if (node.op === '/') {
      const subSz = Math.max(11, size * 0.86);
      const numM = measureMath(ctx, node.left, subSz, opts);
      const denM = measureMath(ctx, node.right, subSz, opts);
      const barPad = 7;
      const w = Math.max(numM.w, denM.w) + barPad * 2;
      const barMid = size * 0.28;
      const gap = 4;
      return {
        w,
        ascent: barMid + gap + numM.descent + numM.ascent,
        descent: Math.max(size * 0.25, gap + denM.ascent + denM.descent - barMid),
      };
    }

    if (node.op === '^') {
      const bracketFx = xray && node.left.kind === 'varY';
      const wrapL = needsParensRender(node.left, '^', false, xray);
      const lM = measureMath(ctx, node.left, size, opts);
      const rM = measureMath(ctx, node.right, Math.max(10, size * 0.68), opts);
      const pw = bracketFx ? mTxt('[', size).w * 2 + 2 : (wrapL ? mTxt('(', size).w * 2 + 2 : 0);
      const lift = Math.max(size * 0.44, lM.ascent * 0.6);
      return {
        w: pw + lM.w + rM.w + 1,
        ascent: Math.max(lM.ascent, lift + rM.ascent),
        descent: Math.max(lM.descent, rM.descent - lift),
      };
    }

    const wrapL = needsParensRender(node.left, node.op, false, xray);
    const wrapR = needsParensRender(node.right, node.op, true, xray);
    const lM = measureMath(ctx, node.left, size, opts);
    const rM = measureMath(ctx, node.right, size, opts);
    const pW = mTxt('(', size).w;
    const lw = lM.w + (wrapL ? pW * 2 + 2 : 0);
    const rw = rM.w + (wrapR ? pW * 2 + 2 : 0);

    let opW = 0;
    if (node.op === '+') opW = mTxt(' + ', size).w;
    else if (node.op === '-') opW = mTxt(' − ', size).w;
    else if (node.op === '*') {
      opW = canOmitMulDot(node.left, node.right, xray) ? (node.left.kind === 'var' && node.right.kind === 'call' ? size * 0.18 : 1.5) : mTxt(' · ', size).w;
    }
    return {
      w: lw + opW + rw,
      ascent: Math.max(lM.ascent + (wrapL ? 2 : 0), rM.ascent + (wrapR ? 2 : 0), size * 0.72),
      descent: Math.max(lM.descent + (wrapL ? 2 : 0), rM.descent + (wrapR ? 2 : 0), size * 0.24),
    };
  }
  return { w: 0, ascent: size * 0.72, descent: size * 0.24 };
}

function drawTallParen(ctx, isLeft, x, baselineY, ascent, descent, size, color) {
  const h = ascent + descent;
  if (h < size * 1.48) {
    ctx.save();
    ctx.font = mathFont(size, false, false);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(isLeft ? '(' : ')', x, baselineY);
    const w = ctx.measureText(isLeft ? '(' : ')').width;
    ctx.restore();
    return w;
  }
  const w = size * 0.34;
  const topY = baselineY - ascent;
  const botY = baselineY + descent;
  const midY = (topY + botY) / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.3, size * 0.075);
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isLeft) {
    ctx.moveTo(x + w, topY + 1);
    ctx.quadraticCurveTo(x, midY, x + w, botY - 1);
  } else {
    ctx.moveTo(x, topY + 1);
    ctx.quadraticCurveTo(x + w, midY, x, botY - 1);
  }
  ctx.stroke();
  ctx.restore();
  return w + 1;
}

function drawMath(ctx, node, x, baselineY, size, pal, opts = {}) {
  if (!node) return 0;
  const {
    xray = false,
    color = pal.text,
    highlightY = false,
    highlightDydx = false,
  } = opts;
  const yColor = pal.aigc;
  const dydxColor = pal.danger;
  const diffColor = pal.warning;

  const putText = (txt, px, py, sz = size, italic = false, bold = false, col = color) => {
    ctx.save();
    ctx.font = mathFont(sz, italic, bold);
    ctx.fillStyle = col;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(txt, px, py);
    const w = ctx.measureText(txt).width;
    ctx.restore();
    return w;
  };

  if (node.kind === 'num') return putText(fmtNum(node.value), x, baselineY);
  if (node.kind === 'const') return putText(node.symbol, x, baselineY, size, node.symbol === 'e');
  if (node.kind === 'var') return putText('x', x, baselineY, size, true);
  if (node.kind === 'param') return putText(node.name, x, baselineY, size, true);

  if (node.kind === 'varY') {
    if (xray) {
      ctx.font = mathFont(size, true, true);
      const tw = ctx.measureText('f(x)').width;
      const boxW = tw + 10;
      const topY = baselineY - size * 0.78;
      const boxH = size * 1.08;
      ctx.save();
      ctx.fillStyle = hexToRgba(yColor, 0.16);
      ctx.strokeStyle = hexToRgba(yColor, 0.55);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(x, topY, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      putText('f(x)', x + 5, baselineY, size, true, true, yColor);
      return boxW;
    }
    if (highlightY) {
      ctx.font = mathFont(size, true, true);
      const tw = ctx.measureText('y').width;
      const boxW = tw + 8;
      const topY = baselineY - size * 0.74;
      const boxH = size * 1.04;
      ctx.save();
      ctx.fillStyle = hexToRgba(yColor, 0.14);
      ctx.strokeStyle = hexToRgba(yColor, 0.45);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x, topY, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      putText('y', x + 4, baselineY, size, true, true, yColor);
      return boxW;
    }
    return putText('y', x, baselineY, size, true, false, color);
  }

  if (node.kind === 'dydx') {
    const col = highlightDydx ? dydxColor : color;
    if (xray) {
      ctx.font = mathFont(size, true, true);
      const tw = ctx.measureText("f'(x)").width;
      const boxW = tw + 10;
      const topY = baselineY - size * 0.78;
      const boxH = size * 1.08;
      ctx.save();
      ctx.fillStyle = hexToRgba(dydxColor, 0.15);
      ctx.strokeStyle = hexToRgba(dydxColor, 0.52);
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(x, topY, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      putText("f'(x)", x + 5, baselineY, size, true, true, dydxColor);
      return boxW;
    }
    const subSz = Math.max(11, size * 0.78);
    ctx.font = mathFont(subSz, true, true);
    const dyW = ctx.measureText('dy').width;
    const dxW = ctx.measureText('dx').width;
    const w = Math.max(dyW, dxW) + 10;
    const barY = baselineY - size * 0.28;

    if (highlightDydx) {
      ctx.save();
      ctx.fillStyle = hexToRgba(dydxColor, 0.11);
      ctx.strokeStyle = hexToRgba(dydxColor, 0.35);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(x, barY - subSz - 3, w, subSz * 2.1 + 6, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    putText('dy', x + (w - dyW) / 2, barY - 4, subSz, true, true, col);
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(1.4, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(x + 2, barY);
    ctx.lineTo(x + w - 2, barY);
    ctx.stroke();
    ctx.restore();
    putText('dx', x + (w - dxW) / 2, barY + subSz * 0.84 + 2, subSz, true, true, col);
    return w;
  }

  if (node.kind === 'text') {
    const col = node.accent ? colorFromKey(node.accent, pal) : color;
    ctx.save();
    ctx.font = `700 ${(size * 0.92).toFixed(1)}px "Times New Roman", -apple-system, "PingFang SC", serif`;
    ctx.fillStyle = col;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(node.text, x, baselineY);
    const w = ctx.measureText(node.text).width;
    ctx.restore();
    return w;
  }

  if (node.kind === 'pm') {
    let cx = x;
    cx += putText('± ', cx, baselineY, size, false, true, pal.danger);
    cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, opts);
    return cx - x;
  }

  if (node.kind === 'eq') {
    let cx = x;
    cx += drawMath(ctx, node.left, cx, baselineY, size, pal, opts);
    cx += putText('  =  ', cx, baselineY, size, false, false, pal.muted);
    cx += drawMath(ctx, node.right, cx, baselineY, size, pal, opts);
    return cx - x;
  }

  if (node.kind === 'multiline') {
    const subSz = size * 0.94;
    const lineGap = 10;
    const ms = node.lines.map((ln) => measureMath(ctx, ln, subSz, opts));
    const totalH = ms.reduce((acc, m, i) => acc + m.ascent + m.descent + (i > 0 ? lineGap : 0), 0);
    let cy = baselineY - totalH / 2;
    let maxW = 0;
    node.lines.forEach((ln, idx) => {
      const m = ms[idx];
      const bY = cy + m.ascent;
      const w = drawMath(ctx, ln, x, bY, subSz, pal, opts);
      maxW = Math.max(maxW, w);
      cy += m.ascent + m.descent + lineGap;
    });
    return maxW;
  }

  if (node.kind === 'piecewise') {
    let cx = x;
    cx += drawMath(ctx, node.lhs, cx, baselineY, size, pal, opts);
    cx += putText(' = ', cx, baselineY, size, false, false, pal.muted);

    const subSz = size * 0.92;
    const gap = 8;
    const ems = node.clauses.map((c) => measureMath(ctx, c.expr, subSz, opts));
    let maxExprW = 0;
    const rowHs = ems.map((m) => {
      maxExprW = Math.max(maxExprW, m.w);
      return Math.max(subSz * 1.15, m.ascent + m.descent);
    });
    const totalH = rowHs.reduce((a, b) => a + b, 0) + gap * (node.clauses.length - 1);
    const braceW = size * 0.65;
    const topY = baselineY - totalH / 2 - 4;
    const botY = baselineY + totalH / 2 + 4;
    const midY = baselineY;

    // Draw crisp curly left brace {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, size * 0.08);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + braceW, topY);
    ctx.quadraticCurveTo(cx + braceW * 0.35, topY, cx + braceW * 0.35, topY + (midY - topY) * 0.55);
    ctx.quadraticCurveTo(cx + braceW * 0.35, midY, cx + 1, midY);
    ctx.quadraticCurveTo(cx + braceW * 0.35, midY, cx + braceW * 0.35, botY - (botY - midY) * 0.55);
    ctx.quadraticCurveTo(cx + braceW * 0.35, botY, cx + braceW, botY);
    ctx.stroke();
    ctx.restore();

    cx += braceW + 6;
    let cy = baselineY - totalH / 2;
    let maxCondW = 0;
    node.clauses.forEach((c, idx) => {
      const m = ems[idx];
      const rh = rowHs[idx];
      const bY = cy + rh / 2 + (m.ascent - m.descent) / 2;
      drawMath(ctx, c.expr, cx, bY, subSz, pal, opts);
      ctx.save();
      ctx.font = `600 ${(subSz * 0.8).toFixed(1)}px "Times New Roman", -apple-system, sans-serif`;
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(c.cond, cx + maxExprW + 20, bY);
      maxCondW = Math.max(maxCondW, ctx.measureText(c.cond).width);
      ctx.restore();
      cy += rh + gap;
    });
    return (cx + maxExprW + 20 + maxCondW) - x;
  }

  if (node.kind === 'neg') {
    let cx = x;
    cx += putText('−', cx, baselineY, size);
    const wrap = needsParensRender(node.arg, 'neg', false, xray);
    if (wrap) {
      const m = measureMath(ctx, node.arg, size, opts);
      cx += drawTallParen(ctx, true, cx, baselineY, m.ascent, m.descent, size, color);
      cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, opts);
      cx += drawTallParen(ctx, false, cx, baselineY, m.ascent, m.descent, size, color);
    } else {
      cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, opts);
    }
    return cx - x;
  }

  if (node.kind === 'diff') {
    const subSz = size * 0.74;
    ctx.font = mathFont(subSz, true, true);
    const dW = ctx.measureText('d').width;
    const dxW = ctx.measureText('dx').width;
    const fracW = Math.max(dW, dxW) + 6;
    const barY = baselineY - size * 0.26;

    putText('d', x + (fracW - dW) / 2, barY - 4, subSz, true, true, diffColor);
    ctx.save();
    ctx.strokeStyle = diffColor;
    ctx.lineWidth = Math.max(1.4, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(x + 1, barY);
    ctx.lineTo(x + fracW - 1, barY);
    ctx.stroke();
    ctx.restore();
    putText('dx', x + (fracW - dxW) / 2, barY + subSz * 0.82 + 2, subSz, true, true, diffColor);

    const innerM = measureMath(ctx, node.arg, size, opts);
    const brkW = size * 0.32;
    const topY = baselineY - innerM.ascent - 3;
    const botY = baselineY + innerM.descent + 3;
    const boxX = x + fracW + 4;
    const boxW = brkW + 4 + innerM.w + 4 + brkW;

    ctx.save();
    ctx.fillStyle = hexToRgba(diffColor, 0.08);
    ctx.beginPath();
    ctx.roundRect(boxX, topY - 1, boxW, botY - topY + 2, 5);
    ctx.fill();

    ctx.strokeStyle = diffColor;
    ctx.lineWidth = Math.max(1.6, size * 0.085);
    ctx.beginPath();
    ctx.moveTo(boxX + brkW, topY);
    ctx.lineTo(boxX + 2, topY);
    ctx.lineTo(boxX + 2, botY);
    ctx.lineTo(boxX + brkW, botY);
    const rX = boxX + boxW;
    ctx.moveTo(rX - brkW, topY);
    ctx.lineTo(rX - 2, topY);
    ctx.lineTo(rX - 2, botY);
    ctx.lineTo(rX - brkW, botY);
    ctx.stroke();
    ctx.restore();

    drawMath(ctx, node.arg, boxX + brkW + 4, baselineY, size, pal, opts);
    return (boxX + boxW) - x;
  }

  if (node.kind === 'call') {
    if (node.name === 'sqrt') {
      const innerSz = size * 0.94;
      const innerM = measureMath(ctx, node.arg, innerSz, opts);
      const radW = size * 0.62;
      const topY = baselineY - innerM.ascent - 4;
      const botY = baselineY + Math.max(innerM.descent, size * 0.16);
      const midY = baselineY - size * 0.22;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.4, size * 0.075);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 1, midY);
      ctx.lineTo(x + radW * 0.28, midY - 1);
      ctx.lineTo(x + radW * 0.56, botY);
      ctx.lineTo(x + radW, topY);
      ctx.lineTo(x + radW + innerM.w + 5, topY);
      ctx.stroke();
      ctx.restore();

      drawMath(ctx, node.arg, x + radW + 2, baselineY, innerSz, pal, opts);
      return radW + innerM.w + 6;
    }

    let cx = x;
    if (node.name === 'asin' || node.name === 'acos' || node.name === 'atan') {
      cx += putText(node.name.slice(1), cx, baselineY, size);
      cx += putText('−1', cx, baselineY - size * 0.44, size * 0.65);
    } else {
      cx += putText(node.name, cx, baselineY, size);
    }
    cx += 1;
    const argM = measureMath(ctx, node.arg, size, opts);
    cx += drawTallParen(ctx, true, cx, baselineY, argM.ascent, argM.descent, size, color);
    cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, opts);
    cx += drawTallParen(ctx, false, cx, baselineY, argM.ascent, argM.descent, size, color);
    return cx - x + 2;
  }

  if (node.kind === 'bin') {
    if (isTrigPowerNode(node)) {
      let cx = x;
      cx += putText(node.left.name, cx, baselineY, size);
      cx += drawMath(ctx, node.right, cx, baselineY - size * 0.42, size * 0.68, pal, opts);
      cx += 1;
      const argM = measureMath(ctx, node.left.arg, size, opts);
      cx += drawTallParen(ctx, true, cx, baselineY, argM.ascent, argM.descent, size, color);
      cx += drawMath(ctx, node.left.arg, cx, baselineY, size, pal, opts);
      cx += drawTallParen(ctx, false, cx, baselineY, argM.ascent, argM.descent, size, color);
      return cx - x + 2;
    }

    if (node.op === '/') {
      const subSz = Math.max(11, size * 0.86);
      const numM = measureMath(ctx, node.left, subSz, opts);
      const denM = measureMath(ctx, node.right, subSz, opts);
      const barPad = 7;
      const w = Math.max(numM.w, denM.w) + barPad * 2;
      const barY = baselineY - size * 0.28;
      const gap = 4;

      drawMath(ctx, node.left, x + (w - numM.w) / 2, barY - gap - numM.descent, subSz, pal, opts);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.3, size * 0.075);
      ctx.beginPath();
      ctx.moveTo(x + 2, barY);
      ctx.lineTo(x + w - 2, barY);
      ctx.stroke();
      ctx.restore();
      drawMath(ctx, node.right, x + (w - denM.w) / 2, barY + gap + denM.ascent, subSz, pal, opts);
      return w;
    }

    if (node.op === '^') {
      let cx = x;
      const bracketFx = xray && node.left.kind === 'varY';
      const wrapL = needsParensRender(node.left, '^', false, xray);
      const lM = measureMath(ctx, node.left, size, opts);
      if (bracketFx) {
        cx += putText('[', cx, baselineY, size, false, true, yColor);
        cx += drawMath(ctx, node.left, cx, baselineY, size, pal, opts);
        cx += putText(']', cx, baselineY, size, false, true, yColor);
      } else if (wrapL) {
        cx += drawTallParen(ctx, true, cx, baselineY, lM.ascent, lM.descent, size, color);
        cx += drawMath(ctx, node.left, cx, baselineY, size, pal, opts);
        cx += drawTallParen(ctx, false, cx, baselineY, lM.ascent, lM.descent, size, color);
      } else {
        cx += drawMath(ctx, node.left, cx, baselineY, size, pal, opts);
      }
      const lift = Math.max(size * 0.44, lM.ascent * 0.6);
      cx += drawMath(ctx, node.right, cx, baselineY - lift, Math.max(10, size * 0.68), pal, opts);
      return cx - x + 1;
    }

    let cx = x;
    const wrapL = needsParensRender(node.left, node.op, false, xray);
    const wrapR = needsParensRender(node.right, node.op, true, xray);
    const lM = measureMath(ctx, node.left, size, opts);
    const rM = measureMath(ctx, node.right, size, opts);

    if (wrapL) {
      cx += drawTallParen(ctx, true, cx, baselineY, lM.ascent, lM.descent, size, color);
      cx += drawMath(ctx, node.left, cx, baselineY, size, pal, opts);
      cx += drawTallParen(ctx, false, cx, baselineY, lM.ascent, lM.descent, size, color);
    } else {
      cx += drawMath(ctx, node.left, cx, baselineY, size, pal, opts);
    }

    if (node.op === '+') cx += putText(' + ', cx, baselineY, size);
    else if (node.op === '-') cx += putText(' − ', cx, baselineY, size);
    else if (node.op === '*') {
      if (canOmitMulDot(node.left, node.right, xray)) {
        cx += node.left.kind === 'var' && node.right.kind === 'call' ? size * 0.18 : 1.5;
      } else {
        cx += putText(' · ', cx, baselineY, size);
      }
    }

    if (wrapR) {
      cx += drawTallParen(ctx, true, cx, baselineY, rM.ascent, rM.descent, size, color);
      cx += drawMath(ctx, node.right, cx, baselineY, size, pal, opts);
      cx += drawTallParen(ctx, false, cx, baselineY, rM.ascent, rM.descent, size, color);
    } else {
      cx += drawMath(ctx, node.right, cx, baselineY, size, pal, opts);
    }
    return cx - x;
  }
  return 0;
}

// ============================================================
// Helper: Snap a point (x, y) onto an implicit curve F(x, y) = 0
// ============================================================

function snapToImplicitCurve(eqAst, xInit, yInit, xRange, yRange) {
  if (!eqAst) return { x: xInit, y: yInit };
  let x = xInit;
  let y = yInit;
  const h = 1e-4;
  for (let iter = 0; iter < 12; iter++) {
    const f = evalAstXY(eqAst, x, y);
    if (!Number.isFinite(f)) break;
    if (Math.abs(f) < 1e-7) break;
    const fx = (evalAstXY(eqAst, x + h, y) - evalAstXY(eqAst, x - h, y)) / (2 * h);
    const fy = (evalAstXY(eqAst, x, y + h) - evalAstXY(eqAst, x, y - h)) / (2 * h);
    const grad2 = fx * fx + fy * fy;
    if (!Number.isFinite(grad2) || grad2 < 1e-10) break;
    const step = Math.max(-0.5, Math.min(0.5, f / grad2));
    x -= step * fx;
    y -= step * fy;
  }
  if (
    Number.isFinite(x) && Number.isFinite(y) &&
    x >= xRange[0] - 0.5 && x <= xRange[1] + 0.5 &&
    y >= yRange[0] - 0.5 && y <= yRange[1] + 0.5 &&
    Math.abs(evalAstXY(eqAst, x, y)) < 0.05
  ) {
    return { x, y };
  }
  return null;
}

function computeCrispDpr() {
  const raw = window.devicePixelRatio || 2;
  return raw <= 1 ? 2 : Math.min(raw, 3);
}

function wrapTextLines(ctx, text, maxW, maxLines = 3) {
  const str = String(text || '');
  if (!str) return [];
  if (ctx.measureText(str).width <= maxW || maxW < 40) return [str];

  const lines = [];
  let cur = '';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const next = cur + ch;
    if (ctx.measureText(next).width > maxW && cur.length > 0) {
      // Try breaking cleanly on a space for English words if one exists near the end
      const lastSpace = cur.lastIndexOf(' ');
      if (lastSpace > cur.length * 0.55 && /[a-zA-Z0-9]/.test(ch)) {
        lines.push(cur.slice(0, lastSpace).trimEnd());
        cur = cur.slice(lastSpace + 1) + ch;
      } else {
        lines.push(cur.trimEnd());
        cur = ch === ' ' ? '' : ch;
      }
      if (lines.length === maxLines - 1) {
        let rest = (cur + str.slice(i + 1)).trimStart();
        while (rest.length > 4 && ctx.measureText(rest + '…').width > maxW) {
          rest = rest.slice(0, -1);
        }
        lines.push(ctx.measureText(rest).width > maxW ? rest + '…' : rest);
        return lines;
      }
    } else {
      cur = next;
    }
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}

// ============================================================
// Model Plugin Factory
// ============================================================

export function createModel({ stageEl, controlsEl, toast, pushModelUndo, onViewportChange }) {
  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  stageEl.appendChild(canvas);
  const ctx = canvas.getContext('2d');

  const ZOOM_MIN = 0.55;
  const ZOOM_MAX = 2.4;

  let width = 800;
  let height = 560;
  let dpr = computeCrispDpr();

  let customEqs = loadCustomEqs();
  let autoPlayTimer = null;
  let scrollY = 0;
  let maxScrollY = 0;
  let draggingScroll = false;
  let draggingCurve = false;
  let dragStartY = 0;
  let dragStartScrollY = 0;
  let pointerMoved = false;

  // Hit-test rects computed each draw()
  let nextCardRect = null;
  let xrayPillRect = null;
  let lastGraphRect = null;

  const state = {
    tab: 'implicit', // 'concept' | 'implicit' | 'logdiff' | 'exercises' | 'custom'
    lessonId: 'ex-12-4', // Default to Example 12.4 (y² − x = 0): core Chain Rule demo!
    customEq: 'y^2 + sin(y) = x^2',
    visibleStep: 0, // ALWAYS starts at 0 so the answer NEVER pops out!
    xrayFx: false, // Toggle y ↔ f(x) and dy/dx ↔ f'(x) globally
    viewMode: 'board', // 'board' | 'split'
    showAnatomyCard: true,
    showHints: true,
    showTangentOnGraph: true,
    branchMode: 'all', // used by Example 12.2 / Activity 12.1
    probePoint: { x: 1, y: 1 },
    fontScale: 1.0,
  };

  let cachedCustomStr = null;
  let cachedCustomLesson = null;

  function getActiveLesson() {
    if (state.tab === 'custom') {
      if (cachedCustomStr === state.customEq && cachedCustomLesson) return cachedCustomLesson;
      cachedCustomStr = state.customEq;
      cachedCustomLesson = differentiateImplicitEquation(state.customEq);
      return cachedCustomLesson;
    }
    return getUnit12LessonById(state.lessonId);
  }

  function snapState() {
    return JSON.parse(JSON.stringify(state));
  }

  function applyWithUndo(mutator) {
    const before = snapState();
    mutator();
    const after = snapState();
    if (pushModelUndo) pushModelUndo(before, after);
  }

  function stopAutoPlay() {
    if (autoPlayTimer) {
      clearInterval(autoPlayTimer);
      autoPlayTimer = null;
    }
  }

  function resize() {
    const rect = stageEl.getBoundingClientRect();
    width = Math.max(260, Math.round(rect.width));
    height = Math.max(220, Math.round(rect.height));
    dpr = computeCrispDpr();
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    draw();
  }

  function syncZoomSliderOnly() {
    const slider = controlsEl.querySelector('#id-font-scale');
    if (slider) {
      slider.value = String(Number(state.fontScale.toFixed(2)));
      const span = slider.closest('.ctrl-row')?.querySelector('.ctrl-label-line span:last-child');
      if (span) span.textContent = `${Math.round(state.fontScale * 100)}%`;
    }
  }

  function setZoomScale(nextScale, focalY = height * 0.5, extraScrollDelta = 0) {
    const prevScale = state.fontScale || 1;
    const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextScale));
    const ratio = clamped / prevScale;
    const anchorY = Number.isFinite(focalY) ? Math.max(0, Math.min(height, focalY)) : height * 0.5;
    state.fontScale = clamped;
    scrollY = Math.max(0, (scrollY + anchorY) * ratio - anchorY + extraScrollDelta);
    syncZoomSliderOnly();
    draw();
    onViewportChange?.();
  }

  // ---------- Select Lesson / Reset to Step 0 (Zero Spoilers!) ----------

  function selectLesson(id) {
    stopAutoPlay();
    const lesson = getUnit12LessonById(id);
    applyWithUndo(() => {
      state.tab = lesson.tab;
      state.lessonId = lesson.id;
      state.visibleStep = 0; // Never pop the answer!
      state.branchMode = lesson.defaultBranchMode || 'all';
      if (lesson.curve?.defaultPoint) {
        state.probePoint = { ...lesson.curve.defaultPoint };
      }
      // For concept/branch activities (12.2, Act 12.1, Act 12.2), split graph is extra helpful if user already uses split
    });
    scrollY = 0;
    renderControls();
    draw();
  }

  function setCustomEquation(eqStr) {
    stopAutoPlay();
    applyWithUndo(() => {
      state.tab = 'custom';
      state.customEq = eqStr;
      state.visibleStep = 0; // Never pop the answer!
      cachedCustomStr = null;
      const lesson = getActiveLesson();
      if (lesson.curve?.defaultPoint) {
        state.probePoint = { ...lesson.curve.defaultPoint };
      }
    });
    scrollY = 0;
    renderControls();
    draw();
  }

  // ---------- Step Navigation ----------

  function stepNext() {
    const lesson = getActiveLesson();
    const maxIdx = Math.max(0, (lesson.steps?.length || 1) - 1);
    if (state.visibleStep < maxIdx) {
      state.visibleStep++;
      syncStepControlsOnly();
      draw();
      // Auto-scroll smoothly so the newly revealed step card is fully visible
      if (maxScrollY > 0) {
        scrollY = maxScrollY;
        draw();
      }
    } else {
      stopAutoPlay();
      syncStepControlsOnly();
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
    scrollY = 0;
    syncStepControlsOnly();
    draw();
  }

  function stepShowAll() {
    stopAutoPlay();
    const lesson = getActiveLesson();
    state.visibleStep = Math.max(0, (lesson.steps?.length || 1) - 1);
    syncStepControlsOnly();
    draw();
    scrollY = maxScrollY;
    draw();
  }

  function toggleXray() {
    state.xrayFx = !state.xrayFx;
    const btn = controlsEl.querySelector('#id-xray-toggle');
    if (btn) btn.classList.toggle('active', state.xrayFx);
    renderControls();
    draw();
  }

  function toggleAutoPlay() {
    if (autoPlayTimer) {
      stopAutoPlay();
      syncStepControlsOnly();
      return;
    }
    const lesson = getActiveLesson();
    const maxIdx = Math.max(0, (lesson.steps?.length || 1) - 1);
    if (state.visibleStep >= maxIdx) {
      state.visibleStep = 0;
      scrollY = 0;
      draw();
    }
    syncStepControlsOnly();
    autoPlayTimer = setInterval(() => {
      const l = getActiveLesson();
      const m = Math.max(0, (l.steps?.length || 1) - 1);
      if (state.visibleStep < m) {
        stepNext();
      } else {
        stopAutoPlay();
        syncStepControlsOnly();
      }
    }, 1800);
    syncStepControlsOnly();
  }

  // ---------- Canvas Drawing: Step-by-Step Derivation Board (Full-Bleed Responsive Reflow) ----------

  function drawBoard(boardX, boardY, boardW, boardH, lesson, pal, en) {
    nextCardRect = null;
    xrayPillRect = null;

    ctx.save();
    ctx.beginPath();
    ctx.rect(boardX, boardY, boardW, boardH);
    ctx.clip();

    const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, state.fontScale || 1));
    const uiZ = Math.max(0.68, Math.min(1.85, z));

    const pad = Math.round(Math.max(8, Math.min(22, boardW * 0.022 * Math.max(0.75, Math.min(1.2, uiZ)))));
    const cardW = Math.max(180, boardW - pad * 2);
    const cardGap = Math.round(Math.max(6, 10 * uiZ));
    const innerPadX = Math.round(Math.max(12, 16 * uiZ));
    const baseMathSz = Math.round(Math.max(15, Math.min(23, boardW * 0.026)) * z);

    const badgeFontPx = Math.max(9.5, 11.5 * uiZ);
    const titleFontPx = Math.max(10, 12.5 * uiZ);
    const titleLineH = Math.round(titleFontPx * 1.42);
    const hintFontPx = Math.max(9.5, 11.5 * uiZ);
    const hintLineH = Math.round(hintFontPx * 1.38);
    const pillH = Math.round(Math.max(17, 21 * uiZ));
    const topRowH = pillH + Math.round(6 * uiZ);

    if (lesson.error || !lesson.steps?.length) {
      ctx.fillStyle = pal.card;
      ctx.strokeStyle = pal.danger;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(boardX + pad, boardY + pad, cardW, Math.round(110 * uiZ), 14);
      ctx.fill();
      ctx.stroke();

      ctx.font = `800 ${(15 * uiZ).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      ctx.fillStyle = pal.danger;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(en ? '⚠️ Equation Parse Error' : '⚠️ 隐函数方程格式有误', boardX + pad + innerPadX, boardY + pad + Math.round(18 * uiZ));

      ctx.font = `600 ${(13 * uiZ).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      ctx.fillStyle = pal.muted;
      ctx.fillText(String(lesson.error || 'Use format: LHS = RHS (e.g. y^2 - x = 0)'), boardX + pad + innerPadX, boardY + pad + Math.round(48 * uiZ));
      ctx.restore();
      maxScrollY = 0;
      scrollY = 0;
      return;
    }

    const totalSteps = lesson.steps.length;
    const activeMax = Math.max(0, Math.min(state.visibleStep, totalSteps - 1));

    // Pre-measure every block so cards ALWAYS span 100% width and wrap cleanly at any zoom
    const layout = [];
    let curY = pad;

    // Top Lesson Header Banner
    const bannerTitlePx = Math.max(11, 13.5 * Math.min(1.5, uiZ));
    const bannerSubPx = Math.max(9.5, 11 * Math.min(1.4, uiZ));
    const bannerH = Math.round(Math.max(44, 52 * Math.min(1.45, uiZ)));
    layout.push({ kind: 'banner', y: curY, h: bannerH, bannerTitlePx, bannerSubPx });
    curY += bannerH + cardGap;

    const maxTextW = Math.max(120, cardW - innerPadX * 2 - 4);

    // Step Cards 0..activeMax
    for (let i = 0; i <= activeMax; i++) {
      const st = lesson.steps[i];
      const useXray = state.xrayFx || !!st.forceXrayOnStep;
      const mOpts = { xray: useXray, highlightY: !!st.highlightY || useXray, highlightDydx: !!st.highlightDydx };
      const targetSz = st.isFinal ? baseMathSz * 1.08 : baseMathSz;
      const rawM = measureMath(ctx, st.ast, targetSz, mOpts);
      const availMathW = Math.max(100, cardW - innerPadX * 2 - 8);
      const fit = rawM.w > availMathW && rawM.w > 1 ? Math.max(0.45, availMathW / rawM.w) : 1;
      const effSz = targetSz * fit;
      const effM = fit < 1 ? measureMath(ctx, st.ast, effSz, mOpts) : rawM;

      ctx.font = `700 ${titleFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      const titleLines = wrapTextLines(ctx, en ? st.titleEn : st.titleBi, maxTextW, 3);
      const titleH = titleLines.length * titleLineH + Math.round(4 * uiZ);

      let hintLines = [];
      let hintH = 0;
      if (state.showHints && (st.hintBi || st.hintEn)) {
        ctx.font = `600 ${hintFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        hintLines = wrapTextLines(ctx, `💡 ${en ? st.hintEn : st.hintBi}`, maxTextW, 3);
        hintH = hintLines.length * hintLineH + Math.round(4 * uiZ);
      }

      const mathPadV = Math.round(Math.max(10, 16 * uiZ));
      const mathH = Math.max(Math.round(30 * uiZ), effM.ascent + effM.descent + mathPadV);
      const padTop = Math.round(Math.max(8, 10 * uiZ));
      const padBot = Math.round(Math.max(6, 8 * uiZ));
      const cardH = padTop + topRowH + titleH + mathH + hintH + padBot;

      layout.push({
        kind: 'step',
        index: i,
        step: st,
        useXray,
        mOpts,
        y: curY,
        h: cardH,
        effSz,
        effM,
        padTop,
        topRowH,
        titleLines,
        titleH,
        mathH,
        hintLines,
        hintH,
      });
      curY += cardH + cardGap;
    }

    // Clickable "Reveal Next Step" card if steps remain hidden
    if (activeMax < totalSteps - 1) {
      const ctaH = Math.round(Math.max(38, 46 * Math.min(1.5, uiZ)));
      layout.push({ kind: 'next_cta', y: curY, h: ctaH, nextIdx: activeMax + 1, totalSteps });
      curY += ctaH + cardGap;
    }

    const totalContentH = curY + pad;
    maxScrollY = Math.max(0, totalContentH - boardH);
    scrollY = Math.max(0, Math.min(scrollY, maxScrollY));

    ctx.save();
    ctx.translate(boardX, boardY - scrollY);

    for (const item of layout) {
      if (item.y + item.h < scrollY - 40 || item.y > scrollY + boardH + 40) continue;

      if (item.kind === 'banner') {
        const cx = pad;
        const cy = item.y;
        const btnH = Math.round(Math.max(22, 26 * Math.min(1.35, uiZ)));
        const btnY = cy + (item.h - btnH) / 2;
        ctx.save();
        ctx.fillStyle = pal.card;
        ctx.strokeStyle = pal.primary;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, item.h, 13);
        ctx.fill();
        ctx.stroke();

        // Right pills first so we know exact remaining width for title
        let rightX = cx + cardW - innerPadX * 0.8;
        const progTxt = `${activeMax + 1} / ${totalSteps}`;
        ctx.font = `800 ${(Math.max(10, 11.5 * Math.min(1.35, uiZ))).toFixed(1)}px -apple-system, sans-serif`;
        const progW = ctx.measureText(progTxt).width + 16;
        ctx.fillStyle = hexToRgba(pal.primary, 0.14);
        ctx.beginPath();
        ctx.roundRect(rightX - progW, btnY, progW, btnH, 8);
        ctx.fill();
        ctx.fillStyle = pal.primary;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(progTxt, rightX - progW / 2, btnY + btnH / 2);
        rightX -= progW + 8;

        // Clickable X-Ray Toggle Pill right on the canvas!
        const xrayTxt = state.xrayFx
          ? (en ? '🔬 f(x) X-Ray: ON' : '🔬 f(x) 透视：开')
          : (en ? '🔬 y ↔ f(x) X-Ray' : '🔬 y ↔ f(x) 透视');
        ctx.font = `800 ${(Math.max(9.5, 11 * Math.min(1.3, uiZ))).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        const xw = ctx.measureText(xrayTxt).width + 18;
        const rx = rightX - xw;
        ctx.fillStyle = state.xrayFx ? pal.aigc : hexToRgba(pal.aigc, 0.12);
        ctx.strokeStyle = pal.aigc;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(rx, btnY, xw, btnH, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = state.xrayFx ? '#FFFFFF' : pal.aigc;
        ctx.textAlign = 'center';
        ctx.fillText(xrayTxt, rx + xw / 2, btnY + btnH / 2);

        xrayPillRect = {
          x: boardX + rx,
          y: boardY + btnY - scrollY,
          w: xw,
          h: btnH,
        };

        // Lesson Title & Subtitle in remaining left space
        const maxTitleW = Math.max(80, rx - (cx + innerPadX) - 12);
        ctx.font = `800 ${item.bannerTitlePx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = pal.text;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        let displayTitle = en ? lesson.titleEn : lesson.titleBi;
        while (displayTitle.length > 6 && ctx.measureText(displayTitle).width > maxTitleW) {
          displayTitle = displayTitle.slice(0, -2) + '…';
        }
        ctx.fillText(displayTitle, cx + innerPadX, cy + item.h * 0.36);

        ctx.font = `600 ${item.bannerSubPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = pal.muted;
        let subTxt = en
          ? 'Core lens: y = f(x) is an inner composite function · Space = Next · Pinch / ⌘± = Zoom'
          : '核心视角：y = f(x) 为复合内层 · 空格下一步 · 双指捏合 / ⌘± 矢量缩放';
        while (subTxt.length > 6 && ctx.measureText(subTxt).width > maxTitleW) {
          subTxt = subTxt.slice(0, -2) + '…';
        }
        ctx.fillText(subTxt, cx + innerPadX, cy + item.h * 0.72);

        ctx.restore();
        continue;
      }

      if (item.kind === 'next_cta') {
        const cx = pad;
        const cy = item.y;
        const remaining = item.totalSteps - item.nextIdx;
        ctx.save();
        ctx.fillStyle = hexToRgba(pal.primary, 0.08);
        ctx.strokeStyle = pal.primary;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, item.h, 12);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = `800 ${(Math.max(11, 13 * Math.min(1.45, uiZ))).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = pal.primary;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let ctaTxt = en
          ? `▶  Click here or press Space to reveal Step ${item.nextIdx + 1} of ${item.totalSteps}  (${remaining} hidden)`
          : `▶  点击此处 或 按空格键，展开下一步（第 ${item.nextIdx + 1} / ${item.totalSteps} 步 · 还有 ${remaining} 步未揭晓）`;
        while (ctaTxt.length > 10 && ctx.measureText(ctaTxt).width > cardW - 24) {
          ctaTxt = ctaTxt.slice(0, -2) + '…';
        }
        ctx.fillText(ctaTxt, cx + cardW / 2, cy + item.h / 2);
        ctx.restore();

        nextCardRect = {
          x: boardX + cx,
          y: boardY + cy - scrollY,
          w: cardW,
          h: item.h,
        };
        continue;
      }

      // Render Step Card
      const st = item.step;
      const cx = pad;
      const cy = item.y;
      const isFinal = !!st.isFinal;
      const isLatest = item.index === activeMax;
      const accentCol = colorFromKey(st.ruleColor, pal);

      ctx.save();
      ctx.fillStyle = isFinal
        ? hexToRgba(pal.success, 0.07)
        : (isLatest && item.index > 0 ? hexToRgba(pal.primary, 0.04) : pal.card);
      ctx.strokeStyle = isFinal ? pal.success : (isLatest ? pal.primary : pal.cardBorder);
      ctx.lineWidth = isFinal ? 2.1 : (isLatest ? 1.8 : 1.2);
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, item.h, 13);
      ctx.fill();
      ctx.stroke();

      // Left vertical color bar
      ctx.fillStyle = accentCol;
      ctx.beginPath();
      ctx.roundRect(cx + 1.5, cy + 8, 4.5, item.h - 16, 2.5);
      ctx.fill();

      // Row 1: Step Badge + Optional X-Ray Badge + Stage Indicator
      let px = cx + innerPadX;
      const pillY = cy + item.padTop;
      const badgeTxt = en ? st.badgeEn : st.badgeBi;
      ctx.font = `800 ${badgeFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      const badgeW = ctx.measureText(badgeTxt).width + Math.round(14 * uiZ);
      ctx.fillStyle = isFinal ? pal.success : hexToRgba(accentCol, 0.15);
      ctx.beginPath();
      ctx.roundRect(px, pillY, badgeW, pillH, 7);
      ctx.fill();
      ctx.fillStyle = isFinal ? '#FFFFFF' : accentCol;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeTxt, px + Math.round(7 * uiZ), pillY + pillH / 2 + 0.5);
      px += badgeW + Math.round(8 * uiZ);

      if (item.useXray) {
        const xTag = en ? 'y = f(x) View' : 'y = f(x) 透视态';
        ctx.font = `700 ${(Math.max(9, 10.5 * uiZ)).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        const xtw = ctx.measureText(xTag).width + Math.round(12 * uiZ);
        if (px + xtw < cx + cardW - 12) {
          ctx.fillStyle = hexToRgba(pal.aigc, 0.13);
          ctx.beginPath();
          ctx.roundRect(px, pillY + 1, xtw, pillH - 2, 999);
          ctx.fill();
          ctx.fillStyle = pal.aigc;
          ctx.fillText(xTag, px + Math.round(6 * uiZ), pillY + pillH / 2);
          px += xtw + 6;
        }
      }

      if (isLatest && item.index > 0) {
        const newTag = en ? 'CURRENT STEP' : '当前步骤';
        ctx.font = `800 ${(Math.max(8.5, 10 * uiZ)).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        const ntw = ctx.measureText(newTag).width + Math.round(12 * uiZ);
        if (px + ntw < cx + cardW - 12) {
          ctx.fillStyle = hexToRgba(pal.primary, 0.13);
          ctx.beginPath();
          ctx.roundRect(cx + cardW - ntw - 12, pillY + 1, ntw, pillH - 2, 999);
          ctx.fill();
          ctx.fillStyle = pal.primary;
          ctx.textAlign = 'center';
          ctx.fillText(newTag, cx + cardW - ntw / 2 - 12, pillY + pillH / 2);
        }
      }

      // Row 2: Wrapped Algebraic Action Description (Never truncated!)
      const titleTop = cy + item.padTop + item.topRowH;
      ctx.font = `700 ${titleFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      ctx.fillStyle = pal.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      item.titleLines.forEach((line, idx) => {
        ctx.fillText(line, cx + innerPadX + 2, titleTop + (idx + 0.5) * titleLineH);
      });

      // Row 3: High-DPI Typeset Math Equation
      const mathTop = titleTop + item.titleH;
      const mathCenterY = mathTop + item.mathH / 2;
      const baselineY = mathCenterY + (item.effM.ascent - item.effM.descent) / 2;
      const mathStartX = cx + innerPadX + 4;

      drawMath(ctx, st.ast, mathStartX, baselineY, item.effSz, pal, {
        ...item.mOpts,
        color: pal.text,
      });

      // Row 4: Wrapped Pedagogical Hint / Common Trap Footer
      if (item.hintH > 0 && item.hintLines.length) {
        const hintTop = mathTop + item.mathH + Math.round(2 * uiZ);
        ctx.font = `600 ${hintFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = pal.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        item.hintLines.forEach((line, idx) => {
          ctx.fillText(line, cx + innerPadX + 2, hintTop + (idx + 0.5) * hintLineH);
        });
      }

      ctx.restore();
    }

    ctx.restore();

    // Scrollbar indicator
    if (maxScrollY > 4) {
      const trackH = boardH - 24;
      const thumbH = Math.max(28, trackH * (boardH / (boardH + maxScrollY)));
      const thumbY = boardY + 12 + (scrollY / maxScrollY) * (trackH - thumbH);
      ctx.save();
      ctx.fillStyle = hexToRgba(pal.muted, 0.36);
      ctx.beginPath();
      ctx.roundRect(boardX + boardW - 7, thumbY, 4, thumbH, 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- Canvas Drawing: Step-Aware Composite Layer X-Ray Anatomy Card ----------

  function drawAnatomyCard(x, y, w, maxH, lesson, pal, en) {
    const activeIdx = Math.max(0, Math.min(state.visibleStep, (lesson.steps?.length || 1) - 1));
    const currentStep = lesson.steps?.[activeIdx];
    const anatomyUnlocked = lesson.steps?.slice(0, activeIdx + 1).some((s) => s.unlockAnatomy) || false;
    const layers = lesson.layers || [];
    const maxLayers = Math.min(layers.length, 3);
    const playH = 114;
    const desiredH = 44 + maxLayers * 122 + playH + 14;
    const h = Math.min(maxH, Math.max(180, desiredH));

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.clip();

    // Header
    ctx.fillStyle = hexToRgba(pal.aigc, 0.12);
    ctx.fillRect(x, y, w, 34);
    ctx.font = '800 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.aigc;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(en ? '🧅 Composite Layer X-Ray (y = f(x))' : '🧅 复合层透视：y = f(x) 剥洋葱', x + 12, y + 17);

    let cy = y + 44;

    // Nested Onion Box for each y-layer in the current equation
    for (let i = 0; i < maxLayers; i++) {
      const ly = layers[i];
      const boxH = 112;
      if (cy + boxH > y + h - playH) break;

      ctx.save();
      // Outer shell box
      ctx.fillStyle = hexToRgba(pal.primary, 0.05);
      ctx.strokeStyle = hexToRgba(pal.primary, 0.35);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x + 10, cy, w - 20, boxH, 10);
      ctx.fill();
      ctx.stroke();

      // Term Title + Rule Tag (auto-truncate left title so it never crowds right rule tag)
      ctx.font = '700 10px -apple-system, "PingFang SC", sans-serif';
      const ruleTxt = en ? ly.ruleEn : ly.ruleBi;
      const ruleW = ctx.measureText(ruleTxt).width;
      ctx.fillStyle = pal.aigc;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(ruleTxt, x + w - 18, cy + 15);

      ctx.font = '800 12px "Times New Roman", -apple-system, serif';
      ctx.fillStyle = pal.text;
      ctx.textAlign = 'left';
      let titleTxt = state.xrayFx ? ly.xrayStr : `${ly.termStr} ≡ ${ly.xrayStr}`;
      const maxLeftW = Math.max(48, w - 42 - ruleW);
      if (ctx.measureText(titleTxt).width > maxLeftW) {
        titleTxt = state.xrayFx ? ly.xrayStr : ly.termStr;
        while (titleTxt.length > 4 && ctx.measureText(titleTxt + '…').width > maxLeftW) {
          titleTxt = titleTxt.slice(0, -1);
        }
        if (ctx.measureText(titleTxt).width > maxLeftW) titleTxt += '…';
      }
      ctx.fillText(titleTxt, x + 18, cy + 15);

      // Outer Layer Strip
      ctx.fillStyle = hexToRgba(pal.warning, 0.12);
      ctx.beginPath();
      ctx.roundRect(x + 16, cy + 28, w - 32, 22, 6);
      ctx.fill();
      ctx.font = '700 10.5px "Times New Roman", -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = pal.text;
      ctx.textAlign = 'left';
      let outerLine = en ? ly.outerEn : ly.outerBi;
      while (outerLine.length > 8 && ctx.measureText(outerLine).width > w - 44) outerLine = outerLine.slice(0, -3) + '…';
      ctx.fillText(outerLine, x + 22, cy + 39.5);

      // Inner Layer (y = f(x)) Strip
      ctx.fillStyle = hexToRgba(pal.aigc, 0.14);
      ctx.beginPath();
      ctx.roundRect(x + 22, cy + 54, w - 44, 22, 6);
      ctx.fill();
      ctx.fillStyle = pal.aigc;
      let innerLine = en ? ly.innerEn : ly.innerBi;
      while (innerLine.length > 8 && ctx.measureText(innerLine).width > w - 56) innerLine = innerLine.slice(0, -3) + '…';
      ctx.fillText(innerLine, x + 28, cy + 65.5);

      // Result Bar (LOCKED until differentiation step is revealed -> Zero Spoilers!)
      ctx.fillStyle = anatomyUnlocked ? hexToRgba(pal.danger, 0.12) : hexToRgba(pal.muted, 0.1);
      ctx.beginPath();
      ctx.roundRect(x + 16, cy + 81, w - 32, 24, 6);
      ctx.fill();

      ctx.font = '800 11.5px "Times New Roman", -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = anatomyUnlocked ? pal.danger : pal.muted;
      ctx.textAlign = 'center';
      const resTxt = anatomyUnlocked
        ? `⇒  ${state.xrayFx ? ly.resultFx : ly.resultY}`
        : (en ? '🔒 Reveal differentiation step to unlock' : '🔒 推进到求导步骤后自动揭晓结果');
      ctx.fillText(resTxt, x + w / 2, cy + 93.5);
      ctx.restore();

      cy += boxH + 10;
    }

    // Bottom: 4-Stage Implicit Differentiation Playbook
    const playY = cy + 6;
    if (playY + playH <= y + h + 8) {
      ctx.save();
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x + 12, playY - 4);
      ctx.lineTo(x + w - 12, playY - 4);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = '800 11px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = pal.primary;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(en ? '📋 4-Stage Algebra Playbook' : '📋 隐函数求导四步代数心法', x + 12, playY + 10);

      const stage = currentStep?.stage || 'given';
      const stages = [
        { match: ['given', 'spot_y'], en: '1. Spot y = f(x) inner layers', bi: '1. 透视：找全含 y = f(x) 的复合/乘积项' },
        { match: ['apply_ddx', 'differentiate'], en: '2. d/dx both sides (× dy/dx)', bi: '2. 求导：两边对 x 求导，含 y 必乘 dy/dx' },
        { match: ['group', 'factor'], en: '3. Group & factor out dy/dx', bi: '3. 变形：含 dy/dx 移左边，提取公因式' },
        { match: ['final'], en: '4. Divide to isolate dy/dx', bi: '4. 解出：两边除系数，得 dy/dx' },
      ];

      stages.forEach((sg, idx) => {
        const sy = playY + 24 + idx * 21;
        const active = sg.match.includes(stage);
        if (active) {
          ctx.fillStyle = pal.highlight;
          ctx.beginPath();
          ctx.roundRect(x + 8, sy - 1, w - 16, 19, 5);
          ctx.fill();
        }
        ctx.font = `${active ? '800' : '600'} 10.8px -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = active ? pal.text : pal.muted;
        ctx.fillText(en ? sg.en : sg.bi, x + 14, sy + 8.5);
      });
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- Canvas Drawing: Marching-Squares Implicit Curve Plotter ----------

  function drawImplicitGraph(gx, gy, gw, gh, lesson, pal, en) {
    lastGraphRect = { x: gx, y: gy, w: gw, h: gh };
    const curve = lesson.curve;
    if (!curve || !curve.eqAst) return;

    const [xMin, xMax] = curve.xRange || [-4.5, 4.5];
    const [yMin, yMax] = curve.yRange || [-4.5, 4.5];
    const toX = (x) => gx + ((x - xMin) / (xMax - xMin)) * gw;
    const toY = (y) => gy + gh - ((y - yMin) / (yMax - yMin)) * gh;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw, gh, 14);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.clip();

    // Grid lines
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = Math.ceil(xMin); i <= Math.floor(xMax); i++) {
      const px = toX(i);
      ctx.moveTo(px, gy); ctx.lineTo(px, gy + gh);
    }
    for (let j = Math.ceil(yMin); j <= Math.floor(yMax); j++) {
      const py = toY(j);
      ctx.moveTo(gx, py); ctx.lineTo(gx + gw, py);
    }
    ctx.stroke();

    // Coordinate Axes
    const ox = toX(0);
    const oy = toY(0);
    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (oy >= gy && oy <= gy + gh) { ctx.moveTo(gx, oy); ctx.lineTo(gx + gw, oy); }
    if (ox >= gx && ox <= gx + gw) { ctx.moveTo(ox, gy); ctx.lineTo(ox, gy + gh); }
    ctx.stroke();

    // Axis ticks
    ctx.font = '600 10px -apple-system, sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let i = Math.ceil(xMin); i <= Math.floor(xMax); i++) {
      if (i === 0) continue;
      const px = toX(i);
      if (px > gx + 14 && px < gx + gw - 14 && oy >= gy + 4 && oy <= gy + gh - 16) {
        ctx.fillText(String(i), px, oy + 4);
      }
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let j = Math.ceil(yMin); j <= Math.floor(yMax); j++) {
      if (j === 0) continue;
      const py = toY(j);
      if (py > gy + 14 && py < gy + gh - 14 && ox >= gx + 20 && ox <= gx + gw - 4) {
        ctx.fillText(String(j), ox - 5, py);
      }
    }

    // Plot implicit curve F(x, y) = 0 via Marching Squares
    const isSpecialBranchMode = (lesson.id === 'ex-12-2' || lesson.id === 'act-12-1') && state.branchMode !== 'all';
    const baseCurveColor = isSpecialBranchMode ? hexToRgba(pal.muted, 0.32) : pal.primary;
    const baseCurveWidth = isSpecialBranchMode ? 2.0 : 2.8;

    const cols = 104;
    const rows = 104;
    const vals = new Float64Array((cols + 1) * (rows + 1));
    for (let r = 0; r <= rows; r++) {
      const y = yMin + (r / rows) * (yMax - yMin);
      for (let c = 0; c <= cols; c++) {
        const x = xMin + (c / cols) * (xMax - xMin);
        vals[r * (cols + 1) + c] = evalAstXY(curve.eqAst, x, y);
      }
    }

    ctx.save();
    ctx.strokeStyle = baseCurveColor;
    ctx.lineWidth = baseCurveWidth;
    if (isSpecialBranchMode) ctx.setLineDash([5, 4]);
    ctx.lineCap = 'round';
    ctx.beginPath();

    const interp = (a, b, va, vb) => {
      const denom = vb - va;
      if (Math.abs(denom) < 1e-12) return 0.5;
      return Math.max(0, Math.min(1, -va / denom));
    };

    for (let r = 0; r < rows; r++) {
      const y0 = yMin + (r / rows) * (yMax - yMin);
      const y1 = yMin + ((r + 1) / rows) * (yMax - yMin);
      for (let c = 0; c < cols; c++) {
        const x0 = xMin + (c / cols) * (xMax - xMin);
        const x1 = xMin + ((c + 1) / cols) * (xMax - xMin);

        const v00 = vals[r * (cols + 1) + c];
        const v10 = vals[r * (cols + 1) + c + 1];
        const v11 = vals[(r + 1) * (cols + 1) + c + 1];
        const v01 = vals[(r + 1) * (cols + 1) + c];
        if (!Number.isFinite(v00) || !Number.isFinite(v10) || !Number.isFinite(v11) || !Number.isFinite(v01)) continue;
        // Skip huge asymptote jumps
        if (Math.max(Math.abs(v00), Math.abs(v10), Math.abs(v11), Math.abs(v01)) > 400) continue;

        const pts = [];
        if ((v00 > 0) !== (v10 > 0)) pts.push([x0 + interp(x0, x1, v00, v10) * (x1 - x0), y0]);
        if ((v10 > 0) !== (v11 > 0)) pts.push([x1, y0 + interp(y0, y1, v10, v11) * (y1 - y0)]);
        if ((v01 > 0) !== (v11 > 0)) pts.push([x0 + interp(x0, x1, v01, v11) * (x1 - x0), y1]);
        if ((v00 > 0) !== (v01 > 0)) pts.push([x0, y0 + interp(y0, y1, v00, v01) * (y1 - y0)]);

        if (pts.length === 2) {
          ctx.moveTo(toX(pts[0][0]), toY(pts[0][1]));
          ctx.lineTo(toX(pts[1][0]), toY(pts[1][1]));
        } else if (pts.length === 4) {
          ctx.moveTo(toX(pts[0][0]), toY(pts[0][1]));
          ctx.lineTo(toX(pts[1][0]), toY(pts[1][1]));
          ctx.moveTo(toX(pts[2][0]), toY(pts[2][1]));
          ctx.lineTo(toX(pts[3][0]), toY(pts[3][1]));
        }
      }
    }
    ctx.stroke();
    ctx.restore();

    // Special Overlay 1: Example 12.2 / Activity 12.1 Branch Highlights
    if (lesson.id === 'ex-12-2' || lesson.id === 'act-12-1') {
      const plotSqrtSeg = (a, b, sign, col) => {
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 3.4;
        ctx.beginPath();
        const steps = 160;
        for (let i = 0; i <= steps; i++) {
          const x = a + (i / steps) * (b - a);
          if (x < 0) continue;
          const y = sign * Math.sqrt(x);
          if (i === 0) ctx.moveTo(toX(x), toY(y));
          else ctx.lineTo(toX(x), toY(y));
        }
        ctx.stroke();
        ctx.restore();
      };

      const drawDot = (x, y, col, hollow = false) => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(toX(x), toY(y), 5.5, 0, Math.PI * 2);
        ctx.fillStyle = hollow ? pal.card : col;
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      };

      if (state.branchMode === 'pos') {
        plotSqrtSeg(0, xMax, 1, pal.primary);
      } else if (state.branchMode === 'neg') {
        plotSqrtSeg(0, xMax, -1, pal.danger);
      } else if (state.branchMode === 'piece2') {
        plotSqrtSeg(0, 4, 1, pal.aigc);
        plotSqrtSeg(4.001, xMax, -1, pal.aigc);
        // Vertical jump dashed guide at x = 4
        ctx.save();
        ctx.strokeStyle = hexToRgba(pal.aigc, 0.45);
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(toX(4), toY(2));
        ctx.lineTo(toX(4), toY(-2));
        ctx.stroke();
        ctx.restore();
        drawDot(4, 2, pal.aigc, false);
        drawDot(4, -2, pal.aigc, true);
      } else if (state.branchMode === 'piece3') {
        plotSqrtSeg(0, 1, 1, pal.success);
        plotSqrtSeg(1.001, 4, -1, pal.success);
        plotSqrtSeg(4.001, xMax, 1, pal.success);
        drawDot(1, 1, pal.success, false);
        drawDot(1, -1, pal.success, true);
        drawDot(4, -2, pal.success, false);
        drawDot(4, 2, pal.success, true);
      } else if (lesson.id === 'ex-12-2') {
        // Show vertical line test failure at x = 4!
        ctx.save();
        ctx.strokeStyle = hexToRgba(pal.danger, 0.65);
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(toX(4), gy);
        ctx.lineTo(toX(4), gy + gh);
        ctx.stroke();
        ctx.restore();
        drawDot(4, 2, pal.danger, false);
        drawDot(4, -2, pal.danger, false);
      }
    }

    // Special Overlay 2: Activity 12.2 Dual Points (1, 1) and (1, -1)
    const finalRevealed = state.visibleStep >= (lesson.steps?.length || 1) - 1;
    const allowSlopeReadout = finalRevealed || state.showTangentOnGraph;

    if (lesson.id === 'act-12-2' && curve.dualPoints) {
      const colors = [pal.primary, pal.danger];
      const tanCols = [pal.success, pal.warning];
      curve.dualPoints.forEach((pt, idx) => {
        const m = numericalImplicitSlope(curve.eqAst, pt.x, pt.y);
        if (allowSlopeReadout && Number.isFinite(m)) {
          const span = 1.4;
          ctx.save();
          ctx.strokeStyle = tanCols[idx];
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(toX(pt.x - span), toY(pt.y - m * span));
          ctx.lineTo(toX(pt.x + span), toY(pt.y + m * span));
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.fillStyle = colors[idx];
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(toX(pt.x), toY(pt.y), 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = '800 11px -apple-system, sans-serif';
        ctx.fillStyle = colors[idx];
        ctx.textAlign = 'left';
        ctx.fillText(
          allowSlopeReadout ? `(${pt.x}, ${pt.y})  m = ${fmtNum(m)}` : `(${pt.x}, ${pt.y})`,
          toX(pt.x) + 9,
          toY(pt.y) + (idx === 0 ? -12 : 14)
        );
        ctx.restore();
      });
    } else if (lesson.id !== 'ex-12-2' && lesson.id !== 'act-12-1') {
      // Standard Interactive Tangent Probe Point on Curve
      const pt = state.probePoint;
      const m = numericalImplicitSlope(curve.eqAst, pt.x, pt.y);
      if (allowSlopeReadout && Number.isFinite(m) && Math.abs(m) < 40) {
        const dxSpan = (xMax - xMin) * 0.16;
        const norm = Math.hypot(1, m);
        const dx = dxSpan / Math.max(1, norm * 0.55);
        ctx.save();
        ctx.strokeStyle = pal.danger;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(toX(pt.x - dx), toY(pt.y - m * dx));
        ctx.lineTo(toX(pt.x + dx), toY(pt.y + m * dx));
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.fillStyle = pal.danger;
      ctx.strokeStyle = pal.bg;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(toX(pt.x), toY(pt.y), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Legend / Live Coordinate Pill
    ctx.save();
    const boxW = Math.min(gw - 20, 232);
    const boxH = 56;
    ctx.fillStyle = hexToRgba(pal.bg, 0.9);
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(gx + 10, gy + 10, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '800 11.5px "Times New Roman", -apple-system, sans-serif';
    ctx.fillStyle = pal.primary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const eqLabel = curve.paramNote ? `${lesson.eqText}  (${curve.paramNote})` : lesson.eqText;
    ctx.fillText(eqLabel, gx + 18, gy + 24);

    ctx.font = '700 11px -apple-system, "PingFang SC", sans-serif';
    if (lesson.id === 'ex-12-2' || lesson.id === 'act-12-1') {
      ctx.fillStyle = pal.aigc;
      ctx.fillText(
        en ? 'Toggle branch buttons on right panel →' : '右侧面板可切换不同分支/分段曲线 →',
        gx + 18,
        gy + 44
      );
    } else {
      const m = numericalImplicitSlope(curve.eqAst, state.probePoint.x, state.probePoint.y);
      ctx.fillStyle = pal.danger;
      const slopeStr = allowSlopeReadout
        ? `dy/dx = ${Number.isFinite(m) ? fmtNum(m) : '∞'}`
        : (en ? 'dy/dx = 🔒' : 'dy/dx = 🔒 未揭晓');
      ctx.fillText(`P(${fmtNum(state.probePoint.x)}, ${fmtNum(state.probePoint.y)})  ·  ${slopeStr}`, gx + 18, gy + 44);
    }
    ctx.restore();

    ctx.restore();
  }

  // ---------- Main Draw Pipeline ----------

  function draw() {
    const pal = getPalette();
    const en = getLang() === 'en';
    const lesson = getActiveLesson();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle dot notebook background
    ctx.fillStyle = hexToRgba(pal.grid, 0.72);
    const dotStep = 26;
    for (let x = dotStep; x < width; x += dotStep) {
      for (let y = dotStep; y < height; y += dotStep) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    lastGraphRect = null;
    const isPortrait = width < 820 && height > width * 1.05;
    // When zoomed very large on medium-width screens, give step cards full width so equations never squeeze
    const allowSideAnatomy = width >= 740 && !(state.fontScale >= 1.65 && width < 1080);
    const showSideAnatomy = state.viewMode === 'board' && state.showAnatomyCard && allowSideAnatomy;
    const anatomyW = Math.min(Math.round(width * 0.31), Math.round(284 * Math.max(0.84, Math.min(1.22, state.fontScale))));

    if (state.viewMode === 'split' && lesson.curve?.eqAst) {
      if (isPortrait) {
        const topH = Math.round(height * 0.62);
        drawBoard(0, 0, width, topH, lesson, pal, en);
        drawImplicitGraph(12, topH + 6, width - 24, height - topH - 18, lesson, pal, en);
      } else {
        const leftW = Math.round(width * 0.61);
        drawBoard(0, 0, leftW, height, lesson, pal, en);
        drawImplicitGraph(leftW + 4, 14, width - leftW - 18, height - 28, lesson, pal, en);
      }
    } else if (showSideAnatomy) {
      const sideTop = Math.abs(state.fontScale - 1) > 0.015 ? 48 : 14;
      drawBoard(0, 0, width - anatomyW - 12, height, lesson, pal, en);
      drawAnatomyCard(width - anatomyW - 10, sideTop, anatomyW, height - sideTop - 14, lesson, pal, en);
    } else {
      drawBoard(0, 0, width, height, lesson, pal, en);
    }

    ctx.restore();
  }

  // ---------- Stage Pointer & Wheel Interactions ----------

  function hitRect(r, lx, ly) {
    return r && lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h;
  }

  function moveProbeToCanvasPos(lx, ly) {
    const lesson = getActiveLesson();
    if (!lastGraphRect || !lesson.curve?.eqAst) return;
    const [xMin, xMax] = lesson.curve.xRange || [-4.5, 4.5];
    const [yMin, yMax] = lesson.curve.yRange || [-4.5, 4.5];
    const x = xMin + ((lx - lastGraphRect.x) / lastGraphRect.w) * (xMax - xMin);
    const y = yMax - ((ly - lastGraphRect.y) / lastGraphRect.h) * (yMax - yMin);
    const snapped = snapToImplicitCurve(lesson.curve.eqAst, x, y, [xMin, xMax], [yMin, yMax]);
    if (snapped) {
      state.probePoint = snapped;
      draw();
    }
  }

  function onWheel(e) {
    // Let InkEngine handle trackpad pinch-zoom (ctrlKey) cleanly via viewportAdapter
    if (e.ctrlKey) return;
    if (maxScrollY <= 0) return;
    e.preventDefault();
    scrollY = Math.max(0, Math.min(maxScrollY, scrollY + e.deltaY * 0.85));
    draw();
    onViewportChange?.();
  }

  function onPointerDown(e) {
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    pointerMoved = false;

    if (hitRect(xrayPillRect, lx, ly)) {
      toggleXray();
      return;
    }

    if (hitRect(lastGraphRect, lx, ly)) {
      draggingCurve = true;
      canvas.setPointerCapture(e.pointerId);
      moveProbeToCanvasPos(lx, ly);
      return;
    }

    if (hitRect(nextCardRect, lx, ly)) {
      // Wait for pointerup without drag so scrolling still works smoothly
      dragStartY = e.clientY;
      dragStartScrollY = scrollY;
      draggingScroll = maxScrollY > 0;
      canvas.setPointerCapture(e.pointerId);
      return;
    }

    if (maxScrollY > 0) {
      draggingScroll = true;
      dragStartY = e.clientY;
      dragStartScrollY = scrollY;
      canvas.setPointerCapture(e.pointerId);
    }
  }

  function onPointerMove(e) {
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    // Hover cursor feedback
    if (!draggingCurve && !draggingScroll) {
      const interactive = hitRect(nextCardRect, lx, ly) || hitRect(xrayPillRect, lx, ly) || hitRect(lastGraphRect, lx, ly);
      canvas.style.cursor = interactive ? 'pointer' : (maxScrollY > 0 ? 'grab' : 'default');
    }

    if (draggingCurve) {
      moveProbeToCanvasPos(lx, ly);
      return;
    }
    if (draggingScroll) {
      const dy = e.clientY - dragStartY;
      if (Math.abs(dy) > 5) pointerMoved = true;
      scrollY = Math.max(0, Math.min(maxScrollY, dragStartScrollY - dy));
      draw();
      onViewportChange?.();
    }
  }

  function onPointerUp(e) {
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    if (!pointerMoved && !draggingCurve && hitRect(nextCardRect, lx, ly)) {
      stepNext();
    }
    if (draggingCurve || draggingScroll) {
      draggingCurve = false;
      draggingScroll = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  }

  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  // ---------- Controls Panel Sync & Rendering ----------

  function syncStepControlsOnly() {
    const en = getLang() === 'en';
    const lesson = getActiveLesson();
    const maxIdx = Math.max(0, (lesson.steps?.length || 1) - 1);
    const curIdx = Math.max(0, Math.min(state.visibleStep, maxIdx));
    const badge = controlsEl.querySelector('#id-step-badge');
    if (badge) badge.textContent = `${curIdx + 1} / ${maxIdx + 1}`;
    const playBtn = controlsEl.querySelector('#id-auto-play');
    if (playBtn) {
      playBtn.textContent = autoPlayTimer
        ? (en ? '⏸ Pause Demo' : '⏸ 暂停自动演示')
        : (en ? '▶ Auto Step-by-Step' : '▶ 自动逐步演示');
      playBtn.classList.toggle('active', !!autoPlayTimer);
    }
    controlsEl.querySelectorAll('[data-jump-step]').forEach((btn) => {
      const idx = parseInt(btn.dataset.jumpStep, 10);
      btn.classList.toggle('active', idx === curIdx);
    });
  }

  function buildStepJumpHtml(lesson, en) {
    if (!lesson.steps?.length) return '';
    const curIdx = Math.max(0, Math.min(state.visibleStep, lesson.steps.length - 1));
    return lesson.steps.map((st, idx) => {
      const lbl = st.isFinal
        ? (en ? 'Final' : '答案')
        : (idx === 0 ? (en ? 'Given' : '原题') : `S${idx}`);
      return `<button class="preset-btn ${idx === curIdx ? 'active' : ''}" data-jump-step="${idx}" type="button">${lbl}</button>`;
    }).join('');
  }

  function insertAtCustomInput(text, back = 0) {
    const input = controlsEl.querySelector('#id-custom-input');
    if (!input) return;
    const s = input.selectionStart ?? input.value.length;
    const e = input.selectionEnd ?? input.value.length;
    const nextVal = input.value.slice(0, s) + text + input.value.slice(e);
    input.value = nextVal;
    const pos = s + text.length - back;
    input.focus();
    input.setSelectionRange(pos, pos);
    state.customEq = nextVal;
    state.visibleStep = 0;
    cachedCustomStr = null;
    draw();
  }

  function renderControls() {
    const en = getLang() === 'en';
    const lesson = getActiveLesson();
    const maxIdx = Math.max(0, (lesson.steps?.length || 1) - 1);
    const curIdx = Math.max(0, Math.min(state.visibleStep, maxIdx));
    const tabLessons = UNIT12_LIBRARY.filter((l) => l.tab === state.tab);

    controlsEl.innerHTML = `
      <!-- Step-by-Step Presentation Controls (Top Priority for Live Class!) -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>🎬 ${en ? 'Step-by-Step Algebra Reveal' : '分步代数变形演示（防剧透）'}</span>
          <span class="pill-count" id="id-step-badge">${curIdx + 1} / ${maxIdx + 1}</span>
        </div>

        <div class="step-playbar">
          <button class="preset-btn" id="id-step-reset" type="button">⏮ ${en ? 'Reset' : '归零'}</button>
          <button class="preset-btn" id="id-step-prev" type="button">◀ ${en ? 'Prev' : '上一步'}</button>
          <button class="preset-btn" id="id-step-next" type="button" style="border-color:var(--primary);color:var(--primary);">▶ ${en ? 'Next' : '下一步'}</button>
          <button class="preset-btn" id="id-step-all" type="button">⏭ ${en ? 'All' : '全部'}</button>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.xrayFx ? 'active' : ''}" id="id-xray-toggle" type="button" style="flex:1;border-color:var(--aigc);">
            🔬 ${state.xrayFx ? (en ? 'f(x) X-Ray: ON (F)' : 'y → f(x) 透视：已开启 (F)') : (en ? 'Toggle y ↔ f(x) X-Ray (F)' : '开启 y ↔ f(x) 复合层透视 (F)')}
          </button>
          <button class="preset-btn ${autoPlayTimer ? 'active' : ''}" id="id-auto-play" type="button">
            ${autoPlayTimer ? (en ? '⏸ Pause' : '⏸ 暂停') : (en ? '▶ Auto' : '▶ 自动')}
          </button>
        </div>

        <div class="preset-grid" id="id-step-jumps">
          ${buildStepJumpHtml(lesson, en)}
        </div>
      </div>

      <!-- Unit 12 Textbook Library (All Examples, Activities & Exercises + Custom) -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>📚 ${en ? 'Unit 12 Examples & Activities' : 'Unit 12 全章节例题与活动库'}</span>
        </div>

        <div class="preset-grid">
          ${TAB_DEFS.map((tb) => `
            <button class="preset-btn ${state.tab === tb.id ? 'active' : ''}" data-tab="${tb.id}" type="button">
              ${en ? tb.en : tb.bi}
            </button>
          `).join('')}
        </div>

        ${state.tab === 'custom' ? `
          <div class="ctrl-row">
            <div class="ctrl-label-line">
              <span>${en ? 'Enter any implicit equation (LHS = RHS)' : '输入任意隐函数方程 (左边 = 右边)'}</span>
              <button class="preset-btn add-bubble-btn" id="id-save-custom" type="button">+ ${en ? 'Save' : '收藏'}</button>
            </div>
            <input id="id-custom-input" type="text" class="text-input" value="${escapeHtml(state.customEq)}" placeholder="e.g. y^2 + sin(y) = x^2" autocomplete="off" />
            <div style="font-size:11px;color:${lesson.error ? 'var(--danger)' : 'var(--success)'};">
              ${lesson.error
                ? `⚠️ ${escapeHtml(lesson.error)}`
                : (en ? `✓ ${lesson.steps.length} algebra steps ready (starts hidden at Step 0)` : `✓ 已生成 ${lesson.steps.length} 步代数变形（默认停在第 0 步不剧透）`)}
            </div>
          </div>

          <div class="math-keypad">
            ${KEYPAD_KEYS.map((k, idx) => `<button class="keypad-btn" data-kidx="${idx}" type="button">${escapeHtml(k.label)}</button>`).join('')}
          </div>

          <div class="preset-grid">
            ${CUSTOM_SAMPLES.map((s) => `
              <button class="preset-btn ${state.customEq === s.eq ? 'active' : ''}" data-ceq="${escapeHtml(s.eq)}" type="button">${escapeHtml(s.label)}</button>
            `).join('')}
            ${customEqs.map((s, idx) => `
              <span class="custom-bubble ${state.customEq === s.eq ? 'active' : ''}">
                <button class="custom-bubble-apply" data-ceq="${escapeHtml(s.eq)}" type="button">${escapeHtml(s.label)}</button>
                <button class="custom-bubble-act del" data-del-ceq="${idx}" type="button">×</button>
              </span>
            `).join('')}
          </div>
        ` : `
          <div class="preset-grid">
            ${tabLessons.map((item) => `
              <button class="preset-btn ${state.lessonId === item.id ? 'active' : ''}" data-lesson="${item.id}" type="button">
                ${escapeHtml(item.shortLabel)}
              </button>
            `).join('')}
          </div>
        `}
      </div>

      <!-- Optional Context Controls: Branch Selector (Ex 12.2 / Act 12.1) or Preset Points (Act 12.2) -->
      ${lesson.branchModes ? `
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>🌿 ${en ? 'Branch & Piecewise Visualiser' : '隐函数分支 / 分段可视化切换'}</span>
          </div>
          <div class="preset-grid">
            ${lesson.branchModes.map((bm) => `
              <button class="preset-btn ${state.branchMode === bm.id ? 'active' : ''}" data-bmode="${bm.id}" type="button">
                ${en ? bm.labelEn : bm.labelBi}
              </button>
            `).join('')}
          </div>
          <div class="ctrl-sub">${en ? 'Tip: Switch to "Board + Curve" below to inspect branches visually!' : '提示：点击下方「板书 + 曲线联动」可直观观察分支与跳变点！'}</div>
        </div>
      ` : ''}

      ${lesson.presetPoints ? `
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>📍 ${en ? 'Inspect Curve Points (x₀, y₀)' : '快捷定位曲线验证点 (x₀, y₀)'}</span>
          </div>
          <div class="preset-grid">
            ${lesson.presetPoints.map((pt, idx) => `
              <button class="preset-btn" data-ptidx="${idx}" type="button">${escapeHtml(pt.label)}</button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <!-- Board & Visual Display Options -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>👁️ ${en ? 'Stage & Teaching Options' : '舞台布局与教学显示选项'}</span>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.viewMode === 'board' ? 'active' : ''}" data-vmode="board" type="button">📋 ${en ? 'Algebra + X-Ray' : '代数板书 + 剥洋葱'}</button>
          <button class="preset-btn ${state.viewMode === 'split' ? 'active' : ''}" data-vmode="split" type="button">📊 ${en ? 'Board + Curve' : '板书 + 曲线联动'}</button>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>${en ? 'Board Zoom / Font Size (⌘± or Pinch)' : '板书双指 / ⌘± 矢量缩放'}</span>
            <span>${Math.round(state.fontScale * 100)}%</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="id-font-scale" min="${ZOOM_MIN}" max="${ZOOM_MAX}" step="0.05" value="${state.fontScale}" />
          </div>
        </div>

        <div class="display-toggle-group">
          <label class="toggle-switch-row">
            <span>${en ? 'Composite Layer X-Ray panel on right' : '画布右侧显示「y = f(x) 剥洋葱拆解卡」'}</span>
            <input type="checkbox" id="id-opt-anatomy" ${state.showAnatomyCard ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show teaching hints & common traps' : '每步下方显示教学提示与易错点'}</span>
            <input type="checkbox" id="id-opt-hints" ${state.showHints ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show tangent slope on graph before Final' : '在最终步揭晓前也显示图像切线斜率'}</span>
            <input type="checkbox" id="id-opt-tan" ${state.showTangentOnGraph ? 'checked' : ''} />
          </label>
        </div>
      </div>
    `;

    // Wire events
    controlsEl.querySelector('#id-step-reset')?.addEventListener('click', stepReset);
    controlsEl.querySelector('#id-step-prev')?.addEventListener('click', stepPrev);
    controlsEl.querySelector('#id-step-next')?.addEventListener('click', stepNext);
    controlsEl.querySelector('#id-step-all')?.addEventListener('click', stepShowAll);
    controlsEl.querySelector('#id-auto-play')?.addEventListener('click', toggleAutoPlay);
    controlsEl.querySelector('#id-xray-toggle')?.addEventListener('click', toggleXray);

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
        if (nextTab !== 'custom') {
          const first = UNIT12_LIBRARY.find((l) => l.tab === nextTab);
          if (first) {
            state.lessonId = first.id;
            state.visibleStep = 0; // Never pop the answer!
            state.branchMode = first.defaultBranchMode || 'all';
            if (first.curve?.defaultPoint) state.probePoint = { ...first.curve.defaultPoint };
          }
        } else {
          state.visibleStep = 0; // Never pop the answer!
          cachedCustomStr = null;
          const customLesson = getActiveLesson();
          if (customLesson.curve?.defaultPoint) {
            state.probePoint = { ...customLesson.curve.defaultPoint };
          }
        }
        scrollY = 0;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelectorAll('[data-lesson]').forEach((btn) => {
      btn.addEventListener('click', () => selectLesson(btn.dataset.lesson));
    });

    const customInput = controlsEl.querySelector('#id-custom-input');
    if (customInput) {
      customInput.addEventListener('input', (e) => {
        stopAutoPlay();
        state.customEq = e.target.value;
        state.visibleStep = 0; // Never pop answer while typing!
        cachedCustomStr = null;
        const cl = getActiveLesson();
        if (cl.curve?.defaultPoint) state.probePoint = { ...cl.curve.defaultPoint };
        scrollY = 0;
        draw();
      });
      customInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          customInput.blur();
          renderControls();
          draw();
        }
      });
    }

    controlsEl.querySelectorAll('[data-kidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = KEYPAD_KEYS[parseInt(btn.dataset.kidx, 10)];
        if (k) insertAtCustomInput(k.insert, k.back);
      });
    });

    controlsEl.querySelectorAll('[data-ceq]').forEach((btn) => {
      btn.addEventListener('click', () => setCustomEquation(btn.dataset.ceq));
    });

    controlsEl.querySelectorAll('[data-del-ceq]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.delCeq, 10);
        customEqs.splice(idx, 1);
        saveCustomEqs(customEqs);
        renderControls();
      });
    });

    controlsEl.querySelector('#id-save-custom')?.addEventListener('click', () => {
      const eq = state.customEq.trim();
      const l = getActiveLesson();
      if (!eq || l.error) {
        toast?.(en ? 'Fix equation error before saving' : '请先修正方程格式再收藏');
        return;
      }
      if (!customEqs.some((c) => c.eq === eq)) {
        customEqs.unshift({ label: eq, eq });
        saveCustomEqs(customEqs);
      }
      renderControls();
      toast?.(en ? 'Equation saved' : '已收藏该隐函数方程');
    });

    controlsEl.querySelectorAll('[data-bmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.branchMode = btn.dataset.bmode;
        state.viewMode = 'split';
        renderControls();
        draw();
      });
    });

    controlsEl.querySelectorAll('[data-ptidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pt = lesson.presetPoints?.[parseInt(btn.dataset.ptidx, 10)];
        if (pt) {
          state.probePoint = { x: pt.x, y: pt.y };
          state.viewMode = 'split';
          renderControls();
          draw();
        }
      });
    });

    controlsEl.querySelectorAll('[data-vmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewMode = btn.dataset.vmode;
        renderControls();
        draw();
      });
    });

    const fontSlider = controlsEl.querySelector('#id-font-scale');
    if (fontSlider) {
      fontSlider.addEventListener('input', (e) => {
        setZoomScale(parseFloat(e.target.value), height * 0.5);
      });
    }

    controlsEl.querySelector('#id-opt-anatomy')?.addEventListener('change', (e) => {
      state.showAnatomyCard = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#id-opt-hints')?.addEventListener('change', (e) => {
      state.showHints = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#id-opt-tan')?.addEventListener('change', (e) => {
      state.showTangentOnGraph = e.target.checked;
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
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleXray();
      }
    },
    getState: () => snapState(),
    setState: (saved) => {
      stopAutoPlay();
      if (saved && typeof saved === 'object') {
        Object.assign(state, saved);
        cachedCustomStr = null;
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
