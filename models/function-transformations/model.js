// models/function-transformations/model.js
// Deep Interactive Studio: Edexcel P1 6 Core Transformations + Combined a·f(bx+p)+d Order Traps
// + Algebraic Derivation Mode (arbitrary f(x) & symbolic f(...) substitution/expansion on canvas)
// + Authentic A-Level Textbook Terminology (column vectors, scale factors, axis phrasing)
// + 7 Base Functions (incl. Reciprocal with moving asymptotes) + Custom f(x) + Direct Canvas Dragging

import { getPalette, getLang } from '../../core/theme-i18n.js';
import { compileMathExpr } from '../../core/math-parser.js';
import {
  buildAlgebraicDerivation,
  buildParamTransformExpr,
  toNiceFraction,
} from '../../core/symbolic-algebra.js';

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
  {
    id: 'exponential',
    name: '2ˣ (Exponential)',
    expr: '2^x',
    fn: (x) => Math.pow(2, x),
    points: [
      { label: { en: 'y-int (0,1)', bi: 'y 截距 (0,1)' }, x: 0, y: 1, isVertex: true },
      { label: { en: 'Point (1,2)', bi: '参考点 (1,2)' }, x: 1, y: 2 },
      { label: { en: 'Point (2,4)', bi: '参考点 (2,4)' }, x: 2, y: 4 },
    ],
    asymptotes: { v: [], h: [0] },
  },
];

// ---------- Formatting & Authentic Edexcel A-Level Textbook Terminology ----------

function fmt(n) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 1e-6) return '0';
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function fmtSigned(n) {
  if (!Number.isFinite(n) || Math.abs(n) < 1e-6) return '0';
  return n < 0 ? `−${fmt(Math.abs(n))}` : fmt(n);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colVecHtml(dxText, dyText) {
  return `<span class="col-vec" aria-label="vector (${dxText}, ${dyText})"><span class="cv-paren">(</span><span class="cv-stack"><span>${dxText}</span><span>${dyText}</span></span><span class="cv-paren">)</span></span>`;
}

function fracHtml(val) {
  const f = toNiceFraction(val, 12);
  if (!f.isFrac) return f.text;
  return `${f.sign < 0 ? '−' : ''}<span class="math-frac"><span class="mf-num">${f.num}</span><span class="mf-den">${f.den}</span></span>`;
}

function unitWord(absVal) {
  return Math.abs(absVal - 1) < 1e-4 ? 'unit' : 'units';
}

function scaleCoordPhrase(sf) {
  const abs = Math.abs(sf);
  if (Math.abs(abs - 2) < 1e-3) return 'doubled';
  if (Math.abs(abs - 0.5) < 1e-3) return 'halved';
  if (Math.abs(abs - 3) < 1e-3) return 'tripled';
  if (Math.abs(abs - 1 / 3) < 1e-3) return 'divided by 3';
  if (Math.abs(abs - 0.25) < 1e-3) return 'quartered';
  return `multiplied by ${toNiceFraction(abs, 12).text}`;
}

function scaleCoordPhraseBi(sf) {
  const abs = Math.abs(sf);
  if (Math.abs(abs - 2) < 1e-3) return '翻倍 (×2)';
  if (Math.abs(abs - 0.5) < 1e-3) return '减半 (×1/2)';
  if (Math.abs(abs - 3) < 1e-3) return '变为 3 倍 (×3)';
  if (Math.abs(abs - 1 / 3) < 1e-3) return '缩小为 1/3 (÷3)';
  return `乘以 ${toNiceFraction(abs, 12).text}`;
}

/**
 * Generates authentic Edexcel Pure 1 / IAL P1 textbook wording (general theorem + live instance + canvas spec)
 * for each of the 6 single transformation modes.
 */
function buildSingleTextbookSpec(modeIdx, v, en) {
  const fNice = toNiceFraction(v, 12);

  if (modeIdx === 0) {
    // Vertical translation y = f(x) + a
    const general = en
      ? `The graph of <i>y</i> = f(<i>x</i>) + <i>a</i> is a <b>translation</b> of the graph <i>y</i> = f(<i>x</i>) by the vector ${colVecHtml('0', '<i>a</i>')}.`
      : `<b>A-Level 课本原话：</b>The graph of <i>y</i> = f(<i>x</i>) + <i>a</i> is a <b>translation</b> of the graph <i>y</i> = f(<i>x</i>) by the vector ${colVecHtml('0', '<i>a</i>')}.`;

    if (Math.abs(v) < 1e-4) {
      return {
        generalHtml: general,
        liveHtml: en
          ? `<i>y</i> = f(<i>x</i>) — no translation (vector ${colVecHtml('0', '0')}).`
          : `<i>y</i> = f(<i>x</i>) — 无平移（向量 ${colVecHtml('0', '0')}）。`,
        canvasSpec: {
          title: 'A-Level Terminology',
          eq: 'y = f(x)',
          line1BeforeVec: 'Translation by vector ',
          vec: ['0', '0'],
          line1AfterVec: '',
          line2: en ? 'No vertical shift (a = 0).' : 'a = 0，图像未平移',
        },
      };
    }
    const absV = Math.abs(v);
    const dirEn = v > 0 ? 'positive y-axis' : 'negative y-axis';
    const dirBi = v > 0 ? 'y 轴正方向（向上）' : 'y 轴负方向（向下）';
    const eqStr = `y = f(x) ${v > 0 ? '+ ' + fmt(absV) : '− ' + fmt(absV)}`;
    const liveEn = `<b>${eqStr}</b> is a <b>translation</b> by the vector ${colVecHtml('0', fmtSigned(v))}, or <b>${fmt(absV)} ${unitWord(absV)}</b> in the direction of the <b>${dirEn}</b>.`;
    const liveBi = `${liveEn}<div class="tb-zh-note">中文释义：沿 ${dirBi} 平移 ${fmt(absV)} 个单位（所有点 y 坐标 ${v > 0 ? '+' : '−'} ${fmt(absV)}）。</div>`;

    return {
      generalHtml: general,
      liveHtml: en ? liveEn : liveBi,
      canvasSpec: {
        title: en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述',
        eq: eqStr,
        line1BeforeVec: 'is a translation ',
        vec: ['0', fmtSigned(v)],
        line1AfterVec: ',',
        line2: `or ${fmt(absV)} ${unitWord(absV)} in the direction of the ${dirEn}.`,
      },
    };
  }

  if (modeIdx === 1) {
    // Horizontal translation y = f(x + a)
    const general = en
      ? `The graph of <i>y</i> = f(<i>x</i> + <i>a</i>) is a <b>translation</b> of the graph <i>y</i> = f(<i>x</i>) by the vector ${colVecHtml('−<i>a</i>', '0')}.`
      : `<b>A-Level 课本原话：</b>The graph of <i>y</i> = f(<i>x</i> + <i>a</i>) is a <b>translation</b> of the graph <i>y</i> = f(<i>x</i>) by the vector ${colVecHtml('−<i>a</i>', '0')}.`;

    if (Math.abs(v) < 1e-4) {
      return {
        generalHtml: general,
        liveHtml: en
          ? `<i>y</i> = f(<i>x</i>) — no translation (vector ${colVecHtml('0', '0')}).`
          : `<i>y</i> = f(<i>x</i>) — 无平移（向量 ${colVecHtml('0', '0')}）。`,
        canvasSpec: {
          title: 'A-Level Terminology',
          eq: 'y = f(x)',
          line1BeforeVec: 'Translation by vector ',
          vec: ['0', '0'],
          line1AfterVec: '',
          line2: en ? 'No horizontal shift (a = 0).' : 'a = 0，图像未平移',
        },
      };
    }
    const shift = -v;
    const absShift = Math.abs(shift);
    const dirEn = shift > 0 ? 'positive x-axis' : 'negative x-axis';
    const dirBi = shift > 0 ? 'x 轴正方向（向右）' : 'x 轴负方向（向左）';
    const eqStr = `y = f(x ${v > 0 ? '+ ' + fmt(v) : '− ' + fmt(Math.abs(v))})`;
    const liveEn = `<b>${eqStr}</b> is a <b>translation</b> by the vector ${colVecHtml(fmtSigned(shift), '0')}, or <b>${fmt(absShift)} ${unitWord(absShift)}</b> in the direction of the <b>${dirEn}</b>.`;
    const liveBi = `${liveEn}<div class="tb-zh-note">中文释义：沿 ${dirBi} 平移 ${fmt(absShift)} 个单位（括号内反着来，x → x ${shift > 0 ? '+' : '−'} ${fmt(absShift)}）。</div>`;

    return {
      generalHtml: general,
      liveHtml: en ? liveEn : liveBi,
      canvasSpec: {
        title: en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述',
        eq: eqStr,
        line1BeforeVec: 'is a translation ',
        vec: [fmtSigned(shift), '0'],
        line1AfterVec: ',',
        line2: `or ${fmt(absShift)} ${unitWord(absShift)} in the direction of the ${dirEn}.`,
      },
    };
  }

  if (modeIdx === 2) {
    // Vertical stretch y = a f(x)
    const general = en
      ? `The graph of <i>y</i> = <i>a</i>f(<i>x</i>) is a <b>stretch</b> of the graph <i>y</i> = f(<i>x</i>) by a <b>scale factor</b> of <i>a</i> in the vertical direction.`
      : `<b>A-Level 课本原话：</b>The graph of <i>y</i> = <i>a</i>f(<i>x</i>) is a <b>stretch</b> of the graph <i>y</i> = f(<i>x</i>) by a <b>scale factor</b> of <i>a</i> in the vertical direction.`;

    const eqStr = `y = ${fNice.text}f(x)`;
    const sfHtml = fracHtml(v);
    const liveEn = Math.abs(v - 1) < 1e-4
      ? `<b>y = f(x)</b> — scale factor 1 (unchanged).`
      : `<b>${eqStr}</b> is a <b>stretch</b> with <b>scale factor ${sfHtml}</b> in the <b>y-direction</b> (parallel to the y-axis). All y-coordinates are ${scaleCoordPhrase(v)}.`;
    const liveBi = Math.abs(v - 1) < 1e-4
      ? `<b>y = f(x)</b> — 伸缩系数为 1（保持原图）。`
      : `${liveEn}<div class="tb-zh-note">中文释义：沿 y 轴方向（垂直方向）伸缩，比例因子为 ${fNice.text}；所有 y 坐标${scaleCoordPhraseBi(v)}，x 截距不变。</div>`;

    return {
      generalHtml: general,
      liveHtml: en ? liveEn : liveBi,
      canvasSpec: {
        title: en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述',
        eq: eqStr,
        line1BeforeVec: `is a stretch with scale factor ${fNice.text} in the y-direction.`,
        vec: null,
        line1AfterVec: '',
        line2: Math.abs(v - 1) < 1e-4
          ? 'All y-coordinates stay unchanged (x-intercepts invariant).'
          : `All y-coordinates are ${scaleCoordPhrase(v)}.`,
      },
    };
  }

  if (modeIdx === 3) {
    // Horizontal stretch y = f(ax)
    const sf = Math.abs(v) > 1e-6 ? 1 / v : 1;
    const sfNice = toNiceFraction(sf, 12);
    const general = en
      ? `The graph of <i>y</i> = f(<i>ax</i>) is a <b>stretch</b> of the graph <i>y</i> = f(<i>x</i>) by a <b>scale factor</b> of <span class="math-frac"><span class="mf-num">1</span><span class="mf-den"><i>a</i></span></span> in the horizontal direction.`
      : `<b>A-Level 课本原话：</b>The graph of <i>y</i> = f(<i>ax</i>) is a <b>stretch</b> of the graph <i>y</i> = f(<i>x</i>) by a <b>scale factor</b> of <span class="math-frac"><span class="mf-num">1</span><span class="mf-den"><i>a</i></span></span> in the horizontal direction.`;

    const eqStr = `y = f(${fNice.text}x)`;
    const sfHtml = fracHtml(sf);
    const liveEn = Math.abs(v - 1) < 1e-4
      ? `<b>y = f(x)</b> — scale factor 1 (unchanged).`
      : `<b>${eqStr}</b> is a <b>stretch</b> with <b>scale factor ${sfHtml}</b> in the <b>x-direction</b> (parallel to the x-axis). All x-coordinates are ${scaleCoordPhrase(sf)}.`;
    const liveBi = Math.abs(v - 1) < 1e-4
      ? `<b>y = f(x)</b> — 伸缩系数为 1（保持原图）。`
      : `${liveEn}<div class="tb-zh-note">中文释义：沿 x 轴方向（水平方向）伸缩，比例因子为 1/${fNice.text} = ${sfNice.text}；所有 x 坐标${scaleCoordPhraseBi(sf)}，y 截距不变。</div>`;

    return {
      generalHtml: general,
      liveHtml: en ? liveEn : liveBi,
      canvasSpec: {
        title: en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述',
        eq: eqStr,
        line1BeforeVec: `is a stretch with scale factor ${sfNice.text} in the x-direction.`,
        vec: null,
        line1AfterVec: '',
        line2: Math.abs(v - 1) < 1e-4
          ? 'All x-coordinates stay unchanged (y-intercept invariant).'
          : `All x-coordinates are ${scaleCoordPhrase(sf)}.`,
      },
    };
  }

  if (modeIdx === 4) {
    // Reflection in x-axis
    const general = en
      ? `The graph of <i>y</i> = −f(<i>x</i>) is a <b>reflection</b> of the graph <i>y</i> = f(<i>x</i>) <b>in the x-axis</b>.`
      : `<b>A-Level 课本原话：</b>The graph of <i>y</i> = −f(<i>x</i>) is a <b>reflection</b> of the graph <i>y</i> = f(<i>x</i>) <b>in the x-axis</b>.`;
    const liveEn = `<b>y = −f(x)</b> is a <b>reflection in the x-axis</b> (must write "in", not "about/across"!). All y-coordinates change sign (y → −y).`;
    const liveBi = `${liveEn}<div class="tb-zh-note">中文释义：关于 x 轴对称翻折（考纲固定介词 in the x-axis）；所有 x 截距保持不动。</div>`;
    return {
      generalHtml: general,
      liveHtml: en ? liveEn : liveBi,
      canvasSpec: {
        title: en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述',
        eq: 'y = −f(x)',
        line1BeforeVec: 'is a reflection in the x-axis.',
        vec: null,
        line1AfterVec: '',
        line2: 'All y-coordinates change sign (x-intercepts invariant).',
      },
    };
  }

  // modeIdx === 5: Reflection in y-axis
  const general = en
    ? `The graph of <i>y</i> = f(−<i>x</i>) is a <b>reflection</b> of the graph <i>y</i> = f(<i>x</i>) <b>in the y-axis</b>.`
    : `<b>A-Level 课本原话：</b>The graph of <i>y</i> = f(−<i>x</i>) is a <b>reflection</b> of the graph <i>y</i> = f(<i>x</i>) <b>in the y-axis</b>.`;
  const liveEn = `<b>y = f(−x)</b> is a <b>reflection in the y-axis</b> (must write "in"!). All x-coordinates change sign (x → −x).`;
  const liveBi = `${liveEn}<div class="tb-zh-note">中文释义：关于 y 轴对称翻折（考纲固定介词 in the y-axis）；y 截距保持不动。</div>`;
  return {
    generalHtml: general,
    liveHtml: en ? liveEn : liveBi,
    canvasSpec: {
      title: en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述',
      eq: 'y = f(−x)',
      line1BeforeVec: 'is a reflection in the y-axis.',
      vec: null,
      line1AfterVec: '',
      line2: 'All x-coordinates change sign (y-intercept invariant).',
    },
  };
}

/**
 * Generates authentic A-Level step-by-step description for y = a·f(bx + p) + d
 * (returns both HTML lines with column vectors and concise canvas summary).
 */
function buildParamAlevelDescription(a, b, p, d, order = 'shift-first', en = true) {
  const safeB = Math.abs(b) < 0.05 ? (b >= 0 ? 0.05 : -0.05) : b;
  const htmlSteps = [];
  const plainSteps = [];

  const pushHShift = (shiftVal) => {
    if (Math.abs(shiftVal) < 1e-4) return;
    const absS = Math.abs(shiftVal);
    const dir = shiftVal > 0 ? 'positive x-axis' : 'negative x-axis';
    htmlSteps.push(
      `<b>Translation</b> by the vector ${colVecHtml(fmtSigned(shiftVal), '0')} (${fmt(absS)} ${unitWord(absS)} in the direction of the ${dir})`
    );
    plainSteps.push(`Translate (${fmtSigned(shiftVal)}, 0) [${dir}]`);
  };

  const pushHStretch = (bVal) => {
    if (Math.abs(bVal - 1) < 1e-4) return;
    if (Math.abs(bVal + 1) < 1e-4) {
      htmlSteps.push(`<b>Reflection</b> in the <b>y-axis</b>`);
      plainSteps.push(`Reflect in y-axis`);
      return;
    }
    const sf = 1 / Math.abs(bVal);
    const sfNice = toNiceFraction(sf, 12);
    if (bVal < 0) {
      htmlSteps.push(`<b>Reflection</b> in the <b>y-axis</b> & <b>stretch</b> scale factor ${fracHtml(sf)} in the <b>x-direction</b>`);
      plainSteps.push(`Reflect in y-axis + x-stretch SF ${sfNice.text}`);
    } else {
      htmlSteps.push(`<b>Stretch</b> with <b>scale factor ${fracHtml(sf)}</b> in the <b>x-direction</b> (parallel to the x-axis)`);
      plainSteps.push(`Stretch SF ${sfNice.text} in x-direction`);
    }
  };

  if (order === 'shift-first') {
    pushHShift(-p);
    pushHStretch(safeB);
  } else {
    pushHStretch(safeB);
    pushHShift(-p / safeB);
  }

  // Vertical stretch / reflection
  if (Math.abs(a + 1) < 1e-4) {
    htmlSteps.push(`<b>Reflection</b> in the <b>x-axis</b>`);
    plainSteps.push(`Reflect in x-axis`);
  } else if (Math.abs(a - 1) >= 1e-4) {
    const absA = Math.abs(a);
    const sfNice = toNiceFraction(absA, 12);
    if (a < 0) {
      htmlSteps.push(`<b>Reflection</b> in the <b>x-axis</b> & <b>stretch</b> scale factor ${fracHtml(absA)} in the <b>y-direction</b>`);
      plainSteps.push(`Reflect in x-axis + y-stretch SF ${sfNice.text}`);
    } else {
      htmlSteps.push(`<b>Stretch</b> with <b>scale factor ${fracHtml(absA)}</b> in the <b>y-direction</b> (parallel to the y-axis)`);
      plainSteps.push(`Stretch SF ${sfNice.text} in y-direction`);
    }
  }

  // Vertical translation
  if (Math.abs(d) >= 1e-4) {
    const absD = Math.abs(d);
    const dir = d > 0 ? 'positive y-axis' : 'negative y-axis';
    htmlSteps.push(
      `<b>Translation</b> by the vector ${colVecHtml('0', fmtSigned(d))} (${fmt(absD)} ${unitWord(absD)} in the direction of the ${dir})`
    );
    plainSteps.push(`Translate (0, ${fmtSigned(d)}) [${dir}]`);
  }

  if (htmlSteps.length === 0) {
    const idle = en ? 'Identity transformation — curve unchanged.' : '恒等变换 — 图像保持不变。';
    return { htmlSteps: [idle], plainSteps: [idle] };
  }
  return { htmlSteps, plainSteps };
}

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
    badge: (v) => `y = f(x) ${v >= 0 ? '+ ' + fmt(v) : '− ' + fmt(Math.abs(v))}`,
    toTransformExpr: (v) => buildParamTransformExpr(1, 1, 0, v),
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
      { label: 'f(x + 2) ←2', val: 2 },
      { label: 'f(x − 2) →2', val: -2 },
    ],
    keyframes: [0, 3, 3, -2, -2, 0],
    rule: {
      en: '<strong>Inside f(x) acts on x inversely:</strong> y stays fixed, every x becomes <b>x − a</b>. So f(x + 2) shifts <b>LEFT 2</b>!',
      bi: '<strong>括号里面动 x（反着来）</strong>：y 不变，x 坐标变成 <b>x − a</b>。所以 f(x + 2) 是往<b>左</b>移 2 格！',
    },
    badge: (v) => `y = f(x ${v >= 0 ? '+ ' + fmt(v) : '− ' + fmt(Math.abs(v))})`,
    toTransformExpr: (v) => buildParamTransformExpr(1, 1, v, 0),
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
      { label: '½ f(x) ÷2', val: 0.5 },
    ],
    keyframes: [1, 2.2, 2.2, 0.5, 0.5, 1],
    rule: {
      en: '<strong>Multiply y by a:</strong> x stays fixed, y becomes <b>a·y</b>. Notice <b>x-intercepts (y = 0) are invariant!</b>',
      bi: '<strong>括号外乘 a</strong>：x 不变，y 乘以 a。注意：<b>x 轴截距（y = 0）死死钉住不动</b>！',
    },
    badge: (v) => `y = ${toNiceFraction(v, 12).text} f(x)`,
    toTransformExpr: (v) => buildParamTransformExpr(v, 1, 0, 0),
    mapPt: (p, a) => ({ x: p.x, y: p.y * a, pinned: Math.abs(p.y) < 1e-6 }),
    evalY: (fn, x, a) => a * fn(x),
    mapAsym: (as, a) => ({ v: [...as.v], h: as.h.map((y) => y * a) }),
  },
  {
    name: { en: '4. Horizontal Stretch', bi: '4. 水平伸缩' },
    eq: 'y = f(ax)',
    sliderLabel: { en: 'Factor a (inside · ÷a)', bi: '系数 a（括号内 · 除以 a）' },
    min: 0.25, max: 3, init: 1,
    presets: [
      { label: 'a = 1', val: 1 },
      { label: 'f(2x) SF ½', val: 2 },
      { label: 'f(½x) SF 2', val: 0.5 },
    ],
    keyframes: [1, 2, 2, 0.5, 0.5, 1],
    rule: {
      en: '<strong>Divide x by a (inverse!):</strong> y stays fixed, x becomes <b>x ÷ a</b>. <b>y-intercept (x = 0) stays invariant!</b>',
      bi: '<strong>括号内除以 a（反着来）</strong>：y 不变，x 变成 <b>x ÷ a</b>。<b>y 轴截距（x = 0）钉住不动</b>！',
    },
    badge: (v) => `y = f(${toNiceFraction(v, 12).text}x)`,
    toTransformExpr: (v) => buildParamTransformExpr(1, v, 0, 0),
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
    badge: (v) => (v < 0 ? 'y = −f(x)' : 'y = f(x) → −f(x)'),
    toTransformExpr: (v) => (v < 0 ? '-f(x)' : 'f(x)'),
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
    badge: (v) => (v > 0.5 ? 'y = f(−x)' : 'y = f(x) → f(−x)'),
    toTransformExpr: (v) => (v > 0.5 ? 'f(-x)' : 'f(x)'),
    mapPt: (p, t) => ({ x: p.x * (1 - 2 * t), y: p.y, pinned: Math.abs(p.x) < 1e-6 }),
    evalMorphX: (x, t) => x * (1 - 2 * t),
    mapAsym: (as, t) => ({ v: as.v.map((x) => x * (1 - 2 * t)), h: [...as.h] }),
  },
];

const DEFAULT_COMBINED_PRESETS = [
  { id: 'comb_trap', label: 'f(2x + 3) Trap', a: 1, b: 2, p: 3, d: 0 },
  { id: 'comb_combo', label: '2f(x − 1) + 2', a: 2, b: 1, p: -1, d: 2 },
  { id: 'comb_reflect', label: '−f(0.5x) + 1', a: -1, b: 0.5, p: 0, d: 1 },
  { id: 'comb_id', label: 'Identity (1,1,0,0)', a: 1, b: 1, p: 0, d: 0 },
];

const DEFAULT_ALGEBRA_PRESETS = [
  { id: 'alg_0', label: 'f(x + 2)', expr: 'f(x + 2)', params: { a: 1, b: 1, p: 2, d: 0 } },
  { id: 'alg_1', label: 'f(x) + 3', expr: 'f(x) + 3', params: { a: 1, b: 1, p: 0, d: 3 } },
  { id: 'alg_2', label: '2f(x)', expr: '2*f(x)', params: { a: 2, b: 1, p: 0, d: 0 } },
  { id: 'alg_3', label: 'f(2x)', expr: 'f(2*x)', params: { a: 1, b: 2, p: 0, d: 0 } },
  { id: 'alg_4', label: 'f(½x)', expr: 'f(0.5*x)', params: { a: 1, b: 0.5, p: 0, d: 0 } },
  { id: 'alg_5', label: '−f(x)', expr: '-f(x)', params: { a: -1, b: 1, p: 0, d: 0 } },
  { id: 'alg_6', label: 'f(−x)', expr: 'f(-x)', params: { a: 1, b: -1, p: 0, d: 0 } },
  { id: 'alg_7', label: '2f(x+1)+3', expr: '2*f(x + 1) + 3', params: { a: 2, b: 1, p: 1, d: 3 } },
  { id: 'alg_8', label: 'f(2x+1)−2', expr: 'f(2*x + 1) - 2', params: { a: 1, b: 2, p: 1, d: -2 } },
  { id: 'alg_9', label: 'f(x²)', expr: 'f(x^2)', params: null },
];

const EDITABLE_PRESETS_KEY = 'mathecon_tf_editable_presets_v2';
const LEGACY_CUSTOM_PRESETS_KEY = 'mathecon_tf_custom_presets_v1';

function buildDefaultSinglePresets(modeIdx) {
  const m = SINGLE_MODES[modeIdx];
  return (m?.presets || []).map((p, i) => ({
    id: `def_${modeIdx}_${i}`,
    label: p.label,
    val: p.val,
  }));
}

function loadEditablePresets() {
  const defaults = {
    single: {},
    combined: DEFAULT_COMBINED_PRESETS.map((p) => ({ ...p })),
    algebra: DEFAULT_ALGEBRA_PRESETS.map((p) => ({ ...p, params: p.params ? { ...p.params } : null })),
  };
  for (let i = 0; i < SINGLE_MODES.length; i++) {
    defaults.single[String(i)] = buildDefaultSinglePresets(i);
  }

  try {
    const saved = JSON.parse(localStorage.getItem(EDITABLE_PRESETS_KEY) || 'null');
    if (saved && typeof saved === 'object') {
      const merged = {
        single: { ...defaults.single },
        combined: Array.isArray(saved.combined) ? saved.combined : defaults.combined,
        algebra: Array.isArray(saved.algebra) ? saved.algebra : defaults.algebra,
      };
      if (saved.single && typeof saved.single === 'object') {
        for (let i = 0; i < SINGLE_MODES.length; i++) {
          if (Array.isArray(saved.single[String(i)])) {
            merged.single[String(i)] = saved.single[String(i)];
          }
        }
      }
      return merged;
    }
    // Migrate legacy custom bubbles into editable store if present
    const legacy = JSON.parse(localStorage.getItem(LEGACY_CUSTOM_PRESETS_KEY) || 'null');
    if (legacy && typeof legacy === 'object') {
      for (let i = 0; i < SINGLE_MODES.length; i++) {
        if (Array.isArray(legacy[String(i)]) && legacy[String(i)].length) {
          defaults.single[String(i)] = [...defaults.single[String(i)], ...legacy[String(i)]];
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaults;
}

function saveEditablePresets(store) {
  try {
    localStorage.setItem(EDITABLE_PRESETS_KEY, JSON.stringify(store));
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
    return `${toNiceFraction(val, 12).text} f(x)`;
  }
  if (modeIdx === 3) {
    const sf = Math.abs(val) > 1e-6 ? toNiceFraction(1 / val, 12).text : '∞';
    return `f(${toNiceFraction(val, 12).text}x) SF ${sf}`;
  }
  return `t = ${fmt(val)}`;
}

function formatAutoCombinedLabel(a, b, p, d) {
  const safeB = Math.abs(b) < 0.05 ? (b >= 0 ? 0.05 : -0.05) : b;
  const aPref = Math.abs(a - 1) < 1e-6 ? '' : (Math.abs(a + 1) < 1e-6 ? '−' : `${fmt(a)}`);
  const bStr = Math.abs(safeB - 1) < 1e-6 ? 'x' : (Math.abs(safeB + 1) < 1e-6 ? '−x' : `${fmt(safeB)}x`);
  const pPart = Math.abs(p) < 1e-6 ? '' : (p > 0 ? ` + ${fmt(p)}` : ` − ${fmt(Math.abs(p))}`);
  const dPart = Math.abs(d) < 1e-6 ? '' : (d > 0 ? ` + ${fmt(d)}` : ` − ${fmt(Math.abs(d))}`);
  return `${aPref}f(${bStr}${pPart})${dPart}`;
}

const DEFAULT_STATE = {
  studioTab: 'single', // 'single' | 'combined' | 'algebra'
  funcId: 'parabola-asym',
  customExpr: 'x^2 - 4*x',
  modeIdx: 0,
  param: 0,
  // Combined: y = a * f(b*x + p) + d
  combA: 1,
  combB: 2,
  combP: 3,
  combD: 0,
  combOrder: 'shift-first', // 'shift-first' | 'stretch-first'
  showIntermediate: true,
  // Algebraic Derivation Mode:
  algSource: 'params', // 'params' (sliders a,b,p,d) | 'symbolic' (arbitrary f(...) expression)
  algA: 2,
  algB: 1,
  algP: 1,
  algD: 3,
  algSymbolicExpr: '2*f(x + 1) + 3',
  // Independent on-canvas display & coordinate toggles
  showTextbookOnGraph: true,
  showAlgebraOnGraph: false,
  showLegendOnGraph: true,
  showUsageHintOnGraph: true,
  showZoomPill: true,
  showAxisTicks: true,
  showKeyFeatures: true,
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

export function createModel({ stageEl, controlsEl, toast, onViewportChange, setZoomPillVisible, pushModelUndo }) {
  const notifyView = onViewportChange || (() => {});
  const syncZoomPillVis = setZoomPillVisible || (() => {});
  const recordUndo = pushModelUndo || (() => {});
  const state = { ...DEFAULT_STATE };
  let playing = false;
  let animClock = 0;
  let targetAnim = null;
  let lastTs = performance.now();
  let rafId = null;

  let customCompiled = compileMathExpr(state.customExpr);
  let editablePresets = loadEditablePresets();
  let presetEditor = null; // { scope: 'single'|'combined'|'algebra', mode: 'add'|'edit', id?, ...fields }

  // 3 COMPLETELY INDEPENDENT draggable on-canvas callout card slots!
  const cardBounds = { orig: null, algCard: null, tbCard: null };
  const cardPos = { orig: null, algCard: null, tbCard: null }; // null = smart auto-place

  function snapState() {
    return { ...state };
  }

  function applyWithUndo(mutator) {
    const before = snapState();
    mutator();
    const after = snapState();
    recordUndo(before, after);
  }

  // Cached symbolic derivation so draw() stays 60fps fast
  let cachedDerivKey = '';
  let cachedDeriv = null;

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
        expr: state.customExpr,
        fn,
        points: pts,
        asymptotes: { v: [], h: [] },
      };
    }
    return BASE_FUNCTIONS.find((f) => f.id === state.funcId) || BASE_FUNCTIONS[0];
  }

  function getCurrentTransformExpr() {
    if (state.studioTab === 'single') {
      return SINGLE_MODES[state.modeIdx].toTransformExpr(state.param);
    }
    if (state.studioTab === 'combined') {
      return buildParamTransformExpr(state.combA, state.combB, state.combP, state.combD);
    }
    // studioTab === 'algebra'
    if (state.algSource === 'symbolic') {
      return state.algSymbolicExpr;
    }
    return buildParamTransformExpr(state.algA, state.algB, state.algP, state.algD);
  }

  function getDerivation() {
    const f = getActiveFunc();
    const tExpr = getCurrentTransformExpr();
    const key = `${f.expr}|||${tExpr}`;
    if (key !== cachedDerivKey || !cachedDeriv) {
      cachedDerivKey = key;
      cachedDeriv = buildAlgebraicDerivation(f.expr, tExpr);
    }
    return cachedDeriv;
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
    if (state.studioTab === 'combined') {
      const safeB = Math.abs(state.combB) < 0.05 ? (state.combB >= 0 ? 0.05 : -0.05) : state.combB;
      return state.combA * f.fn(safeB * x + state.combP) + state.combD;
    }
    // algebra tab
    const deriv = getDerivation();
    if (!deriv.error && deriv.evalTransformed) {
      return deriv.evalTransformed(x);
    }
    const safeB = Math.abs(state.algB) < 0.05 ? (state.algB >= 0 ? 0.05 : -0.05) : state.algB;
    return state.algA * f.fn(safeB * x + state.algP) + state.algD;
  }

  function isNearActiveCurve(sx, sy, hitRadiusPx = 34) {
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

  function hitTestCard(sx, sy) {
    for (const key of ['tbCard', 'algCard', 'orig']) {
      const b = cardBounds[key];
      if (b && sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
        return key;
      }
    }
    return null;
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
    cardPos.orig = null;
    cardPos.algCard = null;
    cardPos.tbCard = null;
    draw();
    notifyView();
  }

  // Direct Canvas Interaction:
  // 1) Drag on-canvas equation / derivation cards to reposition cleanly
  // 2) Drag near curve => transform curve (shift & stretch!)
  // 3) Drag empty space => Desmos-style infinite pan!
  // 4) Scroll wheel => zoom centered on cursor with auto-adaptive axis scales!
  let dragging = false;
  let dragStart = null;
  const stageFrameEl = stageEl.closest('.stage-frame');

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') return; // Handled by InkEngine
    if (e.isPrimary === false || stageFrameEl?.dataset.pinching === '1') return;

    const local = clientToLocalStage(e.clientX, e.clientY);

    // Check draggable callout cards first
    const hitCard = hitTestCard(local.x, local.y);
    if (hitCard) {
      const b = cardBounds[hitCard];
      dragging = true;
      canvas.style.cursor = 'grabbing';
      dragStart = {
        pointerId: e.pointerId,
        dragKind: 'card',
        cardKey: hitCard,
        localX: local.x,
        localY: local.y,
        cardStartX: b.x,
        cardStartY: b.y,
      };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      return;
    }

    dragging = true;
    canvas.style.cursor = 'grabbing';
    const startMath = screenToWorld(local.x, local.y);
    const f = getActiveFunc();

    const canDragCurve =
      state.studioTab === 'combined' ||
      (state.studioTab === 'algebra' && state.algSource === 'params') ||
      (state.studioTab === 'single' && state.modeIdx >= 0 && state.modeIdx <= 3);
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
      beforeState: dragKind === 'curve' ? snapState() : null,
      localX: local.x,
      localY: local.y,
      mathX: startMath.x,
      mathY: startMath.y,
      viewCenterX: state.viewCenterX,
      viewCenterY: state.viewCenterY,
      param: state.param,
      combP: state.combP,
      combD: state.combD,
      algP: state.algP,
      algD: state.algD,
      anchorMode,
      baseYAtGrab,
      u0AtGrab,
    };
    try { canvas.setPointerCapture(e.pointerId); } catch {}
  });

  canvas.addEventListener('pointermove', (e) => {
    const local = clientToLocalStage(e.clientX, e.clientY);
    if (!dragging) {
      if (e.pointerType !== 'pen') {
        canvas.style.cursor = hitTestCard(local.x, local.y) ? 'move' : 'grab';
      }
      return;
    }
    if (!dragStart || e.pointerId !== dragStart.pointerId) return;
    if (stageFrameEl?.dataset.pinching === '1') {
      dragging = false;
      canvas.style.cursor = 'grab';
      return;
    }

    if (dragStart.dragKind === 'card') {
      const b = cardBounds[dragStart.cardKey];
      const nx = Math.max(8, Math.min(width - (b?.w || 180) - 8, dragStart.cardStartX + (local.x - dragStart.localX)));
      const ny = Math.max(8, Math.min(height - (b?.h || 60) - 8, dragStart.cardStartY + (local.y - dragStart.localY)));
      cardPos[dragStart.cardKey] = { x: nx, y: ny };
      draw();
      return;
    }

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
          if (!sameSide || Math.abs(cur.x) < 0.08) nextA = 5.0;
          else nextA = dragStart.u0AtGrab / cur.x;
        } else {
          const sign = dragStart.mathX >= 0 ? -1 : 1;
          nextA = dragStart.param * Math.pow(2, sign * dxUnits * 0.28);
        }
        state.param = Math.max(0.15, Math.min(5.0, Math.round(nextA * 50) / 50));
        syncSlidersLite();
      }
    } else if (state.studioTab === 'combined') {
      state.combD = Math.round((dragStart.combD + dyUnits) * 20) / 20;
      state.combP = Math.round((dragStart.combP - dxUnits * state.combB) * 20) / 20;
      syncSlidersLite();
    } else if (state.studioTab === 'algebra' && state.algSource === 'params') {
      state.algD = Math.round((dragStart.algD + dyUnits) * 10) / 10;
      state.algP = Math.round((dragStart.algP - dxUnits * state.algB) * 10) / 10;
      state.algSymbolicExpr = buildParamTransformExpr(state.algA, state.algB, state.algP, state.algD);
      syncSlidersLite();
    }
  });

  const endDrag = () => {
    if (!dragging) return;
    const wasCurve = dragStart?.dragKind === 'curve';
    const beforeSt = dragStart?.beforeState;
    dragging = false;
    dragStart = null;
    canvas.style.cursor = 'grab';
    if (wasCurve) {
      if (beforeSt) recordUndo(beforeSt, snapState());
      renderControls();
    }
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

  // ---------- Canvas Drawing Helpers ----------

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

  /**
   * Finds a visible point on `evalFn` closest to the target card's edge (and not inside the card box)
   * so the leader line always points crisply onto the curve just like a Pearson Edexcel textbook diagram!
   */
  function findCurveAnchorForBox(evalFn, box, xMin, xMax, yMin, yMax, toX, toY, avoidPt = null) {
    const targetX = box.x + box.w * 0.5;
    const targetY = box.y + box.h * 0.5;
    const padX = 28;
    const padY = 34;
    let best = null;
    let bestScore = Infinity;

    const samples = 96;
    for (let i = 4; i <= samples - 4; i++) {
      const wx = xMin + (xMax - xMin) * (i / samples);
      const wy = evalFn(wx);
      if (!Number.isFinite(wy) || wy < yMin || wy > yMax) continue;
      const sx = toX(wx);
      const sy = toY(wy);
      if (sx < padX || sx > width - padX || sy < padY || sy > height - padY) continue;
      // Avoid picking a dot buried inside the card itself
      const inBox = sx >= box.x - 10 && sx <= box.x + box.w + 10 && sy >= box.y - 10 && sy <= box.y + box.h + 10;
      if (inBox) continue;
      // Avoid top-left legend region
      if (sx < 230 && sy < 110) continue;

      let score = Math.hypot(sx - targetX, sy - targetY);
      if (avoidPt && Math.hypot(sx - avoidPt.x, sy - avoidPt.y) < 38) {
        score += 180;
      }
      if (score < bestScore) {
        bestScore = score;
        best = { x: sx, y: sy };
      }
    }
    return best;
  }

  function drawLeaderLine(box, anchorPt, color, dashed = false) {
    if (!anchorPt) return;
    // Choose nearest anchor side on the card box
    const cx = box.x + box.w * 0.5;
    const cy = box.y + box.h * 0.5;
    let sx = cx;
    let sy = cy;
    if (anchorPt.x < box.x) {
      sx = box.x;
      sy = Math.max(box.y + 14, Math.min(box.y + box.h - 14, anchorPt.y));
    } else if (anchorPt.x > box.x + box.w) {
      sx = box.x + box.w;
      sy = Math.max(box.y + 14, Math.min(box.y + box.h - 14, anchorPt.y));
    } else if (anchorPt.y < box.y) {
      sy = box.y;
      sx = Math.max(box.x + 18, Math.min(box.x + box.w - 18, anchorPt.x));
    } else {
      sy = box.y + box.h;
      sx = Math.max(box.x + 18, Math.min(box.x + box.w - 18, anchorPt.x));
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    if (dashed) ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(anchorPt.x, anchorPt.y);
    ctx.stroke();

    // Small target dot right on the curve
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(anchorPt.x, anchorPt.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = getPalette().bg;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Draws a crisp mathematical column vector (dx / dy) with tall curved parentheses on Canvas.
   * Returns total horizontal width consumed.
   */
  function drawCanvasColumnVector(x, centerY, dxStr, dyStr, color, fontSize = 11.5) {
    ctx.save();
    ctx.font = `700 ${fontSize}px "Times New Roman", Georgia, serif`;
    const wTop = ctx.measureText(dxStr).width;
    const wBot = ctx.measureText(dyStr).width;
    const innerW = Math.max(wTop, wBot, 12);
    const totalW = innerW + 14;
    const halfH = fontSize * 1.08;

    // Left curved parenthesis
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(x + 5, centerY - halfH);
    ctx.quadraticCurveTo(x + 0.5, centerY, x + 5, centerY + halfH);
    ctx.stroke();

    // Right curved parenthesis
    ctx.beginPath();
    ctx.moveTo(x + totalW - 5, centerY - halfH);
    ctx.quadraticCurveTo(x + totalW - 0.5, centerY, x + totalW - 5, centerY + halfH);
    ctx.stroke();

    // Numbers stacked cleanly
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dxStr, x + totalW * 0.5, centerY - fontSize * 0.52);
    ctx.fillText(dyStr, x + totalW * 0.5, centerY + fontSize * 0.56);
    ctx.restore();
    return totalW;
  }

  /**
   * Measures & renders multi-segment math text with color-highlighted substitution arguments!
   */
  function measureSegments(segments, font) {
    ctx.save();
    ctx.font = font;
    let w = 0;
    for (const seg of segments) w += ctx.measureText(seg.text).width;
    ctx.restore();
    return w;
  }

  function drawSegments(segments, x, y, font, baseColor, pal) {
    ctx.save();
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    let curX = x;
    for (const seg of segments) {
      const tw = ctx.measureText(seg.text).width;
      if (seg.highlight === 'sub') {
        // Soft accent pill behind the substituted expression e.g. (2x) or (x + 1)
        ctx.fillStyle = pal.primary;
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.roundRect(curX - 2, y - 9, tw + 4, 18, 4);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = pal.primary;
        ctx.fillText(seg.text, curX, y);
      } else if (seg.highlight === 'bracket') {
        ctx.fillStyle = pal.warning;
        ctx.fillText(seg.text, curX, y);
      } else {
        ctx.fillStyle = baseColor;
        ctx.fillText(seg.text, curX, y);
      }
      curX += tw;
    }
    ctx.restore();
    return curX;
  }

  /**
   * Draws the Original Curve Equation Card + Transformed Curve Algebraic Derivation Card
   * right on the graph with crisp leader lines (independent of Textbook Card!).
   */
  function drawAlgebraicCalloutCards(f, deriv, evalNewFn, pal, en, xMin, xMax, yMin, yMax, toX, toY, legendBottomY, defaultTopY = 14) {
    const compact = width < 640;
    const eqFont = compact
      ? '700 12.5px "Times New Roman", Georgia, serif'
      : '700 14px "Times New Roman", Georgia, serif';
    const subFont = compact
      ? '600 11px "Times New Roman", Georgia, serif'
      : '600 12px "Times New Roman", Georgia, serif';
    const tagFont = '700 10px -apple-system, "PingFang SC", sans-serif';

    // ----- 1. Original Function Card (y = f(x) = ...) -----
    const origHeader = en ? 'Original f(x)' : '原函数 f(x)';
    const origLine1 = `y = f(x) = ${deriv.origFormula || f.name}`;
    const origLine2 = deriv.origExpanded ? `= ${deriv.origExpanded}` : null;

    ctx.save();
    ctx.font = eqFont;
    const origW1 = ctx.measureText(origLine1).width;
    ctx.font = subFont;
    const origW2 = origLine2 ? ctx.measureText(origLine2).width : 0;
    const origCardW = Math.min(width * 0.44, Math.max(150, Math.max(origW1, origW2) + 28));
    const origCardH = origLine2 ? 64 : 46;

    const defaultOrigX = 14;
    const defaultOrigY = Math.min(height - origCardH - 54, Math.max(legendBottomY + 14, height * 0.62));
    const ox = cardPos.orig ? Math.max(8, Math.min(width - origCardW - 8, cardPos.orig.x)) : defaultOrigX;
    const oy = cardPos.orig ? Math.max(8, Math.min(height - origCardH - 8, cardPos.orig.y)) : defaultOrigY;
    const origBox = { x: ox, y: oy, w: origCardW, h: origCardH };
    cardBounds.orig = origBox;

    // Leader line to original curve
    const origAnchor = findCurveAnchorForBox(f.fn, origBox, xMin, xMax, yMin, yMax, toX, toY);
    drawLeaderLine(origBox, origAnchor, pal.origCurve, true);

    // Draw original card
    ctx.beginPath();
    ctx.roundRect(origBox.x, origBox.y, origBox.w, origBox.h, 10);
    ctx.fillStyle = pal.card;
    ctx.globalAlpha = 0.94;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.origCurve;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = tagFont;
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(origHeader, origBox.x + 12, origBox.y + 8);

    ctx.font = eqFont;
    ctx.fillStyle = pal.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(origLine1, origBox.x + 12, origBox.y + 31);

    if (origLine2) {
      ctx.font = subFont;
      ctx.fillStyle = pal.muted;
      ctx.fillText(origLine2, origBox.x + 28, origBox.y + 50);
    }
    ctx.restore();

    // ----- 2. New Curve Algebraic Derivation Card -----
    if (deriv.error || !deriv.steps.length) {
      cardBounds.algCard = null;
      return;
    }

    const newHeader = en
      ? 'Transformed Curve · Algebraic Derivation'
      : '新函数 · 代数变形过程（可拖动）';

    // Only include compact A-Level footer inside Algebraic card if the dedicated Textbook Card is NOT already shown
    let alevelFooterLines = [];
    let alevelFooterRaw = '';
    if (!state.showTextbookOnGraph) {
      if (state.studioTab === 'single') {
        const tb = buildSingleTextbookSpec(state.modeIdx, state.param, en);
        alevelFooterRaw = tb.canvasSpec.vec
          ? `${tb.canvasSpec.line1BeforeVec}(${tb.canvasSpec.vec[0]}, ${tb.canvasSpec.vec[1]}) · ${tb.canvasSpec.line2}`
          : `${tb.canvasSpec.line1BeforeVec}`;
      } else if (state.studioTab === 'combined') {
        const dsc = buildParamAlevelDescription(state.combA, state.combB, state.combP, state.combD, state.combOrder, en);
        alevelFooterRaw = dsc.plainSteps.join('  →  ');
      } else if (state.studioTab === 'algebra' && state.algSource === 'params') {
        const dsc = buildParamAlevelDescription(state.algA, state.algB, state.algP, state.algD, 'shift-first', en);
        alevelFooterRaw = dsc.plainSteps.join('  →  ');
      }
    }

    const rowHeight = compact ? 23 : 26;
    const maxCardW = Math.min(compact ? width - 28 : 440, width * 0.56);

    ctx.save();
    let neededW = 210;
    const preparedSteps = deriv.steps.map((st) => {
      const tagStr = en ? st.tag.en : st.tag.bi;
      ctx.font = tagFont;
      const tagW = ctx.measureText(tagStr).width + 12;
      ctx.font = eqFont;
      const prefixStr = st.isFinal && st.prefix === '=' ? 'y =' : st.prefix;
      const prefW = ctx.measureText(prefixStr + ' ').width;
      const segW = measureSegments(st.segments, eqFont);
      neededW = Math.max(neededW, tagW + prefW + segW + 34);
      return { ...st, tagStr, tagW, prefixStr, prefW };
    });

    const footerFont = '600 11px -apple-system, "PingFang SC", sans-serif';
    if (alevelFooterRaw) {
      ctx.font = footerFont;
      const fw = ctx.measureText(`✓ ${alevelFooterRaw}`).width + 26;
      neededW = Math.max(neededW, Math.min(fw, maxCardW));
    }

    const cardW = Math.min(maxCardW, neededW);

    if (alevelFooterRaw) {
      ctx.font = footerFont;
      const maxFooterW = cardW - 24;
      const fullText = `✓ ${alevelFooterRaw}`;
      if (ctx.measureText(fullText).width <= maxFooterW) {
        alevelFooterLines = [fullText];
      } else {
        const words = fullText.split(' ');
        let cur = '';
        for (const w of words) {
          const cand = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(cand).width <= maxFooterW || !cur) {
            cur = cand;
          } else {
            alevelFooterLines.push(cur);
            cur = w;
          }
        }
        if (cur) alevelFooterLines.push(cur);
      }
    }

    const footerLineH = 15;
    const footerH = alevelFooterLines.length ? (alevelFooterLines.length * footerLineH + 10) : 0;
    const cardH = 30 + preparedSteps.length * rowHeight + 12 + footerH;

    const defaultNewX = Math.max(14, width - cardW - 16);
    const defaultNewY = Math.min(Math.max(14, defaultTopY), Math.max(14, height - cardH - 14));
    const nx = cardPos.algCard ? Math.max(8, Math.min(width - cardW - 8, cardPos.algCard.x)) : defaultNewX;
    const ny = cardPos.algCard ? Math.max(8, Math.min(height - cardH - 8, cardPos.algCard.y)) : defaultNewY;
    const newBox = { x: nx, y: ny, w: cardW, h: cardH };
    cardBounds.algCard = newBox;

    // Leader line straight to transformed curve
    const newAnchor = findCurveAnchorForBox(evalNewFn, newBox, xMin, xMax, yMin, yMax, toX, toY, origAnchor);
    drawLeaderLine(newBox, newAnchor, pal.danger, false);

    // Card frame with subtle accent left bar
    ctx.beginPath();
    ctx.roundRect(newBox.x, newBox.y, newBox.w, newBox.h, 12);
    ctx.fillStyle = pal.card;
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.danger;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Header
    ctx.font = tagFont;
    ctx.fillStyle = pal.danger;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(newHeader, newBox.x + 12, newBox.y + 9);

    // Subtle divider
    ctx.strokeStyle = pal.cardBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(newBox.x + 10, newBox.y + 25);
    ctx.lineTo(newBox.x + newBox.w - 10, newBox.y + 25);
    ctx.stroke();

    // Clip inner content cleanly so extraordinarily long custom formulas never overflow border
    ctx.save();
    ctx.beginPath();
    ctx.rect(newBox.x + 4, newBox.y + 26, newBox.w - 8, newBox.h - 30);
    ctx.clip();

    preparedSteps.forEach((st, idx) => {
      const cy = newBox.y + 30 + idx * rowHeight + rowHeight * 0.5;
      const rx = newBox.x + 12;

      if (st.isFinal) {
        ctx.fillStyle = pal.danger;
        ctx.globalAlpha = 0.10;
        ctx.beginPath();
        ctx.roundRect(newBox.x + 8, cy - rowHeight * 0.45, newBox.w - 16, rowHeight * 0.92, 6);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Step badge pill
      ctx.fillStyle = st.isFinal ? pal.danger : pal.cardBorder;
      ctx.globalAlpha = st.isFinal ? 0.18 : 0.65;
      ctx.beginPath();
      ctx.roundRect(rx, cy - 8, st.tagW, 16, 4);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.font = tagFont;
      ctx.fillStyle = st.isFinal ? pal.danger : pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.tagStr, rx + 6, cy + 0.5);

      // Math prefix (`y =` or `=`)
      const eqX = rx + st.tagW + 8;
      ctx.font = eqFont;
      ctx.fillStyle = st.isFinal ? pal.danger : pal.muted;
      ctx.fillText(st.prefixStr, eqX, cy);

      // Math segments (with substitution highlights!)
      drawSegments(
        st.segments,
        eqX + st.prefW,
        cy,
        eqFont,
        st.isFinal ? pal.danger : pal.text,
        pal
      );
    });

    if (alevelFooterLines.length) {
      const startFy = newBox.y + 30 + preparedSteps.length * rowHeight + 12;
      ctx.font = footerFont;
      ctx.fillStyle = pal.success;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      alevelFooterLines.forEach((line, i) => {
        ctx.fillText(line, newBox.x + 12, startFy + i * footerLineH);
      });
    }

    ctx.restore();
    ctx.restore();
  }

  /**
   * Draws an INDEPENDENT Pearson Edexcel textbook callout box (works in ALL 3 tabs & alongside Algebraic card!).
   */
  function drawTextbookCalloutCard(evalNewFn, pal, en, xMin, xMax, yMin, yMax, toX, toY) {
    const compact = width < 640;
    const bodyFont = compact
      ? '600 11.5px "Times New Roman", Georgia, serif'
      : '600 13px "Times New Roman", Georgia, serif';
    const titleFont = '700 10px -apple-system, "PingFang SC", sans-serif';

    ctx.save();
    if (state.studioTab === 'single') {
      const spec = buildSingleTextbookSpec(state.modeIdx, state.param, en).canvasSpec;
      ctx.font = bodyFont;
      const eqW = ctx.measureText(spec.eq + ' ').width;
      const beforeW = ctx.measureText(spec.line1BeforeVec).width;
      const vecW = spec.vec ? 34 : 0;
      const afterW = ctx.measureText(spec.line1AfterVec).width;
      const line1W = eqW + beforeW + vecW + afterW;
      const line2W = ctx.measureText(spec.line2).width;

      const cardW = Math.min(width - 28, Math.max(220, Math.max(line1W, line2W) + 28));
      const cardH = spec.vec ? 76 : 68;
      const nx = cardPos.tbCard ? Math.max(8, Math.min(width - cardW - 8, cardPos.tbCard.x)) : Math.max(14, width - cardW - 16);
      const ny = cardPos.tbCard ? Math.max(8, Math.min(height - cardH - 8, cardPos.tbCard.y)) : 14;
      const box = { x: nx, y: ny, w: cardW, h: cardH };
      cardBounds.tbCard = box;

      const anchorPt = findCurveAnchorForBox(evalNewFn, box, xMin, xMax, yMin, yMax, toX, toY);
      drawLeaderLine(box, anchorPt, pal.success, false);

      ctx.beginPath();
      ctx.roundRect(box.x, box.y, box.w, box.h, 11);
      ctx.fillStyle = pal.card;
      ctx.globalAlpha = 0.95;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = pal.success;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = titleFont;
      ctx.fillStyle = pal.success;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(spec.title + (en ? '' : '（可拖动）'), box.x + 12, box.y + 8);

      const l1Y = box.y + (spec.vec ? 36 : 33);
      let curX = box.x + 12;
      ctx.font = `700 ${compact ? 11.5 : 13}px "Times New Roman", Georgia, serif`;
      ctx.fillStyle = pal.danger;
      ctx.textBaseline = 'middle';
      ctx.fillText(spec.eq, curX, l1Y);
      curX += ctx.measureText(spec.eq + ' ').width;

      ctx.font = bodyFont;
      ctx.fillStyle = pal.text;
      ctx.fillText(spec.line1BeforeVec, curX, l1Y);
      curX += ctx.measureText(spec.line1BeforeVec).width;

      if (spec.vec) {
        curX += drawCanvasColumnVector(curX, l1Y, spec.vec[0], spec.vec[1], pal.primary, compact ? 10.5 : 11.5);
      }
      if (spec.line1AfterVec) {
        ctx.fillStyle = pal.text;
        ctx.fillText(spec.line1AfterVec, curX + 2, l1Y);
      }

      ctx.font = bodyFont;
      ctx.fillStyle = pal.muted;
      ctx.fillText(spec.line2, box.x + 12, box.y + box.h - 14);
      ctx.restore();
      return;
    }

    // Combined & Algebraic tabs: render A-Level multi-step geometric wording independently!
    let lines = [];
    if (state.studioTab === 'combined') {
      const dsc = buildParamAlevelDescription(state.combA, state.combB, state.combP, state.combD, state.combOrder, en);
      lines = dsc.plainSteps.map((s, i) => `${i + 1}. ${s}`);
    } else if (state.algSource === 'params') {
      const dsc = buildParamAlevelDescription(state.algA, state.algB, state.algP, state.algD, 'shift-first', en);
      lines = dsc.plainSteps.map((s, i) => `${i + 1}. ${s}`);
    } else {
      const deriv = getDerivation();
      lines = [en
        ? `Free symbolic form: y = ${deriv.notation || state.algSymbolicExpr}`
        : `自由符号变换：y = ${deriv.notation || state.algSymbolicExpr}`];
    }

    ctx.font = bodyFont;
    let maxLineW = 190;
    lines.forEach((ln) => { maxLineW = Math.max(maxLineW, ctx.measureText(ln).width); });
    const cardW = Math.min(width - 28, Math.min(430, maxLineW + 28));
    const lineH = 19;
    const cardH = 30 + lines.length * lineH + 8;

    const nx = cardPos.tbCard ? Math.max(8, Math.min(width - cardW - 8, cardPos.tbCard.x)) : Math.max(14, width - cardW - 16);
    const ny = cardPos.tbCard ? Math.max(8, Math.min(height - cardH - 8, cardPos.tbCard.y)) : 14;
    const box = { x: nx, y: ny, w: cardW, h: cardH };
    cardBounds.tbCard = box;

    const anchorPt = findCurveAnchorForBox(evalNewFn, box, xMin, xMax, yMin, yMax, toX, toY);
    drawLeaderLine(box, anchorPt, pal.success, false);

    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 11);
    ctx.fillStyle = pal.card;
    ctx.globalAlpha = 0.95;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = pal.success;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = titleFont;
    ctx.fillStyle = pal.success;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(en ? 'A-Level Textbook Description' : 'A-Level 课本标准描述（可拖动）', box.x + 12, box.y + 8);

    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x + 6, box.y + 24, box.w - 12, box.h - 28);
    ctx.clip();
    ctx.font = bodyFont;
    ctx.fillStyle = pal.text;
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => {
      ctx.fillText(ln, box.x + 12, box.y + 34 + i * lineH);
    });
    ctx.restore();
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

    // Coordinate Axes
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

    // Desmos-style Sticky Adaptive Ticks & Numbers (controlled by state.showAxisTicks)
    if (state.showAxisTicks) {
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
    if (state.showKeyFeatures && (f.asymptotes.v.length || f.asymptotes.h.length)) {
      drawAsymptotes(f.asymptotes, pal.origCurve, toX, toY, width, height);
    }
    plotCurve(f.fn, pal.origCurve, 2.3, true, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);

    let legendNewText = '';
    let legendMidText = '';
    let evalNewCurveFn = (x) => evalActiveCurveY(x);

    if (state.studioTab === 'single') {
      const m = SINGLE_MODES[state.modeIdx];
      legendNewText = m.badge(state.param);

      const newAs = m.mapAsym(f.asymptotes, state.param);
      if (state.showKeyFeatures && (newAs.v.length || newAs.h.length)) {
        drawAsymptotes(newAs, pal.danger, toX, toY, width, height);
      }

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
        evalNewCurveFn = (x) => m.evalY(f.fn, x, state.param);
        plotCurve(evalNewCurveFn, pal.danger, 3.4, false, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
      }

      // Key points + invariant glow + displacement arrow (controlled by state.showKeyFeatures)
      if (state.showKeyFeatures) {
        f.points.forEach((pt) => {
          const np = m.mapPt(pt, state.param);
          const oxp = toX(pt.x), oyp = toY(pt.y);
          const nxp = toX(np.x), nyp = toY(np.y);

          ctx.fillStyle = pal.origCurve;
          ctx.beginPath(); ctx.arc(oxp, oyp, 4, 0, Math.PI * 2); ctx.fill();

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

          ctx.save();
          ctx.fillStyle = np.pinned ? pal.success : pal.danger;
          ctx.strokeStyle = pal.bg;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(nxp, nyp, np.pinned ? 6.5 : 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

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
      }
    } else if (state.studioTab === 'combined') {
      const { combA: a, combB: b, combP: p, combD: d } = state;
      const safeB = Math.abs(b) < 0.05 ? (b >= 0 ? 0.05 : -0.05) : b;

      const pSign = p >= 0 ? `+ ${fmt(p)}` : `− ${fmt(Math.abs(p))}`;
      const dSign = d === 0 ? '' : (d > 0 ? ` + ${fmt(d)}` : ` − ${fmt(Math.abs(d))}`);
      const aPrefix = a === 1 ? '' : (a === -1 ? '−' : `${fmt(a)}·`);
      const bStr = safeB === 1 ? 'x' : (safeB === -1 ? '−x' : `${fmt(safeB)}x`);
      legendNewText = `y = ${aPrefix}f(${bStr} ${p === 0 ? '' : pSign})${dSign}`.replace('(x )', '(x)');

      if (state.showIntermediate) {
        if (state.combOrder === 'shift-first') {
          legendMidText = `Step 1: y = f(x ${pSign})`;
          plotCurve((x) => f.fn(x + p), pal.intermediateCurve, 2.2, true, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
        } else {
          legendMidText = `Step 1: y = f(${bStr})`;
          plotCurve((x) => f.fn(safeB * x), pal.intermediateCurve, 2.2, true, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
        }
      }

      const combAs = {
        v: f.asymptotes.v.map((xv) => (xv - p) / safeB),
        h: f.asymptotes.h.map((yh) => a * yh + d),
      };
      if (state.showKeyFeatures && (combAs.v.length || combAs.h.length)) {
        drawAsymptotes(combAs, pal.danger, toX, toY, width, height);
      }

      evalNewCurveFn = (x) => a * f.fn(safeB * x + p) + d;
      plotCurve(evalNewCurveFn, pal.danger, 3.4, false, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);

      if (state.showKeyFeatures) {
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
    } else {
      // Algebraic Derivation Mode ('algebra')
      const deriv = getDerivation();
      legendNewText = deriv.error ? `y = ${state.algSymbolicExpr}` : `y = ${deriv.notation}`;

      if (state.algSource === 'params') {
        const safeB = Math.abs(state.algB) < 0.05 ? (state.algB >= 0 ? 0.05 : -0.05) : state.algB;
        const algAs = {
          v: f.asymptotes.v.map((xv) => (xv - state.algP) / safeB),
          h: f.asymptotes.h.map((yh) => state.algA * yh + state.algD),
        };
        if (state.showKeyFeatures && (algAs.v.length || algAs.h.length)) {
          drawAsymptotes(algAs, pal.danger, toX, toY, width, height);
        }
      }

      if (!deriv.error && deriv.evalTransformed) {
        evalNewCurveFn = deriv.evalTransformed;
        plotCurve(evalNewCurveFn, pal.danger, 3.4, false, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
      }

      // Show original & mapped keypoints when parameter-driven and showKeyFeatures enabled
      if (state.showKeyFeatures && state.algSource === 'params') {
        const safeB = Math.abs(state.algB) < 0.05 ? (state.algB >= 0 ? 0.05 : -0.05) : state.algB;
        f.points.forEach((pt) => {
          const nx = (pt.x - state.algP) / safeB;
          const ny = state.algA * pt.y + state.algD;
          const nxp = toX(nx), nyp = toY(ny);
          ctx.fillStyle = pal.origCurve;
          ctx.beginPath(); ctx.arc(toX(pt.x), toY(pt.y), 3.6, 0, Math.PI * 2); ctx.fill();

          ctx.fillStyle = pal.danger;
          ctx.strokeStyle = pal.bg;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(nxp, nyp, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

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
    }

    // Top-left Legend Pill & Usage Hint (each independently toggled!)
    let legendBottomY = 14;
    if (state.showLegendOnGraph) {
      ctx.save();
      const prettyOrigName = state.funcId === 'custom'
        ? (getDerivation().origFormula || f.name)
        : f.name;
      const origStr = `f(x) = ${prettyOrigName}`;
      const lines = [
        { label: origStr, color: pal.origCurve, dashed: true },
        ...(legendMidText ? [{ label: legendMidText, color: pal.intermediateCurve, dashed: true }] : []),
        { label: legendNewText, color: pal.danger, dashed: false },
      ];
      ctx.font = '700 13px "Times New Roman", -apple-system, serif';
      let maxW = 0;
      lines.forEach((l) => { maxW = Math.max(maxW, ctx.measureText(l.label).width); });
      const boxW = Math.min(width * 0.44, maxW + 52);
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
      legendBottomY = 14 + boxH + 7;
      ctx.restore();
    }

    if (state.showUsageHintOnGraph) {
      ctx.save();
      ctx.font = '600 11px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = pal.muted;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const hintText = width < 720
        ? (en ? 'Drag curve/cards · Pan bg · Pinch zoom' : '拖曲线/卡片 · 拖空白平移 · 双指缩放')
        : (en
          ? 'Drag curve to transform · Drag cards to move · Drag blank space to pan · Wheel/Pinch zoom'
          : '拖曲线变换 ｜ 拖标注卡移动 ｜ 拖空白无限平移 ｜ 滚轮/双指缩放');
      ctx.fillText(hintText, 16, legendBottomY);
      legendBottomY += 18;
      ctx.restore();
    }

    // INDEPENDENT On-Canvas Pedagogical Callouts:
    // Both Textbook Terminology Card AND Algebraic Derivation Card can be shown simultaneously with ZERO conflict!
    if (state.showTextbookOnGraph) {
      drawTextbookCalloutCard(evalNewCurveFn, pal, en, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY);
    } else {
      cardBounds.tbCard = null;
    }

    if (state.showAlgebraOnGraph) {
      const deriv = getDerivation();
      const stackedTopY = cardBounds.tbCard ? (cardBounds.tbCard.y + cardBounds.tbCard.h + 12) : 14;
      drawAlgebraicCalloutCards(f, deriv, evalNewCurveFn, pal, en, xRangeMin, xRangeMax, yRangeMin, yRangeMax, toX, toY, legendBottomY, stackedTopY);
    } else {
      cardBounds.orig = null;
      cardBounds.algCard = null;
    }
  }

  function animateTo(val) {
    const before = snapState();
    playing = false;
    targetAnim = { start: state.param, end: val, t: 0, duration: 0.7 };
    recordUndo(before, { ...before, param: val });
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

  function renderSegmentsHtml(segments) {
    return segments.map((s) => {
      const t = escapeHtml(s.text);
      if (s.highlight === 'sub') return `<span class="alg-sub-hl">${t}</span>`;
      if (s.highlight === 'bracket') return `<span class="alg-brk-hl">${t}</span>`;
      return t;
    }).join('');
  }

  function updateAlgebraPanel() {
    const en = getLang() === 'en';
    const box = controlsEl.querySelector('#tf-alg-steps-box');
    const alevelBox = controlsEl.querySelector('#tf-alg-alevel-box');
    const symIn = controlsEl.querySelector('#tf-alg-sym-input');
    const symErr = controlsEl.querySelector('#tf-alg-sym-err');
    const deriv = getDerivation();

    if (symIn && state.algSource === 'params' && document.activeElement !== symIn) {
      symIn.value = state.algSymbolicExpr;
    }

    if (symErr) {
      if (deriv.error) {
        symErr.style.color = 'var(--danger)';
        symErr.textContent = `⚠️ ${deriv.error}`;
      } else if (!deriv.hasFCall) {
        symErr.style.color = 'var(--warning)';
        symErr.textContent = en
          ? 'Tip: include f(...) like f(2x) or 2f(x+1)+3 to see composite substitution.'
          : '提示：输入包含 f(...) 的式子（如 f(2x)、2f(x+1)+3）即可展示完整代入变形过程。';
      } else {
        symErr.style.color = 'var(--success)';
        symErr.textContent = en
          ? `✓ Live symbolic substitution active (${deriv.steps.length} steps)`
          : `✓ 实时符号代入与展开已就绪（共 ${deriv.steps.length} 步）`;
      }
    }

    if (box) {
      if (deriv.error) {
        box.innerHTML = `<div style="color:var(--danger);font-size:12px;">⚠️ ${escapeHtml(deriv.error)}</div>`;
      } else {
        box.innerHTML = `
          <div class="alg-orig-line">
            <span class="alg-step-pill orig">${en ? 'Original' : '原函数'}</span>
            <span class="alg-math-text">f(x) = ${escapeHtml(deriv.origFormula)}</span>
          </div>
          ${deriv.steps.map((st) => {
            const pref = st.isFinal && st.prefix === '=' ? 'y =' : st.prefix;
            return `
              <div class="alg-step-row ${st.isFinal ? 'final' : ''}">
                <span class="alg-step-pill ${st.isFinal ? 'final' : ''}">${escapeHtml(en ? st.tag.en : st.tag.bi)}</span>
                <span class="alg-math-text"><span class="alg-eq-sign">${escapeHtml(pref)}</span> ${renderSegmentsHtml(st.segments)}</span>
              </div>
            `;
          }).join('')}
        `;
      }
    }

    if (alevelBox) {
      if (state.algSource === 'params') {
        const dsc = buildParamAlevelDescription(state.algA, state.algB, state.algP, state.algD, 'shift-first', en);
        alevelBox.innerHTML = `
          <div class="tb-heading">${en ? 'A-Level Geometric Description' : 'A-Level 课本几何术语描述'}</div>
          <ol class="tb-step-list">
            ${dsc.htmlSteps.map((line) => `<li>${line}</li>`).join('')}
          </ol>
        `;
      } else {
        alevelBox.innerHTML = en
          ? `<div class="tb-heading">Free Symbolic Form</div><div>Showing direct algebraic substitution for <b>y = ${escapeHtml(deriv.notation || state.algSymbolicExpr)}</b>. Adjust any slider below to switch back to standard A-Level parameter form.</div>`
          : `<div class="tb-heading">自由符号变换模式</div><div>当前展示任意变换式 <b>y = ${escapeHtml(deriv.notation || state.algSymbolicExpr)}</b> 的完整代入与代数变形过程；拖动下方任意参数滑块即可切回标准 A-Level 参数模式。</div>`;
      }
    }

    // Sync active highlight on editable quick-form bubbles
    const normSym = state.algSymbolicExpr.replace(/\s+/g, '');
    controlsEl.querySelectorAll('[data-algid]').forEach((wrap) => {
      const qf = editablePresets.algebra.find((item) => item.id === wrap.dataset.algid);
      if (qf) wrap.classList.toggle('active', normSym === qf.expr.replace(/\s+/g, ''));
    });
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
    } else if (state.studioTab === 'combined') {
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
    } else {
      const map = [
        ['#tf-alg-a', '#tf-alg-a-num', state.algA],
        ['#tf-alg-b', '#tf-alg-b-num', state.algB],
        ['#tf-alg-p', '#tf-alg-p-num', state.algP],
        ['#tf-alg-d', '#tf-alg-d-num', state.algD],
      ];
      map.forEach(([rId, nId, val]) => {
        const r = controlsEl.querySelector(rId);
        const n = controlsEl.querySelector(nId);
        if (r) r.value = String(val);
        if (n) n.value = fmt(val);
      });
      updateAlgebraPanel();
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
    const tb = buildSingleTextbookSpec(state.modeIdx, state.param, en);
    const msBox = controlsEl.querySelector('#tf-ms-box');
    if (msBox) {
      msBox.innerHTML = `
        <div class="tb-general">${tb.generalHtml}</div>
        <div class="tb-live">${tb.liveHtml}</div>
      `;
    }
  }

  function updateCombinedReadout() {
    const en = getLang() === 'en';
    const box = controlsEl.querySelector('#tf-comb-steps');
    if (!box) return;
    const { combA: a, combB: b, combP: p, combD: d } = state;
    const dsc = buildParamAlevelDescription(a, b, p, d, state.combOrder, en);
    const title = state.combOrder === 'shift-first'
      ? (en
        ? 'Order 1 (Shift → Stretch, direct from f(bx + p)):'
        : '顺序 1（先平移 → 后伸缩，直接读 f(bx + p)）：')
      : (en
        ? 'Order 2 (Stretch → Shift, MUST factor f(b(x + p/b))!):'
        : '顺序 2（先伸缩 → 后平移，必须提取公因式 f(b(x + p/b))！）：');
    box.innerHTML = `
      <div class="tb-heading">${title}</div>
      <ol class="tb-step-list">
        ${dsc.htmlSteps.map((line) => `<li>${line}</li>`).join('')}
      </ol>
    `;
  }

  function selectSingleMode(idx) {
    applyWithUndo(() => {
      state.studioTab = 'single';
      state.modeIdx = idx;
      playing = false;
      targetAnim = null;
      presetEditor = null;
      state.param = SINGLE_MODES[idx].init;
    });
    renderControls();
    draw();
  }

  function getSinglePresets(modeIdx) {
    const list = editablePresets.single[String(modeIdx)];
    return Array.isArray(list) ? list : buildDefaultSinglePresets(modeIdx);
  }

  function setSinglePresets(modeIdx, list) {
    editablePresets.single[String(modeIdx)] = list;
    saveEditablePresets(editablePresets);
  }

  function setCombinedPresets(list) {
    editablePresets.combined = list;
    saveEditablePresets(editablePresets);
  }

  function setAlgebraPresets(list) {
    editablePresets.algebra = list;
    saveEditablePresets(editablePresets);
  }

  function renderDisplayOptionsCard(en) {
    return `
      <!-- Dedicated Stage Overlays & Coordinate Axes Visibility Card -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>👁️ ${en ? 'Stage Overlays & Axes' : '画面信息框与坐标系显示'}</span>
        </div>
        <div class="display-toggle-group">
          <div class="display-subhead">${en ? 'On-Graph Info Boxes' : '图像信息框（独立控制）'}</div>
          <label class="toggle-switch-row">
            <span>${en ? 'Textbook terminology box' : '在图像旁显示课本术语框'}</span>
            <input type="checkbox" id="tf-opt-tb" ${state.showTextbookOnGraph ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Algebraic derivation box' : '在图像旁显示代数变形过程'}</span>
            <input type="checkbox" id="tf-opt-alg" ${state.showAlgebraOnGraph ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Top-left function legend' : '显示左上角函数图例框'}</span>
            <input type="checkbox" id="tf-opt-legend" ${state.showLegendOnGraph ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Operation usage hints' : '显示软件操作功能提示'}</span>
            <input type="checkbox" id="tf-opt-hint" ${state.showUsageHintOnGraph ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Viewport zoom % pill' : '显示右上角视角百分比'}</span>
            <input type="checkbox" id="tf-opt-zoom" ${state.showZoomPill ? 'checked' : ''} />
          </label>

          <div class="display-subhead">${en ? 'Coordinate System' : '坐标系显示'}</div>
          <label class="toggle-switch-row">
            <span>${en ? 'X / Y axis ticks & numbers' : '显示 X/Y 轴刻度与数字'}</span>
            <input type="checkbox" id="tf-opt-ticks" ${state.showAxisTicks ? 'checked' : ''} />
          </label>
          <label class="toggle-switch-row">
            <span>${en ? 'Intercepts, vertices & asymptotes' : '显示交点、顶点、渐近线等关键特征'}</span>
            <input type="checkbox" id="tf-opt-features" ${state.showKeyFeatures ? 'checked' : ''} />
          </label>
        </div>
      </div>
    `;
  }

  function renderControls() {
    const en = getLang() === 'en';
    const m = SINGLE_MODES[state.modeIdx];
    const singlePresets = getSinglePresets(state.modeIdx);
    const combPresets = editablePresets.combined;
    const algPresets = editablePresets.algebra;
    const sliderMin = Math.min(m.min, state.param, ...singlePresets.map((p) => p.val));
    const sliderMax = Math.max(m.max, state.param, ...singlePresets.map((p) => p.val));

    controlsEl.innerHTML = `
      <!-- Studio Mode & Base Function -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Mode & Base Curve f(x)' : '模式与底图函数 f(x)'}</span>
          <button class="preset-btn" id="tf-reset-all" type="button">↺ ${en ? 'Reset (R)' : '重置 (R)'}</button>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.studioTab === 'single' ? 'active' : ''}" data-stab="single" type="button">${en ? '6 Core (P1)' : '6种变换 P1'}</button>
          <button class="preset-btn ${state.studioTab === 'combined' ? 'active' : ''}" data-stab="combined" type="button">${en ? 'Combined' : '复合顺序'}</button>
          <button class="preset-btn ${state.studioTab === 'algebra' ? 'active' : ''}" data-stab="algebra" type="button">∑ ${en ? 'Algebraic' : '代数变形'}</button>
        </div>

        <div class="ctrl-row">
          <select id="tf-func-select">
            ${BASE_FUNCTIONS.map((bf) => `<option value="${bf.id}" ${bf.id === state.funcId ? 'selected' : ''}>f(x) = ${bf.name}</option>`).join('')}
            <option value="custom" ${state.funcId === 'custom' ? 'selected' : ''}>✏️ ${en ? 'Custom f(x)...' : '自定义公式 f(x)...'}</option>
          </select>
        </div>

        ${(state.funcId === 'custom' || state.studioTab === 'algebra') ? `
          <div class="ctrl-row">
            <div class="ctrl-label-line">
              <span>${en ? 'Editable f(x) formula' : '原函数公式 f(x) ='}</span>
              ${state.funcId !== 'custom' ? `<span style="font-size:11px;color:var(--text-muted);">${en ? 'Edit to customize' : '直接改写即切换自定义'}</span>` : ''}
            </div>
            <input id="tf-custom-input" type="text" class="text-input" value="${escapeHtml(state.funcId === 'custom' ? state.customExpr : getActiveFunc().expr)}" placeholder="e.g. x^2 - 4x, (x-2)^2 - 1, 2^x, 2/(x-1)" />
            <div id="tf-custom-err" style="font-size:11.5px;color:${(state.funcId === 'custom' && customCompiled.error) ? 'var(--danger)' : 'var(--success)'};">
              ${(state.funcId === 'custom' && customCompiled.error) ? `⚠️ ${escapeHtml(customCompiled.error)}` : (en ? '✓ Supports + − × ÷ ^ sin cos abs sqrt exp ln' : '✓ 支持任意公式（2x, 2^x, sin, cos, abs, sqrt, exp, ln）')}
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

        <!-- Single Parameter Control (ALL presets freely editable!) -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? m.sliderLabel.en : m.sliderLabel.bi}</span>
            <button class="preset-btn" id="tf-single-preset-restore" type="button" title="${en ? 'Restore default presets' : '恢复默认推荐预设'}">↺ ${en ? 'Defaults' : '默认'}</button>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="tf-param-range" min="${sliderMin}" max="${sliderMax}" step="0.02" value="${state.param}" />
            <input type="number" class="ctrl-num-input" id="tf-param-num" step="0.1" value="${fmt(state.param)}" />
          </div>
          <div class="preset-grid">
            ${singlePresets.map((cp) => `
              <span class="custom-bubble ${Math.abs(state.param - cp.val) < 1e-4 ? 'active' : ''}" data-spid="${escapeHtml(cp.id)}">
                <button class="custom-bubble-apply" data-tpreset="${cp.val}" type="button" title="${en ? 'Apply preset' : '点击应用该预设'}">${escapeHtml(cp.label)}</button>
                <button class="custom-bubble-act edit" data-spedit="${escapeHtml(cp.id)}" type="button" title="${en ? 'Edit preset' : '编辑预设'}">✎</button>
                <button class="custom-bubble-act del" data-spdel="${escapeHtml(cp.id)}" type="button" title="${en ? 'Delete preset' : '删除预设'}">×</button>
              </span>
            `).join('')}
            <button class="preset-btn add-bubble-btn" id="tf-add-single-preset" type="button">+ ${en ? 'Add Preset' : '添加预设'}</button>
          </div>
          ${presetEditor && presetEditor.scope === 'single' ? `
            <div class="bubble-editor" id="tf-preset-editor">
              <div class="bubble-editor-row">
                <label for="tf-pe-val">a =</label>
                <input id="tf-pe-val" class="bubble-editor-val" type="number" step="0.1" value="${escapeHtml(presetEditor.val)}" />
                <input id="tf-pe-label" class="bubble-editor-label" type="text" value="${escapeHtml(presetEditor.label)}" placeholder="${en ? 'Label (auto if blank)' : '名称（留空自动生成）'}" />
              </div>
              <div class="bubble-editor-actions">
                <button class="preset-btn" id="tf-pe-cancel" type="button">${en ? 'Cancel' : '取消'}</button>
                <button class="preset-btn active" id="tf-pe-save" type="button">✓ ${presetEditor.mode === 'edit' ? (en ? 'Update' : '保存修改') : (en ? 'Add' : '添加')}</button>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Authentic Edexcel A-Level Terminology Card -->
        <div class="ctrl-card">
          <div class="ctrl-card-title"><span>${en ? 'A-Level Textbook Terminology' : 'A-Level 课本标准术语（Edexcel P1）'}</span></div>
          <div class="callout-box success textbook-box" id="tf-ms-box"></div>
          <div class="callout-box warn">${en ? m.rule.en : m.rule.bi}</div>
        </div>

        ${renderDisplayOptionsCard(en)}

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
      ` : state.studioTab === 'combined' ? `
        <!-- Combined Transformation Controls (ALL presets freely editable!) -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? 'Combined: y = a·f(bx + p) + d' : '复合参数：y = a·f(bx + p) + d'}</span>
            <button class="preset-btn" id="tf-comb-preset-restore" type="button" title="${en ? 'Restore default presets' : '恢复默认推荐预设'}">↺ ${en ? 'Defaults' : '默认'}</button>
          </div>
          <div class="preset-grid">
            ${combPresets.map((cp) => `
              <span class="custom-bubble ${
                Math.abs(state.combA - cp.a) < 1e-4 &&
                Math.abs(state.combB - cp.b) < 1e-4 &&
                Math.abs(state.combP - cp.p) < 1e-4 &&
                Math.abs(state.combD - cp.d) < 1e-4 ? 'active' : ''
              }" data-cpid="${escapeHtml(cp.id)}">
                <button class="custom-bubble-apply" data-capply="${escapeHtml(cp.id)}" type="button">${escapeHtml(cp.label)}</button>
                <button class="custom-bubble-act edit" data-cedit="${escapeHtml(cp.id)}" type="button" title="${en ? 'Edit preset' : '编辑预设'}">✎</button>
                <button class="custom-bubble-act del" data-cdel="${escapeHtml(cp.id)}" type="button" title="${en ? 'Delete preset' : '删除预设'}">×</button>
              </span>
            `).join('')}
            <button class="preset-btn add-bubble-btn" id="tf-add-comb-preset" type="button">+ ${en ? 'Add Preset' : '添加预设'}</button>
          </div>
          ${presetEditor && presetEditor.scope === 'combined' ? `
            <div class="bubble-editor" id="tf-preset-editor">
              <div class="bubble-editor-grid">
                <div class="be-field"><label>a =</label><input id="tf-ce-a" type="number" step="0.1" value="${escapeHtml(presetEditor.a)}" /></div>
                <div class="be-field"><label>b =</label><input id="tf-ce-b" type="number" step="0.1" value="${escapeHtml(presetEditor.b)}" /></div>
                <div class="be-field"><label>p =</label><input id="tf-ce-p" type="number" step="0.1" value="${escapeHtml(presetEditor.p)}" /></div>
                <div class="be-field"><label>d =</label><input id="tf-ce-d" type="number" step="0.1" value="${escapeHtml(presetEditor.d)}" /></div>
              </div>
              <div class="bubble-editor-row">
                <input id="tf-ce-label" class="bubble-editor-label" type="text" value="${escapeHtml(presetEditor.label)}" placeholder="${en ? 'Label (auto if blank)' : '名称（留空自动生成）'}" />
              </div>
              <div class="bubble-editor-actions">
                <button class="preset-btn" id="tf-pe-cancel" type="button">${en ? 'Cancel' : '取消'}</button>
                <button class="preset-btn active" id="tf-pe-save" type="button">✓ ${presetEditor.mode === 'edit' ? (en ? 'Update' : '保存修改') : (en ? 'Add' : '添加')}</button>
              </div>
            </div>
          ` : ''}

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

        <!-- Order Comparison Card with Authentic A-Level Wording -->
        <div class="ctrl-card">
          <div class="ctrl-card-title"><span>${en ? 'A-Level Order of Transformations' : '变换先后顺序（A-Level 标准表述）'}</span></div>
          <label class="toggle-switch-row">
            <span>${en ? 'Show Step-1 Intermediate Curve' : '显示第一步中间虚线曲线'}</span>
            <input type="checkbox" id="tf-show-mid" ${state.showIntermediate ? 'checked' : ''} />
          </label>
          <div class="preset-grid">
            <button class="preset-btn ${state.combOrder === 'shift-first' ? 'active' : ''}" data-corder="shift-first" type="button">${en ? 'Shift → Stretch' : '先平移 → 后伸缩'}</button>
            <button class="preset-btn ${state.combOrder === 'stretch-first' ? 'active' : ''}" data-corder="stretch-first" type="button">${en ? 'Stretch → Shift' : '先伸缩 → 后平移'}</button>
          </div>
          <div class="callout-box warn textbook-box" id="tf-comb-steps"></div>
        </div>

        ${renderDisplayOptionsCard(en)}
      ` : `
        <!-- Algebraic Derivation Mode (ALL quick-form presets freely editable!) -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? 'Symbolic Transformation y = …' : '符号变换式 y = …（任意 f 表达式）'}</span>
            <button class="preset-btn" id="tf-alg-preset-restore" type="button" title="${en ? 'Restore default presets' : '恢复默认推荐预设'}">↺ ${en ? 'Defaults' : '默认'}</button>
          </div>
          <div class="ctrl-row">
            <input id="tf-alg-sym-input" type="text" class="text-input" value="${escapeHtml(state.algSymbolicExpr)}" placeholder="e.g. f(2x), 2*f(x+1)+3, -f(-x), f(x^2)+1" />
            <div id="tf-alg-sym-err" style="font-size:11.5px;"></div>
          </div>
          <div class="preset-grid">
            ${algPresets.map((qf) => `
              <span class="custom-bubble ${state.algSymbolicExpr.replace(/\s+/g, '') === qf.expr.replace(/\s+/g, '') ? 'active' : ''}" data-algid="${escapeHtml(qf.id)}">
                <button class="custom-bubble-apply" data-algapply="${escapeHtml(qf.id)}" type="button">${escapeHtml(qf.label)}</button>
                <button class="custom-bubble-act edit" data-algedit="${escapeHtml(qf.id)}" type="button" title="${en ? 'Edit preset' : '编辑预设'}">✎</button>
                <button class="custom-bubble-act del" data-algdel="${escapeHtml(qf.id)}" type="button" title="${en ? 'Delete preset' : '删除预设'}">×</button>
              </span>
            `).join('')}
            <button class="preset-btn add-bubble-btn" id="tf-add-alg-preset" type="button">+ ${en ? 'Add Form' : '添加表达式'}</button>
          </div>
          ${presetEditor && presetEditor.scope === 'algebra' ? `
            <div class="bubble-editor" id="tf-preset-editor">
              <div class="bubble-editor-row">
                <label for="tf-ae-expr">y =</label>
                <input id="tf-ae-expr" class="bubble-editor-label" type="text" value="${escapeHtml(presetEditor.expr)}" placeholder="e.g. 3*f(2x - 1) + 4" />
              </div>
              <div class="bubble-editor-row">
                <label for="tf-ae-label">${en ? 'Tag' : '名称'}</label>
                <input id="tf-ae-label" class="bubble-editor-label" type="text" value="${escapeHtml(presetEditor.label)}" placeholder="${en ? 'Optional display label' : '可选显示标签（留空用公式）'}" />
              </div>
              <div class="bubble-editor-actions">
                <button class="preset-btn" id="tf-pe-cancel" type="button">${en ? 'Cancel' : '取消'}</button>
                <button class="preset-btn active" id="tf-pe-save" type="button">✓ ${presetEditor.mode === 'edit' ? (en ? 'Update' : '保存修改') : (en ? 'Add' : '添加')}</button>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Step-by-Step Algebraic Derivation Preview (Synced with Canvas Callout Card!) -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? 'Step-by-Step Algebraic Derivation' : '完整代数变形过程（同步展示在画布旁）'}</span>
          </div>
          <div class="alg-steps-panel" id="tf-alg-steps-box"></div>
          <div class="callout-box success textbook-box" id="tf-alg-alevel-box"></div>
        </div>

        <!-- Parameter Sliders for y = a·f(bx + p) + d -->
        <div class="ctrl-card">
          <div class="ctrl-card-title">
            <span>${en ? 'Live Parameters: y = a·f(bx + p) + d' : '参数实时调节：y = a·f(bx + p) + d'}</span>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>a (${en ? 'Outside vertical scale' : '括号外系数 a · 纵向伸缩'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-alg-a" min="-3" max="4" step="0.5" value="${state.algA}" />
              <input type="number" class="ctrl-num-input" id="tf-alg-a-num" step="0.5" value="${fmt(state.algA)}" />
            </div>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>b (${en ? 'Inside x scale in f(bx+p)' : '括号内系数 b · 水平伸缩'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-alg-b" min="-3" max="3" step="0.5" value="${state.algB}" />
              <input type="number" class="ctrl-num-input" id="tf-alg-b-num" step="0.5" value="${fmt(state.algB)}" />
            </div>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>p (${en ? 'Inside shift +p' : '括号内平移 +p'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-alg-p" min="-5" max="5" step="0.5" value="${state.algP}" />
              <input type="number" class="ctrl-num-input" id="tf-alg-p-num" step="0.5" value="${fmt(state.algP)}" />
            </div>
          </div>

          <div class="ctrl-row">
            <div class="ctrl-label-line"><span>d (${en ? 'Outside vertical shift +d' : '括号外平移 +d'})</span></div>
            <div class="ctrl-slider-line">
              <input type="range" id="tf-alg-d" min="-5" max="5" step="0.5" value="${state.algD}" />
              <input type="number" class="ctrl-num-input" id="tf-alg-d-num" step="0.5" value="${fmt(state.algD)}" />
            </div>
          </div>
        </div>

        ${renderDisplayOptionsCard(en)}
      `}
    `;

    // Wire common controls
    controlsEl.querySelector('#tf-reset-all').addEventListener('click', () => {
      applyWithUndo(() => {
        playing = false; targetAnim = null;
        if (state.studioTab === 'single') {
          state.param = SINGLE_MODES[state.modeIdx].init;
        } else if (state.studioTab === 'combined') {
          Object.assign(state, { combA: 1, combB: 1, combP: 0, combD: 0 });
        } else {
          Object.assign(state, {
            algSource: 'params',
            algA: 1, algB: 1, algP: 0, algD: 0,
            algSymbolicExpr: 'f(x)',
          });
        }
      });
      resetCameraView();
      renderControls();
    });

    controlsEl.querySelectorAll('[data-stab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.stab;
        state.studioTab = nextTab;
        if (nextTab === 'algebra') {
          state.showAlgebraOnGraph = true;
        }
        playing = false; targetAnim = null;
        presetEditor = null;
        cardPos.orig = null;
        cardPos.algCard = null;
        cardPos.tbCard = null;
        renderControls();
        draw();
      });
    });

    controlsEl.querySelector('#tf-func-select').addEventListener('change', (e) => {
      applyWithUndo(() => {
        state.funcId = e.target.value;
        if (state.funcId !== 'custom') {
          const chosen = BASE_FUNCTIONS.find((x) => x.id === state.funcId);
          if (chosen) state.customExpr = chosen.expr;
        }
      });
      cachedDerivKey = '';
      renderControls();
      draw();
    });

    const customIn = controlsEl.querySelector('#tf-custom-input');
    if (customIn) {
      customIn.addEventListener('input', () => {
        state.funcId = 'custom';
        state.customExpr = customIn.value;
        customCompiled = compileMathExpr(state.customExpr);
        cachedDerivKey = '';
        const sel = controlsEl.querySelector('#tf-func-select');
        if (sel) sel.value = 'custom';
        const errEl = controlsEl.querySelector('#tf-custom-err');
        if (errEl) {
          errEl.style.color = customCompiled.error ? 'var(--danger)' : 'var(--success)';
          errEl.textContent = customCompiled.error ? `⚠️ ${customCompiled.error}` : '✓ OK';
        }
        if (!customCompiled.error) {
          if (state.studioTab === 'single') updateSingleTableAndMS();
          else if (state.studioTab === 'algebra') updateAlgebraPanel();
          draw();
        }
      });
    }

    // Wire ALL 7 Independent Display & Coordinate Toggles
    const bindDisplayToggle = (id, key, afterFn) => {
      const el = controlsEl.querySelector(id);
      if (!el) return;
      el.addEventListener('change', (e) => {
        state[key] = e.target.checked;
        if (afterFn) afterFn(e.target.checked);
        draw();
      });
    };
    bindDisplayToggle('#tf-opt-tb', 'showTextbookOnGraph', () => { cardPos.tbCard = null; });
    bindDisplayToggle('#tf-opt-alg', 'showAlgebraOnGraph', () => { cardPos.orig = null; cardPos.algCard = null; });
    bindDisplayToggle('#tf-opt-legend', 'showLegendOnGraph');
    bindDisplayToggle('#tf-opt-hint', 'showUsageHintOnGraph');
    bindDisplayToggle('#tf-opt-zoom', 'showZoomPill', (checked) => syncZoomPillVis(checked));
    bindDisplayToggle('#tf-opt-ticks', 'showAxisTicks');
    bindDisplayToggle('#tf-opt-features', 'showKeyFeatures');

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
      let sliderBefore = null;
      pr.addEventListener('pointerdown', () => { sliderBefore = snapState(); });
      pr.addEventListener('input', () => {
        playing = false; targetAnim = null;
        state.param = parseFloat(pr.value);
        pn.value = fmt(state.param);
        updateSingleTableAndMS();
        draw();
      });
      pr.addEventListener('change', () => {
        if (sliderBefore) { recordUndo(sliderBefore, snapState()); sliderBefore = null; }
      });
      pn.addEventListener('change', () => {
        playing = false; targetAnim = null;
        const v = parseFloat(pn.value);
        if (Number.isFinite(v)) {
          applyWithUndo(() => { state.param = v; });
          pr.value = String(v);
          updateSingleTableAndMS();
          draw();
        }
      });

      controlsEl.querySelectorAll('[data-tpreset]').forEach((btn) => {
        btn.addEventListener('click', () => animateTo(parseFloat(btn.dataset.tpreset)));
      });

      controlsEl.querySelector('#tf-single-preset-restore')?.addEventListener('click', () => {
        setSinglePresets(state.modeIdx, buildDefaultSinglePresets(state.modeIdx));
        presetEditor = null;
        renderControls();
        toast(en ? 'Restored default presets' : '已恢复该模式默认预设');
      });

      controlsEl.querySelector('#tf-add-single-preset')?.addEventListener('click', () => {
        presetEditor = { scope: 'single', mode: 'add', val: fmt(state.param), label: '' };
        renderControls();
        const valInput = controlsEl.querySelector('#tf-pe-val');
        if (valInput) { valInput.focus(); valInput.select(); }
      });

      controlsEl.querySelectorAll('[data-spedit]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.spedit;
          const item = getSinglePresets(state.modeIdx).find((x) => x.id === id);
          if (!item) return;
          presetEditor = { scope: 'single', mode: 'edit', id: item.id, val: fmt(item.val), origVal: item.val, label: item.label, origLabel: item.label };
          renderControls();
          const valInput = controlsEl.querySelector('#tf-pe-val');
          if (valInput) { valInput.focus(); valInput.select(); }
        });
      });

      controlsEl.querySelectorAll('[data-spdel]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.spdel;
          setSinglePresets(state.modeIdx, getSinglePresets(state.modeIdx).filter((x) => x.id !== id));
          if (presetEditor?.id === id) presetEditor = null;
          renderControls();
          toast(en ? 'Preset deleted' : '已删除该预设');
        });
      });

      if (presetEditor && presetEditor.scope === 'single') {
        const valInput = controlsEl.querySelector('#tf-pe-val');
        const labelInput = controlsEl.querySelector('#tf-pe-label');
        const commitSingle = () => {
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
          const typedLbl = labelInput.value.trim();
          const valChanged = presetEditor.mode === 'edit' && Math.abs(rawVal - (presetEditor.origVal ?? rawVal)) > 1e-6;
          const finalLabel = (!typedLbl || (valChanged && typedLbl === presetEditor.origLabel))
            ? formatAutoPresetLabel(state.modeIdx, rawVal)
            : typedLbl;
          const list = [...getSinglePresets(state.modeIdx)];
          if (presetEditor.mode === 'edit' && presetEditor.id) {
            const idx = list.findIndex((x) => x.id === presetEditor.id);
            if (idx >= 0) list[idx] = { ...list[idx], val: rawVal, label: finalLabel };
          } else {
            list.push({ id: `sp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, val: rawVal, label: finalLabel });
          }
          setSinglePresets(state.modeIdx, list);
          presetEditor = null;
          animateTo(rawVal);
          toast(en ? `Saved preset: ${finalLabel}` : `已保存预设：${finalLabel}`);
        };

        controlsEl.querySelector('#tf-pe-save').addEventListener('click', commitSingle);
        controlsEl.querySelector('#tf-pe-cancel').addEventListener('click', () => {
          presetEditor = null;
          renderControls();
        });
        [valInput, labelInput].forEach((inp) => {
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitSingle(); }
            else if (e.key === 'Escape') { e.preventDefault(); presetEditor = null; renderControls(); }
          });
        });
      }

      updateSingleTableAndMS();
    } else if (state.studioTab === 'combined') {
      controlsEl.querySelectorAll('[data-capply]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = editablePresets.combined.find((x) => x.id === btn.dataset.capply);
          if (!item) return;
          applyWithUndo(() => {
            Object.assign(state, { combA: item.a, combB: item.b, combP: item.p, combD: item.d });
          });
          renderControls();
          draw();
        });
      });

      controlsEl.querySelector('#tf-comb-preset-restore')?.addEventListener('click', () => {
        setCombinedPresets(DEFAULT_COMBINED_PRESETS.map((p) => ({ ...p })));
        presetEditor = null;
        renderControls();
        toast(en ? 'Restored default combined presets' : '已恢复默认复合预设');
      });

      controlsEl.querySelector('#tf-add-comb-preset')?.addEventListener('click', () => {
        presetEditor = {
          scope: 'combined', mode: 'add',
          a: fmt(state.combA), b: fmt(state.combB), p: fmt(state.combP), d: fmt(state.combD),
          label: '',
        };
        renderControls();
        controlsEl.querySelector('#tf-ce-a')?.focus();
      });

      controlsEl.querySelectorAll('[data-cedit]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = editablePresets.combined.find((x) => x.id === btn.dataset.cedit);
          if (!item) return;
          presetEditor = {
            scope: 'combined', mode: 'edit', id: item.id,
            a: fmt(item.a), b: fmt(item.b), p: fmt(item.p), d: fmt(item.d),
            origKey: `${item.a},${item.b},${item.p},${item.d}`,
            label: item.label, origLabel: item.label,
          };
          renderControls();
          controlsEl.querySelector('#tf-ce-a')?.focus();
        });
      });

      controlsEl.querySelectorAll('[data-cdel]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.cdel;
          setCombinedPresets(editablePresets.combined.filter((x) => x.id !== id));
          if (presetEditor?.id === id) presetEditor = null;
          renderControls();
          toast(en ? 'Combined preset deleted' : '已删除复合预设');
        });
      });

      if (presetEditor && presetEditor.scope === 'combined') {
        const inA = controlsEl.querySelector('#tf-ce-a');
        const inB = controlsEl.querySelector('#tf-ce-b');
        const inP = controlsEl.querySelector('#tf-ce-p');
        const inD = controlsEl.querySelector('#tf-ce-d');
        const inLbl = controlsEl.querySelector('#tf-ce-label');
        const commitComb = () => {
          const a = parseFloat(inA.value);
          const b = parseFloat(inB.value);
          const p = parseFloat(inP.value);
          const d = parseFloat(inD.value);
          if (![a, b, p, d].every(Number.isFinite)) {
            toast(en ? 'Please enter valid numbers for a, b, p, d' : '请为 a, b, p, d 输入有效数字');
            return;
          }
          const typedLbl = inLbl.value.trim();
          const paramsChanged = presetEditor.mode === 'edit' && `${a},${b},${p},${d}` !== presetEditor.origKey;
          const finalLabel = (!typedLbl || (paramsChanged && typedLbl === presetEditor.origLabel))
            ? formatAutoCombinedLabel(a, b, p, d)
            : typedLbl;
          const list = [...editablePresets.combined];
          if (presetEditor.mode === 'edit' && presetEditor.id) {
            const idx = list.findIndex((x) => x.id === presetEditor.id);
            if (idx >= 0) list[idx] = { ...list[idx], a, b, p, d, label: finalLabel };
          } else {
            list.push({ id: `comb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, a, b, p, d, label: finalLabel });
          }
          setCombinedPresets(list);
          presetEditor = null;
          applyWithUndo(() => { Object.assign(state, { combA: a, combB: b, combP: p, combD: d }); });
          renderControls();
          draw();
          toast(en ? `Saved preset: ${finalLabel}` : `已保存复合预设：${finalLabel}`);
        };
        controlsEl.querySelector('#tf-pe-save').addEventListener('click', commitComb);
        controlsEl.querySelector('#tf-pe-cancel').addEventListener('click', () => { presetEditor = null; renderControls(); });
        [inA, inB, inP, inD, inLbl].forEach((inp) => {
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitComb(); }
            else if (e.key === 'Escape') { e.preventDefault(); presetEditor = null; renderControls(); }
          });
        });
      }

      const bindComb = (rId, nId, key) => {
        const r = controlsEl.querySelector(rId);
        const n = controlsEl.querySelector(nId);
        let beforeSl = null;
        r.addEventListener('pointerdown', () => { beforeSl = snapState(); });
        r.addEventListener('input', () => {
          state[key] = parseFloat(r.value);
          n.value = fmt(state[key]);
          updateCombinedReadout();
          draw();
        });
        r.addEventListener('change', () => {
          if (beforeSl) { recordUndo(beforeSl, snapState()); beforeSl = null; }
        });
        n.addEventListener('change', () => {
          const v = parseFloat(n.value);
          if (Number.isFinite(v)) {
            applyWithUndo(() => { state[key] = v; });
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
    } else {
      // Algebra Derivation Mode Wiring
      const symIn = controlsEl.querySelector('#tf-alg-sym-input');
      symIn.addEventListener('input', () => {
        state.algSource = 'symbolic';
        state.algSymbolicExpr = symIn.value;
        cachedDerivKey = '';
        updateAlgebraPanel();
        draw();
      });

      controlsEl.querySelectorAll('[data-algapply]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const qf = editablePresets.algebra.find((x) => x.id === btn.dataset.algapply);
          if (!qf) return;
          applyWithUndo(() => {
            state.algSymbolicExpr = qf.expr;
            if (qf.params) {
              state.algSource = 'params';
              state.algA = qf.params.a;
              state.algB = qf.params.b;
              state.algP = qf.params.p;
              state.algD = qf.params.d;
            } else {
              state.algSource = 'symbolic';
            }
          });
          cachedDerivKey = '';
          renderControls();
          draw();
        });
      });

      controlsEl.querySelector('#tf-alg-preset-restore')?.addEventListener('click', () => {
        setAlgebraPresets(DEFAULT_ALGEBRA_PRESETS.map((p) => ({ ...p, params: p.params ? { ...p.params } : null })));
        presetEditor = null;
        renderControls();
        toast(en ? 'Restored default symbolic presets' : '已恢复默认表达式预设');
      });

      controlsEl.querySelector('#tf-add-alg-preset')?.addEventListener('click', () => {
        presetEditor = { scope: 'algebra', mode: 'add', expr: state.algSymbolicExpr, label: '' };
        renderControls();
        controlsEl.querySelector('#tf-ae-expr')?.focus();
      });

      controlsEl.querySelectorAll('[data-algedit]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const item = editablePresets.algebra.find((x) => x.id === btn.dataset.algedit);
          if (!item) return;
          presetEditor = { scope: 'algebra', mode: 'edit', id: item.id, expr: item.expr, origExpr: item.expr, label: item.label, origLabel: item.label };
          renderControls();
          controlsEl.querySelector('#tf-ae-expr')?.focus();
        });
      });

      controlsEl.querySelectorAll('[data-algdel]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.dataset.algdel;
          setAlgebraPresets(editablePresets.algebra.filter((x) => x.id !== id));
          if (presetEditor?.id === id) presetEditor = null;
          renderControls();
          toast(en ? 'Expression preset deleted' : '已删除表达式预设');
        });
      });

      if (presetEditor && presetEditor.scope === 'algebra') {
        const inExpr = controlsEl.querySelector('#tf-ae-expr');
        const inLbl = controlsEl.querySelector('#tf-ae-label');
        const commitAlg = () => {
          const expr = inExpr.value.trim();
          if (!expr) {
            toast(en ? 'Please enter a valid expression' : '请输入有效的变换表达式');
            inExpr.focus();
            return;
          }
          const typedLbl = inLbl.value.trim();
          const exprChanged = presetEditor.mode === 'edit' && expr !== presetEditor.origExpr;
          const finalLabel = (!typedLbl || (exprChanged && typedLbl === presetEditor.origLabel))
            ? expr.replace(/\*/g, '')
            : typedLbl;
          const list = [...editablePresets.algebra];
          if (presetEditor.mode === 'edit' && presetEditor.id) {
            const idx = list.findIndex((x) => x.id === presetEditor.id);
            if (idx >= 0) list[idx] = { ...list[idx], expr, label: finalLabel, params: null };
          } else {
            list.push({ id: `alg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, expr, label: finalLabel, params: null });
          }
          setAlgebraPresets(list);
          presetEditor = null;
          applyWithUndo(() => {
            state.algSource = 'symbolic';
            state.algSymbolicExpr = expr;
          });
          cachedDerivKey = '';
          renderControls();
          draw();
          toast(en ? `Saved form: ${finalLabel}` : `已保存表达式预设：${finalLabel}`);
        };
        controlsEl.querySelector('#tf-pe-save').addEventListener('click', commitAlg);
        controlsEl.querySelector('#tf-pe-cancel').addEventListener('click', () => { presetEditor = null; renderControls(); });
        [inExpr, inLbl].forEach((inp) => {
          inp.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitAlg(); }
            else if (e.key === 'Escape') { e.preventDefault(); presetEditor = null; renderControls(); }
          });
        });
      }

      const bindAlgParam = (rId, nId, key) => {
        const r = controlsEl.querySelector(rId);
        const n = controlsEl.querySelector(nId);
        let beforeSl = null;
        const applyVal = (v) => {
          state[key] = v;
          state.algSource = 'params';
          state.algSymbolicExpr = buildParamTransformExpr(state.algA, state.algB, state.algP, state.algD);
          cachedDerivKey = '';
          updateAlgebraPanel();
          draw();
        };
        r.addEventListener('pointerdown', () => { beforeSl = snapState(); });
        r.addEventListener('input', () => {
          const v = parseFloat(r.value);
          n.value = fmt(v);
          applyVal(v);
        });
        r.addEventListener('change', () => {
          if (beforeSl) { recordUndo(beforeSl, snapState()); beforeSl = null; }
        });
        n.addEventListener('change', () => {
          const v = parseFloat(n.value);
          if (Number.isFinite(v)) {
            applyWithUndo(() => applyVal(v));
            r.value = String(v);
          }
        });
      };
      bindAlgParam('#tf-alg-a', '#tf-alg-a-num', 'algA');
      bindAlgParam('#tf-alg-b', '#tf-alg-b-num', 'algB');
      bindAlgParam('#tf-alg-p', '#tf-alg-p-num', 'algP');
      bindAlgParam('#tf-alg-d', '#tf-alg-d-num', 'algD');

      updateAlgebraPanel();
    }
  }

  syncZoomPillVis(state.showZoomPill);
  renderControls();
  resize();
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => ({ ...state }),
    setState: (next) => {
      Object.assign(state, DEFAULT_STATE, next || {});
      customCompiled = compileMathExpr(state.customExpr);
      cachedDerivKey = '';
      playing = false; targetAnim = null;
      syncZoomPillVis(state.showZoomPill);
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
        else if (state.studioTab === 'combined') Object.assign(state, { combA: 1, combB: 1, combP: 0, combD: 0 });
        else Object.assign(state, { algSource: 'params', algA: 1, algB: 1, algP: 0, algD: 0, algSymbolicExpr: 'f(x)' });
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
