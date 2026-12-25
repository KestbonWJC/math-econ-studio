// models/function-transformations/model.js
// Deep Interactive Studio: Edexcel P1 6 Core Transformations + Combined a·f(bx+p)+d Order Traps
// + 7 Base Functions (incl. Reciprocal with moving asymptotes) + Custom f(x) + Direct Canvas Dragging

import { getPalette, getLang } from '../../core/theme-i18n.js';
import { compileMathExpr } from '../../core/math-parser.js';

const BASE_FUNCTIONS = [
  {
    id: 'parabola-asym',
    name: '(x − 2)² − 1',
    expr: '(x - 2)^2 - 1',
    fn: (x) => (x - 2) * (x - 2) - 1,
    points: [
      { label: { en: 'Vertex', bi: '顶点 Vertex' }, x: 2, y: -1, isVertex: true },
      { label: { en: 'x-int 1', bi: 'x 截距 1' }, x: 1, y: 0 },
      { label: { en: 'x-int 2', bi: 'x 截距 2' }, x: 3, y: 0 },
      { label: { en: 'y-int', bi: 'y 截距' }, x: 0, y: 3 },
    ],
    asymptotes: { v: [], h: [] },
  },
  {
    id: 'parabola-roots',
    name: 'x(x − 4)',
    expr: 'x*(x - 4)',
    fn: (x) => x * (x - 4),
    points: [
      { label: { en: 'Vertex', bi: '顶点 Vertex' }, x: 2, y: -4, isVertex: true },
      { label: { en: 'Origin', bi: '原点 / 截距' }, x: 0, y: 0 },
      { label: { en: 'x-int 2', bi: 'x 截距 2' }, x: 4, y: 0 },
      { label: { en: 'Point P', bi: '参考点 P' }, x: 5, y: 5 },
    ],
    asymptotes: { v: [], h: [] },
  },
  {
    id: 'parabola-sym',
    name: 'x² (Symmetry)',
    expr: 'x^2',
    fn: (x) => x * x,
    points: [
      { label: { en: 'Vertex', bi: '顶点 Vertex' }, x: 0, y: 0, isVertex: true },
      { label: { en: 'Point A', bi: '参考点 A' }, x: 1, y: 1 },
      { label: { en: 'Point B', bi: '参考点 B' }, x: 2, y: 4 },
    ],
    asymptotes: { v: [], h: [] },
  },
  {
    id: 'cubic',
    name: '0.25x(x−2)(x+2)',
    expr: '0.25*x*(x - 2)*(x + 2)',
    fn: (x) => 0.25 * x * (x - 2) * (x + 2),
    points: [
      { label: { en: 'Origin', bi: '拐点 (0,0)' }, x: 0, y: 0, isVertex: true },
      { label: { en: 'Root −2', bi: 'x 截距 −2' }, x: -2, y: 0 },
      { label: { en: 'Root +2', bi: 'x 截距 +2' }, x: 2, y: 0 },
      { label: { en: 'Local Min', bi: '极小值点' }, x: 1.15, y: -0.77 },
    ],
    asymptotes: { v: [], h: [] },
  },
  {
    id: 'reciprocal',
    name: '2 / (x − 1)',
    expr: '2 / (x - 1)',
    fn: (x) => (Math.abs(x - 1) < 1e-4 ? NaN : 2 / (x - 1)),
    points: [
      { label: { en: 'Key Pt A', bi: '关键点 A' }, x: 2, y: 2, isVertex: true },
      { label: { en: 'Key Pt B', bi: '关键点 B' }, x: 3, y: 1 },
      { label: { en: 'y-int', bi: 'y 截距' }, x: 0, y: -2 },
    ],
    asymptotes: { v: [1], h: [0] },
  },
  {
    id: 'trig-sin',
    name: '2 sin(x)',
    expr: '2*sin(x)',
    fn: (x) => 2 * Math.sin(x),
    points: [
      { label: { en: 'Peak', bi: '波峰' }, x: 1.57, y: 2, isVertex: true },
      { label: { en: 'Origin', bi: '原点' }, x: 0, y: 0 },
      { label: { en: 'Root π', bi: '零点 π' }, x: 3.14, y: 0 },
      { label: { en: 'Trough', bi: '波谷' }, x: -1.57, y: -2 },
    ],
    asymptotes: { v: [], h: [] },
  },
  {
    id: 'modulus',
    name: '|x − 1| − 2',
    expr: 'abs(x - 1) - 2',
    fn: (x) => Math.abs(x - 1) - 2,
    points: [
      { label: { en: 'Corner', bi: '尖点 Vertex' }, x: 1, y: -2, isVertex: true },
      { label: { en: 'x-int 1', bi: 'x 截距 1' }, x: -1, y: 0 },
      { label: { en: 'x-int 2', bi: 'x 截距 2' }, x: 3, y: 0 },
      { label: { en: 'y-int', bi: 'y 截距' }, x: 0, y: -1 },
    ],
    asymptotes: { v: [], h: [] },
  },
];

const SINGLE_MODES = [
  {
    name: { en: '1. Vertical Translation', bi: '1. 上下平移' },
    eq: 'y = f(x) + a',
    sliderLabel: { en: 'Parameter a (outside · direct)', bi: '参数 a（括号外 · 顺着来）' },
    min: -4, max: 4, init: 0,
    presets: [
      { label: 'a = 0', val: 0 },
      { label: 'a = +3 (↑3)', val: 3 },
      { label: 'a = −2 (↓2)', val: -2 },
    ],
    keyframes: [0, 3, 3, -2, -2, 0],
    rule: {
      en: '<strong>Outside f(x) acts on y directly:</strong> x stays fixed, every y-coordinate becomes <b>y + a</b>.',
      bi: '<strong>括号外面动 y（顺着来）</strong>：x 不变，所有点 y 坐标直接 <b>+ a</b>（正上负下）。',
    },
    ms: (v, en) => en
      ? `<b>Mark Scheme:</b> Translation by the vector (0, ${fmt(v)})`
      : `<b>Edexcel 满分话术：</b>Translation by the vector (0, ${fmt(v)})`,
    badge: (v) => `y = f(x) ${v >= 0 ? '+ ' + fmt(v) : '− ' + fmt(Math.abs(v))}`,
    mapPt: (p, a) => ({ x: p.x, y: p.y + a, pinned: false }),
    evalY: (fn, x, a) => fn(x) + a,
    mapAsym: (as, a) => ({ v: [...as.v], h: as.h.map((y) => y + a) }),
  },
  {
    name: { en: '2. Horizontal Translation', bi: '2. 左右平移' },
    eq: 'y = f(x + a)',
    sliderLabel: { en: 'Parameter a (inside · opposite)', bi: '参数 a（括号内 · 反着来）' },
    min: -4, max: 4, init: 0,
    presets: [
      { label: 'a = 0', val: 0 },
      { label: 'f(x + 3) ←3', val: 3 },
      { label: 'f(x − 2) →2', val: -2 },
    ],
    keyframes: [0, 3, 3, -2, -2, 0],
    rule: {
      en: '<strong>Inside f(x) acts on x inversely:</strong> y stays fixed, every x becomes <b>x − a</b>. So f(x + 3) shifts <b>LEFT 3</b>!',
      bi: '<strong>括号里面动 x（反着来）</strong>：y 不变，x 坐标变成 <b>x − a</b>。所以 f(x + 3) 是往<b>左</b>移 3 格！',
    },
    ms: (v, en) => en
      ? `<b>Mark Scheme:</b> Translation by the vector (${fmt(-v)}, 0)`
      : `<b>Edexcel 满分话术：</b>Translation by the vector (${fmt(-v)}, 0)`,
    badge: (v) => `y = f(x ${v >= 0 ? '+ ' + fmt(v) : '− ' + fmt(Math.abs(v))})`,
    mapPt: (p, a) => ({ x: p.x - a, y: p.y, pinned: false }),
    evalY: (fn, x, a) => fn(x + a),
    mapAsym: (as, a) => ({ v: as.v.map((x) => x - a), h: [...as.h] }),
  },
  {
    name: { en: '3. Vertical Stretch', bi: '3. 垂直伸缩' },
    eq: 'y = a f(x)',
    sliderLabel: { en: 'Scale Factor a (outside · ×a)', bi: '系数 a（括号外 · 乘 a）' },
    min: 0.25, max: 3, init: 1,
    presets: [
      { label: 'a = 1', val: 1 },
      { label: '2 f(x) ×2', val: 2 },
      { label: '0.5 f(x) ÷2', val: 0.5 },
    ],
    keyframes: [1, 2.2, 2.2, 0.5, 0.5, 1],
    rule: {
      en: '<strong>Multiply y by a:</strong> x stays fixed, y becomes <b>a·y</b>. Notice <b>x-intercepts (y = 0) are invariant!</b>',
      bi: '<strong>括号外乘 a</strong>：x 不变，y 乘以 a。注意：<b>x 轴截距（y = 0）死死钉住不动</b>！',
    },
    ms: (v, en) => en
      ? `<b>Mark Scheme:</b> Stretch parallel to the y-axis with scale factor ${fmt(v)}`
      : `<b>Edexcel 满分话术：</b>Stretch parallel to the y-axis with scale factor ${fmt(v)}`,
    badge: (v) => `y = ${fmt(v)} f(x)`,
    mapPt: (p, a) => ({ x: p.x, y: p.y * a, pinned: Math.abs(p.y) < 1e-6 }),
    evalY: (fn, x, a) => a * fn(x),
    mapAsym: (as, a) => ({ v: [...as.v], h: as.h.map((y) => y * a) }),
  },
  {
    name: { en: '4. Horizontal Stretch', bi: '4. 水平伸缩' },
    eq: 'y = f(ax)',
    sliderLabel: { en: 'Factor a (inside · ÷a)', bi: '系数 a（括号内 · 除以 a）' },
    min: 0.4, max: 2.5, init: 1,
    presets: [
      { label: 'a = 1', val: 1 },
      { label: 'f(2x) SF 1/2', val: 2 },
      { label: 'f(0.5x) SF 2', val: 0.5 },
    ],
    keyframes: [1, 2, 2, 0.5, 0.5, 1],
    rule: {
      en: '<strong>Divide x by a (inverse!):</strong> y stays fixed, x becomes <b>x ÷ a</b>. <b>y-intercept (x = 0) stays invariant!</b>',
      bi: '<strong>括号内除以 a（反着来）</strong>：y 不变，x 变成 <b>x ÷ a</b>。<b>y 轴截距（x = 0）钉住不动</b>！',
    },
    ms: (v, en) => en
      ? `<b>Mark Scheme:</b> Stretch parallel to the x-axis with scale factor ${fmt(1 / v)}`
      : `<b>Edexcel 满分话术：</b>Stretch parallel to the x-axis with scale factor ${fmt(1 / v)}`,
    badge: (v) => `y = f(${fmt(v)}x)`,
    mapPt: (p, a) => ({ x: p.x / a, y: p.y, pinned: Math.abs(p.x) < 1e-6 }),
    evalY: (fn, x, a) => fn(a * x),
    mapAsym: (as, a) => ({ v: as.v.map((x) => x / a), h: [...as.h] }),
  },
  {
    name: { en: '5. Reflect in x-axis', bi: '5. x 轴翻折' },
    eq: 'y = −f(x)',
    sliderLabel: { en: 'Morph Progress t (1 → −1)', bi: '翻折进度 t（1 → −1）' },
    min: -1, max: 1, init: 1,
    presets: [
      { label: 'Original (+1)', val: 1 },
      { label: 'y = −f(x)', val: -1 },
    ],
    keyframes: [1, -1, -1, 1],
    rule: {
      en: '<strong>Minus outside f(x):</strong> (x, y) → <b>(x, −y)</b>. Every x-intercept stays pinned!',
      bi: '<strong>负号在括号外</strong>：(x, y) → <b>(x, −y)</b>，所有 x 轴截距钉住不动！',
    },
    ms: (_, en) => en
      ? '<b>Mark Scheme:</b> Reflection in the x-axis (must use "in"!)'
      : '<b>Edexcel 满分话术：</b>Reflection in the x-axis（介词必须用 in！）',
    badge: (v) => (v < 0 ? 'y = −f(x)' : 'y = f(x) → −f(x)'),
    mapPt: (p, t) => ({ x: p.x, y: p.y * t, pinned: Math.abs(p.y) < 1e-6 }),
    evalY: (fn, x, t) => t * fn(x),
    mapAsym: (as, t) => ({ v: [...as.v], h: as.h.map((y) => y * t) }),
  },
  {
    name: { en: '6. Reflect in y-axis', bi: '6. y 轴翻折' },
    eq: 'y = f(−x)',
    sliderLabel: { en: 'Morph Progress t (0 → 1)', bi: '镜像进度 t（0 → 1）' },
    min: 0, max: 1, init: 0,
    presets: [
      { label: 'Original (0)', val: 0 },
      { label: 'y = f(−x)', val: 1 },
    ],
    keyframes: [0, 1, 1, 0],
    rule: {
      en: '<strong>Minus inside f(x):</strong> (x, y) → <b>(−x, y)</b>. y-intercept stays pinned! (Asymmetric f(x)=(x−2)²−1 makes reflection obvious.)',
      bi: '<strong>负号在括号内</strong>：(x, y) → <b>(−x, y)</b>，y 轴截距钉住不动！（用不对称抛物线一眼看清左右镜像）',
    },
    ms: (_, en) => en
      ? '<b>Mark Scheme:</b> Reflection in the y-axis (must use "in"!)'
      : '<b>Edexcel 满分话术：</b>Reflection in the y-axis（介词必须用 in！）',
    badge: (v) => (v > 0.5 ? 'y = f(−x)' : 'y = f(x) → f(−x)'),
    mapPt: (p, t) => ({ x: p.x * (1 - 2 * t), y: p.y, pinned: Math.abs(p.x) < 1e-6 }),
    evalMorphX: (x, t) => x * (1 - 2 * t),
    mapAsym: (as, t) => ({ v: as.v.map((x) => x * (1 - 2 * t)), h: [...as.h] }),
  },
];

function fmt(n) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 1e-6) return '0';
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CUSTOM_PRESETS_KEY = 'mathecon_tf_custom_presets_v1';

function loadCustomPresets() {
  try {
    const raw = JSON.parse(localStorage.getItem(CUSTOM_PRESETS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function saveCustomPresets(map) {
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function formatAutoPresetLabel(modeIdx, val) {
  if (modeIdx === 0) {
    if (Math.abs(val) < 1e-6) return 'a = 0';
    return val > 0 ? `a = +${fmt(val)} (↑${fmt(val)})` : `a = −${fmt(Math.abs(val))} (↓${fmt(Math.abs(val))})`;
  }
  if (modeIdx === 1) {
    if (Math.abs(val) < 1e-6) return 'a = 0';
    return val > 0 ? `f(x + ${fmt(val)}) ←${fmt(val)}` : `f(x − ${fmt(Math.abs(val))}) →${fmt(Math.abs(val))}`;
  }
  if (modeIdx === 2) {
    return `${fmt(val)} f(x) ×${fmt(val)}`;
  }
  if (modeIdx === 3) {
    const sf = Math.abs(val) > 1e-6 ? fmt(1 / val) : '∞';
    return `f(${fmt(val)}x) SF ${sf}`;
  }
  return `t = ${fmt(val)}`;
}

const DEFAULT_STATE = {
  studioTab: 'single', // 'single' | 'combined'
  funcId: 'parabola-asym',
  customExpr: 'x^3 - 3*x',
  modeIdx: 0,
  param: 0,
  // Combined: y = a * f(b*x + p) + d
  combA: 1,
  combB: 2,
  combP: 3,
  combD: 0,
  combOrder: 'shift-first', // 'shift-first' (f(x+p) then f(bx+p)) | 'stretch-first' (f(bx) then f(b(x+p/b)))
  showIntermediate: true,
  zoom: 1.0,
  viewCenterX: 0,
  viewCenterY: 0.6,
};

function computeNiceStep(pxPerUnit) {
  const targetPx = 78;
  const raw = targetPx / Math.max(1e-9, pxPerUnit);
  const exp = Math.floor(Math.log10(raw));
  const pow = Math.pow(10, exp);
  const norm = raw / pow;
  let mult, subDivs;
  if (norm < 1.5) { mult = 1; subDivs = 5; }
  else if (norm < 3.5) { mult = 2; subDivs = 4; }
  else if (norm < 7.5) { mult = 5; subDivs = 5; }
  else { mult = 10; subDivs = 5; }
  return { major: mult * pow, subDivs };
}

function formatAxisTick(val, majorStep) {
  if (Math.abs(val) < majorStep * 1e-6) return '0';
  const absV = Math.abs(val);
  if (absV >= 1e5 || (absV > 0 && absV < 1e-3)) {
    return val.toExponential(1).replace(/\.0e/, 'e').replace('+', '');
  }
  const decimals = Math.max(0, -Math.floor(Math.log10(majorStep)) + 1);
  const fixed = val.toFixed(Math.min(8, decimals));
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

export function createModel({ stageEl, controlsEl, toast, onViewportChange }) {
  const notifyView = onViewportChange || (() => {});
  const state = { ...DEFAULT_STATE };
  let playing = false;
  let animClock = 0;
  let targetAnim = null;
  let lastTs = performance.now();
  let rafId = null;

  let customCompiled = compileMathExpr(state.customExpr);
  let customPresets = loadCustomPresets();
  // Inline bubble editor state: null | { mode: 'add' | 'edit', id?: string, val: string, label: string }
  let bubbleEditor = null;

  // Canvas setup
  stageEl.innerHTML = `<canvas class="tf-canvas" style="width:100%;height:100%;display:block;cursor:grab;"></canvas>`;
  const canvas = stageEl.querySelector('canvas');
  const ctx = canvas.getContext('2d');

  let width = 800;
  let height = 500;
  let dpr = Math.min(window.devicePixelRatio || 2, 2.5);

  function getActiveFunc() {
    if (state.funcId === 'custom') {
      const fn = customCompiled.fn || ((x) => x * x);
      const pts = [
        { label: { en: 'x = 0', bi: 'y 截距' }, x: 0, y: fn(0) },
        { label: { en: 'x = 1', bi: '点 x=1' }, x: 1, y: fn(1), isVertex: true },
        { label: { en: 'x = 2', bi: '点 x=2' }, x: 2, y: fn(2) },
      ].filter((p) => Number.isFinite(p.y) && Math.abs(p.y) < 50);
      return {
        id: 'custom',
        name: state.customExpr,
        fn,
        points: pts,
        asymptotes: { v: [], h: [] },
      };
    }
    return BASE_FUNCTIONS.find((f) => f.id === state.funcId) || BASE_FUNCTIONS[0];
  }

  function resize() {
    const w = stageEl.clientWidth;
    const h = stageEl.clientHeight;
    if (!w || !h) return;
    width = w;
    height = h;
    dpr = Math.min(window.devicePixelRatio || 2, 2.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(stageEl);

  function getGraphMetrics() {
    const baseScale = Math.min(width / 14.5, height / 12.5);
    const scale = baseScale * state.zoom;
    return {
      baseScale,
      scale,
      cx: width * 0.5,
      cy: height * 0.5,
    };
  }

  function worldToScreen(wx, wy) {
    const { scale, cx, cy } = getGraphMetrics();
    return {
      x: cx + (wx - state.viewCenterX) * scale,
      y: cy - (wy - state.viewCenterY) * scale,
    };
  }

  function screenToWorld(sx, sy) {
    const { scale, cx, cy } = getGraphMetrics();
    return {
      x: state.viewCenterX + (sx - cx) / scale,
      y: state.viewCenterY - (sy - cy) / scale,
    };
  }

  function clientToLocalStage(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: rect.width ? (clientX - rect.left) * (width / rect.width) : 0,
      y: rect.height ? (clientY - rect.top) * (height / rect.height) : 0,
    };
  }

  function clientToMath(clientX, clientY) {
    const loc = clientToLocalStage(clientX, clientY);
    return screenToWorld(loc.x, loc.y);
  }

  function evalActiveCurveY(x) {
    const f = getActiveFunc();
    if (state.studioTab === 'single') {
      const m = SINGLE_MODES[state.modeIdx];
      if (state.modeIdx === 5) {
        const denom = 1 - 2 * state.param;
        if (Math.abs(denom) < 0.05) return NaN;
        return f.fn(x / denom);
      }
      return m.evalY(f.fn, x, state.param);
    }
    const safeB = Math.abs(state.combB) < 0.05 ? (state.combB >= 0 ? 0.05 : -0.05) : state.combB;
    return state.combA * f.fn(safeB * x + state.combP) + state.combD;
  }

  function isNearActiveCurve(sx, sy, hitRadiusPx = 34) {
    const { scale } = getGraphMetrics();
    let minD = Infinity;
    for (let dx = -hitRadiusPx; dx <= hitRadiusPx; dx += 4) {
      const sampleX = screenToWorld(sx + dx, sy).x;
      const sampleY = evalActiveCurveY(sampleX);
      if (!Number.isFinite(sampleY)) continue;
      const sp = worldToScreen(sampleX, sampleY);
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d < minD) minD = d;
      if (minD <= hitRadiusPx) return true;
    }
    return minD <= hitRadiusPx;
  }

  function zoomAtLocal(sx, sy, factor) {
    const before = screenToWorld(sx, sy);
    state.zoom = Math.max(0.0005, Math.min(1000, state.zoom * factor));
    const { scale, cx, cy } = getGraphMetrics();
    state.viewCenterX = before.x - (sx - cx) / scale;
    state.viewCenterY = before.y + (sy - cy) / scale;
    draw();
    notifyView();
  }

  function panByLocal(dxPx, dyPx) {
    const { scale } = getGraphMetrics();
    state.viewCenterX -= dxPx / scale;
    state.viewCenterY += dyPx / scale;
    draw();
    notifyView();
  }

  function panZoomLocal(prevX, prevY, nextX, nextY, factor) {
    const worldAtPrev = screenToWorld(prevX, prevY);
    state.zoom = Math.max(0.0005, Math.min(1000, state.zoom * factor));
    const { scale, cx, cy } = getGraphMetrics();
    state.viewCenterX = worldAtPrev.x - (nextX - cx) / scale;
    state.viewCenterY = worldAtPrev.y + (nextY - cy) / scale;
    draw();
    notifyView();
  }

  function resetCameraView() {
    state.zoom = DEFAULT_STATE.zoom;
    state.viewCenterX = DEFAULT_STATE.viewCenterX;
    state.viewCenterY = DEFAULT_STATE.viewCenterY;
    draw();
    notifyView();
  }

  // Direct Canvas Interaction:
  // - Drag near curve => transform curve (shift & stretch!)
  // - Drag empty space => Desmos-style infinite pan!
  // - Scroll wheel => zoom centered on cursor with auto-adaptive axis scales!
  let dragging = false;
  let dragStart = null;
  const stageFrameEl = stageEl.closest('.stage-frame');

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') return; // Handled by InkEngine
    if (e.isPrimary === false || stageFrameEl?.dataset.pinching === '1') return;
    dragging = true;
    canvas.style.cursor = 'grabbing';
    const local = clientToLocalStage(e.clientX, e.clientY);
    const startMath = screenToWorld(local.x, local.y);
    const f = getActiveFunc();

    const canDragCurve = state.studioTab === 'combined' || (state.modeIdx >= 0 && state.modeIdx <= 3);
    const nearCurve = canDragCurve && isNearActiveCurve(local.x, local.y, 38);

    let dragKind = nearCurve ? 'curve' : 'pan';
    let anchorMode = 'relative';
    let baseYAtGrab = NaN;
    let u0AtGrab = NaN;

    if (dragKind === 'curve' && state.studioTab === 'single' && state.modeIdx === 2) {
      const by = f.fn(startMath.x);
      if (Number.isFinite(by) && Math.abs(by) >= 0.3) {
        anchorMode = 'exact-y';
        baseYAtGrab = by;
      }
    } else if (dragKind === 'curve' && state.studioTab === 'single' && state.modeIdx === 3) {
      const u0 = state.param * startMath.x;
      const cy = f.fn(u0);
      if (Math.abs(startMath.x) >= 0.3 && Number.isFinite(cy)) {
        anchorMode = 'exact-x';
        u0AtGrab = u0;
      }
    }

    dragStart = {
      pointerId: e.pointerId,
      dragKind,
      localX: local.x,
      localY: local.y,
      mathX: startMath.x,
      mathY: startMath.y,
      viewCenterX: state.viewCenterX,
      viewCenterY: state.viewCenterY,
      param: state.param,
      combP: state.combP,
      combD: state.combD,
      anchorMode,
      baseYAtGrab,
      u0AtGrab,
    };
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || !dragStart || e.pointerId !== dragStart.pointerId) return;
    if (stageFrameEl?.dataset.pinching === '1') {
      dragging = false;
      canvas.style.cursor = 'grab';
      return;
    }

    const local = clientToLocalStage(e.clientX, e.clientY);
    if (dragStart.dragKind === 'pan') {
      const { scale } = getGraphMetrics();
      state.viewCenterX = dragStart.viewCenterX - (local.x - dragStart.localX) / scale;
      state.viewCenterY = dragStart.viewCenterY + (local.y - dragStart.localY) / scale;
      draw();
      notifyView();
      return;
    }

    const cur = screenToWorld(local.x, local.y);
    const dxUnits = cur.x - dragStart.mathX;
    const dyUnits = cur.y - dragStart.mathY;

    if (state.studioTab === 'single') {
      if (state.modeIdx === 0) {
        playing = false; targetAnim = null;
        state.param = Math.round((dragStart.param + dyUnits) * 20) / 20;
        syncSlidersLite();
      } else if (state.modeIdx === 1) {
        playing = false; targetAnim = null;
        state.param = Math.round((dragStart.param - dxUnits) * 20) / 20;
        syncSlidersLite();
      } else if (state.modeIdx === 2) {
        playing = false; targetAnim = null;
        let nextA;
        if (dragStart.anchorMode === 'exact-y') {
          nextA = cur.y / dragStart.baseYAtGrab;
        } else {
          const dir = dragStart.mathY >= 0 ? 1 : -1;
          nextA = dragStart.param + dir * dyUnits * 0.4;
        }
        state.param = Math.max(0.1, Math.min(8.0, Math.round(nextA * 50) / 50));
        syncSlidersLite();
      } else if (state.modeIdx === 3) {
        playing = false; targetAnim = null;
        let nextA;
        if (dragStart.anchorMode === 'exact-x') {
          const sameSide = cur.x * dragStart.mathX > 0;
          if (!sameSide || Math.abs(cur.x) < 0.08) {
            nextA = 5.0;
          } else {
            nextA = dragStart.u0AtGrab / cur.x;
          }
        } else {
          const sign = dragStart.mathX >= 0 ? -1 : 1;
          nextA = dragStart.param * Math.pow(2, sign * dxUnits * 0.28);
        }
        state.param = Math.max(0.15, Math.min(5.0, Math.round(nextA * 50) / 50));
        syncSlidersLite();
      }
    } else {
      state.combD = Math.round((dragStart.combD + dyUnits) * 20) / 20;
      state.combP = Math.round((dragStart.combP - dxUnits * state.combB) * 20) / 20;
      syncSlidersLite();
    }
  });

  const endDrag = () => {
    if (!dragging) return;
    const wasCurve = dragStart?.dragKind === 'curve';
    dragging = false;
    dragStart = null;
    canvas.style.cursor = 'grab';
    if (wasCurve) renderControls();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const local = clientToLocalStage(e.clientX, e.clientY);
    const factor = e.ctrlKey
      ? Math.exp(-e.deltaY * 0.008)
      : (e.deltaY < 0 ? 1.1 : 1 / 1.1);
    zoomAtLocal(local.x, local.y, factor);
  }, { passive: false });

  canvas.addEventListener('dblclick', () => {
    resetCameraView();
  });

  function plotCurve(evalFn, color, lineWidth, dashed = false, xMin = -12, xMax = 12, yMin = -10, yMax = 10, toX, toY) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (dashed) ctx.setLineDash([7, 6]);

    const ySpan = Math.max(1e-3, yMax - yMin);
    const yClipLo = yMin - ySpan * 4;
    const yClipHi = yMax + ySpan * 4;
    const jumpLimit = ySpan * 1.8;

    ctx.beginPath();
    let started = false;
    let prevY = null;
    const samples = 600;
    const step = (xMax - xMin) / samples;
    for (let i = 0; i <= samples; i++) {
      const x = xMin + i * step;
      const y = evalFn(x);
      const jump = prevY !== null && Math.abs(y - prevY) > jumpLimit;
      if (Number.isFinite(y) && y >= yClipLo && y <= yClipHi && !jump) {
        if (!started) { ctx.moveTo(toX(x), toY(y)); started = true; }
        else ctx.lineTo(toX(x), toY(y));
      } else {
        started = false;
      }
      prevY = y;
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawAsymptotes(as, color, toX, toY, w, h) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 5]);
    ctx.globalAlpha = 0.75;
    as.v.forEach((xv) => {
      const px = toX(xv);
      if (px < -40 || px > w + 40) return;
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = '700 11.5px "Times New Roman", serif';
      ctx.fillText(`x = ${fmt(xv)}`, px + 5, 62);
    });
    as.h.forEach((yh) => {
      const py = toY(yh);
      if (py < -40 || py > h + 40) return;
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = '700 11.5px "Times New Roman", serif';
      ctx.fillText(`y = ${fmt(yh)}`, w - 64, py - 6);
    });
    ctx.restore();
  }

  function draw() {
    if (!width || !height) return;
    const pal = getPalette();
    const en = getLang() === 'en';
    const f = getActiveFunc();

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    const { scale, cx, cy } = getGraphMetrics();
    const toX = (x) => cx + (x - state.viewCenterX) * scale;
    const toY = (y) => cy - (y - state.viewCenterY) * scale;
    const ox = toX(0);
    const oy = toY(0);

    const xRangeMin = state.viewCenterX - cx / scale;
    const xRangeMax = state.viewCenterX + (width - cx) / scale;
    const yRangeMin = state.viewCenterY - (height - cy) / scale;
    const yRangeMax = state.viewCenterY + cy / scale;

    // Desmos-style auto-adaptive 1-2-5 major & minor grid
    const { major: majorStep, subDivs } = computeNiceStep(scale);
    const minorStep = majorStep / subDivs;

    // Minor sub-grid
    ctx.save();
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.5;
    const mxStart = Math.floor(xRangeMin / minorStep);
    const mxEnd = Math.ceil(xRangeMax / minorStep);
    const myStart = Math.floor(yRangeMin / minorStep);
    const myEnd = Math.ceil(yRangeMax / minorStep);
    ctx.beginPath();
    for (let i = mxStart; i <= mxEnd; i++) {
      if (i % subDivs === 0) continue;
      const px = toX(i * minorStep);
      ctx.moveTo(px, 0); ctx.lineTo(px, height);
    }
    for (let j = myStart; j <= myEnd; j++) {
      if (j % subDivs === 0) continue;
      const py = toY(j * minorStep);
      ctx.moveTo(0, py); ctx.lineTo(width, py);
    }
    ctx.stroke();

    // Major grid
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.15;
    const gxStart = Math.floor(xRangeMin / majorStep);
    const gxEnd = Math.ceil(xRangeMax / majorStep);
    const gyStart = Math.floor(yRangeMin / majorStep);
    const gyEnd = Math.ceil(yRangeMax / majorStep);
    ctx.beginPath();
    for (let i = gxStart; i <= gxEnd; i++) {
      const px = toX(i * majorStep);
      ctx.moveTo(px, 0); ctx.lineTo(px, height);
    }
    for (let j = gyStart; j <= gyEnd; j++) {
      const py = toY(j * majorStep);
      ctx.moveTo(0, py); ctx.lineTo(width, py);
    }
    ctx.stroke();
    ctx.restore();

    // Highlight reflection mirror axis in single modes 4 & 5
    if (state.studioTab === 'single' && state.modeIdx === 4 && oy >= -12 && oy <= height + 12) {
      ctx.fillStyle = pal.highlight;
      ctx.fillRect(0, oy - 6, width, 12);
    } else if (state.studioTab === 'single' && state.modeIdx === 5 && ox >= -12 && ox <= width + 12) {
      ctx.fillStyle = pal.highlight;
      ctx.fillRect(ox - 6, 0, 12, height);
    }

    // Coordinate Axes (only drawn when visible in infinite window)
    ctx.strokeStyle = pal.axis;
    ctx.fillStyle = pal.axis;
    ctx.lineWidth = 1.8;
    const xAxisVisible = oy >= 2 && oy <= height - 2;
    const yAxisVisible = ox >= 2 && ox <= width - 2;

    if (xAxisVisible) {
      ctx.beginPath(); ctx.moveTo(8, oy); ctx.lineTo(width - 14, oy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(width - 8, oy); ctx.lineTo(width - 18, oy - 4.5); ctx.lineTo(width - 18, oy + 4.5); ctx.closePath(); ctx.fill();
    }
    if (yAxisVisible) {
      ctx.beginPath(); ctx.moveTo(ox, height - 8); ctx.lineTo(ox, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ox, 8); ctx.lineTo(ox - 4.5, 18); ctx.lineTo(ox + 4.5, 18); ctx.closePath(); ctx.fill();
    }

    // Desmos-style Sticky Adaptive Ticks & Numbers
    const drawTickLabel = (text, lx, ly, align) => {
      ctx.save();
      ctx.font = '12px "Times New Roman", Georgia, serif';
      ctx.textAlign = align;
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(text).width;
      const rx = align === 'center' ? lx - tw / 2 - 3 : (align === 'right' ? lx - tw - 3 : lx - 3);
      ctx.fillStyle = pal.bg;
      ctx.globalAlpha = 0.82;
      ctx.fillRect(rx, ly - 7, tw + 6, 14);
      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.muted;
      ctx.fillText(text, lx, ly);
      ctx.restore();
    };

    const xLabelY = oy < 26 ? 14 : (oy > height - 26 ? height - 12 : oy + 14);
    for (let i = gxStart; i <= gxEnd; i++) {
      if (i === 0) continue;
      const val = i * majorStep;
      const px = toX(val);
      if (px < 26 || px > width - 28) continue;
      if (xAxisVisible) {
        ctx.strokeStyle = pal.axis;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(px, oy - 3); ctx.lineTo(px, oy + 3); ctx.stroke();
      }
      drawTickLabel(formatAxisTick(val, majorStep), px, xLabelY, 'center');
    }

    const yLabelLeft = ox < 44;
    const yLabelRight = ox > width - 24;
    const yLabelX = yLabelLeft ? 10 : (yLabelRight ? width - 10 : ox - 8);
    const yLabelAlign = yLabelLeft ? 'left' : 'right';
    for (let j = gyStart; j <= gyEnd; j++) {
      if (j === 0) continue;
      const val = j * majorStep;
      const py = toY(val);
      if (py < 24 || py > height - 24) continue;
      if (yAxisVisible) {
        ctx.strokeStyle = pal.axis;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(ox - 3, py); ctx.lineTo(ox + 3, py); ctx.stroke();
      }
      drawTickLabel(formatAxisTick(val, majorStep), yLabelX, py, yLabelAlign);
    }

    ctx.font = 'italic 15px "Times New Roman", Georgia, serif';
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    if (xAxisVisible) ctx.fillText('x', width - 20, Math.min(height - 10, oy + 18));
    if (yAxisVisible) ctx.fillText('y', Math.min(width - 18, ox + 9), 24);
    if (xAxisVisible && yAxisVisible && ox > 20 && oy < height - 18) {
      ctx.fillText('O', ox - 16, oy + 16);
    }

    // Original Asymptotes & Curve
    if (f.asymptotes.v.length || f.asymptotes.h.length) {
      drawAsymptotes(f.asymptotes, pal.origCurve, toX, toY, width, height);
    }
    plotCurve(f.fn, pal.origCurve, 2.3, true, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);

    let legendNewText = '';
    let legendMidText = '';

    if (state.studioTab === 'single') {
      const m = SINGLE_MODES[state.modeIdx];
      legendNewText = m.badge(state.param);

      // Mapped asymptotes
      const newAs = m.mapAsym(f.asymptotes, state.param);
      if (newAs.v.length || newAs.h.length) {
        drawAsymptotes(newAs, pal.danger, toX, toY, width, height);
      }

      // Transformed curve
      if (state.modeIdx === 5) {
        ctx.save();
        ctx.strokeStyle = pal.danger;
        ctx.lineWidth = 3.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        const ySpan = Math.max(1e-3, yRangeMax - yRangeMin);
        const yClipLo = yRangeMin - ySpan * 4;
        const yClipHi = yRangeMax + ySpan * 4;
        const jumpLimit = ySpan * 1.8;
        const xSpanHalf = Math.max(Math.abs(xRangeMin), Math.abs(xRangeMax));
        const samples = 600;
        const step = (2 * xSpanHalf) / samples;
        let started = false;
        let prevY = null;
        for (let i = 0; i <= samples; i++) {
          const x = -xSpanHalf + i * step;
          const y = f.fn(x);
          const nx = m.evalMorphX(x, state.param);
          const jump = prevY !== null && Math.abs(y - prevY) > jumpLimit;
          if (Number.isFinite(y) && y >= yClipLo && y <= yClipHi && !jump) {
            if (!started) { ctx.moveTo(toX(nx), toY(y)); started = true; }
            else ctx.lineTo(toX(nx), toY(y));
          } else { started = false; }
          prevY = y;
        }
        ctx.stroke();
        ctx.restore();
      } else {
        plotCurve((x) => m.evalY(f.fn, x, state.param), pal.danger, 3.4, false, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
      }

      // Key points + invariant glow + displacement arrow
      f.points.forEach((pt) => {
        const np = m.mapPt(pt, state.param);
        const oxp = toX(pt.x), oyp = toY(pt.y);
        const nxp = toX(np.x), nyp = toY(np.y);

        // Ghost original point
        ctx.fillStyle = pal.origCurve;
        ctx.beginPath(); ctx.arc(oxp, oyp, 4, 0, Math.PI * 2); ctx.fill();

        // Displacement arrow on primary vertex
        const dist = Math.hypot(nxp - oxp, nyp - oyp);
        if (pt.isVertex && dist > 14) {
          const ang = Math.atan2(nyp - oyp, nxp - oxp);
          const ex = nxp - Math.cos(ang) * 9;
          const ey = nyp - Math.sin(ang) * 9;
          ctx.save();
          ctx.strokeStyle = pal.primary;
          ctx.fillStyle = pal.primary;
          ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.moveTo(oxp, oyp); ctx.lineTo(ex, ey); ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - 9 * Math.cos(ang - 0.4), ey - 9 * Math.sin(ang - 0.4));
          ctx.lineTo(ex - 9 * Math.cos(ang + 0.4), ey - 9 * Math.sin(ang + 0.4));
          ctx.closePath(); ctx.fill();
          ctx.restore();
        }

        // Transformed dot
        ctx.save();
        ctx.fillStyle = np.pinned ? pal.success : pal.danger;
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(nxp, nyp, np.pinned ? 6.5 : 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        // Coordinate label with crisp background halo so it never clashes with curves/axes
        const coordStr = `(${fmt(np.x)}, ${fmt(np.y)})`;
        ctx.font = '700 12px "Times New Roman", serif';
        const tw = ctx.measureText(coordStr).width;
        const lx = nxp + 9;
        const ly = pt.isVertex ? nyp + 16 : nyp - 10;
        ctx.fillStyle = pal.bg;
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.roundRect(lx - 3, ly - 10, tw + 6, 15, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = np.pinned ? pal.success : pal.danger;
        ctx.textAlign = 'left';
        ctx.fillText(coordStr, lx, ly);
        ctx.restore();
      });
    } else {
      // Combined Transformation: y = a * f(b*x + p) + d
      const { combA: a, combB: b, combP: p, combD: d } = state;
      const safeB = Math.abs(b) < 0.05 ? (b >= 0 ? 0.05 : -0.05) : b;

      // Format equation string cleanly
      const pSign = p >= 0 ? `+ ${fmt(p)}` : `− ${fmt(Math.abs(p))}`;
      const dSign = d === 0 ? '' : (d > 0 ? ` + ${fmt(d)}` : ` − ${fmt(Math.abs(d))}`);
      const aPrefix = a === 1 ? '' : (a === -1 ? '−' : `${fmt(a)}·`);
      const bStr = safeB === 1 ? 'x' : (safeB === -1 ? '−x' : `${fmt(safeB)}x`);
      legendNewText = `y = ${aPrefix}f(${bStr} ${p === 0 ? '' : pSign})${dSign}`.replace('(x )', '(x)');

      // Intermediate step curve (blue dashed)
      if (state.showIntermediate) {
        if (state.combOrder === 'shift-first') {
          legendMidText = `Step 1: y = f(x ${pSign})`;
          plotCurve((x) => f.fn(x + p), pal.intermediateCurve, 2.2, true, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
        } else {
          legendMidText = `Step 1: y = f(${bStr})`;
          plotCurve((x) => f.fn(safeB * x), pal.intermediateCurve, 2.2, true, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
        }
      }

      // Asymptotes for combined
      const combAs = {
        v: f.asymptotes.v.map((xv) => (xv - p) / safeB),
        h: f.asymptotes.h.map((yh) => a * yh + d),
      };
      if (combAs.v.length || combAs.h.length) {
        drawAsymptotes(combAs, pal.danger, toX, toY, width, height);
      }

      // Final curve
      plotCurve((x) => a * f.fn(safeB * x + p) + d, pal.danger, 3.4, false, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);

      // Map keypoints
      f.points.forEach((pt) => {
        const nx = (pt.x - p) / safeB;
        const ny = a * pt.y + d;
        const nxp = toX(nx), nyp = toY(ny);
        ctx.fillStyle = pal.origCurve;
        ctx.beginPath(); ctx.arc(toX(pt.x), toY(pt.y), 3.8, 0, Math.PI * 2); ctx.fill();

        ctx.fillStyle = pal.danger;
        ctx.strokeStyle = pal.bg;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(nxp, nyp, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

        const coordStr = `(${fmt(nx)}, ${fmt(ny)})`;
        ctx.save();
        ctx.font = '700 12px "Times New Roman", serif';
        const tw = ctx.measureText(coordStr).width;
        const lx = nxp + 9;
        const ly = pt.isVertex ? nyp + 16 : nyp - 10;
        ctx.fillStyle = pal.bg;
        ctx.globalAlpha = 0.86;
        ctx.beginPath();
        ctx.roundRect(lx - 3, ly - 10, tw + 6, 15, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = pal.danger;
        ctx.textAlign = 'left';
        ctx.fillText(coordStr, lx, ly);
        ctx.restore();
      });
    }

    // Crisp Legend Pill drawn directly on Canvas (included in PNG & Zero-Popup recordings!)
    ctx.save();
    const origStr = `f(x) = ${f.name}`;
    const lines = [
      { label: origStr, color: pal.origCurve, dashed: true },
      ...(legendMidText ? [{ label: legendMidText, color: pal.intermediateCurve, dashed: true }] : []),
      { label: legendNewText, color: pal.danger, dashed: false },
    ];
    ctx.font = '700 13px "Times New Roman", -apple-system, serif';
    let maxW = 0;
    lines.forEach((l) => { maxW = Math.max(maxW, ctx.measureText(l.label).width); });
    const boxW = maxW + 52;
    const boxH = lines.length * 22 + 16;

    ctx.beginPath();
    ctx.roundRect(14, 14, boxW, boxH, 11);
    ctx.fillStyle = pal.card;
    ctx.globalAlpha = 0.94;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    lines.forEach((l, idx) => {
      const ly = 28 + idx * 22;
      ctx.save();
      ctx.strokeStyle = l.color;
      ctx.lineWidth = l.dashed ? 2.2 : 3;
      if (l.dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(24, ly); ctx.lineTo(44, ly); ctx.stroke();
      ctx.restore();

      ctx.fillStyle = idx === lines.length - 1 ? l.color : pal.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(l.label, 52, ly);
    });

    // Subtle hint tucked cleanly beneath top-left legend (never touches y-axis, zoom pill, or ink dock!)
    ctx.font = '600 11px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const hintText = width < 720
      ? (en ? 'Drag curve · Drag bg pan · Pinch zoom' : '拖曲线变换 · 拖空白平移 · 双指/滚轮缩放')
      : (en
        ? 'Drag curve to shift/stretch · Drag blank space to pan · Wheel/Pinch zoom'
        : '拖曲线平移/伸缩 ｜ 拖空白无限平移 ｜ 滚轮/双指缩放');
    ctx.fillText(hintText, 16, 14 + boxH + 7);
    ctx.restore();
  }

  function animateTo(val) {
    playing = false;
    targetAnim = { start: state.param, end: val, t: 0, duration: 0.7 };
    renderControls();
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    let changed = false;
    if (targetAnim) {
      targetAnim.t += dt / targetAnim.duration;
      if (targetAnim.t >= 1) {
        state.param = targetAnim.end;
        targetAnim = null;
      } else {
        const ease = 0.5 - 0.5 * Math.cos(Math.PI * targetAnim.t);
        state.param = targetAnim.start + (targetAnim.end - targetAnim.start) * ease;
      }
      changed = true;
    } else if (playing && state.studioTab === 'single') {
      const kf = SINGLE_MODES[state.modeIdx].keyframes;
      animClock += dt * 0.72;
      const segs = kf.length - 1;
      const total = animClock % segs;
      const idx = Math.floor(total);
      const frac = total - idx;
      const ease = 0.5 - 0.5 * Math.cos(Math.PI * frac);
      state.param = kf[idx] + (kf[idx + 1] - kf[idx]) * ease;
      changed = true;
    }

    if (changed) {
      syncSlidersLite();
      draw();
    }
    rafId = requestAnimationFrame(loop);
  }

  function syncSlidersLite() {
    if (state.studioTab === 'single') {
      const sl = controlsEl.querySelector('#tf-param-range');
      const num = controlsEl.querySelector('#tf-param-num');
      if (sl) {
        if (state.param < parseFloat(sl.min)) sl.min = String(state.param);
        if (state.param > parseFloat(sl.max)) sl.max = String(state.param);
        sl.value = String(state.param);
      }
      if (num) num.value = fmt(state.param);
      updateSingleTableAndMS();
    } else {
      const map = [
        ['#tf-comb-a', '#tf-comb-a-num', state.combA],
        ['#tf-comb-b', '#tf-comb-b-num', state.combB],
        ['#tf-comb-p', '#tf-comb-p-num', state.combP],
        ['#tf-comb-d', '#tf-comb-d-num', state.combD],
      ];
      map.forEach(([rId, nId, val]) => {
        const r = controlsEl.querySelector(rId);
        const n = controlsEl.querySelector(nId);
        if (r) r.value = String(val);
        if (n) n.value = fmt(val);
      });
      updateCombinedReadout();
    }
    draw();
  }

  function updateSingleTableAndMS() {
    const en = getLang() === 'en';
    const f = getActiveFunc();
    const m = SINGLE_MODES[state.modeIdx];
    const tbody = controlsEl.querySelector('#tf-coord-body');
    if (tbody) {
      tbody.innerHTML = f.points.map((pt) => {
        const np = m.mapPt(pt, state.param);
        const pin = np.pinned ? `<span class="pin-tag">${en ? 'Invariant' : '不动点'}</span>` : '';
        return `<tr>
          <td>${en ? pt.label.en : pt.label.bi}</td>
          <td style="font-family:Georgia,serif;">(${fmt(pt.x)}, ${fmt(pt.y)})</td>
          <td style="font-family:Georgia,serif;color:var(--danger);font-weight:700;">(${fmt(np.x)}, ${fmt(np.y)})${pin}</td>
        </tr>`;
      }).join('');
    }
    const msBox = controlsEl.querySelector('#tf-ms-box');
    if (msBox) msBox.innerHTML = m.ms(state.param, en);
  }

  function updateCombinedReadout() {
    const en = getLang() === 'en';
    const box = controlsEl.querySelector('#tf-comb-steps');
    if (!box) return;
    const { combA: a, combB: b, combP: p, combD: d } = state;
    const safeB = Math.abs(b) < 0.05 ? 0.05 : b;
    const shiftIfStretchFirst = -p / safeB;

    if (state.combOrder === 'shift-first') {
      box.innerHTML = en
        ? `<b>Order 1 (Shift → Stretch, works directly on f(bx + p)):</b><br>1) Translate horizontally by <b>(${fmt(-p)}, 0)</b><br>2) Stretch parallel to x-axis SF <b>${fmt(1 / safeB)}</b><br>3) Vertical stretch SF <b>${fmt(a)}</b> & translate <b>(0, ${fmt(d)})</b>`
        : `<b>顺序 1（先平移 → 后伸缩，直接读 f(bx + p)）：</b><br>① 先水平平移 <b>(${fmt(-p)}, 0)</b> → 蓝虚线<br>② 再水平伸缩 SF = <b>${fmt(1 / safeB)}</b><br>③ 纵向伸缩 <b>${fmt(a)}</b> 倍 + 垂直平移 <b>${fmt(d)}</b>`;
    } else {
      box.innerHTML = en
        ? `<b>Order 2 (Stretch → Shift, MUST factor f(b(x + p/b))!):</b><br>1) Stretch parallel to x-axis SF <b>${fmt(1 / safeB)}</b> → Blue dashed<br>2) Translate horizontally by <b>(${fmt(shiftIfStretchFirst)}, 0)</b> (NOT ${fmt(-p)}!)<br>3) Vertical stretch SF <b>${fmt(a)}</b> & translate <b>(0, ${fmt(d)})</b>`
        : `<b>顺序 2（先伸缩 → 后平移，必须提取公因式 f(b(x + p/b))！）：</b><br>① 先水平伸缩 SF = <b>${fmt(1 / safeB)}</b> → 蓝虚线<br>② 再水平平移 <b>(${fmt(shiftIfStretchFirst)}, 0)</b>（千万别写成 ${fmt(-p)}！）<br>③ 纵向伸缩 <b>${fmt(a)}</b> 倍 + 垂直平移 <b>${fmt(d)}</b>`;
    }
  }

  function selectSingleMode(idx) {
    state.studioTab = 'single';
    state.modeIdx = idx;
    playing = false;
    targetAnim = null;
    bubbleEditor = null;
    state.param = SINGLE_MODES[idx].init;
    renderControls();
    draw();
  }

  function getModeCustomPresets(modeIdx) {
    const list = customPresets[String(modeIdx)];
    return Array.isArray(list) ? list : [];
  }

  function setModeCustomPresets(modeIdx, list) {
    customPresets[String(modeIdx)] = list;
    saveCustomPresets(customPresets);
  }

  function renderControls() {
    const en = getLang() === 'en';
    const m = SINGLE_MODES[state.modeIdx];
    const modeCustoms = getModeCustomPresets(state.modeIdx);
    const sliderMin = Math.min(m.min, state.param, ...modeCustoms.map((p) => p.val));
    const sliderMax = Math.max(m.max, state.param, ...modeCustoms.map((p) => p.val));

    controlsEl.innerHTML = `
      <!-- Studio Mode & Base Function -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Mode & Base Curve f(x)' : '模式与底图函数 f(x)'}</span>
          <button class="preset-btn" id="tf-reset-all" type="button">↺ ${en ? 'Reset (R)' : '重置 (R)'}</button>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.studioTab === 'single' ? 'active' : ''}" data-stab="single" type="button">${en ? '6 Core Modes (P1)' : '6种核心变换 (P1)'}</button>
          <button class="preset-btn ${state.studioTab === 'combined' ? 'active' : ''}" data-stab="combined" type="button">${en ? 'Combined a·f(bx+p)+d' : '复合变换实验室'}</button>
        </div>

        <div class="ctrl-row">
          <select id="tf-func-select">
            ${BASE_FUNCTIONS.map((bf) => `<option value="${bf.id}" ${bf.id === state.funcId ? 'selected' : ''}>f(x) = ${bf.name}</option>`).join('')}
            <option value="custom" ${state.funcId === 'custom' ? 'selected' : ''}>✏️ ${en ? 'Custom f(x)...' : '自定义公式 f(x)...'}</option>
          </select>
        </div>

        ${state.funcId === 'custom' ? `
          <div class="ctrl-row">
            <input id="tf-custom-input" type="text" class="text-input" value="${state.customExpr}" placeholder="e.g. x^3 - 3*x, sin(x)+1, 1/(x-2)" />
            <div id="tf-custom-err" style="font-size:11.5px;color:${customCompiled.error ? 'var(--danger)' : 'var(--success)'};">
              ${customCompiled.error ? `⚠️ ${customCompiled.error}` : (en ? '✓ Valid expression (supports + - * / ^ sin cos abs sqrt exp ln)' : '✓ 公式解析成功（支持 2x, ^, sin, cos, abs, sqrt, exp, ln）')}
            </div>
          </div>
        ` : ''}
      </div>

      ${state.studioTab === 'single' ? `
        <!-- 6 Core Modes Selector -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? '6 Transformations (Keys 1–6)' : '6 种变换切换（快捷键 1–6）'}</span>
            <button class="preset-btn" id="tf-play" type="button">${playing ? (en ? '⏸ Pause' : '⏸ 暂停') : (en ? '▶ Play' : '▶ 动画')}</button>
          </div>
          <div class="mode-tabs-grid">
            ${SINGLE_MODES.map((sm, idx) => `
              <button class="mode-tab-btn ${idx === state.modeIdx ? 'active' : ''}" data-smode="${idx}" type="button">
                <div class="mt-name">${en ? sm.name.en : sm.name.bi}</div>
                <div class="mt-eq">${sm.eq}</div>
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Single Parameter Control -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? m.sliderLabel.en : m.sliderLabel.bi}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="tf-param-range" min="${sliderMin}" max="${sliderMax}" step="0.02" value="${state.param}" />
            <input type="number" class="ctrl-num-input" id="tf-param-num" step="0.1" value="${fmt(state.param)}" />
          </div>
          <div class="preset-grid">
            ${m.presets.map((p) => `<button class="preset-btn" data-tpreset="${p.val}" type="button">${p.label}</button>`).join('')}
            ${modeCustoms.map((cp) => `
              <span class="custom-bubble" data-cpid="${escapeHtml(cp.id)}">
                <button class="custom-bubble-apply" data-tpreset="${cp.val}" type="button" title="${en ? 'Jump to value' : '点击演示该参数'}">${escapeHtml(cp.label)}</button>
                <button class="custom-bubble-act edit" data-cpedit="${escapeHtml(cp.id)}" type="button" title="${en ? 'Edit bubble' : '编辑快捷值'}">✎</button>
                <button class="custom-bubble-act del" data-cpdel="${escapeHtml(cp.id)}" type="button" title="${en ? 'Delete bubble' : '删除快捷值'}">×</button>
              </span>
            `).join('')}
            <button class="preset-btn add-bubble-btn" id="tf-add-bubble" type="button">+ ${en ? 'Add a=?' : '添加 a=？'}</button>
          </div>
          ${bubbleEditor ? `
            <div class="bubble-editor" id="tf-bubble-editor">
              <div class="bubble-editor-row">
                <label for="tf-be-val">a =</label>
                <input id="tf-be-val" class="bubble-editor-val" type="number" step="0.1" value="${escapeHtml(bubbleEditor.val)}" />
                <input id="tf-be-label" class="bubble-editor-label" type="text" value="${escapeHtml(bubbleEditor.label)}" placeholder="${en ? 'Optional label (auto if blank)' : '备注标签（留空自动生成）'}" />
              </div>
              <div class="bubble-editor-actions">
                <button class="preset-btn" id="tf-be-cancel" type="button">${en ? 'Cancel' : '取消'}</button>
                <button class="preset-btn active" id="tf-be-save" type="button">✓ ${bubbleEditor.mode === 'edit' ? (en ? 'Update' : '更新') : (en ? 'Save Bubble' : '保存快捷值')}</button>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Keypoints Table -->
        <div class="ctrl-card">
          <div class="ctrl-card-title"><span>${en ? 'Live Key Points (Orig → New)' : '关键点实时追踪（原图 → 新图）'}</span></div>
          <table class="data-table">
            <thead>
              <tr>
                <th>${en ? 'Point' : '关键点'}</th>
                <th>${en ? 'Original' : '原坐标'}</th>
                <th>${en ? 'Image' : '新坐标'}</th>
              </tr>
            </thead>
            <tbody id="tf-coord-body"></tbody>
          </table>
        </div>

        <!-- Logic + Mark Scheme -->
        <div class="ctrl-card">
          <div class="callout-box warn">${en ? m.rule.en : m.rule.bi}</div>
          <div class="callout-box success" id="tf-ms-box"></div>
        </div>
      ` : `
        <!-- Combined Transformation Controls -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? 'Combined: y = a·f(bx + p) + d' : '复合参数：y = a·f(bx + p) + d'}</span>
          </div>
          <div class="preset-grid">
            <button class="preset-btn" data-cpreset="trap" type="button">f(2x + 3) ${en ? 'Trap' : '经典陷阱'}</button>
            <button class="preset-btn" data-cpreset="combo" type="button">2f(x − 1) + 2</button>
            <button class="preset-btn" data-cpreset="reflect" type="button">−f(0.5x) + 1</button>
            <button class="preset-btn" data-cpreset="identity" type="button">${en ? 'Identity' : '归零'}</button>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>a (${en ? 'Vertical Stretch / Reflect' : '纵向伸缩/翻折'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-comb-a" min="-3" max="3" step="0.1" value="${state.combA}" />
              <input type="number" class="ctrl-num-input" id="tf-comb-a-num" step="0.1" value="${fmt(state.combA)}" />
            </div>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>b (${en ? 'Horizontal Factor in bx' : '水平系数 bx'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-comb-b" min="-3" max="3" step="0.1" value="${state.combB}" />
              <input type="number" class="ctrl-num-input" id="tf-comb-b-num" step="0.1" value="${fmt(state.combB)}" />
            </div>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>p (${en ? 'Inside Shift +p' : '括号内平移 +p'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-comb-p" min="-5" max="5" step="0.1" value="${state.combP}" />
              <input type="number" class="ctrl-num-input" id="tf-comb-p-num" step="0.1" value="${fmt(state.combP)}" />
            </div>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>d (${en ? 'Vertical Shift +d' : '纵向平移 +d'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-comb-d" min="-5" max="5" step="0.1" value="${state.combD}" />
              <input type="number" class="ctrl-num-input" id="tf-comb-d-num" step="0.1" value="${fmt(state.combD)}" />
            </div>
          </div>
        </div>

        <!-- Order Comparison Card -->
        <div class="ctrl-card">
          <div class="ctrl-card-title"><span>${en ? 'Order of Transformations Inspector' : '变换先后顺序对比（防丢分核心）'}</span></div>
          <label class="toggle-switch-row">
            <span>${en ? 'Show Step-1 Intermediate Curve' : '显示第一步中间虚线曲线'}</span>
            <input type="checkbox" id="tf-show-mid" ${state.showIntermediate ? 'checked' : ''} />
          </label>
          <div class="preset-grid">
            <button class="preset-btn ${state.combOrder === 'shift-first' ? 'active' : ''}" data-corder="shift-first" type="button">${en ? 'Shift → Stretch' : '先平移 → 后伸缩'}</button>
            <button class="preset-btn ${state.combOrder === 'stretch-first' ? 'active' : ''}" data-corder="stretch-first" type="button">${en ? 'Stretch → Shift' : '先伸缩 → 后平移'}</button>
          </div>
          <div class="callout-box warn" id="tf-comb-steps"></div>
        </div>
      `}
    `;

    // Wire common controls
    controlsEl.querySelector('#tf-reset-all').addEventListener('click', () => {
      playing = false; targetAnim = null;
      if (state.studioTab === 'single') {
        state.param = SINGLE_MODES[state.modeIdx].init;
      } else {
        Object.assign(state, { combA: 1, combB: 1, combP: 0, combD: 0 });
      }
      resetCameraView();
      renderControls();
    });

    controlsEl.querySelectorAll('[data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.studioTab = btn.dataset.stab;
        playing = false; targetAnim = null;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelector('#tf-func-select').addEventListener('change', (e) => {
      state.funcId = e.target.value;
      renderControls();
      draw();
    });

    const customIn = controlsEl.querySelector('#tf-custom-input');
    if (customIn) {
      customIn.addEventListener('input', () => {
        state.customExpr = customIn.value;
        customCompiled = compileMathExpr(state.customExpr);
        const errEl = controlsEl.querySelector('#tf-custom-err');
        if (errEl) {
          errEl.style.color = customCompiled.error ? 'var(--danger)' : 'var(--success)';
          errEl.textContent = customCompiled.error ? `⚠️ ${customCompiled.error}` : '✓ OK';
        }
        if (!customCompiled.error) {
          updateSingleTableAndMS();
          draw();
        }
      });
    }

    if (state.studioTab === 'single') {
      controlsEl.querySelector('#tf-play').addEventListener('click', () => {
        playing = !playing;
        targetAnim = null;
        if (playing) animClock = 0;
        renderControls();
      });
      controlsEl.querySelectorAll('[data-smode]').forEach((btn) => {
        btn.addEventListener('click', () => selectSingleMode(parseInt(btn.dataset.smode, 10)));
      });
      const pr = controlsEl.querySelector('#tf-param-range');
      const pn = controlsEl.querySelector('#tf-param-num');
      pr.addEventListener('input', () => {
        playing = false; targetAnim = null;
        state.param = parseFloat(pr.value);
        pn.value = fmt(state.param);
        updateSingleTableAndMS();
        draw();
      });
      pn.addEventListener('change', () => {
        playing = false; targetAnim = null;
        const v = parseFloat(pn.value);
        if (Number.isFinite(v)) {
          state.param = v;
          pr.value = String(v);
          updateSingleTableAndMS();
          draw();
        }
      });
      controlsEl.querySelectorAll('[data-tpreset]').forEach((btn) => {
        btn.addEventListener('click', () => animateTo(parseFloat(btn.dataset.tpreset)));
      });

      // Custom parameter bubble add / edit / delete
      const addBubbleBtn = controlsEl.querySelector('#tf-add-bubble');
      if (addBubbleBtn) {
        addBubbleBtn.addEventListener('click', () => {
          bubbleEditor = { mode: 'add', val: fmt(state.param), label: '' };
          renderControls();
          const valInput = controlsEl.querySelector('#tf-be-val');
          if (valInput) { valInput.focus(); valInput.select(); }
        });
      }

      controlsEl.querySelectorAll('[data-cpedit]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.cpedit;
          const item = getModeCustomPresets(state.modeIdx).find((x) => x.id === id);
          if (!item) return;
          bubbleEditor = { mode: 'edit', id: item.id, val: fmt(item.val), label: item.label };
          renderControls();
          const valInput = controlsEl.querySelector('#tf-be-val');
          if (valInput) { valInput.focus(); valInput.select(); }
        });
      });

      controlsEl.querySelectorAll('[data-cpdel]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.cpdel;
          const next = getModeCustomPresets(state.modeIdx).filter((x) => x.id !== id);
          setModeCustomPresets(state.modeIdx, next);
          if (bubbleEditor?.id === id) bubbleEditor = null;
          renderControls();
          toast(en ? 'Preset bubble deleted' : '已删除快捷演示项');
        });
      });

      if (bubbleEditor) {
        const valInput = controlsEl.querySelector('#tf-be-val');
        const labelInput = controlsEl.querySelector('#tf-be-label');
        const commitBubble = () => {
          const rawVal = parseFloat(valInput.value);
          if (!Number.isFinite(rawVal)) {
            toast(en ? 'Please enter a valid number for a' : '请输入有效的数字');
            valInput.focus();
            return;
          }
          if (state.modeIdx === 3 && Math.abs(rawVal) < 0.05) {
            toast(en ? 'Horizontal stretch factor a cannot be 0' : '水平伸缩系数 a 不能为 0');
            valInput.focus();
            return;
          }
          const finalLabel = labelInput.value.trim() || formatAutoPresetLabel(state.modeIdx, rawVal);
          const list = [...getModeCustomPresets(state.modeIdx)];
          if (bubbleEditor.mode === 'edit' && bubbleEditor.id) {
            const idx = list.findIndex((x) => x.id === bubbleEditor.id);
            if (idx >= 0) list[idx] = { ...list[idx], val: rawVal, label: finalLabel };
          } else {
            list.push({ id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, val: rawVal, label: finalLabel });
          }
          setModeCustomPresets(state.modeIdx, list);
          bubbleEditor = null;
          animateTo(rawVal);
          toast(en ? `Saved preset: ${finalLabel}` : `已保存快捷演示：${finalLabel}`);
        };

        controlsEl.querySelector('#tf-be-save').addEventListener('click', commitBubble);
        controlsEl.querySelector('#tf-be-cancel').addEventListener('click', () => {
          bubbleEditor = null;
          renderControls();
        });
        [valInput, labelInput].forEach((inp) => {
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitBubble(); }
            else if (e.key === 'Escape') { e.preventDefault(); bubbleEditor = null; renderControls(); }
          });
        });
      }

      updateSingleTableAndMS();
    } else {
      controlsEl.querySelectorAll('[data-cpreset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.dataset.cpreset;
          if (k === 'trap') Object.assign(state, { combA: 1, combB: 2, combP: 3, combD: 0 });
          else if (k === 'combo') Object.assign(state, { combA: 2, combB: 1, combP: -1, combD: 2 });
          else if (k === 'reflect') Object.assign(state, { combA: -1, combB: 0.5, combP: 0, combD: 1 });
          else Object.assign(state, { combA: 1, combB: 1, combP: 0, combD: 0 });
          renderControls();
          draw();
        });
      });

      const bindComb = (rId, nId, key) => {
        const r = controlsEl.querySelector(rId);
        const n = controlsEl.querySelector(nId);
        r.addEventListener('input', () => {
          state[key] = parseFloat(r.value);
          n.value = fmt(state[key]);
          updateCombinedReadout();
          draw();
        });
        n.addEventListener('change', () => {
          const v = parseFloat(n.value);
          if (Number.isFinite(v)) {
            state[key] = v;
            r.value = String(v);
            updateCombinedReadout();
            draw();
          }
        });
      };
      bindComb('#tf-comb-a', '#tf-comb-a-num', 'combA');
      bindComb('#tf-comb-b', '#tf-comb-b-num', 'combB');
      bindComb('#tf-comb-p', '#tf-comb-p-num', 'combP');
      bindComb('#tf-comb-d', '#tf-comb-d-num', 'combD');

      controlsEl.querySelector('#tf-show-mid').addEventListener('change', (e) => {
        state.showIntermediate = e.target.checked;
        draw();
      });
      controlsEl.querySelectorAll('[data-corder]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.combOrder = btn.dataset.corder;
          renderControls();
          draw();
        });
      });
      updateCombinedReadout();
    }
  }

  renderControls();
  resize();
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => ({ ...state }),
    setState: (next) => {
      Object.assign(state, DEFAULT_STATE, next || {});
      customCompiled = compileMathExpr(state.customExpr);
      playing = false; targetAnim = null;
      renderControls();
      draw();
      notifyView();
    },
    viewportAdapter: {
      screenToWorld,
      worldToScreen,
      zoomAt: zoomAtLocal,
      panBy: panByLocal,
      panZoom: panZoomLocal,
      resetView: resetCameraView,
      getZoomPercent: () => Math.round(state.zoom * 100),
      isTransformed: () => (
        Math.abs(state.zoom - DEFAULT_STATE.zoom) > 0.015 ||
        Math.abs(state.viewCenterX - DEFAULT_STATE.viewCenterX) > 0.05 ||
        Math.abs(state.viewCenterY - DEFAULT_STATE.viewCenterY) > 0.05
      ),
    },
    onEnvChange: () => {
      renderControls();
      draw();
    },
    onResize: resize,
    onKeyDown: (e) => {
      if (e.key >= '1' && e.key <= '6') {
        selectSingleMode(parseInt(e.key, 10) - 1);
      } else if (e.code === 'Space' && state.studioTab === 'single') {
        e.preventDefault();
        playing = !playing;
        targetAnim = null;
        if (playing) animClock = 0;
        renderControls();
      } else if (e.key.toLowerCase() === 'r') {
        playing = false; targetAnim = null;
        if (state.studioTab === 'single') state.param = SINGLE_MODES[state.modeIdx].init;
        else Object.assign(state, { combA: 1, combB: 1, combP: 0, combD: 0 });
        resetCameraView();
        renderControls();
      }
    },
    destroy: () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
  };
}
