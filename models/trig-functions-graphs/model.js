// models/trig-functions-graphs/model.js
// Six Trigonometric Functions & Unit Circle Interactive Graph Generator
// Covers sin(x), cos(x), tan(x), sec(x), cosec(x), cot(x) with:
// 1. Toggleable Unit Circle on the left with true geometric segments for all 6 trig functions
// 2. Draggable rotating terminal ray (CCW & CW continuous winding) with real-time progressive curve generation
// 3. Point plotting toolbox (stamp current point, auto-plot key points on sweep, one-click key points, coordinate table)
// 4. Radians (π stacked fractions) vs Degrees (°) x-axis toggle with uniform tick subdivisions (π/2, π/4, π/6, π/12)
// 5. Crisp Retina DPR rendering + native viewportAdapter zoom (Cmd +/-/0 & pinch)

import { getPalette, getLang } from '../../core/theme-i18n.js';

const PI = Math.PI;
const TWO_PI = Math.PI * 2;
const TRACE_BINS = 720;

const TRIG_DEFS = [
  {
    id: 'sin',
    label: 'sin(x)',
    short: 'sin',
    nameEn: 'Sine',
    nameBi: '正弦函数 sin(x)',
    formulaEn: 'y = sin(θ)  (vertical coordinate on unit circle)',
    formulaBi: 'y = sin(θ)（单位圆上点 P 的纵坐标）',
    periodEn: '2π (360°)',
    domainEn: 'x ∈ ℝ',
    rangeEn: '[−1, 1]',
    yRange: [-1.55, 1.55],
    colorKey: 'primary',
    reciprocalId: null,
    evalFn: (x) => Math.sin(x),
    isPole: () => false,
    poleStep: null,
    poleOffset: 0,
  },
  {
    id: 'cos',
    label: 'cos(x)',
    short: 'cos',
    nameEn: 'Cosine',
    nameBi: '余弦函数 cos(x)',
    formulaEn: 'y = cos(θ)  (horizontal coordinate on unit circle)',
    formulaBi: 'y = cos(θ)（单位圆上点 P 的横坐标）',
    periodEn: '2π (360°)',
    domainEn: 'x ∈ ℝ',
    rangeEn: '[−1, 1]',
    yRange: [-1.55, 1.55],
    colorKey: 'success',
    reciprocalId: null,
    evalFn: (x) => Math.cos(x),
    isPole: () => false,
    poleStep: null,
    poleOffset: 0,
  },
  {
    id: 'tan',
    label: 'tan(x)',
    short: 'tan',
    nameEn: 'Tangent',
    nameBi: '正切函数 tan(x)',
    formulaEn: 'y = tan(θ) = sin(θ)/cos(θ)  (tangent segment on x = 1)',
    formulaBi: 'y = tan(θ) = sin(θ)/cos(θ)（切线 x = 1 上的纵截距）',
    periodEn: 'π (180°)',
    domainEn: 'x ≠ π/2 + kπ',
    rangeEn: '(−∞, +∞)',
    yRange: [-3.4, 3.4],
    colorKey: 'aigc',
    reciprocalId: null,
    evalFn: (x) => {
      const c = Math.cos(x);
      return Math.abs(c) < 1e-4 ? NaN : Math.sin(x) / c;
    },
    isPole: (x) => Math.abs(Math.cos(x)) < 1e-3,
    poleStep: PI,
    poleOffset: PI / 2,
  },
  {
    id: 'sec',
    label: 'sec(x)',
    short: 'sec',
    nameEn: 'Secant',
    nameBi: '正割函数 sec(x) = 1/cos(x)',
    formulaEn: 'y = sec(θ) = 1/cos(θ)  (x-intercept of tangent at P)',
    formulaBi: 'y = sec(θ) = 1/cos(θ)（过点 P 切线在 x 轴上的截距）',
    periodEn: '2π (360°)',
    domainEn: 'x ≠ π/2 + kπ',
    rangeEn: '(−∞, −1] ∪ [1, +∞)',
    yRange: [-3.4, 3.4],
    colorKey: 'warning',
    reciprocalId: 'cos',
    evalFn: (x) => {
      const c = Math.cos(x);
      return Math.abs(c) < 1e-4 ? NaN : 1 / c;
    },
    isPole: (x) => Math.abs(Math.cos(x)) < 1e-3,
    poleStep: PI,
    poleOffset: PI / 2,
  },
  {
    id: 'cosec',
    label: 'cosec(x)',
    short: 'csc',
    nameEn: 'Cosecant',
    nameBi: '余割函数 cosec(x) = 1/sin(x)',
    formulaEn: 'y = cosec(θ) = 1/sin(θ)  (y-intercept of tangent at P)',
    formulaBi: 'y = cosec(θ) = 1/sin(θ)（过点 P 切线在 y 轴上的截距）',
    periodEn: '2π (360°)',
    domainEn: 'x ≠ kπ',
    rangeEn: '(−∞, −1] ∪ [1, +∞)',
    yRange: [-3.4, 3.4],
    colorKey: 'danger',
    reciprocalId: 'sin',
    evalFn: (x) => {
      const s = Math.sin(x);
      return Math.abs(s) < 1e-4 ? NaN : 1 / s;
    },
    isPole: (x) => Math.abs(Math.sin(x)) < 1e-3,
    poleStep: PI,
    poleOffset: 0,
  },
  {
    id: 'cot',
    label: 'cot(x)',
    short: 'cot',
    nameEn: 'Cotangent',
    nameBi: '余切函数 cot(x) = cos(x)/sin(x)',
    formulaEn: 'y = cot(θ) = cos(θ)/sin(θ)  (cotangent segment on y = 1)',
    formulaBi: 'y = cot(θ) = cos(θ)/sin(θ)（切线 y = 1 上的横截距）',
    periodEn: 'π (180°)',
    domainEn: 'x ≠ kπ',
    rangeEn: '(−∞, +∞)',
    yRange: [-3.4, 3.4],
    colorKey: 'primary',
    reciprocalId: 'tan',
    evalFn: (x) => {
      const s = Math.sin(x);
      return Math.abs(s) < 1e-4 ? NaN : Math.cos(x) / s;
    },
    isPole: (x) => Math.abs(Math.sin(x)) < 1e-3,
    poleStep: PI,
    poleOffset: 0,
  },
];

const DOMAIN_PRESETS = [
  { id: '0_2pi', min: 0, max: TWO_PI, radLabel: '[0, 2π]', degLabel: '[0°, 360°]' },
  { id: 'negpi_2pi', min: -PI, max: TWO_PI, radLabel: '[−π, 2π]', degLabel: '[−180°, 360°]' },
  { id: 'neg2pi_2pi', min: -TWO_PI, max: TWO_PI, radLabel: '[−2π, 2π]', degLabel: '[−360°, 360°]' },
  { id: '0_4pi', min: 0, max: 4 * PI, radLabel: '[0, 4π]', degLabel: '[0°, 720°]' },
];

const TICK_PRESETS = [
  { id: 'pi2', step: PI / 2, denom: 2, radLabel: 'π/2', degLabel: '90°' },
  { id: 'pi4', step: PI / 4, denom: 4, radLabel: 'π/4', degLabel: '45°' },
  { id: 'pi6', step: PI / 6, denom: 6, radLabel: 'π/6', degLabel: '30°' },
  { id: 'pi12', step: PI / 12, denom: 12, radLabel: 'π/12', degLabel: '15°' },
];

// Special angles in degrees (mod 360) for snap and exact formatting
const SPECIAL_DEGS = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330, 360];

function getTrigDef(id) {
  return TRIG_DEFS.find((d) => d.id === id) || TRIG_DEFS[0];
}

function getDomainPreset(id) {
  return DOMAIN_PRESETS.find((d) => d.id === id) || DOMAIN_PRESETS[0];
}

function getTickPreset(id) {
  return TICK_PRESETS.find((t) => t.id === id) || TICK_PRESETS[0];
}

function colorFromKey(key, pal) {
  switch (key) {
    case 'primary': return pal.primary;
    case 'success': return pal.success;
    case 'aigc': return pal.aigc;
    case 'warning': return pal.warning;
    case 'danger': return pal.danger;
    default: return pal.primary;
  }
}

function hexToRgba(color, alpha) {
  if (!color || !color.startsWith('#')) return color;
  const h = color.slice(1);
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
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

function fmtNum(v, digits = 3) {
  if (!Number.isFinite(v)) return 'undef';
  if (Math.abs(v) < 1e-6) return '0';
  if (Math.abs(v - Math.round(v)) < 1e-5) return String(Math.round(v));
  return String(Number(v.toFixed(digits)));
}

// Convert radian angle to exact reduced multiple of π (up to denominator 12) if close
function toPiFraction(theta) {
  const ratio = theta / PI;
  const denoms = [1, 2, 3, 4, 6, 12];
  for (const q of denoms) {
    const p = Math.round(ratio * q);
    if (Math.abs(ratio - p / q) < 1e-3) {
      if (p === 0) return { p: 0, q: 1 };
      const g = gcd(p, q);
      return { p: p / g, q: q / g };
    }
  }
  return null;
}

function formatAngleInline(theta, unit) {
  if (unit === 'deg') {
    const deg = (theta * 180) / PI;
    const rounded = Math.abs(deg - Math.round(deg)) < 0.15 ? Math.round(deg) : Number(deg.toFixed(1));
    return `${rounded < 0 ? `−${Math.abs(rounded)}` : rounded}°`;
  }
  const frac = toPiFraction(theta);
  if (frac) {
    if (frac.p === 0) return '0';
    const sign = frac.p < 0 ? '−' : '';
    const ap = Math.abs(frac.p);
    const numStr = ap === 1 ? 'π' : `${ap}π`;
    return frac.q === 1 ? `${sign}${numStr}` : `${sign}${numStr}/${frac.q}`;
  }
  return `${fmtNum(theta, 2)} rad`;
}

// Exact trig value lookup for standard special angles (returns { exact, num } or null)
function exactTrigString(fnId, theta) {
  const def = getTrigDef(fnId);
  if (def.isPole(theta)) return { exact: 'undef', isPole: true };
  const val = def.evalFn(theta);
  if (!Number.isFinite(val)) return { exact: 'undef', isPole: true };

  const candidates = [
    { v: 0, s: '0' },
    { v: 0.5, s: '1/2' },
    { v: Math.SQRT1_2, s: '√2/2' },
    { v: Math.sqrt(3) / 2, s: '√3/2' },
    { v: 1, s: '1' },
    { v: Math.sqrt(3) / 3, s: '√3/3' },
    { v: Math.sqrt(3), s: '√3' },
    { v: 2 / Math.sqrt(3), s: '2√3/3' },
    { v: Math.SQRT2, s: '√2' },
    { v: 2, s: '2' },
  ];
  const sign = val < -1e-5 ? '−' : '';
  const absV = Math.abs(val);
  for (const c of candidates) {
    if (Math.abs(absV - c.v) < 2e-3) {
      return { exact: c.v === 0 ? '0' : `${sign}${c.s}`, isPole: false, value: val };
    }
  }
  return { exact: fmtNum(val, 2), isPole: false, value: val };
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

// Draw crisp stacked π fraction tick label (e.g., 3π / 2) or degree label (e.g., 270°)
function drawXTickLabel(ctx, theta, cx, topY, unit, fontSize, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';

  if (unit === 'deg') {
    const deg = Math.round((theta * 180) / PI);
    const txt = deg < 0 ? `−${Math.abs(deg)}°` : `${deg}°`;
    ctx.font = `600 ${fontSize}px "Inter", system-ui, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(txt, cx, topY + 2);
    ctx.restore();
    return;
  }

  const frac = toPiFraction(theta);
  if (!frac) {
    ctx.font = `500 ${fontSize}px "Times New Roman", Georgia, serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(fmtNum(theta, 2), cx, topY + 2);
    ctx.restore();
    return;
  }

  if (frac.p === 0) {
    ctx.font = `600 ${fontSize}px "Times New Roman", Georgia, serif`;
    ctx.textBaseline = 'top';
    ctx.fillText('0', cx, topY + 2);
    ctx.restore();
    return;
  }

  const sign = frac.p < 0 ? '−' : '';
  const ap = Math.abs(frac.p);
  const numStr = ap === 1 ? 'π' : `${ap}π`;

  if (frac.q === 1) {
    ctx.font = `600 ${(fontSize + 1)}px "Times New Roman", Georgia, serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(`${sign}${numStr}`, cx, topY + 2);
    ctx.restore();
    return;
  }

  // Stacked fraction: sign + (num / den)
  const fsz = Math.max(9.5, fontSize - 1.2);
  ctx.font = `600 ${fsz}px "Times New Roman", Georgia, serif`;
  const numW = ctx.measureText(numStr).width;
  const denW = ctx.measureText(String(frac.q)).width;
  const barW = Math.max(numW, denW) + 4;
  const signW = sign ? ctx.measureText(sign).width + 1 : 0;
  const totalW = signW + barW;
  const leftX = cx - totalW / 2;
  const fracCx = leftX + signW + barW / 2;
  const barY = topY + fsz + 3;

  if (sign) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign, leftX, barY);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(numStr, fracCx, barY - 1);

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(fracCx - barW / 2 + 1, barY);
  ctx.lineTo(fracCx + barW / 2 - 1, barY);
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillText(String(frac.q), fracCx, barY + 1.5);
  ctx.restore();
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

  const state = {
    fnId: 'sin',             // 'sin' | 'cos' | 'tan' | 'sec' | 'cosec' | 'cot'
    showUnitCircle: true,    // Requirement 1: toggleable unit circle
    angleUnit: 'rad',        // Requirement 5: 'rad' (π) | 'deg' (°)
    domainId: '0_2pi',       // '0_2pi' | 'negpi_2pi' | 'neg2pi_2pi' | '0_4pi'
    tickId: 'pi2',           // 'pi2' | 'pi4' | 'pi6' | 'pi12'
    theta: 0,                // Current angle in radians
    traceMode: 'trace',      // 'trace' (progressive draw as ray rotates) | 'full' (complete curve)
    showGhostGuide: false,   // Faint full curve guide in trace mode
    showReciprocalGuide: true, // Show dashed cos(x)/sin(x) base curve for sec/cosec/cot
    showProjectionBridge: true, // Show horizontal mapping line from unit circle to graph
    showAsymptotes: true,    // Vertical dashed asymptotes for tan/sec/cosec/cot
    snapSpecial: true,       // Gently snap to special angles when dragging ray
    autoPlotKeyPoints: false, // Auto-stamp key points as ray passes them
    connectPlotted: false,   // Draw dashed polyline connecting plotted points
    showPointTable: true,    // Show compact plotted points strip at bottom of graph when points exist
    playDir: 1,              // +1 = CCW (逆时针), -1 = CW (顺时针)
    playSpeed: 1.0,          // rad/sec multiplier
    zoomScale: 1.0,          // Vector scale (0.75 - 1.8)
    plottedPoints: [],       // [{ theta }]
  };

  // High-resolution progressive trace bitmask over active domain [xMin, xMax]
  let traceMask = new Uint8Array(TRACE_BINS);
  let lastTraceTheta = null;
  let isPlaying = false;
  let rafId = null;
  let lastFrameTime = 0;

  let width = 800;
  let height = 600;
  let hitboxes = [];

  // Interactive geometry regions computed each draw()
  let circleGeom = null; // { cx, cy, R, box }
  let graphGeom = null;  // { x, y, w, h, xMin, xMax, yMin, yMax, toSX, toSY, fromSX }
  let dragTarget = null; // 'circle' | 'graph' | null
  let prevDragRawAngle = 0;
  let rawUnwrappedTheta = 0;

  const ZOOM_MIN = 0.7;
  const ZOOM_MAX = 1.8;

  function thetaToBin(th) {
    const dom = getDomainPreset(state.domainId);
    const t = (th - dom.min) / (dom.max - dom.min);
    return Math.max(0, Math.min(TRACE_BINS - 1, Math.round(t * (TRACE_BINS - 1))));
  }

  function binToTheta(b) {
    const dom = getDomainPreset(state.domainId);
    return dom.min + (b / (TRACE_BINS - 1)) * (dom.max - dom.min);
  }

  function clearTrace() {
    traceMask.fill(0);
    lastTraceTheta = state.theta;
    traceMask[thetaToBin(state.theta)] = 1;
  }

  function markTraceBetween(tA, tB) {
    const bA = thetaToBin(tA);
    const bB = thetaToBin(tB);
    const lo = Math.min(bA, bB);
    const hi = Math.max(bA, bB);
    for (let i = lo; i <= hi; i++) traceMask[i] = 1;
  }

  function clampTheta(th) {
    const dom = getDomainPreset(state.domainId);
    return Math.max(dom.min, Math.min(dom.max, th));
  }

  function maybeSnapSpecial(th) {
    if (!state.snapSpecial) return th;
    const deg = (th * 180) / PI;
    const turn = Math.floor(deg / 360);
    const rem = ((deg % 360) + 360) % 360;
    const tolDeg = 2.6;
    for (const sd of SPECIAL_DEGS) {
      if (Math.abs(rem - sd) <= tolDeg) {
        return clampTheta(((turn * 360 + sd) * PI) / 180);
      }
    }
    return th;
  }

  function addPlottedPoint(th, silent = false) {
    const clamped = clampTheta(th);
    if (state.plottedPoints.some((p) => Math.abs(p.theta - clamped) < 0.025)) {
      if (!silent) {
        toast?.(getLang() === 'en' ? 'Point already plotted here' : '该角度处已描过点');
      }
      return false;
    }
    state.plottedPoints.push({ theta: clamped });
    state.plottedPoints.sort((a, b) => a.theta - b.theta);
    if (!silent) {
      const def = getTrigDef(state.fnId);
      const ex = exactTrigString(state.fnId, clamped);
      toast?.(
        getLang() === 'en'
          ? `Plotted (${formatAngleInline(clamped, state.angleUnit)}, ${ex.exact})`
          : `已描点：(${formatAngleInline(clamped, state.angleUnit)}, ${ex.exact})`
      );
    }
    return true;
  }

  function autoPlotCrossedKeys(tOld, tNew) {
    if (!state.autoPlotKeyPoints) return;
    const lo = Math.min(tOld, tNew);
    const hi = Math.max(tOld, tNew);
    const tick = getTickPreset(state.tickId);
    const step = tick.step;
    const kStart = Math.ceil((lo - 1e-4) / step);
    const kEnd = Math.floor((hi + 1e-4) / step);
    for (let k = kStart; k <= kEnd; k++) {
      const keyTh = k * step;
      addPlottedPoint(keyTh, true);
    }
  }

  function setTheta(nextTheta, { recordTrace = true, syncSlider = true } = {}) {
    const prev = state.theta;
    const clamped = clampTheta(nextTheta);
    state.theta = clamped;
    if (recordTrace) {
      if (lastTraceTheta === null) {
        traceMask[thetaToBin(clamped)] = 1;
      } else {
        markTraceBetween(prev, clamped);
      }
      lastTraceTheta = clamped;
      autoPlotCrossedKeys(prev, clamped);
    }
    if (syncSlider) syncAngleControlOnly();
    draw();
  }

  function plotPresetPoints(mode) {
    const dom = getDomainPreset(state.domainId);
    let step = PI / 2;
    if (mode === 'pi4') step = PI / 4;
    else if (mode === 'pi6') step = PI / 6;

    if (mode === 'special') {
      // Every 0, 30, 45, 60, 90... inside [dom.min, dom.max]
      const minDeg = Math.round((dom.min * 180) / PI);
      const maxDeg = Math.round((dom.max * 180) / PI);
      for (let base = Math.floor(minDeg / 360) * 360; base <= maxDeg; base += 360) {
        for (const sd of SPECIAL_DEGS) {
          const d = base + sd;
          if (d >= minDeg - 1e-3 && d <= maxDeg + 1e-3) {
            addPlottedPoint((d * PI) / 180, true);
          }
        }
      }
    } else {
      const kStart = Math.ceil((dom.min - 1e-6) / step);
      const kEnd = Math.floor((dom.max + 1e-6) / step);
      for (let k = kStart; k <= kEnd; k++) {
        addPlottedPoint(k * step, true);
      }
    }
    renderControls();
    draw();
    toast?.(
      getLang() === 'en'
        ? `Plotted ${state.plottedPoints.length} key points`
        : `已一键描出 ${state.plottedPoints.length} 个关键点`
    );
  }

  function stopPlay() {
    isPlaying = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function startPlay() {
    const dom = getDomainPreset(state.domainId);
    // If already at end of sweep direction, jump cleanly to the start edge
    if (state.playDir > 0 && state.theta >= dom.max - 0.02) {
      state.theta = dom.min;
      clearTrace();
    } else if (state.playDir < 0 && state.theta <= dom.min + 0.02) {
      state.theta = dom.max;
      clearTrace();
    }
    isPlaying = true;
    lastFrameTime = performance.now();
    renderControls();

    const tickFrame = (now) => {
      if (!isPlaying) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
      lastFrameTime = now;
      const speedRad = 1.05 * state.playSpeed;
      const next = state.theta + state.playDir * speedRad * dt;
      const d = getDomainPreset(state.domainId);

      if ((state.playDir > 0 && next >= d.max) || (state.playDir < 0 && next <= d.min)) {
        setTheta(state.playDir > 0 ? d.max : d.min, { recordTrace: true, syncSlider: true });
        stopPlay();
        renderControls();
        return;
      }
      setTheta(next, { recordTrace: true, syncSlider: true });
      rafId = requestAnimationFrame(tickFrame);
    };
    rafId = requestAnimationFrame(tickFrame);
  }

  function togglePlay() {
    if (isPlaying) {
      stopPlay();
      renderControls();
      draw();
    } else {
      startPlay();
    }
  }

  function stepByTick(dir) {
    stopPlay();
    const tick = getTickPreset(state.tickId);
    const step = tick.step;
    const idx = Math.round(state.theta / step);
    const curSnapped = idx * step;
    const target = Math.abs(state.theta - curSnapped) < 0.02
      ? (idx + dir) * step
      : (dir > 0 ? Math.ceil(state.theta / step) * step : Math.floor(state.theta / step) * step);
    setTheta(target, { recordTrace: true, syncSlider: true });
  }

  function resetAll() {
    stopPlay();
    const dom = getDomainPreset(state.domainId);
    state.theta = dom.min <= 0 && dom.max >= 0 ? 0 : dom.min;
    state.plottedPoints = [];
    clearTrace();
    renderControls();
    draw();
  }

  function setFunction(fnId) {
    stopPlay();
    state.fnId = fnId;
    clearTrace();
    renderControls();
    draw();
  }

  function syncAngleControlOnly() {
    const slider = controlsEl.querySelector('#trig-theta-slider');
    if (slider) slider.value = String(state.theta);
    const readEl = controlsEl.querySelector('#trig-theta-readout');
    if (readEl) {
      const ex = exactTrigString(state.fnId, state.theta);
      const def = getTrigDef(state.fnId);
      readEl.textContent = `θ = ${formatAngleInline(state.theta, state.angleUnit)}  →  ${def.short}(θ) = ${ex.exact}`;
    }
  }

  function syncZoomOnly() {
    setZoomPillVisible?.(Math.abs(state.zoomScale - 1.0) > 0.015, Math.round(state.zoomScale * 100));
  }

  // Initialize trace at starting point
  clearTrace();

  // ============================================================
  // Canvas Rendering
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

    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    hitboxes = [];
    circleGeom = null;
    graphGeom = null;

    const def = getTrigDef(state.fnId);
    const dom = getDomainPreset(state.domainId);
    const tick = getTickPreset(state.tickId);
    const fnColor = colorFromKey(def.colorKey, pal);

    const padX = 14;
    const headerH = 60;
    const headerY = 10;
    const stageW = width - padX * 2;

    // 1. Top Interactive Header Bar
    drawHeaderBar(ctx, padX, headerY, stageW, headerH, def, fnColor, pal, en);

    // 2. Main Split or Full-Width Coordinate Stage
    const bodyY = headerY + headerH + 10;
    const bodyH = height - bodyY - 12;
    const showCircle = state.showUnitCircle && width >= 540;

    // Y range scales gently with zoomScale
    const baseYMin = def.yRange[0];
    const baseYMax = def.yRange[1];
    let yMin = baseYMin / state.zoomScale;
    let yMax = baseYMax / state.zoomScale;

    let circleW = 0;
    const gap = showCircle ? 12 : 0;
    if (showCircle) {
      circleW = Math.max(255, Math.min(385, stageW * 0.365));
    }
    const graphX = padX + circleW + gap;
    const graphW = stageW - circleW - gap;

    // Reserve bottom strip inside graph card if plotted points table is shown
    const tableH = state.showPointTable && state.plottedPoints.length > 0 ? 50 : 0;

    // Compute exact Graph plot box first so Unit Circle y=0 & scale can align vertically 1:1!
    const gPadL = 48;
    const gPadR = 24;
    const gPadT = 26;
    const gPadB = (state.angleUnit === 'rad' ? 48 : 34) + tableH;

    const plotX = graphX + gPadL;
    const plotY = bodyY + gPadT;
    const plotW = Math.max(120, graphW - gPadL - gPadR);
    const plotH = Math.max(140, bodyH - gPadT - gPadB);

    // For sin/cos with Unit Circle ON, gently expand yRange if needed so 1 unit in graph matches Unit Circle radius R 1:1 (razor-horizontal bridge!)
    if (showCircle && (state.fnId === 'sin' || state.fnId === 'cos')) {
      const maxCircleR = Math.min((circleW - 56) / 2, (bodyH - 96) / 2);
      const naturalPxPerUnit = plotH / (yMax - yMin);
      if (naturalPxPerUnit > maxCircleR && maxCircleR > 50) {
        const halfSpan = (plotH / maxCircleR) * 0.5;
        yMin = -halfSpan;
        yMax = halfSpan;
      }
    }

    const toSX = (xv) => plotX + ((xv - dom.min) / (dom.max - dom.min)) * plotW;
    const toSY = (yv) => plotY + plotH - ((yv - yMin) / (yMax - yMin)) * plotH;
    const fromSX = (sx) => dom.min + ((sx - plotX) / plotW) * (dom.max - dom.min);

    graphGeom = {
      cardX: graphX,
      cardY: bodyY,
      cardW: graphW,
      cardH: bodyH,
      x: plotX,
      y: plotY,
      w: plotW,
      h: plotH,
      xMin: dom.min,
      xMax: dom.max,
      yMin,
      yMax,
      toSX,
      toSY,
      fromSX,
    };

    // Draw right-hand graph panel background & grid & curves
    drawGraphPanel(ctx, def, dom, tick, fnColor, pal, en, tableH);

    // Draw left-hand Unit Circle panel (aligned to graph y=0!)
    if (showCircle) {
      const zeroY = toSY(0);
      const pxPerYUnit = plotH / (yMax - yMin);
      drawUnitCirclePanel(ctx, padX, bodyY, circleW, bodyH, zeroY, pxPerYUnit, def, fnColor, pal, en);

      // Draw projection bridge connecting Unit Circle directly to active Graph point!
      if (state.showProjectionBridge && circleGeom) {
        drawProjectionBridge(ctx, def, fnColor, pal);
      }
    }
  }

  function drawHeaderBar(ctx, x, y, w, h, def, fnColor, pal, en) {
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Row 1: 6 Trig Function Tabs on the left
    let fx = x + 10;
    const tabY = y + 8;
    const tabH = 24;
    ctx.font = '700 12px "Inter", "PingFang SC", system-ui, sans-serif';
    for (const d of TRIG_DEFS) {
      const isAct = d.id === state.fnId;
      const col = colorFromKey(d.colorKey, pal);
      const lbl = d.label;
      const tw = ctx.measureText(lbl).width + 16;
      ctx.fillStyle = isAct ? hexToRgba(col, 0.16) : hexToRgba(pal.muted, 0.08);
      ctx.strokeStyle = isAct ? col : pal.cardBorder;
      ctx.lineWidth = isAct ? 1.5 : 1;
      roundRect(ctx, fx, tabY, tw, tabH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isAct ? col : pal.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, fx + tw / 2, tabY + tabH / 2);
      const targetId = d.id;
      hitboxes.push({ x: fx, y: tabY, w: tw, h: tabH, onClick: () => setFunction(targetId) });
      fx += tw + 6;
    }

    // Row 1 right-side quick action pills: Play, Stamp Point, Unit Circle Toggle, π/° Toggle
    let rx = x + w - 10;
    const addPill = (text, active, accentCol, onClick) => {
      ctx.font = '600 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
      const pw = ctx.measureText(text).width + 16;
      const px = rx - pw;
      if (px < fx + 6) return;
      ctx.fillStyle = active ? hexToRgba(accentCol, 0.16) : hexToRgba(pal.muted, 0.08);
      ctx.strokeStyle = active ? accentCol : pal.cardBorder;
      ctx.lineWidth = active ? 1.4 : 1;
      roundRect(ctx, px, tabY, pw, tabH, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = active ? accentCol : pal.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, px + pw / 2, tabY + tabH / 2);
      hitboxes.push({ x: px, y: tabY, w: pw, h: tabH, onClick });
      rx = px - 6;
    };

    addPill(
      state.angleUnit === 'rad' ? 'π 弧度' : '° 角度',
      true,
      pal.aigc,
      () => {
        state.angleUnit = state.angleUnit === 'rad' ? 'deg' : 'rad';
        renderControls();
        draw();
      }
    );

    addPill(
      state.showUnitCircle ? (en ? '⭕ Circle: ON' : '⭕ 单位圆: 开') : (en ? '⭕ Circle: OFF' : '⭕ 单位圆: 关'),
      state.showUnitCircle,
      pal.primary,
      () => {
        state.showUnitCircle = !state.showUnitCircle;
        renderControls();
        draw();
      }
    );

    addPill(
      en ? '📍 Plot [P]' : '📍 描点 [P]',
      false,
      pal.success,
      () => {
        addPlottedPoint(state.theta);
        renderControls();
        draw();
      }
    );

    addPill(
      isPlaying ? (en ? '⏸ Pause' : '⏸ 暂停') : (en ? '▶ Sweep' : '▶ 旋转生成'),
      isPlaying,
      fnColor,
      togglePlay
    );

    // Row 2: Live readout & function metadata
    const row2Y = y + 45;
    const ex = exactTrigString(state.fnId, state.theta);
    const angleStr = formatAngleInline(state.theta, state.angleUnit);
    const degVal = Math.round((state.theta * 180) / PI);
    const altAngle = state.angleUnit === 'rad' ? `${degVal < 0 ? `−${Math.abs(degVal)}` : degVal}°` : formatAngleInline(state.theta, 'rad');

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '700 12.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = fnColor;
    const liveStr = `θ = ${angleStr} (${altAngle})   ⇒   ${def.short}(θ) = ${ex.exact}${!ex.isPole && Number.isFinite(ex.value) && ex.exact !== fmtNum(ex.value, 2) ? ` ≈ ${fmtNum(ex.value, 3)}` : ''}`;
    ctx.fillText(liveStr, x + 14, row2Y);

    const liveW = ctx.measureText(liveStr).width;
    const infoStr = en
      ? `Period: ${def.periodEn}  ·  Range: ${def.rangeEn}`
      : `周期: ${def.periodEn}  ·  值域: ${def.rangeEn}`;
    ctx.font = '500 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
    const infoW = ctx.measureText(infoStr).width;
    if (x + 14 + liveW + 18 + infoW < x + w - 14) {
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'right';
      ctx.fillText(infoStr, x + w - 14, row2Y);
    }

    ctx.restore();
  }

  function drawUnitCirclePanel(ctx, x, y, w, h, alignedZeroY, pxPerYUnit, def, fnColor, pal, en) {
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.stroke();

    // Panel title
    ctx.font = '700 12.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(en ? '⭕ Unit Circle (Drag Ray OP)' : '⭕ 单位圆（拖动旋转边 OP）', x + 12, y + 10);

    // Choose circle center & radius so y=0 aligns with graph when possible, and circle stays comfortably visible
    const maxR = Math.min((w - 58) / 2, (h - 96) / 2);
    const minR = Math.min(maxR, 58);
    let R = Math.max(minR, Math.min(maxR, pxPerYUnit));
    // Align cy to graph's y=0 if it keeps the whole circle inside the panel cleanly
    const minCy = y + 40 + R + 12;
    const maxCy = y + h - 42 - R - 10;
    const cy = minCy <= maxCy ? Math.max(minCy, Math.min(maxCy, alignedZeroY)) : y + h * 0.5;
    const cx = x + w * 0.5;

    circleGeom = { cx, cy, R, box: { x, y, w, h }, alignedScale: Math.abs(R - pxPerYUnit) < 2 && Math.abs(cy - alignedZeroY) < 2 };

    // Subtle quadrant grid inside unit circle box
    ctx.save();
    roundRect(ctx, x + 6, y + 32, w - 12, h - 68, 10);
    ctx.clip();

    // Axes
    ctx.strokeStyle = hexToRgba(pal.axis, 0.45);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 12, cy);
    ctx.lineTo(x + w - 12, cy);
    ctx.moveTo(cx, y + 36);
    ctx.lineTo(cx, y + h - 40);
    ctx.stroke();

    // Axis labels x, y, 1, -1
    ctx.font = 'italic 600 11.5px "Times New Roman", Georgia, serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('x', x + w - 14, cy - 4);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('y', cx + 5, y + 38);

    ctx.font = '500 10.5px "Inter", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('1', cx + R + 9, cy + 4);
    ctx.fillText('−1', cx - R - 11, cy + 4);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('1', cx - 5, cy - R - 8);
    ctx.fillText('−1', cx - 5, cy + R + 8);

    // Special angle faint radial spokes every 30° & 45°
    ctx.strokeStyle = hexToRgba(pal.muted, 0.14);
    ctx.lineWidth = 0.9;
    for (const deg of [30, 45, 60, 120, 135, 150, 210, 225, 240, 300, 315, 330]) {
      const a = (deg * PI) / 180;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.cos(a), cy - R * Math.sin(a));
      ctx.stroke();
    }

    // Unit Circle perimeter
    ctx.strokeStyle = hexToRgba(pal.text, 0.72);
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TWO_PI);
    ctx.stroke();

    // Tangent / Cotangent reference lines for tan, cot
    if (state.fnId === 'tan' || state.fnId === 'sec') {
      ctx.strokeStyle = hexToRgba(pal.muted, 0.45);
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx + R, y + 34);
      ctx.lineTo(cx + R, y + h - 38);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '600 10px "Inter", system-ui, sans-serif';
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText('x = 1', cx + R + 4, y + 38);
    }
    if (state.fnId === 'cot') {
      ctx.strokeStyle = hexToRgba(pal.muted, 0.45);
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x + 10, cy - R);
      ctx.lineTo(x + w - 10, cy - R);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '600 10px "Inter", system-ui, sans-serif';
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('y = 1', x + 14, cy - R - 3);
    }

    // Plotted points mirrored on unit circle
    for (const pt of state.plottedPoints) {
      const px = cx + R * Math.cos(pt.theta);
      const py = cy - R * Math.sin(pt.theta);
      ctx.fillStyle = hexToRgba(fnColor, 0.42);
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, TWO_PI);
      ctx.fill();
    }

    // Angle sweep arc showing θ (CCW positive / CW negative)
    const th = state.theta;
    const cosT = Math.cos(th);
    const sinT = Math.sin(th);
    const px = cx + R * cosT;
    const py = cy - R * sinT;

    const arcR = Math.min(34, R * 0.34);
    if (Math.abs(th) > 0.02) {
      // Show swept arc (up to 1 full turn visually clean, spiral slightly if > 2π)
      ctx.fillStyle = hexToRgba(fnColor, 0.12);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      if (th > 0) {
        ctx.arc(cx, cy, arcR, 0, -Math.min(th, TWO_PI), true);
      } else {
        ctx.arc(cx, cy, arcR, 0, -Math.max(th, -TWO_PI), false);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = fnColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (th > 0) {
        ctx.arc(cx, cy, arcR, 0, -Math.min(th, TWO_PI), true);
      } else {
        ctx.arc(cx, cy, arcR, 0, -Math.max(th, -TWO_PI), false);
      }
      ctx.stroke();

      // Label θ near half-angle
      const midA = Math.abs(th) > TWO_PI ? (th > 0 ? PI / 4 : -PI / 4) : th / 2;
      ctx.font = 'italic 700 12px "Times New Roman", Georgia, serif';
      ctx.fillStyle = fnColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('θ', cx + (arcR + 11) * Math.cos(midA), cy - (arcR + 11) * Math.sin(midA));
    }

    // Geometric segments for each of the 6 functions!
    // Base right-triangle legs (faint)
    ctx.strokeStyle = hexToRgba(pal.muted, 0.45);
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px, cy);
    ctx.moveTo(px, py);
    ctx.lineTo(cx, py);
    ctx.stroke();
    ctx.setLineDash([]);

    // Highlighted geometric meaning segment
    if (state.fnId === 'sin') {
      // Vertical segment from (cos θ, 0) to (cos θ, sin θ)
      ctx.strokeStyle = fnColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(px, cy);
      ctx.lineTo(px, py);
      ctx.stroke();
      // Faint cos leg
      ctx.strokeStyle = hexToRgba(pal.muted, 0.55);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, cy);
      ctx.stroke();
    } else if (state.fnId === 'cos') {
      // Horizontal segment from (0, 0) to (cos θ, 0)
      ctx.strokeStyle = fnColor;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(px, cy);
      ctx.stroke();
      // Also mirror horizontal length onto vertical y-axis (0, 0)->(0, cos θ) to illustrate height transfer!
      const cosY = cy - R * cosT;
      ctx.strokeStyle = hexToRgba(fnColor, 0.55);
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cosY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = fnColor;
      ctx.beginPath();
      ctx.arc(cx, cosY, 4.5, 0, TWO_PI);
      ctx.fill();
    } else if (state.fnId === 'tan') {
      const tanV = def.evalFn(th);
      if (Number.isFinite(tanV) && Math.abs(tanV) < 12) {
        const tx = cx + R;
        const ty = cy - R * tanV;
        // Extended ray from O through P to (1, tan θ)
        ctx.strokeStyle = hexToRgba(pal.muted, 0.6);
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        // Highlighted tangent segment (1, 0) -> (1, tan θ)
        ctx.strokeStyle = fnColor;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(tx, cy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.fillStyle = fnColor;
        ctx.beginPath();
        ctx.arc(tx, ty, 5, 0, TWO_PI);
        ctx.fill();
      }
    } else if (state.fnId === 'sec') {
      const secV = def.evalFn(th);
      if (Number.isFinite(secV) && Math.abs(secV) < 12) {
        const sx = cx + R * secV;
        // Tangent line at P perpendicular to OP meeting x-axis at (sec θ, 0)
        ctx.strokeStyle = hexToRgba(pal.muted, 0.7);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, cy);
        ctx.stroke();
        ctx.setLineDash([]);
        // Highlighted secant segment from O to (sec θ, 0)
        ctx.strokeStyle = fnColor;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(sx, cy);
        ctx.stroke();
        ctx.fillStyle = fnColor;
        ctx.beginPath();
        ctx.arc(sx, cy, 5, 0, TWO_PI);
        ctx.fill();
      }
    } else if (state.fnId === 'cosec') {
      const cscV = def.evalFn(th);
      if (Number.isFinite(cscV) && Math.abs(cscV) < 12) {
        const cyPt = cy - R * cscV;
        // Tangent line at P meeting y-axis at (0, csc θ)
        ctx.strokeStyle = hexToRgba(pal.muted, 0.7);
        ctx.lineWidth = 1.4;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(cx, cyPt);
        ctx.stroke();
        ctx.setLineDash([]);
        // Highlighted cosecant segment from O to (0, csc θ)
        ctx.strokeStyle = fnColor;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cyPt);
        ctx.stroke();
        ctx.fillStyle = fnColor;
        ctx.beginPath();
        ctx.arc(cx, cyPt, 5, 0, TWO_PI);
        ctx.fill();
      }
    } else if (state.fnId === 'cot') {
      const cotV = def.evalFn(th);
      if (Number.isFinite(cotV) && Math.abs(cotV) < 12) {
        const cotX = cx + R * cotV;
        const cotY = cy - R;
        // Extended ray from O through P to (cot θ, 1)
        ctx.strokeStyle = hexToRgba(pal.muted, 0.6);
        ctx.lineWidth = 1.3;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cotX, cotY);
        ctx.stroke();
        ctx.setLineDash([]);
        // Highlighted cotangent segment (0, 1) -> (cot θ, 1)
        ctx.strokeStyle = fnColor;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(cx, cotY);
        ctx.lineTo(cotX, cotY);
        ctx.stroke();
        ctx.fillStyle = fnColor;
        ctx.beginPath();
        ctx.arc(cotX, cotY, 5, 0, TWO_PI);
        ctx.fill();
      }
    }

    // Rotating Terminal Ray OP (draggable handle!)
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(px, py);
    ctx.stroke();

    // Origin dot
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, TWO_PI);
    ctx.fill();

    // Draggable handle point P(cos θ, sin θ) with outer halo
    ctx.fillStyle = hexToRgba(fnColor, 0.22);
    ctx.beginPath();
    ctx.arc(px, py, 13, 0, TWO_PI);
    ctx.fill();

    ctx.fillStyle = fnColor;
    ctx.strokeStyle = pal.card;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(px, py, 6.8, 0, TWO_PI);
    ctx.fill();
    ctx.stroke();

    ctx.restore(); // end clip

    // Bottom coordinate pill inside Unit Circle card
    const footY = y + h - 22;
    ctx.font = '600 11px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `P(${fmtNum(cosT, 2)}, ${fmtNum(sinT, 2)})  ·  ${en ? 'Drag arm CCW ↺ or CW ↻' : '拖动旋转边 逆时针 ↺ / 顺时针 ↻'}`,
      x + w / 2,
      footY
    );
    ctx.restore();
  }

  function drawGraphPanel(ctx, def, dom, tick, fnColor, pal, en, tableH) {
    const g = graphGeom;
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    roundRect(ctx, g.cardX, g.cardY, g.cardW, g.cardH, 14);
    ctx.fill();
    ctx.stroke();

    // Panel subtitle top-left
    ctx.font = '700 12.5px "Inter", "PingFang SC", system-ui, sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(en ? def.formulaEn : def.formulaBi, g.cardX + 14, g.cardY + 7);

    // Mode pill top-right inside graph card
    const modeTxt = state.traceMode === 'trace'
      ? (en ? '✏️ Trace Mode (Swept)' : '✏️ 逐步生成模式')
      : (en ? '📈 Full Curve Mode' : '📈 完整图像模式');
    ctx.font = '600 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
    const mw = ctx.measureText(modeTxt).width + 14;
    const mx = g.cardX + g.cardW - mw - 12;
    const my = g.cardY + 5;
    ctx.fillStyle = hexToRgba(fnColor, 0.12);
    ctx.strokeStyle = hexToRgba(fnColor, 0.4);
    roundRect(ctx, mx, my, mw, 20, 10);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = fnColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(modeTxt, mx + mw / 2, my + 10);
    hitboxes.push({
      x: mx, y: my, w: mw, h: 20,
      onClick: () => {
        state.traceMode = state.traceMode === 'trace' ? 'full' : 'trace';
        renderControls();
        draw();
      },
    });

    // Plot area background
    ctx.save();
    roundRect(ctx, g.x, g.y, g.w, g.h, 8);
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.strokeStyle = hexToRgba(pal.cardBorder, 0.85);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();

    // 1. Uniform vertical X-grid lines at chosen tick step
    const step = tick.step;
    const kStart = Math.ceil((dom.min - 1e-6) / step);
    const kEnd = Math.floor((dom.max + 1e-6) / step);
    for (let k = kStart; k <= kEnd; k++) {
      const xv = k * step;
      const sx = g.toSX(xv);
      const isMajor = Math.abs(xv % (PI / 2)) < 1e-4 || Math.abs((xv % (PI / 2)) + PI / 2) < 1e-4;
      ctx.strokeStyle = isMajor ? hexToRgba(pal.muted, 0.24) : hexToRgba(pal.muted, 0.11);
      ctx.lineWidth = isMajor ? 1.1 : 0.8;
      ctx.beginPath();
      ctx.moveTo(sx, g.y);
      ctx.lineTo(sx, g.y + g.h);
      ctx.stroke();
    }

    // 2. Horizontal Y-grid lines
    const ySpan = g.yMax - g.yMin;
    const yStep = ySpan <= 4 ? 0.5 : 1;
    for (let yv = Math.ceil(g.yMin / yStep) * yStep; yv <= g.yMax + 1e-6; yv += yStep) {
      const sy = g.toSY(yv);
      const isUnit = Math.abs(Math.abs(yv) - 1) < 1e-4;
      ctx.strokeStyle = isUnit ? hexToRgba(pal.muted, 0.28) : hexToRgba(pal.muted, 0.12);
      ctx.lineWidth = isUnit ? 1.15 : 0.8;
      if (isUnit) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(g.x, sy);
      ctx.lineTo(g.x + g.w, sy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. Main x=0 and y=0 axes
    ctx.strokeStyle = hexToRgba(pal.axis, 0.7);
    ctx.lineWidth = 1.5;
    const sy0 = g.toSY(0);
    if (sy0 >= g.y && sy0 <= g.y + g.h) {
      ctx.beginPath();
      ctx.moveTo(g.x, sy0);
      ctx.lineTo(g.x + g.w, sy0);
      ctx.stroke();
    }
    const sx0 = g.toSX(0);
    if (sx0 >= g.x && sx0 <= g.x + g.w) {
      ctx.beginPath();
      ctx.moveTo(sx0, g.y);
      ctx.lineTo(sx0, g.y + g.h);
      ctx.stroke();
    }

    // 4. Vertical Asymptotes for tan / sec / cosec / cot
    if (state.showAsymptotes && def.poleStep) {
      ctx.strokeStyle = hexToRgba(pal.danger, 0.55);
      ctx.lineWidth = 1.3;
      ctx.setLineDash([6, 4]);
      const pStart = Math.ceil((dom.min - def.poleOffset - 1e-6) / def.poleStep);
      const pEnd = Math.floor((dom.max - def.poleOffset + 1e-6) / def.poleStep);
      for (let k = pStart; k <= pEnd; k++) {
        const px = def.poleOffset + k * def.poleStep;
        if (px < dom.min - 1e-5 || px > dom.max + 1e-5) continue;
        const sx = g.toSX(px);
        ctx.beginPath();
        ctx.moveTo(sx, g.y);
        ctx.lineTo(sx, g.y + g.h);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // 5. Optional reciprocal reference curve (e.g., cos(x) behind sec(x), sin(x) behind cosec(x))
    if (state.showReciprocalGuide && def.reciprocalId) {
      const rec = getTrigDef(def.reciprocalId);
      const recCol = hexToRgba(colorFromKey(rec.colorKey, pal), 0.36);
      drawCurveSegment(ctx, rec, dom, g, recCol, 1.7, [5, 4], null);
    }

    // 6. Optional faint ghost guide of full target curve when in Trace Mode
    if (state.traceMode === 'trace' && state.showGhostGuide) {
      drawCurveSegment(ctx, def, dom, g, hexToRgba(fnColor, 0.22), 1.6, [4, 4], null);
    }

    // 7. Main Function Curve (either Full or Progressive Swept Trace!)
    if (state.traceMode === 'full') {
      drawCurveSegment(ctx, def, dom, g, fnColor, 2.8, [], null);
    } else {
      drawCurveSegment(ctx, def, dom, g, fnColor, 3.0, [], traceMask);
    }

    // 8. Optional dashed polyline connecting plotted points
    if (state.connectPlotted && state.plottedPoints.length >= 2) {
      ctx.save();
      ctx.strokeStyle = hexToRgba(fnColor, 0.5);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      let started = false;
      let prevY = null;
      for (const pt of state.plottedPoints) {
        if (def.isPole(pt.theta)) {
          started = false;
          prevY = null;
          continue;
        }
        const yv = def.evalFn(pt.theta);
        if (!Number.isFinite(yv) || Math.abs(yv) > 15) {
          started = false;
          prevY = null;
          continue;
        }
        const sx = g.toSX(pt.theta);
        const sy = g.toSY(yv);
        if (prevY !== null && Math.abs(sy - prevY) > g.h * 0.85) started = false;
        if (!started) {
          ctx.moveTo(sx, sy);
          started = true;
        } else {
          ctx.lineTo(sx, sy);
        }
        prevY = sy;
      }
      ctx.stroke();
      ctx.restore();
    }

    // 9. Plotted Points (stamps with non-overlapping coordinate tags)
    const placedLabelRects = [];
    const canPlaceLabel = (rx, ry, rw, rh) => {
      for (const b of placedLabelRects) {
        if (rx < b.x + b.w + 3 && rx + rw + 3 > b.x && ry < b.y + b.h + 2 && ry + rh + 2 > b.y) {
          return false;
        }
      }
      placedLabelRects.push({ x: rx, y: ry, w: rw, h: rh });
      return true;
    };
    for (const pt of state.plottedPoints) {
      const sx = g.toSX(pt.theta);
      if (def.isPole(pt.theta)) {
        // Asymptote marker at y = 0
        ctx.save();
        ctx.strokeStyle = pal.danger;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx - 4, sy0 - 4);
        ctx.lineTo(sx + 4, sy0 + 4);
        ctx.moveTo(sx + 4, sy0 - 4);
        ctx.lineTo(sx - 4, sy0 + 4);
        ctx.stroke();
        if (canPlaceLabel(sx - 18, sy0 - 20, 36, 14)) {
          ctx.font = '700 10px "Inter", system-ui, sans-serif';
          ctx.fillStyle = pal.danger;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText('undef', sx, sy0 - 7);
        }
        ctx.restore();
        continue;
      }
      const yv = def.evalFn(pt.theta);
      if (!Number.isFinite(yv)) continue;
      const sy = g.toSY(yv);
      if (sy < g.y - 8 || sy > g.y + g.h + 8) continue;

      // Subtle vertical drop guide to x-axis
      ctx.strokeStyle = hexToRgba(fnColor, 0.25);
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, sy0);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Point dot
      ctx.fillStyle = pal.card;
      ctx.strokeStyle = fnColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, TWO_PI);
      ctx.fill();
      ctx.stroke();

      const ex = exactTrigString(state.fnId, pt.theta);
      const lbl = `(${formatAngleInline(pt.theta, state.angleUnit)}, ${ex.exact})`;
      ctx.font = '600 10.5px "Inter", system-ui, sans-serif';
      const lw = ctx.measureText(lbl).width + 8;
      const above = yv >= 0;
      const ly = above ? Math.max(g.y + 4, sy - 23) : Math.min(g.y + g.h - 20, sy + 9);
      const lx = Math.max(g.x + 2, Math.min(g.x + g.w - lw - 2, sx - lw / 2));
      if (canPlaceLabel(lx, ly, lw, 16)) {
        ctx.fillStyle = hexToRgba(pal.card, 0.92);
        ctx.strokeStyle = hexToRgba(fnColor, 0.4);
        ctx.lineWidth = 1;
        roundRect(ctx, lx, ly, lw, 16, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = pal.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, lx + lw / 2, ly + 8);
      }
    }

    // 10. Active Current θ Vertical Cursor + Highlighted Active Point!
    const curSX = g.toSX(state.theta);
    ctx.strokeStyle = hexToRgba(fnColor, 0.55);
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(curSX, g.y);
    ctx.lineTo(curSX, g.y + g.h);
    ctx.stroke();
    ctx.setLineDash([]);

    const curVal = def.evalFn(state.theta);
    if (!def.isPole(state.theta) && Number.isFinite(curVal)) {
      const curSY = g.toSY(curVal);
      // Highlighted vertical bar from x-axis to point (mirrors unit circle height!)
      ctx.strokeStyle = hexToRgba(fnColor, 0.72);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(curSX, sy0);
      ctx.lineTo(curSX, Math.max(g.y, Math.min(g.y + g.h, curSY)));
      ctx.stroke();

      if (curSY >= g.y - 6 && curSY <= g.y + g.h + 6) {
        ctx.fillStyle = hexToRgba(fnColor, 0.24);
        ctx.beginPath();
        ctx.arc(curSX, curSY, 12, 0, TWO_PI);
        ctx.fill();
        ctx.fillStyle = fnColor;
        ctx.strokeStyle = pal.card;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(curSX, curSY, 6.2, 0, TWO_PI);
        ctx.fill();
        ctx.stroke();
      }
    } else {
      // At a pole / asymptote
      ctx.fillStyle = pal.danger;
      ctx.font = '700 11.5px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(en ? 'Asymptote (±∞)' : '垂直渐近线 (±∞)', Math.max(g.x + 56, Math.min(g.x + g.w - 56, curSX)), g.y + 18);
    }

    ctx.restore(); // end plot clip

    // 11. Crisp Y-Axis Tick Labels (outside left of plot box)
    ctx.font = '600 11px "Inter", system-ui, sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let yv = Math.ceil(g.yMin / yStep) * yStep; yv <= g.yMax + 1e-6; yv += yStep) {
      const sy = g.toSY(yv);
      if (sy < g.y + 6 || sy > g.y + g.h - 6) continue;
      ctx.fillText(yv < 0 ? `−${fmtNum(Math.abs(yv), 1)}` : fmtNum(yv, 1), g.x - 8, sy);
    }

    // 12. Crisp Uniform X-Axis Tick Labels (Radians π fractions OR Degrees °)
    const totalTicks = kEnd - kStart + 1;
    const pxPerTick = g.w / Math.max(1, totalTicks - 1);
    const labelStride = pxPerTick < 28 ? 3 : (pxPerTick < 40 ? 2 : 1);
    const tickFontSize = pxPerTick < 46 ? 10.5 : 12;

    for (let k = kStart; k <= kEnd; k++) {
      const xv = k * step;
      const sx = g.toSX(xv);
      // Small tick mark at bottom edge
      ctx.strokeStyle = hexToRgba(pal.axis, 0.7);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(sx, g.y + g.h);
      ctx.lineTo(sx, g.y + g.h + 5);
      ctx.stroke();

      const isMajor = Math.abs(xv % (PI / 2)) < 1e-4 || Math.abs((xv % (PI / 2)) + PI / 2) < 1e-4;
      if ((k - kStart) % labelStride === 0 || isMajor) {
        drawXTickLabel(ctx, xv, sx, g.y + g.h + 6, state.angleUnit, tickFontSize, isMajor ? pal.text : pal.muted);
      }
    }

    // 13. Plotted Points Coordinate Strip at bottom of graph card (when points exist)
    if (tableH > 0) {
      const ty = g.cardY + g.cardH - tableH + 4;
      const th = tableH - 10;
      ctx.fillStyle = hexToRgba(pal.muted, 0.07);
      ctx.strokeStyle = pal.cardBorder;
      ctx.lineWidth = 1;
      roundRect(ctx, g.cardX + 10, ty, g.cardW - 20, th, 8);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10.5px "Inter", "PingFang SC", system-ui, sans-serif';
      ctx.fillStyle = fnColor;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const headLbl = en ? `📍 Points (${state.plottedPoints.length}):` : `📍 已描点 (${state.plottedPoints.length}):`;
      ctx.fillText(headLbl, g.cardX + 18, ty + th / 2);

      let cxCursor = g.cardX + 18 + ctx.measureText(headLbl).width + 10;
      const maxX = g.cardX + g.cardW - 22;
      ctx.font = '600 10.5px "Inter", system-ui, sans-serif';
      for (const pt of state.plottedPoints) {
        const ex = exactTrigString(state.fnId, pt.theta);
        const chip = `(${formatAngleInline(pt.theta, state.angleUnit)}, ${ex.exact})`;
        const cw = ctx.measureText(chip).width + 12;
        if (cxCursor + cw > maxX) {
          ctx.fillStyle = pal.muted;
          ctx.fillText('…', cxCursor, ty + th / 2);
          break;
        }
        ctx.fillStyle = pal.card;
        ctx.strokeStyle = hexToRgba(fnColor, 0.35);
        roundRect(ctx, cxCursor, ty + 6, cw, th - 12, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ex.isPole ? pal.danger : pal.text;
        ctx.textAlign = 'center';
        ctx.fillText(chip, cxCursor + cw / 2, ty + th / 2);
        const targetTh = pt.theta;
        hitboxes.push({
          x: cxCursor, y: ty + 6, w: cw, h: th - 12,
          onClick: () => {
            stopPlay();
            setTheta(targetTh, { recordTrace: false, syncSlider: true });
          },
        });
        cxCursor += cw + 5;
      }
    }

    ctx.restore();
  }

  function drawCurveSegment(ctx, def, dom, g, strokeColor, lineWidth, dash, mask) {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);

    ctx.beginPath();
    let drawing = false;
    let prevY = null;
    const N = TRACE_BINS;

    for (let i = 0; i < N; i++) {
      if (mask && !mask[i]) {
        drawing = false;
        prevY = null;
        continue;
      }
      const xv = dom.min + (i / (N - 1)) * (dom.max - dom.min);
      if (def.isPole(xv)) {
        drawing = false;
        prevY = null;
        continue;
      }
      const yv = def.evalFn(xv);
      if (!Number.isFinite(yv) || Math.abs(yv) > 18) {
        drawing = false;
        prevY = null;
        continue;
      }
      const sx = g.toSX(xv);
      const sy = g.toSY(yv);
      if (prevY !== null && Math.abs(yv - prevY) > 6) {
        drawing = false;
      }
      if (!drawing) {
        ctx.moveTo(sx, sy);
        drawing = true;
      } else {
        ctx.lineTo(sx, sy);
      }
      prevY = yv;
    }
    ctx.stroke();
    ctx.restore();
  }

  // Visual mapping bridge from Unit Circle geometric point to right-hand Graph active point
  function drawProjectionBridge(ctx, def, fnColor, pal) {
    const c = circleGeom;
    const g = graphGeom;
    const th = state.theta;
    if (def.isPole(th)) return;
    const val = def.evalFn(th);
    if (!Number.isFinite(val)) return;

    const targetX = g.toSX(th);
    const targetY = g.toSY(val);
    if (targetY < g.y - 4 || targetY > g.y + g.h + 4) return;

    // Source point on Unit Circle corresponding to the geometric segment tip
    let srcX = c.cx + c.R * Math.cos(th);
    let srcY = c.cy - c.R * Math.sin(th);
    if (state.fnId === 'cos') {
      srcX = c.cx;
      srcY = c.cy - c.R * Math.cos(th);
    } else if (state.fnId === 'tan') {
      srcX = c.cx + c.R;
      srcY = c.cy - c.R * val;
    } else if (state.fnId === 'cosec') {
      srcX = c.cx;
      srcY = c.cy - c.R * val;
    } else if (state.fnId === 'sec') {
      srcX = c.cx + c.R * val;
      srcY = c.cy;
    } else if (state.fnId === 'cot') {
      srcX = c.cx + c.R * val;
      srcY = c.cy - c.R;
    }

    // Clamp src inside unit circle card vertically so line never shoots off canvas
    if (srcY < c.box.y + 30 || srcY > c.box.y + c.box.h - 30 || srcX < c.box.x + 6 || srcX > c.box.x + c.box.w - 6) {
      return;
    }

    ctx.save();
    ctx.strokeStyle = hexToRgba(fnColor, 0.72);
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(srcX, srcY);
    if (Math.abs(srcY - targetY) < 4) {
      // Exact 1:1 horizontal projection bridge!
      ctx.lineTo(targetX, targetY);
    } else {
      // Smooth S-curve bridge when scales differ or horizontal-to-vertical transfer
      const midX = (c.box.x + c.box.w + g.x) * 0.5;
      ctx.bezierCurveTo(midX, srcY, midX, targetY, targetX, targetY);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Small arrowhead near target point
    ctx.fillStyle = fnColor;
    ctx.beginPath();
    ctx.moveTo(targetX - 9, targetY);
    ctx.lineTo(targetX - 16, targetY - 4);
    ctx.lineTo(targetX - 16, targetY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // ============================================================
  // Pointer Interaction (Drag Unit Circle Ray & Drag Graph Cursor)
  // ============================================================

  function canvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function wrapPi(d) {
    let a = d;
    while (a > PI) a -= TWO_PI;
    while (a < -PI) a += TWO_PI;
    return a;
  }

  function onPointerDown(e) {
    if (e.button !== 0) return;
    const pt = canvasCoords(e);

    // 1. Check on-canvas interactive pills/chips first
    for (let i = hitboxes.length - 1; i >= 0; i--) {
      const hb = hitboxes[i];
      if (pt.x >= hb.x && pt.x <= hb.x + hb.w && pt.y >= hb.y && pt.y <= hb.y + hb.h) {
        hb.onClick();
        return;
      }
    }

    // 2. Check Unit Circle drag zone (anywhere inside circle panel plot box!)
    if (
      circleGeom &&
      pt.x >= circleGeom.box.x &&
      pt.x <= circleGeom.box.x + circleGeom.box.w &&
      pt.y >= circleGeom.box.y + 30 &&
      pt.y <= circleGeom.box.y + circleGeom.box.h - 24
    ) {
      stopPlay();
      dragTarget = 'circle';
      canvas.setPointerCapture?.(e.pointerId);
      const ptrAngle = Math.atan2(-(pt.y - circleGeom.cy), pt.x - circleGeom.cx);
      // Snap initial raw angle to closest equivalent turn to current state.theta
      const delta = wrapPi(ptrAngle - state.theta);
      rawUnwrappedTheta = state.theta + delta;
      prevDragRawAngle = ptrAngle;
      const snapped = maybeSnapSpecial(rawUnwrappedTheta);
      setTheta(snapped, { recordTrace: true, syncSlider: true });
      return;
    }

    // 3. Check Right-Hand Graph drag zone
    if (
      graphGeom &&
      pt.x >= graphGeom.x &&
      pt.x <= graphGeom.x + graphGeom.w &&
      pt.y >= graphGeom.y &&
      pt.y <= graphGeom.y + graphGeom.h
    ) {
      stopPlay();
      dragTarget = 'graph';
      canvas.setPointerCapture?.(e.pointerId);
      const th = maybeSnapSpecial(graphGeom.fromSX(pt.x));
      setTheta(th, { recordTrace: true, syncSlider: true });
    }
  }

  function onPointerMove(e) {
    const pt = canvasCoords(e);
    if (dragTarget === 'circle' && circleGeom) {
      const ptrAngle = Math.atan2(-(pt.y - circleGeom.cy), pt.x - circleGeom.cx);
      const delta = wrapPi(ptrAngle - prevDragRawAngle);
      prevDragRawAngle = ptrAngle;
      const dom = getDomainPreset(state.domainId);
      rawUnwrappedTheta = Math.max(dom.min, Math.min(dom.max, rawUnwrappedTheta + delta));
      const snapped = maybeSnapSpecial(rawUnwrappedTheta);
      setTheta(snapped, { recordTrace: true, syncSlider: true });
      return;
    }
    if (dragTarget === 'graph' && graphGeom) {
      const th = maybeSnapSpecial(graphGeom.fromSX(pt.x));
      setTheta(th, { recordTrace: true, syncSlider: true });
      return;
    }

    // Hover cursor feedback
    for (const hb of hitboxes) {
      if (pt.x >= hb.x && pt.x <= hb.x + hb.w && pt.y >= hb.y && pt.y <= hb.y + hb.h) {
        canvas.style.cursor = 'pointer';
        return;
      }
    }
    if (circleGeom && pt.x >= circleGeom.box.x && pt.x <= circleGeom.box.x + circleGeom.box.w && pt.y >= circleGeom.box.y + 30 && pt.y <= circleGeom.box.y + circleGeom.box.h - 24) {
      canvas.style.cursor = 'grab';
      return;
    }
    if (graphGeom && pt.x >= graphGeom.x && pt.x <= graphGeom.x + graphGeom.w && pt.y >= graphGeom.y && pt.y <= graphGeom.y + graphGeom.h) {
      canvas.style.cursor = 'ew-resize';
      return;
    }
    canvas.style.cursor = 'default';
  }

  function onPointerUp(e) {
    if (dragTarget) {
      dragTarget = null;
      canvas.releasePointerCapture?.(e.pointerId);
      renderControls();
    }
  }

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
  // Left Sidebar Controls
  // ============================================================

  function renderControls() {
    const en = getLang() === 'en';
    const def = getTrigDef(state.fnId);
    const dom = getDomainPreset(state.domainId);
    const ex = exactTrigString(state.fnId, state.theta);

    controlsEl.innerHTML = `
      <!-- 1. Six Trig Function Selector -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>📐 ${en ? 'Six Trigonometric Functions' : '六大三角函数切换'}</span>
          <span class="ctrl-badge">${escapeHtml(def.label)}</span>
        </div>
        <div class="preset-grid" style="display:grid; grid-template-columns: repeat(3, 1fr);">
          ${TRIG_DEFS.map((d) => `
            <button class="preset-btn ${state.fnId === d.id ? 'active' : ''}" data-fn="${d.id}" type="button">
              ${escapeHtml(d.label)}
            </button>
          `).join('')}
        </div>
        <div class="ctrl-sub" id="trig-theta-readout" style="font-weight:600;">
          θ = ${escapeHtml(formatAngleInline(state.theta, state.angleUnit))}  →  ${escapeHtml(def.short)}(θ) = ${escapeHtml(ex.exact)}
        </div>
      </div>

      <!-- 2. Rotation & Progressive Graph Generation -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>🔄 ${en ? 'Rotate Ray & Generate Graph' : '旋转角 θ 与图像逐步生成'}</span>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>${en ? 'Angle θ (or drag ray on circle)' : '角度 θ（可直接拖动单位圆旋转边）'}</span>
            <span>${escapeHtml(formatAngleInline(state.theta, state.angleUnit))}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="trig-theta-slider" min="${dom.min}" max="${dom.max}" step="0.01" value="${state.theta}" />
          </div>
        </div>

        <div class="btn-row">
          <button class="ctrl-btn primary" id="trig-play" type="button">
            ${isPlaying ? (en ? '⏸ Pause' : '⏸ 暂停') : (en ? '▶ Play Sweep' : '▶ 自动旋转生成')}
          </button>
          <button class="ctrl-btn" id="trig-step-prev" type="button" title="Previous tick [←]">◀ −Δθ</button>
          <button class="ctrl-btn" id="trig-step-next" type="button" title="Next tick [→]">+Δθ ▶</button>
        </div>

        <div class="preset-grid" style="margin-top:6px;">
          <button class="preset-btn ${state.playDir === 1 ? 'active' : ''}" data-dir="1" type="button">↺ ${en ? 'CCW (+θ)' : '逆时针 (+θ)'}</button>
          <button class="preset-btn ${state.playDir === -1 ? 'active' : ''}" data-dir="-1" type="button">↻ ${en ? 'CW (−θ)' : '顺时针 (−θ)'}</button>
        </div>

        <div class="preset-grid" style="margin-top:6px;">
          <button class="preset-btn ${state.traceMode === 'trace' ? 'active' : ''}" data-tmode="trace" type="button">✏️ ${en ? 'Progressive Trace' : '逐步生成轨迹'}</button>
          <button class="preset-btn ${state.traceMode === 'full' ? 'active' : ''}" data-tmode="full" type="button">📈 ${en ? 'Full Curve' : '完整图像'}</button>
        </div>

        <div class="btn-row" style="margin-top:6px;">
          <button class="ctrl-btn" id="trig-clear-trace" type="button">🧹 ${en ? 'Clear Trace' : '清空轨迹重画'}</button>
          <button class="ctrl-btn" id="trig-reset-all" type="button">⏮ ${en ? 'Reset All' : '全部重置'}</button>
        </div>
      </div>

      <!-- 3. Point Plotting Toolbox -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>📍 ${en ? 'Point Plotting Toolbox' : '描点教学工具箱'}</span>
          <span class="ctrl-badge">${state.plottedPoints.length}</span>
        </div>

        <div class="btn-row">
          <button class="ctrl-btn primary" id="trig-stamp-pt" type="button">📍 ${en ? 'Plot Current Point [P]' : '描出当前点 [P]'}</button>
          <button class="ctrl-btn" id="trig-clear-pts" type="button">🗑 ${en ? 'Clear' : '清空描点'}</button>
        </div>

        <div class="ctrl-sub">${en ? 'One-click plot uniform key points:' : '一键按刻度批量描点：'}</div>
        <div class="preset-grid">
          <button class="preset-btn" data-plotpreset="pi2" type="button">${state.angleUnit === 'rad' ? '每 π/2 描点' : '每 90° 描点'}</button>
          <button class="preset-btn" data-plotpreset="pi4" type="button">${state.angleUnit === 'rad' ? '每 π/4 描点' : '每 45° 描点'}</button>
          <button class="preset-btn" data-plotpreset="pi6" type="button">${state.angleUnit === 'rad' ? '每 π/6 描点' : '每 30° 描点'}</button>
          <button class="preset-btn" data-plotpreset="special" type="button">${en ? 'All Special Angles' : '全部特殊角'}</button>
        </div>

        <div class="display-toggle-group" style="margin-top:6px;">
          <label class="toggle-switch-row">
            <span>${en ? 'Auto-plot key ticks while sweeping' : '旋转经过刻度时自动描点'}</span>
            <input type="checkbox" id="trig-opt-autoplot" ${state.autoPlotKeyPoints ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Connect plotted points with dashed line' : '用虚线依次连接已描的点'}</span>
            <input type="checkbox" id="trig-opt-connect" ${state.connectPlotted ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Snap ray to special angles (30°/45°/60°)' : '拖动时自动吸附特殊角 (30°/45°/60°)'}</span>
            <input type="checkbox" id="trig-opt-snap" ${state.snapSpecial ? 'checked' : ''} />
          </label>
        </div>
      </div>

      <!-- 4. X-Axis Units, Subdivision & Domain -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>📏 ${en ? 'X-Axis Units & Tick Subdivision' : '横坐标制式、范围与细分刻度'}</span>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.angleUnit === 'rad' ? 'active' : ''}" data-unit="rad" type="button">π ${en ? 'Radians (0 → 2π)' : '弧度制 (0 → 2π)'}</button>
          <button class="preset-btn ${state.angleUnit === 'deg' ? 'active' : ''}" data-unit="deg" type="button">° ${en ? 'Degrees (0° → 360°)' : '角度制 (0° → 360°)'}</button>
        </div>

        <div class="ctrl-sub">${en ? 'Uniform tick subdivision:' : '横坐标均匀细分刻度：'}</div>
        <div class="preset-grid" style="display:grid; grid-template-columns: repeat(4, 1fr);">
          ${TICK_PRESETS.map((tp) => `
            <button class="preset-btn ${state.tickId === tp.id ? 'active' : ''}" data-tick="${tp.id}" type="button">
              ${escapeHtml(state.angleUnit === 'rad' ? tp.radLabel : tp.degLabel)}
            </button>
          `).join('')}
        </div>

        <div class="ctrl-sub">${en ? 'Horizontal domain range:' : '横坐标显示范围：'}</div>
        <div class="preset-grid">
          ${DOMAIN_PRESETS.map((dp) => `
            <button class="preset-btn ${state.domainId === dp.id ? 'active' : ''}" data-domain="${dp.id}" type="button">
              ${escapeHtml(state.angleUnit === 'rad' ? dp.radLabel : dp.degLabel)}
            </button>
          `).join('')}
        </div>
      </div>

      <!-- 5. Unit Circle & Display Options -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>👁️ ${en ? 'Unit Circle & Visual Aids' : '单位圆与辅助视觉选项'}</span>
        </div>

        <div class="display-toggle-group">
          <label class="toggle-switch-row">
            <span style="font-weight:600;">⭕ ${en ? 'Show Unit Circle on left [U]' : '在坐标系旁显示单位圆 [U]'}</span>
            <input type="checkbox" id="trig-opt-circle" ${state.showUnitCircle ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show mapping bridge line (Circle → Graph)' : '显示单位圆到函数图像的映射连线'}</span>
            <input type="checkbox" id="trig-opt-bridge" ${state.showProjectionBridge ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show vertical asymptotes (tan/sec/csc/cot)' : '显示垂直渐近线 (tan/sec/csc/cot)'}</span>
            <input type="checkbox" id="trig-opt-asym" ${state.showAsymptotes ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show reciprocal base curve (cos/sin)' : '显示倒数参照曲线 (如 sec 叠画 cos)'}</span>
            <input type="checkbox" id="trig-opt-recip" ${state.showReciprocalGuide ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show faint full-curve ghost guide' : '逐步生成时显示淡色完整底图'}</span>
            <input type="checkbox" id="trig-opt-ghost" ${state.showGhostGuide ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Show plotted coordinates strip below graph' : '图下方显示已描点坐标栏'}</span>
            <input type="checkbox" id="trig-opt-table" ${state.showPointTable ? 'checked' : ''} />
          </label>
        </div>

        <div class="ctrl-row" style="margin-top:8px;">
          <div class="ctrl-label-line">
            <span>${en ? 'Animation Speed' : '自动旋转速度'}</span>
            <span>${state.playSpeed.toFixed(1)}×</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="trig-speed" min="0.3" max="2.5" step="0.1" value="${state.playSpeed}" />
          </div>
        </div>
      </div>
    `;

    // Wire events
    controlsEl.querySelectorAll('[data-fn]').forEach((btn) => {
      btn.addEventListener('click', () => setFunction(btn.dataset.fn));
    });

    controlsEl.querySelector('#trig-theta-slider')?.addEventListener('input', (e) => {
      stopPlay();
      setTheta(parseFloat(e.target.value), { recordTrace: true, syncSlider: false });
      const lbl = e.target.closest('.ctrl-row')?.querySelector('.ctrl-label-line span:last-child');
      if (lbl) lbl.textContent = formatAngleInline(state.theta, state.angleUnit);
      syncAngleControlOnly();
    });

    controlsEl.querySelector('#trig-play')?.addEventListener('click', togglePlay);
    controlsEl.querySelector('#trig-step-prev')?.addEventListener('click', () => stepByTick(-1));
    controlsEl.querySelector('#trig-step-next')?.addEventListener('click', () => stepByTick(1));

    controlsEl.querySelectorAll('[data-dir]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.playDir = parseInt(btn.dataset.dir, 10);
        renderControls();
      });
    });

    controlsEl.querySelectorAll('[data-tmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.traceMode = btn.dataset.tmode;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelector('#trig-clear-trace')?.addEventListener('click', () => {
      stopPlay();
      clearTrace();
      draw();
      toast?.(en ? 'Trace cleared — drag ray to draw again' : '已清空轨迹，拖动旋转边即可重新生成');
    });

    controlsEl.querySelector('#trig-reset-all')?.addEventListener('click', resetAll);

    controlsEl.querySelector('#trig-stamp-pt')?.addEventListener('click', () => {
      addPlottedPoint(state.theta);
      renderControls();
      draw();
    });

    controlsEl.querySelector('#trig-clear-pts')?.addEventListener('click', () => {
      state.plottedPoints = [];
      renderControls();
      draw();
    });

    controlsEl.querySelectorAll('[data-plotpreset]').forEach((btn) => {
      btn.addEventListener('click', () => plotPresetPoints(btn.dataset.plotpreset));
    });

    controlsEl.querySelectorAll('[data-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.angleUnit = btn.dataset.unit;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelectorAll('[data-tick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tickId = btn.dataset.tick;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelectorAll('[data-domain]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopPlay();
        state.domainId = btn.dataset.domain;
        const d = getDomainPreset(state.domainId);
        state.theta = Math.max(d.min, Math.min(d.max, state.theta));
        state.plottedPoints = state.plottedPoints.filter((p) => p.theta >= d.min - 1e-4 && p.theta <= d.max + 1e-4);
        clearTrace();
        renderControls();
        draw();
      });
    });

    controlsEl.querySelector('#trig-opt-circle')?.addEventListener('change', (e) => {
      state.showUnitCircle = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-bridge')?.addEventListener('change', (e) => {
      state.showProjectionBridge = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-asym')?.addEventListener('change', (e) => {
      state.showAsymptotes = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-recip')?.addEventListener('change', (e) => {
      state.showReciprocalGuide = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-ghost')?.addEventListener('change', (e) => {
      state.showGhostGuide = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-table')?.addEventListener('change', (e) => {
      state.showPointTable = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-autoplot')?.addEventListener('change', (e) => {
      state.autoPlotKeyPoints = e.target.checked;
    });
    controlsEl.querySelector('#trig-opt-connect')?.addEventListener('change', (e) => {
      state.connectPlotted = e.target.checked;
      draw();
    });
    controlsEl.querySelector('#trig-opt-snap')?.addEventListener('change', (e) => {
      state.snapSpecial = e.target.checked;
    });
    controlsEl.querySelector('#trig-speed')?.addEventListener('input', (e) => {
      state.playSpeed = parseFloat(e.target.value);
      const lbl = e.target.closest('.ctrl-row')?.querySelector('.ctrl-label-line span:last-child');
      if (lbl) lbl.textContent = `${state.playSpeed.toFixed(1)}×`;
    });
  }

  // Initial mount
  renderControls();
  resize();

  return {
    viewportAdapter: {
      wheelBehavior: 'zoom',
      screenToWorld: (sx, sy) => ({ x: sx / state.zoomScale, y: sy / state.zoomScale }),
      worldToScreen: (wx, wy) => ({ x: wx * state.zoomScale, y: wy * state.zoomScale }),
      zoomAt: (_sx, _sy, factor) => {
        state.zoomScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, state.zoomScale * factor));
        syncZoomOnly();
        draw();
        onViewportChange?.();
      },
      panBy: () => {},
      panZoom: (_px, _py, _cx, _cy, factor) => {
        state.zoomScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, state.zoomScale * factor));
        syncZoomOnly();
        draw();
        onViewportChange?.();
      },
      resetView: () => {
        state.zoomScale = 1.0;
        syncZoomOnly();
        draw();
        onViewportChange?.();
      },
      getZoomPercent: () => Math.round(state.zoomScale * 100),
      isTransformed: () => Math.abs(state.zoomScale - 1.0) > 0.015,
    },
    onResize: resize,
    onEnvChange: () => {
      renderControls();
      draw();
    },
    onKeyDown: (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepByTick(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepByTick(-1);
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        addPlottedPoint(state.theta);
        renderControls();
        draw();
      } else if (e.key.toLowerCase() === 'u') {
        e.preventDefault();
        state.showUnitCircle = !state.showUnitCircle;
        renderControls();
        draw();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        clearTrace();
        draw();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        resetAll();
      }
    },
    getState: () => ({ ...state }),
    setState: (saved) => {
      stopPlay();
      if (saved && typeof saved === 'object') {
        Object.assign(state, saved);
        clearTrace();
        renderControls();
        draw();
      }
    },
    destroy: () => {
      stopPlay();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
    },
  };
}
