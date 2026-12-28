// models/trig-differentiation/model.js
// Trigonometric & General Symbolic Differentiation Step-by-Step Studio
// Pure Canvas high-DPI mathematical typesetting (stacked fractions, radicals, superscripts, d/dx brackets)
// + Progressive step reveal with color-coded rules (Chain, Product, Quotient, Power, Trig, Inverse Trig, Exp/Log)
// + Optional interactive f(x) vs f'(x) tangent-slope split graph + Highlighted Trig Formula Cheat Sheet

import { getPalette, getLang } from '../../core/theme-i18n.js';
import {
  differentiateWithSteps,
  evalDiffAst,
  formatFuncName,
  fmtNum,
  TRIG_FORMULAS,
  INV_TRIG_FORMULAS,
} from '../../core/symbolic-diff.js';

const CUSTOM_PRESETS_KEY = 'mathecon_trig_diff_custom_v1';

const PRESET_GROUPS = {
  exercises: {
    label: { en: 'Exercises 11.1–11.5', bi: '教材习题 11.1–11.5' },
    items: [
      { label: '11.1(i) sin(3x+4)', expr: 'sin(3x + 4)' },
      { label: '11.1(ii) cos(x²)', expr: 'cos(x^2)' },
      { label: '11.1(iii) e^(tan x)', expr: 'e^(tan(x))' },
      { label: '11.1(iv) sec(ln x)', expr: 'sec(ln(x))' },
      { label: '11.2(i) ln(sin x)', expr: 'ln(sin(x))' },
      { label: '11.2(ii) ln(cos x)', expr: 'ln(cos(x))' },
      { label: '11.2(iii) ln(sec x)', expr: 'ln(sec(x))' },
      { label: '11.2(iv) ln(cosec x)', expr: 'ln(cosec(x))' },
      { label: '11.3(a) cos(2x)', expr: 'cos(2x)' },
      { label: '11.3(b) cos²x − sin²x', expr: 'cos^2(x) - sin^2(x)' },
      { label: '11.4(i) sin⁻¹(3x)', expr: 'sin^-1(3x)' },
      { label: '11.4(ii) cos⁻¹(2x−1)', expr: 'cos^-1(2x - 1)' },
      { label: '11.4(iii) tan⁻¹(10x)', expr: 'tan^-1(10x)' },
      { label: '11.4(iv) tan⁻¹(x²)', expr: 'tan^-1(x^2)' },
      { label: '11.5(a) tan(cos⁻¹ x)', expr: 'tan(cos^-1(x))' },
      { label: '11.5(b) √(1−x²)/x', expr: 'sqrt(1 - x^2) / x' },
    ],
  },
  formulas: {
    label: { en: '6 Trig Formulas', bi: '6 大三角求导公式' },
    items: [
      { label: 'sin(x)', expr: 'sin(x)' },
      { label: 'cos(x)', expr: 'cos(x)' },
      { label: 'tan(x)', expr: 'tan(x)' },
      { label: 'cot(x)', expr: 'cot(x)' },
      { label: 'sec(x)', expr: 'sec(x)' },
      { label: 'cosec(x)', expr: 'cosec(x)' },
      { label: 'sin⁻¹(x)', expr: 'sin^-1(x)' },
      { label: 'cos⁻¹(x)', expr: 'cos^-1(x)' },
      { label: 'tan⁻¹(x)', expr: 'tan^-1(x)' },
    ],
  },
  rules: {
    label: { en: 'Product / Quotient / Chain', bi: '乘除与多层链式法则' },
    items: [
      { label: 'Product: x²·sin(x)', expr: 'x^2 * sin(x)' },
      { label: 'Product+Chain: eˣcos(2x)', expr: 'e^x * cos(2x)' },
      { label: 'Product+Sec: (x²+1)sec(3x)', expr: '(x^2 + 1) * sec(3x)' },
      { label: 'Quotient: sin(x)/x', expr: 'sin(x) / x' },
      { label: 'Quotient: tan(x)/(1+x²)', expr: 'tan(x) / (1 + x^2)' },
      { label: 'Quotient: cos(2x)/eˣ', expr: 'cos(2x) / e^x' },
      { label: '3-Layer Chain: sin(cos(x²))', expr: 'sin(cos(x^2))' },
      { label: 'Chain+Product: ln(x·tan x)', expr: 'ln(x * tan(x))' },
      { label: 'Power+Trig: tan³(2x)', expr: 'tan^3(2x)' },
      { label: 'Polynomial: 3x³ − 5x + 7', expr: '3x^3 - 5x + 7' },
    ],
  },
};

const KEYPAD_KEYS = [
  { label: 'sin', insert: 'sin()', back: 1 },
  { label: 'cos', insert: 'cos()', back: 1 },
  { label: 'tan', insert: 'tan()', back: 1 },
  { label: 'cot', insert: 'cot()', back: 1 },
  { label: 'sec', insert: 'sec()', back: 1 },
  { label: 'cosec', insert: 'cosec()', back: 1 },
  { label: 'sin⁻¹', insert: 'sin^-1()', back: 1 },
  { label: 'cos⁻¹', insert: 'cos^-1()', back: 1 },
  { label: 'tan⁻¹', insert: 'tan^-1()', back: 1 },
  { label: 'e^( )', insert: 'e^()', back: 1 },
  { label: 'ln( )', insert: 'ln()', back: 1 },
  { label: '√( )', insert: 'sqrt()', back: 1 },
  { label: 'x²', insert: 'x^2', back: 0 },
  { label: '·', insert: ' * ', back: 0 },
  { label: '/', insert: ' / ', back: 0 },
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

function loadCustomPresets() {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomPresets(list) {
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(list));
  } catch { /* ignore */ }
}

function ruleColorFromPalette(colorKey, pal) {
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
// High-DPI Canvas Mathematical Typesetting Engine
// Supports stacked fractions, superscripts, radicals, tall parens,
// and colored d/dx[ ... ] differentiation brackets!
// ============================================================

function mathFont(size, italic = false, bold = false) {
  return `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${size.toFixed(1)}px "Times New Roman", Georgia, serif`;
}

function needsParensRender(child, parentOp, isRight = false) {
  if (!child) return false;
  if (parentOp === '^') {
    if (isRight) return false;
    return child.kind === 'bin' || child.kind === 'neg' || child.kind === 'diff';
  }
  if (parentOp === '*') {
    if (child.kind === 'bin' && (child.op === '+' || child.op === '-')) return true;
    if (isRight && (child.kind === 'neg' || (child.kind === 'bin' && child.op === '*' && child.left.kind === 'neg'))) return true;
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

function isInvTrigName(name) {
  return name === 'asin' || name === 'acos' || name === 'atan' || name === 'acot' || name === 'asec' || name === 'acsc';
}

function invBaseName(name, notation) {
  if (notation === 'us') return formatFuncName(name, 'us');
  const map = { asin: 'sin', acos: 'cos', atan: 'tan', acot: 'cot', asec: 'sec', acsc: 'cosec' };
  return map[name] || name;
}

function canOmitMulDot(left, right) {
  if (!left || !right) return false;
  if (right.kind === 'neg') return false;
  if (right.kind === 'diff') return false;
  if (left.kind === 'diff') return false;
  if (left.kind === 'num') {
    return (
      right.kind === 'var' ||
      right.kind === 'const' ||
      right.kind === 'call' ||
      (right.kind === 'bin' && right.op === '^') ||
      (right.kind === 'bin' && right.op === '*' && (right.left.kind === 'var' || (right.left.kind === 'bin' && right.left.op === '^' && right.left.left.kind === 'var')))
    );
  }
  if (left.kind === 'var' && right.kind === 'call') return true;
  return false;
}

/**
 * Measures a math AST node and returns { w, ascent, descent } relative to math baseline (y = 0).
 */
function measureMath(ctx, node, size, notation = 'uk') {
  if (!node) return { w: 0, ascent: size * 0.75, descent: size * 0.25 };

  const measureText = (txt, sz = size, italic = false, bold = false) => {
    ctx.font = mathFont(sz, italic, bold);
    const w = ctx.measureText(txt).width;
    return { w, ascent: sz * 0.72, descent: sz * 0.24 };
  };

  if (node.kind === 'num') {
    return measureText(fmtNum(node.value), size, false, false);
  }
  if (node.kind === 'const') {
    return measureText(node.symbol, size, node.symbol === 'e', false);
  }
  if (node.kind === 'var') {
    return measureText('x', size, true, false);
  }
  if (node.kind === 'neg') {
    const minus = measureText('−', size);
    const wrap = needsParensRender(node.arg, 'neg');
    const inner = measureMath(ctx, node.arg, size, notation);
    const pw = wrap ? measureText('(', size).w * 2 : 0;
    return {
      w: minus.w + pw + inner.w,
      ascent: Math.max(minus.ascent, inner.ascent),
      descent: Math.max(minus.descent, inner.descent),
    };
  }
  if (node.kind === 'diff') {
    const subSz = size * 0.74;
    const dM = measureText('d', subSz, true, true);
    const dxM = measureText('dx', subSz, true, true);
    const fracW = Math.max(dM.w, dxM.w) + 6;
    const fracAsc = dM.ascent + dM.descent + 4 + size * 0.26;
    const fracDesc = dxM.ascent + dxM.descent + 3 - size * 0.26;
    const inner = measureMath(ctx, node.arg, size, notation);
    const brkW = size * 0.34;
    return {
      w: fracW + 4 + brkW + 4 + inner.w + 4 + brkW,
      ascent: Math.max(fracAsc, inner.ascent + 3),
      descent: Math.max(fracDesc, inner.descent + 3),
    };
  }
  if (node.kind === 'call') {
    if (node.name === 'sqrt') {
      const inner = measureMath(ctx, node.arg, size * 0.94, notation);
      const radW = size * 0.62;
      return {
        w: radW + inner.w + 6,
        ascent: inner.ascent + 6,
        descent: Math.max(inner.descent, size * 0.24),
      };
    }
    if (node.name === 'abs') {
      const inner = measureMath(ctx, node.arg, size, notation);
      return { w: inner.w + 10, ascent: inner.ascent + 2, descent: inner.descent + 2 };
    }
    const argM = measureMath(ctx, node.arg, size, notation);
    const pW = measureText('(', size).w;
    if (isInvTrigName(node.name) && notation === 'uk') {
      const base = measureText(invBaseName(node.name, notation), size, false, false);
      const sup = measureText('−1', size * 0.66, false, false);
      return {
        w: base.w + sup.w + 1 + pW * 2 + argM.w + 2,
        ascent: Math.max(base.ascent, size * 0.44 + sup.ascent, argM.ascent + 2),
        descent: Math.max(base.descent, argM.descent + 2),
      };
    }
    const fnM = measureText(formatFuncName(node.name, notation), size, false, false);
    return {
      w: fnM.w + 1 + pW * 2 + argM.w + 2,
      ascent: Math.max(fnM.ascent, argM.ascent + 2),
      descent: Math.max(fnM.descent, argM.descent + 2),
    };
  }
  if (node.kind === 'bin') {
    // Shorthand trig power: sec²(x)
    if (isTrigPowerNode(node)) {
      const fnM = measureText(formatFuncName(node.left.name, notation), size, false, false);
      const supM = measureMath(ctx, node.right, size * 0.68, notation);
      const argM = measureMath(ctx, node.left.arg, size, notation);
      const pW = measureText('(', size).w;
      return {
        w: fnM.w + supM.w + 1 + pW * 2 + argM.w + 2,
        ascent: Math.max(fnM.ascent, size * 0.42 + supM.ascent, argM.ascent + 2),
        descent: Math.max(fnM.descent, argM.descent + 2),
      };
    }

    if (node.op === '/') {
      const subSz = Math.max(11, size * 0.86);
      const numM = measureMath(ctx, node.left, subSz, notation);
      const denM = measureMath(ctx, node.right, subSz, notation);
      const barPad = 7;
      const w = Math.max(numM.w, denM.w) + barPad * 2;
      const barMid = size * 0.28;
      const gap = 4;
      const ascent = barMid + gap + numM.descent + numM.ascent;
      const descent = Math.max(size * 0.25, gap + denM.ascent + denM.descent - barMid);
      return { w, ascent, descent };
    }

    if (node.op === '^') {
      const wrapL = needsParensRender(node.left, '^', false);
      const lM = measureMath(ctx, node.left, size, notation);
      const rM = measureMath(ctx, node.right, Math.max(10, size * 0.68), notation);
      const pw = wrapL ? measureText('(', size).w * 2 + 2 : 0;
      const lift = Math.max(size * 0.42, lM.ascent * 0.58);
      return {
        w: pw + lM.w + rM.w + 1,
        ascent: Math.max(lM.ascent, lift + rM.ascent),
        descent: Math.max(lM.descent, rM.descent - lift),
      };
    }

    const wrapL = needsParensRender(node.left, node.op, false);
    const wrapR = needsParensRender(node.right, node.op, true);
    const lM = measureMath(ctx, node.left, size, notation);
    const rM = measureMath(ctx, node.right, size, notation);
    const pW = measureText('(', size).w;
    const lw = lM.w + (wrapL ? pW * 2 + 2 : 0);
    const rw = rM.w + (wrapR ? pW * 2 + 2 : 0);

    let opW = 0;
    if (node.op === '+') opW = measureText(' + ', size).w;
    else if (node.op === '-') opW = measureText(' − ', size).w;
    else if (node.op === '*') {
      if (canOmitMulDot(node.left, node.right)) {
        opW = node.left.kind === 'var' && node.right.kind === 'call' ? size * 0.2 : 1;
      } else {
        opW = measureText(' · ', size).w;
      }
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
  if (h < size * 1.45) {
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

/**
 * Draws a math AST node with baseline at `baselineY` starting at `x`. Returns rendered width.
 */
function drawMath(ctx, node, x, baselineY, size, pal, { notation = 'uk', color = null, diffColor = null } = {}) {
  if (!node) return 0;
  const mainColor = color || pal.text;
  const dColor = diffColor || pal.aigc;

  const putText = (txt, px, py, sz = size, italic = false, bold = false, col = mainColor) => {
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

  if (node.kind === 'num') {
    return putText(fmtNum(node.value), x, baselineY, size, false, false);
  }
  if (node.kind === 'const') {
    return putText(node.symbol, x, baselineY, size, node.symbol === 'e', false);
  }
  if (node.kind === 'var') {
    return putText('x', x, baselineY, size, true, false);
  }
  if (node.kind === 'neg') {
    let cx = x;
    cx += putText('−', cx, baselineY, size);
    const wrap = needsParensRender(node.arg, 'neg');
    if (wrap) {
      const m = measureMath(ctx, node.arg, size, notation);
      cx += drawTallParen(ctx, true, cx, baselineY, m.ascent, m.descent, size, mainColor);
      cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
      cx += drawTallParen(ctx, false, cx, baselineY, m.ascent, m.descent, size, mainColor);
    } else {
      cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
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

    // Stacked d/dx in vibrant accent color
    putText('d', x + (fracW - dW) / 2, barY - 4, subSz, true, true, dColor);
    ctx.save();
    ctx.strokeStyle = dColor;
    ctx.lineWidth = Math.max(1.4, size * 0.08);
    ctx.beginPath();
    ctx.moveTo(x + 1, barY);
    ctx.lineTo(x + fracW - 1, barY);
    ctx.stroke();
    ctx.restore();
    putText('dx', x + (fracW - dxW) / 2, barY + subSz * 0.82 + 2, subSz, true, true, dColor);

    const innerM = measureMath(ctx, node.arg, size, notation);
    const brkW = size * 0.34;
    const topY = baselineY - innerM.ascent - 3;
    const botY = baselineY + innerM.descent + 3;

    // Subtle highlight box behind active d/dx[...] target
    const boxX = x + fracW + 4;
    const boxW = brkW + 4 + innerM.w + 4 + brkW;
    ctx.save();
    ctx.fillStyle = hexToRgba(dColor, 0.09);
    ctx.beginPath();
    ctx.roundRect(boxX, topY - 1, boxW, botY - topY + 2, 5);
    ctx.fill();

    // Left square bracket [
    ctx.strokeStyle = dColor;
    ctx.lineWidth = Math.max(1.6, size * 0.085);
    ctx.beginPath();
    ctx.moveTo(boxX + brkW, topY);
    ctx.lineTo(boxX + 2, topY);
    ctx.lineTo(boxX + 2, botY);
    ctx.lineTo(boxX + brkW, botY);
    ctx.stroke();

    // Right square bracket ]
    const rBrkX = boxX + boxW;
    ctx.beginPath();
    ctx.moveTo(rBrkX - brkW, topY);
    ctx.lineTo(rBrkX - 2, topY);
    ctx.lineTo(rBrkX - 2, botY);
    ctx.lineTo(rBrkX - brkW, botY);
    ctx.stroke();
    ctx.restore();

    drawMath(ctx, node.arg, boxX + brkW + 4, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
    return (boxX + boxW) - x;
  }
  if (node.kind === 'call') {
    if (node.name === 'sqrt') {
      const innerSz = size * 0.94;
      const innerM = measureMath(ctx, node.arg, innerSz, notation);
      const radW = size * 0.62;
      const topY = baselineY - innerM.ascent - 4;
      const botY = baselineY + Math.max(innerM.descent, size * 0.16);
      const midY = baselineY - size * 0.22;

      ctx.save();
      ctx.strokeStyle = mainColor;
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

      drawMath(ctx, node.arg, x + radW + 2, baselineY, innerSz, pal, { notation, color: mainColor, diffColor: dColor });
      return radW + innerM.w + 6;
    }
    if (node.name === 'abs') {
      const innerM = measureMath(ctx, node.arg, size, notation);
      const topY = baselineY - innerM.ascent - 1;
      const botY = baselineY + innerM.descent + 1;
      ctx.save();
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = Math.max(1.4, size * 0.075);
      ctx.beginPath();
      ctx.moveTo(x + 3, topY); ctx.lineTo(x + 3, botY);
      ctx.moveTo(x + 7 + innerM.w, topY); ctx.lineTo(x + 7 + innerM.w, botY);
      ctx.stroke();
      ctx.restore();
      drawMath(ctx, node.arg, x + 5, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
      return innerM.w + 10;
    }

    let cx = x;
    if (isInvTrigName(node.name) && notation === 'uk') {
      cx += putText(invBaseName(node.name, notation), cx, baselineY, size, false, false);
      cx += putText('−1', cx, baselineY - size * 0.44, size * 0.66, false, false);
    } else {
      cx += putText(formatFuncName(node.name, notation), cx, baselineY, size, false, false);
    }
    cx += 1;
    const argM = measureMath(ctx, node.arg, size, notation);
    cx += drawTallParen(ctx, true, cx, baselineY, argM.ascent, argM.descent, size, mainColor);
    cx += drawMath(ctx, node.arg, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
    cx += drawTallParen(ctx, false, cx, baselineY, argM.ascent, argM.descent, size, mainColor);
    return cx - x + 2;
  }
  if (node.kind === 'bin') {
    // Shorthand trig power: sec²(x)
    if (isTrigPowerNode(node)) {
      let cx = x;
      cx += putText(formatFuncName(node.left.name, notation), cx, baselineY, size, false, false);
      cx += drawMath(ctx, node.right, cx, baselineY - size * 0.42, size * 0.68, pal, { notation, color: mainColor, diffColor: dColor });
      cx += 1;
      const argM = measureMath(ctx, node.left.arg, size, notation);
      cx += drawTallParen(ctx, true, cx, baselineY, argM.ascent, argM.descent, size, mainColor);
      cx += drawMath(ctx, node.left.arg, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
      cx += drawTallParen(ctx, false, cx, baselineY, argM.ascent, argM.descent, size, mainColor);
      return cx - x + 2;
    }

    if (node.op === '/') {
      const subSz = Math.max(11, size * 0.86);
      const numM = measureMath(ctx, node.left, subSz, notation);
      const denM = measureMath(ctx, node.right, subSz, notation);
      const barPad = 7;
      const w = Math.max(numM.w, denM.w) + barPad * 2;
      const barY = baselineY - size * 0.28;
      const gap = 4;

      const numX = x + (w - numM.w) / 2;
      const numBaseline = barY - gap - numM.descent;
      drawMath(ctx, node.left, numX, numBaseline, subSz, pal, { notation, color: mainColor, diffColor: dColor });

      ctx.save();
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = Math.max(1.3, size * 0.075);
      ctx.beginPath();
      ctx.moveTo(x + 2, barY);
      ctx.lineTo(x + w - 2, barY);
      ctx.stroke();
      ctx.restore();

      const denX = x + (w - denM.w) / 2;
      const denBaseline = barY + gap + denM.ascent;
      drawMath(ctx, node.right, denX, denBaseline, subSz, pal, { notation, color: mainColor, diffColor: dColor });
      return w;
    }

    if (node.op === '^') {
      let cx = x;
      const wrapL = needsParensRender(node.left, '^', false);
      const lM = measureMath(ctx, node.left, size, notation);
      if (wrapL) {
        cx += drawTallParen(ctx, true, cx, baselineY, lM.ascent, lM.descent, size, mainColor);
        cx += drawMath(ctx, node.left, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
        cx += drawTallParen(ctx, false, cx, baselineY, lM.ascent, lM.descent, size, mainColor);
      } else {
        cx += drawMath(ctx, node.left, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
      }
      const lift = Math.max(size * 0.42, lM.ascent * 0.58);
      cx += drawMath(ctx, node.right, cx, baselineY - lift, Math.max(10, size * 0.68), pal, { notation, color: mainColor, diffColor: dColor });
      return cx - x + 1;
    }

    let cx = x;
    const wrapL = needsParensRender(node.left, node.op, false);
    const wrapR = needsParensRender(node.right, node.op, true);
    const lM = measureMath(ctx, node.left, size, notation);
    const rM = measureMath(ctx, node.right, size, notation);

    if (wrapL) {
      cx += drawTallParen(ctx, true, cx, baselineY, lM.ascent, lM.descent, size, mainColor);
      cx += drawMath(ctx, node.left, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
      cx += drawTallParen(ctx, false, cx, baselineY, lM.ascent, lM.descent, size, mainColor);
    } else {
      cx += drawMath(ctx, node.left, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
    }

    if (node.op === '+') cx += putText(' + ', cx, baselineY, size);
    else if (node.op === '-') cx += putText(' − ', cx, baselineY, size);
    else if (node.op === '*') {
      if (canOmitMulDot(node.left, node.right)) {
        cx += node.left.kind === 'var' && node.right.kind === 'call' ? size * 0.2 : 1;
      } else {
        cx += putText(' · ', cx, baselineY, size);
      }
    }

    if (wrapR) {
      cx += drawTallParen(ctx, true, cx, baselineY, rM.ascent, rM.descent, size, mainColor);
      cx += drawMath(ctx, node.right, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
      cx += drawTallParen(ctx, false, cx, baselineY, rM.ascent, rM.descent, size, mainColor);
    } else {
      cx += drawMath(ctx, node.right, cx, baselineY, size, pal, { notation, color: mainColor, diffColor: dColor });
    }
    return cx - x;
  }

  return 0;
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
        while (rest.length > 4 && ctx.measureText(rest + '…').width > maxW) rest = rest.slice(0, -1);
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

  let customPresets = loadCustomPresets();
  let autoPlayTimer = null;
  let scrollY = 0;
  let maxScrollY = 0;
  let draggingScroll = false;
  let draggingProbe = false;
  let dragStartY = 0;
  let dragStartScrollY = 0;
  let lastGraphRect = null;

  const state = {
    expr: 'sin(3x + 4)',
    visibleStep: 99, // 0..steps.length-1 (clamped)
    presetTab: 'exercises', // 'exercises' | 'formulas' | 'rules' | 'custom'
    viewMode: 'board', // 'board' | 'split'
    notation: 'uk', // 'uk' (cosec, sin^-1) | 'us' (csc, arcsin)
    showFormulaSheet: true,
    showRuleHints: true,
    showVerification: true,
    fontScale: 1.0,
    probeX: 0.5,
  };

  let cachedExpr = null;
  let cachedNotation = null;
  let cachedResult = null;

  function getResult() {
    if (cachedExpr === state.expr && cachedNotation === state.notation && cachedResult) {
      return cachedResult;
    }
    cachedExpr = state.expr;
    cachedNotation = state.notation;
    cachedResult = differentiateWithSteps(state.expr, { notation: state.notation });
    return cachedResult;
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
    const slider = controlsEl.querySelector('#td-font-scale');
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

  // ---------- Stage Drawing: Derivation Board (Full-Bleed Responsive Reflow) ----------

  function drawBoard(boardX, boardY, boardW, boardH, res, pal, en) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(boardX, boardY, boardW, boardH);
    ctx.clip();

    const z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, state.fontScale || 1));
    const uiZ = Math.max(0.68, Math.min(1.85, z));

    const pad = Math.round(Math.max(8, Math.min(22, boardW * 0.024 * Math.max(0.75, Math.min(1.2, uiZ)))));
    const cardW = Math.max(180, boardW - pad * 2);
    const cardGap = Math.round(Math.max(6, 10 * uiZ));
    const innerPadX = Math.round(Math.max(12, 16 * uiZ));
    const baseMathSz = Math.round(Math.max(15, Math.min(24, boardW * 0.027)) * z);

    const pillFontPx = Math.max(9.5, 11 * uiZ);
    const pillH = Math.round(Math.max(17, 20 * uiZ));
    const topRowH = pillH + Math.round(6 * uiZ);
    const hintFontPx = Math.max(9.5, 11.5 * uiZ);
    const hintLineH = Math.round(hintFontPx * 1.38);

    if (res.error || !res.origAst) {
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
      ctx.fillText(en ? '⚠️ Expression Parse Error' : '⚠️ 函数表达式格式有误', boardX + pad + innerPadX, boardY + pad + Math.round(20 * uiZ));

      ctx.font = `600 ${(13 * uiZ).toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      ctx.fillStyle = pal.muted;
      ctx.fillText(String(res.error || 'Please check parentheses and operators'), boardX + pad + innerPadX, boardY + pad + Math.round(52 * uiZ));
      ctx.restore();
      maxScrollY = 0;
      scrollY = 0;
      return;
    }

    const totalSteps = res.steps.length;
    const activeMaxStep = Math.max(0, Math.min(state.visibleStep, totalSteps - 1));

    // Pre-measure every card to compute total scrollable height
    const cardsLayout = [];
    let curY = pad;

    // 1. Header Problem Card
    const origM = measureMath(ctx, res.origAst, baseMathSz * 1.06, state.notation);
    const headerTopH = Math.round(Math.max(26, 32 * uiZ));
    const headerCardH = Math.max(Math.round(66 * uiZ), headerTopH + origM.ascent + origM.descent + Math.round(18 * uiZ));
    cardsLayout.push({ kind: 'header', y: curY, h: headerCardH, headerTopH, origM });
    curY += headerCardH + cardGap;

    const maxHintW = Math.max(120, cardW - innerPadX * 2 - 4);

    // 2. Step Cards (0..activeMaxStep)
    for (let i = 0; i <= activeMaxStep; i++) {
      const st = res.steps[i];
      const mathSize = st.isFinal ? baseMathSz * 1.08 : baseMathSz;
      const rawM = measureMath(ctx, st.ast, mathSize, state.notation);
      const prefixW = st.prefix === "f'(x) =" ? mathSize * 3.4 : mathSize * 1.4;
      const availMathW = Math.max(100, cardW - innerPadX * 2 - 8 - prefixW);
      const fitScale = rawM.w > availMathW && rawM.w > 1 ? Math.max(0.48, availMathW / rawM.w) : 1;
      const effSz = mathSize * fitScale;
      const effM = fitScale < 1 ? measureMath(ctx, st.ast, effSz, state.notation) : rawM;

      const hasRules = st.rules && st.rules.length > 0;
      const hasDetails = state.showRuleHints && ((st.details && st.details.length > 0) || hasRules);
      let hintLines = [];
      let hintRowH = 0;
      if (hasDetails) {
        const hintParts = [];
        if (st.rules && st.rules.length > 0 && st.rules[0].formula) hintParts.push(st.rules[0].formula);
        if (st.details && st.details.length > 0) hintParts.push(st.details.join('   ·   '));
        ctx.font = `600 ${hintFontPx.toFixed(1)}px "Times New Roman", -apple-system, "PingFang SC", sans-serif`;
        hintLines = wrapTextLines(ctx, hintParts.join('    │    '), maxHintW, 3);
        hintRowH = hintLines.length * hintLineH + Math.round(4 * uiZ);
      }
      const mathAreaH = Math.max(Math.round(30 * uiZ), effM.ascent + effM.descent + Math.round(14 * uiZ));
      const padTop = Math.round(Math.max(8, 10 * uiZ));
      const padBot = Math.round(Math.max(8, 10 * uiZ));
      const cardH = padTop + topRowH + hintRowH + mathAreaH + padBot;

      cardsLayout.push({
        kind: 'step',
        step: st,
        y: curY,
        h: cardH,
        effSz,
        effM,
        prefixW,
        padTop,
        topRowH,
        hintLines,
        hintRowH,
      });
      curY += cardH + cardGap;
    }

    // Reserve room at bottom
    const bottomSpacer = pad;
    const totalContentH = curY + bottomSpacer;
    maxScrollY = Math.max(0, totalContentH - boardH);
    scrollY = Math.max(0, Math.min(scrollY, maxScrollY));

    // Render cards with scroll offset
    ctx.save();
    ctx.translate(boardX, boardY - scrollY);

    for (const item of cardsLayout) {
      if (item.y + item.h < scrollY - 40 || item.y > scrollY + boardH + 40) continue;

      if (item.kind === 'header') {
        const cx = pad;
        const cy = item.y;
        ctx.save();
        ctx.fillStyle = pal.card;
        ctx.strokeStyle = pal.primary;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cardW, item.h, 14);
        ctx.fill();
        ctx.stroke();

        // Top subtle bar inside problem card
        ctx.font = `800 ${pillFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = pal.primary;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const titleTxt = en ? 'DIFFERENTIATE  f(x)' : '求导目标 · Find the Derivative f′(x)';
        ctx.fillText(titleTxt, cx + innerPadX, cy + item.headerTopH * 0.54);

        // Step Progress + Verification pill on top-right
        let rightCursor = cx + cardW - innerPadX * 0.85;
        const progText = `${activeMaxStep + 1} / ${totalSteps} ${en ? 'Steps' : '步'}`;
        ctx.font = `700 ${pillFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        const progW = ctx.measureText(progText).width + 16;
        const pH = Math.round(Math.max(17, 19 * uiZ));
        const pY = cy + Math.round((item.headerTopH - pH) * 0.5);
        ctx.fillStyle = hexToRgba(pal.primary, 0.13);
        ctx.beginPath();
        ctx.roundRect(rightCursor - progW, pY, progW, pH, 9);
        ctx.fill();
        ctx.fillStyle = pal.primary;
        ctx.textAlign = 'center';
        ctx.fillText(progText, rightCursor - progW / 2, pY + pH / 2 + 0.5);
        rightCursor -= progW + 8;

        if (state.showVerification && res.verification?.checked) {
          const vOk = res.verification.ok;
          const vTxt = vOk
            ? (en ? `✓ Verified (x=${fmtNum(res.verification.testX)})` : `✓ 数值验算通过 (x=${fmtNum(res.verification.testX)})`)
            : '⚠️ Check';
          const vW = ctx.measureText(vTxt).width + 16;
          if (vW < cardW * 0.45) {
            const vCol = vOk ? pal.success : pal.warning;
            ctx.fillStyle = hexToRgba(vCol, 0.14);
            ctx.beginPath();
            ctx.roundRect(rightCursor - vW, pY, vW, pH, 9);
            ctx.fill();
            ctx.fillStyle = vCol;
            ctx.textAlign = 'center';
            ctx.fillText(vTxt, rightCursor - vW / 2, pY + pH / 2 + 0.5);
          }
        }

        // Main f(x) = ... equation
        const eqSz = baseMathSz * 1.06;
        const availW = Math.max(100, cardW - innerPadX * 2 - eqSz * 3.1);
        const fit = item.origM.w > availW && item.origM.w > 1 ? Math.max(0.48, availW / item.origM.w) : 1;
        const finalSz = eqSz * fit;
        const finalM = fit < 1 ? measureMath(ctx, res.origAst, finalSz, state.notation) : item.origM;
        const mathCenterY = cy + item.headerTopH + (item.h - item.headerTopH - 6) / 2;
        const baselineY = mathCenterY + (finalM.ascent - finalM.descent) / 2;

        ctx.font = mathFont(finalSz, true, true);
        ctx.fillStyle = pal.text;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const fLabel = 'f(x) = ';
        ctx.fillText(fLabel, cx + innerPadX + 2, baselineY);
        const fLabelW = ctx.measureText(fLabel).width;
        drawMath(ctx, res.origAst, cx + innerPadX + 2 + fLabelW, baselineY, finalSz, pal, { notation: state.notation, color: pal.text });
        ctx.restore();
        continue;
      }

      // Step Card
      const st = item.step;
      const cx = pad;
      const cy = item.y;
      const isFinal = !!st.isFinal;
      const isLatest = st.index === activeMaxStep && !isFinal;

      ctx.save();
      ctx.fillStyle = isFinal ? hexToRgba(pal.danger, 0.06) : pal.card;
      ctx.strokeStyle = isFinal ? pal.danger : (isLatest ? pal.primary : pal.cardBorder);
      ctx.lineWidth = isFinal ? 2.0 : (isLatest ? 1.7 : 1.2);
      ctx.beginPath();
      ctx.roundRect(cx, cy, cardW, item.h, 13);
      ctx.fill();
      ctx.stroke();

      // Left vertical accent bar
      ctx.fillStyle = isFinal ? pal.danger : (st.rules[0] ? ruleColorFromPalette(st.rules[0].color, pal) : pal.muted);
      ctx.beginPath();
      ctx.roundRect(cx + 1.5, cy + 8, 4, item.h - 16, 2);
      ctx.fill();

      // Top Row: Step Number Pill + Rule Badge Pills
      let px = cx + innerPadX;
      const pillY = cy + item.padTop;
      const stepLabel = isFinal
        ? (en ? '✓ Final Derivative' : '✓ 最终求导结果')
        : (en ? st.labelEn : st.labelBi);

      ctx.font = `800 ${pillFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
      const stepPillW = ctx.measureText(stepLabel).width + Math.round(14 * uiZ);
      ctx.fillStyle = isFinal ? pal.danger : hexToRgba(pal.text, 0.09);
      ctx.beginPath();
      ctx.roundRect(px, pillY, stepPillW, pillH, 6);
      ctx.fill();
      ctx.fillStyle = isFinal ? '#FFFFFF' : pal.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(stepLabel, px + Math.round(7 * uiZ), pillY + pillH / 2 + 0.5);
      px += stepPillW + Math.round(7 * uiZ);

      // Rule badges
      for (const r of st.rules || []) {
        const rName = en ? r.nameEn : r.nameBi;
        const rCol = ruleColorFromPalette(r.color, pal);
        ctx.font = `700 ${pillFontPx.toFixed(1)}px -apple-system, "PingFang SC", sans-serif`;
        const rw = ctx.measureText(rName).width + Math.round(14 * uiZ);
        if (px + rw > cx + cardW - 12) break;
        ctx.fillStyle = hexToRgba(rCol, 0.14);
        ctx.beginPath();
        ctx.roundRect(px, pillY, rw, pillH, 999);
        ctx.fill();
        ctx.strokeStyle = hexToRgba(rCol, 0.35);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = rCol;
        ctx.fillText(rName, px + Math.round(7 * uiZ), pillY + pillH / 2 + 0.5);
        px += rw + 6;
      }

      // Optional Rule Formula & u/v Decomposition Hint Row (Wrapped cleanly!)
      let contentTop = cy + item.padTop + item.topRowH;
      if (item.hintRowH > 0 && item.hintLines.length) {
        ctx.save();
        ctx.font = `600 ${hintFontPx.toFixed(1)}px "Times New Roman", -apple-system, "PingFang SC", sans-serif`;
        ctx.fillStyle = pal.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        item.hintLines.forEach((line, idx) => {
          ctx.fillText(line, cx + innerPadX + 2, contentTop + (idx + 0.5) * hintLineH);
        });
        ctx.restore();
        contentTop += item.hintRowH;
      }

      // Main Typeset Math Expression Row
      const mathAreaH = item.h - (contentTop - cy) - Math.round(8 * uiZ);
      const mathCenterY = contentTop + mathAreaH / 2;
      const baselineY = mathCenterY + (item.effM.ascent - item.effM.descent) / 2;
      const eqColor = isFinal ? pal.danger : pal.text;

      ctx.font = mathFont(item.effSz, st.prefix.includes('f'), true);
      ctx.fillStyle = isFinal ? pal.danger : pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(st.prefix, cx + innerPadX + 2, baselineY);
      const prefW = ctx.measureText(st.prefix + ' ').width;

      drawMath(ctx, st.ast, cx + innerPadX + 2 + prefW, baselineY, item.effSz, pal, {
        notation: state.notation,
        color: eqColor,
        diffColor: pal.aigc,
      });

      ctx.restore();
    }

    // Hint if more steps are hidden
    if (activeMaxStep < totalSteps - 1) {
      const hintY = curY + 4;
      ctx.save();
      ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = pal.primary;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(
        en
          ? `↓ ${totalSteps - 1 - activeMaxStep} more step(s) hidden — press Space or click "Next Step" ↓`
          : `↓ 还有 ${totalSteps - 1 - activeMaxStep} 步待展开 — 按空格键或点击「下一步」继续演示 ↓`,
        pad + cardW / 2,
        hintY
      );
      ctx.restore();
    }

    ctx.restore();

    // Subtle Scrollbar Indicator + Bottom "More steps" hint when scrollable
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

      if (scrollY < maxScrollY - 6) {
        ctx.save();
        const grad = ctx.createLinearGradient(0, boardY + boardH - 36, 0, boardY + boardH);
        grad.addColorStop(0, hexToRgba(pal.bg, 0));
        grad.addColorStop(1, hexToRgba(pal.bg, 0.92));
        ctx.fillStyle = grad;
        ctx.fillRect(boardX, boardY + boardH - 36, boardW - 10, 36);

        const pillTxt = en ? '↕ Scroll / drag board for more' : '↕ 滚轮或拖动板书查看更多步骤';
        ctx.font = '700 10.5px -apple-system, "PingFang SC", sans-serif';
        const pw = ctx.measureText(pillTxt).width + 16;
        const px = boardX + (boardW - pw) / 2;
        const py = boardY + boardH - 22;
        ctx.fillStyle = pal.card;
        ctx.strokeStyle = pal.cardBorder;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, 18, 9);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.primary;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pillTxt, boardX + boardW / 2, py + 9.5);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ---------- Stage Drawing: Interactive f(x) & f'(x) Tangent Graph ----------

  function drawGraph(gx, gy, gw, gh, res, pal, en) {
    lastGraphRect = { x: gx, y: gy, w: gw, h: gh };
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(gx, gy, gw, gh, 14);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.clip();

    const xMin = -4.5;
    const xMax = 4.5;
    const yMin = -4.5;
    const yMax = 4.5;
    const toX = (x) => gx + ((x - xMin) / (xMax - xMin)) * gw;
    const toY = (y) => gy + gh - ((y - yMin) / (yMax - yMin)) * gh;

    // Grid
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

    // Axes
    const ox = toX(0);
    const oy = toY(0);
    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(gx, oy); ctx.lineTo(gx + gw, oy);
    ctx.moveTo(ox, gy); ctx.lineTo(ox, gy + gh);
    ctx.stroke();

    if (!res.error && res.origAst && res.finalAst) {
      const plotAst = (ast, color, lineW, dashed) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW;
        if (dashed) ctx.setLineDash([6, 4]);
        ctx.beginPath();
        const samples = 420;
        let started = false;
        let prevY = null;
        for (let i = 0; i <= samples; i++) {
          const x = xMin + (i / samples) * (xMax - xMin);
          const y = evalDiffAst(ast, x);
          const jump = prevY !== null && Math.abs(y - prevY) > 6;
          if (Number.isFinite(y) && Math.abs(y) < 30 && !jump) {
            const px = toX(x);
            const py = toY(y);
            if (!started) { ctx.moveTo(px, py); started = true; }
            else ctx.lineTo(px, py);
          } else {
            started = false;
          }
          prevY = y;
        }
        ctx.stroke();
        ctx.restore();
      };

      // Original f(x) in primary blue dashed, Derivative f'(x) in red solid
      plotAst(res.origAst, pal.primary, 2.5, true);
      plotAst(res.finalAst, pal.danger, 3.0, false);

      // Probe tangent line at x = state.probeX
      const x0 = state.probeX;
      const y0 = evalDiffAst(res.origAst, x0);
      const m0 = evalDiffAst(res.finalAst, x0);
      const px0 = toX(x0);

      // Vertical guide line
      ctx.save();
      ctx.strokeStyle = hexToRgba(pal.muted, 0.45);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(px0, gy); ctx.lineTo(px0, gy + gh);
      ctx.stroke();
      ctx.restore();

      if (Number.isFinite(y0) && Number.isFinite(m0) && Math.abs(y0) < 20 && Math.abs(m0) < 40) {
        // Tangent segment on f(x)
        const span = 1.2;
        ctx.save();
        ctx.strokeStyle = pal.success;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(toX(x0 - span), toY(y0 - m0 * span));
        ctx.lineTo(toX(x0 + span), toY(y0 + m0 * span));
        ctx.stroke();

        // Point on f(x)
        ctx.fillStyle = pal.primary;
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px0, toY(y0), 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        // Point on f'(x)
        ctx.fillStyle = pal.danger;
        ctx.beginPath(); ctx.arc(px0, toY(m0), 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      // Legend & live slope card
      ctx.save();
      const boxW = Math.min(gw - 20, 224);
      const boxH = 66;
      ctx.fillStyle = hexToRgba(pal.bg, 0.9);
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(gx + 10, gy + 10, boxW, boxH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 11.5px "Times New Roman", -apple-system, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = pal.primary;
      ctx.fillText(`--- f(x)   f(${fmtNum(x0)}) = ${fmtNum(y0)}`, gx + 18, gy + 24);
      ctx.fillStyle = pal.danger;
      ctx.fillText(`━━ f′(x)  f′(${fmtNum(x0)}) = ${fmtNum(m0)}`, gx + 18, gy + 43);
      ctx.fillStyle = pal.success;
      ctx.font = '600 10.5px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(en ? 'Drag graph horizontally to move tangent x₀' : '左右拖动图像移动切点 x₀ 观察斜率', gx + 18, gy + 61);
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- Stage Drawing: Floating Formula Reference Card ----------

  function drawFormulaSheet(x, y, w, res, pal, en) {
    const usedSet = new Set(res?.rulesSummary || []);
    const isUs = state.notation === 'us';
    const rowH = 21;
    const trigCount = TRIG_FORMULAS.length;
    const invCount = INV_TRIG_FORMULAS.length;
    const h = 34 + trigCount * rowH + 14 + invCount * rowH + 12 + 3 * 19 + 10;

    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Header
    ctx.fillStyle = hexToRgba(pal.primary, 0.1);
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, w - 2, 28, [13, 13, 0, 0]);
    ctx.fill();
    ctx.font = '800 11.5px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.primary;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(en ? '📘 Trig & Rules Reference' : '📘 三角求导与核心法则速查', x + 12, y + 15);

    let cy = y + 36;
    const drawRow = (leftTxt, rightTxt, isActive) => {
      if (isActive) {
        ctx.fillStyle = pal.highlight;
        ctx.beginPath();
        ctx.roundRect(x + 7, cy - 1, w - 14, rowH - 2, 5);
        ctx.fill();
      }
      ctx.font = `${isActive ? '700' : '600'} 12px "Times New Roman", Georgia, serif`;
      ctx.fillStyle = isActive ? pal.text : pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(leftTxt, x + 12, cy + rowH / 2 - 1);

      ctx.fillStyle = isActive ? pal.danger : pal.text;
      ctx.textAlign = 'right';
      ctx.fillText(rightTxt, x + w - 12, cy + rowH / 2 - 1);
      cy += rowH;
    };

    for (const f of TRIG_FORMULAS) {
      const lhs = `(${isUs && f.fnUs ? f.fnUs : f.fn})′`;
      const rhs = isUs && f.dfnUs ? f.dfnUs : f.dfn;
      drawRow(lhs, `= ${rhs}`, usedSet.has(f.ruleKey));
    }

    // Divider
    ctx.strokeStyle = pal.border || pal.cardBorder;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x + 10, cy + 5);
    ctx.lineTo(x + w - 10, cy + 5);
    ctx.stroke();
    ctx.setLineDash([]);
    cy += 12;

    for (const f of INV_TRIG_FORMULAS) {
      const lhs = `(${isUs && f.fnUs ? f.fnUs : f.fn})′`;
      drawRow(lhs, `= ${f.dfn}`, usedSet.has(f.ruleKey));
    }

    // Divider
    ctx.strokeStyle = pal.border || pal.cardBorder;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x + 10, cy + 4);
    ctx.lineTo(x + w - 10, cy + 4);
    ctx.stroke();
    ctx.setLineDash([]);
    cy += 11;

    const coreRules = [
      { key: 'chain', lhs: 'Chain', rhs: '[g(u)]′ = g′(u)·u′' },
      { key: 'product', lhs: 'Product', rhs: '(uv)′ = u′v + uv′' },
      { key: 'quotient', lhs: 'Quotient', rhs: '(u/v)′ = (u′v−uv′)/v²' },
    ];
    for (const cr of coreRules) {
      const active = usedSet.has(cr.key);
      if (active) {
        ctx.fillStyle = pal.highlight;
        ctx.beginPath();
        ctx.roundRect(x + 7, cy - 1, w - 14, 17, 5);
        ctx.fill();
      }
      ctx.font = '700 10.5px -apple-system, sans-serif';
      ctx.fillStyle = active ? pal.primary : pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(cr.lhs, x + 12, cy + 8);

      ctx.font = '600 11px "Times New Roman", Georgia, serif';
      ctx.fillStyle = active ? pal.text : pal.muted;
      ctx.textAlign = 'right';
      ctx.fillText(cr.rhs, x + w - 12, cy + 8);
      cy += 19;
    }

    ctx.restore();
  }

  // ---------- Main Canvas Render ----------

  function draw() {
    const pal = getPalette();
    const en = getLang() === 'en';
    const res = getResult();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle dot grid background for blackboard / notebook feel
    ctx.fillStyle = hexToRgba(pal.grid, 0.75);
    const dotStep = 26;
    for (let x = dotStep; x < width; x += dotStep) {
      for (let y = dotStep; y < height; y += dotStep) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    lastGraphRect = null;
    const isPortraitSplit = width < 820 && height > width * 1.05;
    const allowSheetSide = width >= 720 && !(state.fontScale >= 1.65 && width < 1080);
    const showSheetSide = state.showFormulaSheet && allowSheetSide && state.viewMode === 'board';
    const sheetW = 248;

    if (state.viewMode === 'split') {
      if (isPortraitSplit) {
        const topH = Math.round(height * 0.62);
        drawBoard(0, 0, width, topH, res, pal, en);
        drawGraph(12, topH + 6, width - 24, height - topH - 18, res, pal, en);
      } else {
        const leftW = Math.round(width * 0.6);
        drawBoard(0, 0, leftW, height, res, pal, en);
        drawGraph(leftW + 4, 14, width - leftW - 18, height - 28, res, pal, en);
      }
    } else if (showSheetSide) {
      const sideTop = Math.abs(state.fontScale - 1) > 0.015 ? 48 : 16;
      drawBoard(0, 0, width - sheetW - 12, height, res, pal, en);
      drawFormulaSheet(width - sheetW - 12, sideTop, sheetW, res, pal, en);
    } else {
      drawBoard(0, 0, width, height, res, pal, en);
      if (state.showFormulaSheet && width >= 460 && height >= 440) {
        // Compact corner overlay if narrow
        const compactW = Math.min(242, width - 28);
        drawFormulaSheet(width - compactW - 14, Math.max(14, height - 304), compactW, res, pal, en);
      }
    }

    ctx.restore();
  }

  // ---------- Stage Pointer & Wheel Interactions (Scroll Board / Drag Tangent Probe) ----------

  function onWheel(e) {
    if (e.ctrlKey) return;
    if (maxScrollY <= 0) return;
    e.preventDefault();
    scrollY = Math.max(0, Math.min(maxScrollY, scrollY + e.deltaY * 0.85));
    draw();
    onViewportChange?.();
  }

  function updateProbeFromClientX(clientX) {
    if (!lastGraphRect) return;
    const rect = canvas.getBoundingClientRect();
    const lx = clientX - rect.left;
    const t = Math.max(0, Math.min(1, (lx - lastGraphRect.x) / lastGraphRect.w));
    state.probeX = Math.round((-4.5 + t * 9) * 50) / 50;
    const probeRange = controlsEl.querySelector('#td-probe-range');
    const probeNum = controlsEl.querySelector('#td-probe-num');
    if (probeRange) probeRange.value = String(state.probeX);
    if (probeNum) probeNum.value = fmtNum(state.probeX);
    draw();
  }

  function onPointerDown(e) {
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;

    if (
      lastGraphRect &&
      lx >= lastGraphRect.x &&
      lx <= lastGraphRect.x + lastGraphRect.w &&
      ly >= lastGraphRect.y &&
      ly <= lastGraphRect.y + lastGraphRect.h
    ) {
      draggingProbe = true;
      canvas.setPointerCapture(e.pointerId);
      updateProbeFromClientX(e.clientX);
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
    if (draggingProbe) {
      updateProbeFromClientX(e.clientX);
      return;
    }
    if (draggingScroll) {
      const dy = e.clientY - dragStartY;
      scrollY = Math.max(0, Math.min(maxScrollY, dragStartScrollY - dy));
      draw();
      onViewportChange?.();
    }
  }

  function onPointerUp(e) {
    if (draggingProbe || draggingScroll) {
      draggingProbe = false;
      draggingScroll = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  }

  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);

  // ---------- Step Navigation Helpers ----------

  function setExpression(newExpr, { revealAll = false } = {}) {
    stopAutoPlay();
    applyWithUndo(() => {
      state.expr = newExpr;
      const res = getResult();
      state.visibleStep = revealAll ? Math.max(0, (res.steps?.length || 1) - 1) : Math.min(1, Math.max(0, (res.steps?.length || 1) - 1));
    });
    scrollY = 0;
    renderControls();
    draw();
  }

  function stepNext() {
    const res = getResult();
    const maxIdx = Math.max(0, (res.steps?.length || 1) - 1);
    if (state.visibleStep < maxIdx) {
      state.visibleStep++;
      syncStepControlsOnly();
      draw();
      // Auto-scroll smoothly toward bottom so newly revealed step is visible
      scrollY = maxScrollY;
      draw();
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
    const res = getResult();
    state.visibleStep = Math.max(0, (res.steps?.length || 1) - 1);
    syncStepControlsOnly();
    draw();
  }

  function toggleAutoPlay() {
    if (autoPlayTimer) {
      stopAutoPlay();
      syncStepControlsOnly();
      return;
    }
    const res = getResult();
    const maxIdx = Math.max(0, (res.steps?.length || 1) - 1);
    if (state.visibleStep >= maxIdx) {
      state.visibleStep = 0;
      scrollY = 0;
      draw();
    }
    syncStepControlsOnly();
    autoPlayTimer = setInterval(() => {
      const r = getResult();
      const m = Math.max(0, (r.steps?.length || 1) - 1);
      if (state.visibleStep < m) {
        stepNext();
      } else {
        stopAutoPlay();
        syncStepControlsOnly();
      }
    }, 1500);
    syncStepControlsOnly();
  }

  function syncStepControlsOnly() {
    const en = getLang() === 'en';
    const res = getResult();
    const maxIdx = Math.max(0, (res.steps?.length || 1) - 1);
    const curIdx = Math.max(0, Math.min(state.visibleStep, maxIdx));
    const badge = controlsEl.querySelector('#td-step-badge');
    if (badge) badge.textContent = `${curIdx + 1} / ${maxIdx + 1}`;
    const playBtn = controlsEl.querySelector('#td-auto-play');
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

  function insertAtCursor(text, backOffset = 0) {
    const input = controlsEl.querySelector('#td-expr-input');
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const nextVal = input.value.slice(0, start) + text + input.value.slice(end);
    input.value = nextVal;
    const pos = start + text.length - backOffset;
    input.focus();
    input.setSelectionRange(pos, pos);
    state.expr = nextVal;
    const res = getResult();
    if (!res.error) {
      state.visibleStep = Math.max(0, res.steps.length - 1);
    }
    updateExprStatusOnly();
    draw();
  }

  function updateExprStatusOnly() {
    const en = getLang() === 'en';
    const res = getResult();
    const statusEl = controlsEl.querySelector('#td-expr-status');
    const summaryEl = controlsEl.querySelector('#td-step-jump-list');
    if (statusEl) {
      if (res.error) {
        statusEl.style.color = 'var(--danger)';
        statusEl.textContent = `⚠️ ${res.error}`;
      } else {
        statusEl.style.color = 'var(--success)';
        const vTxt = res.verification?.checked
          ? (res.verification.ok ? (en ? ' · Verified ✓' : ' · 数值验算通过 ✓') : ' · Check ⚠️')
          : '';
        statusEl.textContent = en
          ? `✓ ${res.steps.length} steps ready${vTxt}`
          : `✓ 已生成 ${res.steps.length} 步求导过程${vTxt}`;
      }
    }
    if (summaryEl) {
      summaryEl.innerHTML = buildStepJumpHtml(res, en);
      bindStepJumpClicks();
    }
    syncStepControlsOnly();
  }

  function buildStepJumpHtml(res, en) {
    if (res.error || !res.steps.length) return '';
    const curIdx = Math.max(0, Math.min(state.visibleStep, res.steps.length - 1));
    return res.steps.map((st) => {
      const label = st.isFinal
        ? (en ? 'Final' : '结果')
        : (st.index === 0 ? (en ? 'Given' : '原式') : `S${st.index}`);
      const ruleShort = st.rules[0] ? (en ? st.rules[0].nameEn.split(':')[0] : st.rules[0].nameBi.split(' ')[0]) : '';
      return `<button class="preset-btn ${st.index === curIdx ? 'active' : ''}" data-jump-step="${st.index}" type="button" title="${escapeHtml(st.text)}">${label}${ruleShort ? ` · ${escapeHtml(ruleShort)}` : ''}</button>`;
    }).join('');
  }

  function bindStepJumpClicks() {
    controlsEl.querySelectorAll('[data-jump-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopAutoPlay();
        state.visibleStep = parseInt(btn.dataset.jumpStep, 10);
        syncStepControlsOnly();
        draw();
      });
    });
  }

  // ---------- Render Right Controls Pane ----------

  function renderControls() {
    const en = getLang() === 'en';
    const res = getResult();
    const maxIdx = Math.max(0, (res.steps?.length || 1) - 1);
    const curIdx = Math.max(0, Math.min(state.visibleStep, maxIdx));
    const normExpr = state.expr.replace(/\s+/g, '');

    const activePresetList = state.presetTab === 'custom'
      ? customPresets
      : (PRESET_GROUPS[state.presetTab]?.items || []);

    controlsEl.innerHTML = `
      <!-- Function Input + Quick Math Keypad -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>✏️ ${en ? 'Arbitrary Function f(x)' : '任意函数求导输入 f(x)'}</span>
          <button class="preset-btn" id="td-clear-expr" type="button">${en ? 'Clear' : '清空'}</button>
        </div>

        <div class="ctrl-row">
          <input id="td-expr-input" type="text" class="text-input" value="${escapeHtml(state.expr)}" placeholder="e.g. sin(3x+4), cos^2(x)-sin^2(x), x^2*sec(2x)" autocomplete="off" />
          <div id="td-expr-status" style="font-size:11.5px;color:${res.error ? 'var(--danger)' : 'var(--success)'};">
            ${res.error
              ? `⚠️ ${escapeHtml(res.error)}`
              : (en
                ? `✓ ${res.steps.length} steps ready${res.verification?.ok ? ' · Verified ✓' : ''}`
                : `✓ 已生成 ${res.steps.length} 步求导过程${res.verification?.ok ? ' · 数值验算通过 ✓' : ''}`)}
          </div>
        </div>

        <div class="math-keypad">
          ${KEYPAD_KEYS.map((k, idx) => `<button class="keypad-btn" data-kidx="${idx}" type="button">${escapeHtml(k.label)}</button>`).join('')}
        </div>
      </div>

      <!-- Step-by-Step Playback Controls -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>🎬 ${en ? 'Step-by-Step Presentation' : '分步板书演示控制'}</span>
          <span class="pill-count" id="td-step-badge">${curIdx + 1} / ${maxIdx + 1}</span>
        </div>

        <div class="step-playbar">
          <button class="preset-btn" id="td-step-reset" type="button">⏮ ${en ? 'Start' : '归零'}</button>
          <button class="preset-btn" id="td-step-prev" type="button">◀ ${en ? 'Prev' : '上一步'}</button>
          <button class="preset-btn" id="td-step-next" type="button">▶ ${en ? 'Next' : '下一步'}</button>
          <button class="preset-btn" id="td-step-all" type="button">⏭ ${en ? 'All' : '全部'}</button>
        </div>

        <button class="preset-btn ${autoPlayTimer ? 'active' : ''}" id="td-auto-play" type="button" style="width:100%;">
          ${autoPlayTimer ? (en ? '⏸ Pause Demo' : '⏸ 暂停自动演示') : (en ? '▶ Auto Step-by-Step' : '▶ 自动逐步演示 (Space 键下一步)')}
        </button>

        <div id="td-step-jump-list" class="preset-grid">
          ${buildStepJumpHtml(res, en)}
        </div>
      </div>

      <!-- Categorized Presets (Exercises 11.1–11.5, 6 Trig Formulas, Rules, Custom) -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>📚 ${en ? 'Problem Library & Presets' : '经典例题与公式预设库'}</span>
          <button class="preset-btn add-bubble-btn" id="td-save-custom" type="button">+ ${en ? 'Save' : '收藏当前'}</button>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.presetTab === 'exercises' ? 'active' : ''}" data-ptab="exercises" type="button">${en ? 'Ex 11.1–11.5' : '教材习题'}</button>
          <button class="preset-btn ${state.presetTab === 'formulas' ? 'active' : ''}" data-ptab="formulas" type="button">${en ? '6 Trig' : '三角公式'}</button>
          <button class="preset-btn ${state.presetTab === 'rules' ? 'active' : ''}" data-ptab="rules" type="button">${en ? 'Rules Mix' : '乘除链式'}</button>
          <button class="preset-btn ${state.presetTab === 'custom' ? 'active' : ''}" data-ptab="custom" type="button">${en ? `Saved (${customPresets.length})` : `自存 (${customPresets.length})`}</button>
        </div>

        <div class="preset-grid">
          ${activePresetList.length === 0
            ? `<div style="font-size:12px;color:var(--text-muted);padding:6px 2px;">${en ? 'No saved expressions yet. Click "+ Save" to bookmark any function.' : '还没有收藏的题目，点击右上角「+ 收藏当前」即可保存常用函数。'}</div>`
            : activePresetList.map((item, idx) => {
                const isAct = normExpr === item.expr.replace(/\s+/g, '');
                if (state.presetTab === 'custom') {
                  return `
                    <span class="custom-bubble ${isAct ? 'active' : ''}">
                      <button class="custom-bubble-apply" data-pexpr="${escapeHtml(item.expr)}" type="button">${escapeHtml(item.label)}</button>
                      <button class="custom-bubble-act del" data-del-custom="${idx}" type="button" title="${en ? 'Delete' : '删除'}">×</button>
                    </span>
                  `;
                }
                return `<button class="preset-btn ${isAct ? 'active' : ''}" data-pexpr="${escapeHtml(item.expr)}" type="button">${escapeHtml(item.label)}</button>`;
              }).join('')}
        </div>
      </div>

      <!-- Display & Teaching Settings -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>👁️ ${en ? 'Board & Visual Options' : '板书与画面显示设置'}</span>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.viewMode === 'board' ? 'active' : ''}" data-vmode="board" type="button">📋 ${en ? 'Algebra Board' : '纯代数板书'}</button>
          <button class="preset-btn ${state.viewMode === 'split' ? 'active' : ''}" data-vmode="split" type="button">📊 ${en ? 'Board + Graph' : '板书 + 图像联动'}</button>
        </div>

        ${state.viewMode === 'split' ? `
          <div class="ctrl-row">
            <div class="ctrl-label-line">
              <span>${en ? 'Tangent probe x₀' : '切线斜率验证点 x₀'}</span>
            </div>
            <div class="ctrl-slider-line">
              <input type="range" id="td-probe-range" min="-4" max="4" step="0.05" value="${state.probeX}" />
              <input type="number" class="ctrl-num-input" id="td-probe-num" step="0.1" value="${fmtNum(state.probeX)}" />
            </div>
          </div>
        ` : ''}

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>${en ? 'Board Zoom / Font Size (⌘± or Pinch)' : '板书双指 / ⌘± 矢量缩放'}</span>
            <span>${Math.round(state.fontScale * 100)}%</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="td-font-scale" min="${ZOOM_MIN}" max="${ZOOM_MAX}" step="0.05" value="${state.fontScale}" />
          </div>
        </div>

        <div class="display-toggle-group">
          <label class="toggle-switch-row">
            <span>${en ? 'Trig & Rules cheat sheet on stage' : '在画布旁显示三角公式速查卡'}</span>
            <input type="checkbox" id="td-opt-sheet" ${state.showFormulaSheet ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show rule formula & u/v hints' : '每步显示法则公式与 u/v 拆解提示'}</span>
            <input type="checkbox" id="td-opt-hints" ${state.showRuleHints ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Numerical derivative verification' : '显示数值导数验算标志'}</span>
            <input type="checkbox" id="td-opt-verify" ${state.showVerification ? 'checked' : ''} />
          </label>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>${en ? 'Trig Notation Style' : '三角符号风格'}</span>
          </div>
          <div class="preset-grid">
            <button class="preset-btn ${state.notation === 'uk' ? 'active' : ''}" data-not="uk" type="button">A-Level (cosec, sin⁻¹)</button>
            <button class="preset-btn ${state.notation === 'us' ? 'active' : ''}" data-not="us" type="button">AP / US (csc, arcsin)</button>
          </div>
        </div>
      </div>
    `;

    // Wire events
    const exprInput = controlsEl.querySelector('#td-expr-input');
    if (exprInput) {
      exprInput.addEventListener('input', (e) => {
        stopAutoPlay();
        state.expr = e.target.value;
        const r = getResult();
        if (!r.error) {
          state.visibleStep = Math.max(0, r.steps.length - 1);
        }
        scrollY = 0;
        updateExprStatusOnly();
        draw();
      });
      exprInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          exprInput.blur();
          stepReset();
          setTimeout(() => stepNext(), 80);
        }
      });
    }

    const clearBtn = controlsEl.querySelector('#td-clear-expr');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.expr = '';
        if (exprInput) {
          exprInput.value = '';
          exprInput.focus();
        }
        updateExprStatusOnly();
        draw();
      });
    }

    controlsEl.querySelectorAll('[data-kidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = KEYPAD_KEYS[parseInt(btn.dataset.kidx, 10)];
        if (k) insertAtCursor(k.insert, k.back);
      });
    });

    controlsEl.querySelector('#td-step-reset')?.addEventListener('click', stepReset);
    controlsEl.querySelector('#td-step-prev')?.addEventListener('click', stepPrev);
    controlsEl.querySelector('#td-step-next')?.addEventListener('click', stepNext);
    controlsEl.querySelector('#td-step-all')?.addEventListener('click', stepShowAll);
    controlsEl.querySelector('#td-auto-play')?.addEventListener('click', toggleAutoPlay);

    bindStepJumpClicks();

    controlsEl.querySelectorAll('[data-ptab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.presetTab = btn.dataset.ptab;
        renderControls();
      });
    });

    controlsEl.querySelectorAll('[data-pexpr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setExpression(btn.dataset.pexpr, { revealAll: true });
      });
    });

    controlsEl.querySelectorAll('[data-del-custom]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.delCustom, 10);
        customPresets.splice(idx, 1);
        saveCustomPresets(customPresets);
        renderControls();
      });
    });

    controlsEl.querySelector('#td-save-custom')?.addEventListener('click', () => {
      const expr = state.expr.trim();
      if (!expr) return;
      const r = getResult();
      if (r.error) {
        toast?.(en ? 'Fix expression error before saving' : '请先修正公式错误再收藏');
        return;
      }
      if (!customPresets.some((p) => p.expr === expr)) {
        customPresets.unshift({ label: r.origText || expr, expr });
        saveCustomPresets(customPresets);
      }
      state.presetTab = 'custom';
      renderControls();
      toast?.(en ? 'Saved to custom presets' : '已收藏到自定义题目列表');
    });

    controlsEl.querySelectorAll('[data-vmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewMode = btn.dataset.vmode;
        renderControls();
        draw();
      });
    });

    const probeRange = controlsEl.querySelector('#td-probe-range');
    const probeNum = controlsEl.querySelector('#td-probe-num');
    if (probeRange) {
      probeRange.addEventListener('input', (e) => {
        state.probeX = parseFloat(e.target.value);
        if (probeNum) probeNum.value = fmtNum(state.probeX);
        draw();
      });
    }
    if (probeNum) {
      probeNum.addEventListener('change', (e) => {
        const v = parseFloat(e.target.value);
        if (Number.isFinite(v)) {
          state.probeX = Math.max(-4, Math.min(4, v));
          if (probeRange) probeRange.value = String(state.probeX);
          draw();
        }
      });
    }

    const fontSlider = controlsEl.querySelector('#td-font-scale');
    if (fontSlider) {
      fontSlider.addEventListener('input', (e) => {
        setZoomScale(parseFloat(e.target.value), height * 0.5);
      });
    }

    controlsEl.querySelector('#td-opt-sheet')?.addEventListener('change', (e) => {
      state.showFormulaSheet = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#td-opt-hints')?.addEventListener('change', (e) => {
      state.showRuleHints = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#td-opt-verify')?.addEventListener('change', (e) => {
      state.showVerification = e.target.checked;
      draw();
    });

    controlsEl.querySelectorAll('[data-not]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.notation = btn.dataset.not;
        renderControls();
        draw();
      });
    });
  }

  // Initial render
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
      }
    },
    getState: () => snapState(),
    setState: (saved) => {
      stopAutoPlay();
      if (saved && typeof saved === 'object') {
        Object.assign(state, saved);
        cachedExpr = null;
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
