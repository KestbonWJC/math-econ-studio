// models/diffusion-flow-matching/model.js
// Interactive AIGC Lab: Diffusion (Curved Stochastic Path) vs Flow Matching / Rectified Flow (FLUX.1 & Wan2.1)

import { getPalette, getLang } from '../../core/theme-i18n.js';

const DEFAULT_STATE = {
  mode: 'compare',      // 'flow' | 'diffusion' | 'compare'
  artwork: 'sunflower', // 'sunflower' | 'cat' | 'crystal'
  progress: 0.45,       // 0..1 denoising progress t
  steps: 20,            // 4..200 sampling steps
  cfg: 3.5,             // 0.5..12.0 classifier-free guidance scale
  curvature: 1.0,       // 0.2..1.6 diffusion path curvature intensity
  showVectorField: true,
  seedX: 0.14,          // normalized start noise coordinates in trajectory box
  seedY: 0.80,
  playing: false,
};

// 16x16 pixel artworks for crisp generative denoising demos
const ARTWORKS = {
  sunflower: {
    name: { en: 'Sunflower', bi: '🌻 太阳花' },
    palette: {
      '.': [28, 39, 58],
      'Y': [250, 204, 21],
      'L': [254, 240, 138],
      'O': [249, 115, 22],
      'B': [120, 53, 15],
      'D': [69, 26, 3],
      'G': [34, 197, 94],
      'E': [21, 128, 61],
    },
    grid: [
      '................',
      '.....YYLLYY.....',
      '...YYOOYYOOYY...',
      '..YOOYYBBYYOOY..',
      '.YOYBBDDBBBBYOY.',
      '.YOYBDDBBBDDBOY.',
      '.LOYBBDDDDDBBOL.',
      '.LOYBBDDBBDDBOL.',
      '.YOYBBBBBBBBYOY.',
      '..YOOYYBBYYOOY..',
      '...YYOOYYOOYY...',
      '.....YYGGYY.....',
      '....GGEGGEGG....',
      '...G..EGG..G....',
      '......EGG.......',
      '................',
    ],
  },
  cat: {
    name: { en: 'Pixel Cat', bi: '🐱 像素小猫' },
    palette: {
      '.': [26, 32, 48],
      'F': [251, 146, 60],
      'C': [254, 215, 170],
      'P': [244, 114, 182],
      'K': [17, 24, 39],
      'W': [248, 250, 252],
      'T': [234, 88, 12],
    },
    grid: [
      '................',
      '..FF........FF..',
      '..FPF......FPF..',
      '..FFFF....FFFF..',
      '..FFFFFFFFFFFF..',
      '.FFTTFFFFFFTTFF.',
      '.FFFFFFFFFFFFFF.',
      '.FFWKKFFFFKKWFF.',
      '.FFKKKFFFFKKKFF.',
      '.FFFFFCCCCFFFFF.',
      '.FFFFCCPPCCFFFF.',
      '..FFFCCCCCCFFF..',
      '...FFFFFFFFFF...',
      '....FFCWWCFF....',
      '.....FFFFFF.....',
      '................',
    ],
  },
  crystal: {
    name: { en: 'Crystal', bi: '💎 几何水晶' },
    palette: {
      '.': [18, 24, 39],
      'A': [56, 189, 248],
      'B': [14, 165, 233],
      'C': [125, 211, 252],
      'W': [240, 249, 255],
      'V': [139, 92, 246],
      'P': [192, 132, 252],
    },
    grid: [
      '................',
      '.......WW.......',
      '......WCCW......',
      '.....WCCCCW.....',
      '....WCCAAACW....',
      '...WCCAAAABBW...',
      '..WCCAAAAABBBW..',
      '..CCAAAAABBBBV..',
      '..CAAAAABBBBVV..',
      '...AAABBBBBVV...',
      '....ABBBBBVV....',
      '.....BBBBVV.....',
      '......BBVP......',
      '.......VP.......',
      '................',
      '................',
    ],
  },
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Compute exact curved diffusion trajectory point at u in [0, 1]
function diffusionExactPoint(u, start, end, curvature) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const arch = Math.sin(u * Math.PI) * 0.27 * curvature;
  const wiggle = Math.sin(u * Math.PI * 3) * 0.085 * curvature * Math.sin(u * Math.PI);
  const offset = (arch + wiggle) * len;
  return {
    x: start.x + dx * u + nx * offset,
    y: start.y + dy * u + ny * offset,
  };
}

// Simulate discrete N-step Euler integration along either straight Flow Matching or curved Diffusion
function simulateTrajectory(kind, steps, start, end, curvature, cfg) {
  const N = Math.max(2, Math.round(steps));
  const pts = [{ x: start.x, y: start.y }];

  // CFG steering factor:
  // sweet spot ~3.5 -> 1.0 (lands on target); low CFG -> under-steers; high CFG -> overshoots!
  let cfgScale = 1.0;
  if (cfg < 2.2) {
    cfgScale = 0.45 + 0.55 * (cfg / 2.2);
  } else if (cfg > 6.5) {
    cfgScale = 1.0 + (cfg - 6.5) * 0.065;
  }

  const dxAll = end.x - start.x;
  const dyAll = end.y - start.y;
  const steeredEnd = {
    x: start.x + dxAll * cfgScale,
    y: start.y + dyAll * cfgScale,
  };

  if (kind === 'flow') {
    // Rectified Flow / Flow Matching has constant velocity along the straight line -> zero curvature discretization error!
    for (let k = 1; k <= N; k++) {
      const u = k / N;
      pts.push({
        x: start.x + (steeredEnd.x - start.x) * u,
        y: start.y + (steeredEnd.y - start.y) * u,
      });
    }
  } else {
    // Traditional Diffusion: curved velocity field -> coarse Euler steps accumulate tangent overshoot error!
    let cur = { x: start.x, y: start.y };
    const dt = 1 / N;
    const eps = 0.004;
    for (let k = 0; k < N; k++) {
      const u = k / N;
      const p0 = diffusionExactPoint(u, start, steeredEnd, curvature);
      const p1 = diffusionExactPoint(Math.min(1, u + eps), start, steeredEnd, curvature);
      const vx = (p1.x - p0.x) / Math.max(eps, Math.min(1, u + eps) - u);
      const vy = (p1.y - p0.y) / Math.max(eps, Math.min(1, u + eps) - u);

      // Gentle pull toward exact manifold scaled by step resolution (few steps => big drift!)
      const pull = Math.min(0.65, 1.8 / Math.sqrt(N));
      cur = {
        x: cur.x + vx * dt + (p0.x - cur.x) * pull * 0.22,
        y: cur.y + vy * dt + (p0.y - cur.y) * pull * 0.22,
      };
      pts.push({ ...cur });
    }
  }

  // Compute path length vs straight distance & landing error relative to true target `end`
  const straightDist = Math.hypot(end.x - start.x, end.y - start.y) || 1;
  let pathLen = 0;
  for (let i = 1; i < pts.length; i++) {
    pathLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  const finalPt = pts[pts.length - 1];
  const landingErr = Math.hypot(finalPt.x - end.x, finalPt.y - end.y) / straightDist;
  const straightness = clamp(straightDist / Math.max(straightDist, pathLen), 0, 1);

  return { pts, pathLen, straightDist, straightness, landingErr, cfgScale };
}

function samplePolyline(pts, t) {
  if (pts.length === 0) return { x: 0, y: 0, segIdx: 0 };
  const clamped = clamp(t, 0, 1);
  const scaled = clamped * (pts.length - 1);
  const i0 = Math.min(pts.length - 2, Math.floor(scaled));
  const frac = scaled - i0;
  const a = pts[i0];
  const b = pts[i0 + 1];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
    segIdx: Math.round(scaled),
  };
}

export function createModel({ stageEl, controlsEl, toast }) {
  const state = { ...DEFAULT_STATE };

  stageEl.innerHTML = `<canvas class="dfm-canvas" style="width:100%;height:100%;display:block;cursor:grab;"></canvas>`;
  const canvas = stageEl.querySelector('canvas');
  const ctx = canvas.getContext('2d');

  let width = 820;
  let height = 520;
  let dpr = Math.min(window.devicePixelRatio || 2, 2.5);
  let rafId = null;
  let lastTs = performance.now();

  // Interactive geometry regions for direct canvas manipulation
  let trajRect = null;
  let seedScreenPt = null;
  let draggingSeed = false;

  // Deterministic pseudo-random noise field dependent on seedX/seedY
  function noiseRGB(r, c) {
    const sx = Math.round(state.seedX * 100);
    const sy = Math.round(state.seedY * 100);
    const h1 = Math.sin((r * 17 + c * 31 + sx * 1.37 + sy * 2.11) * 12.9898) * 43758.5453;
    const h2 = Math.sin((r * 43 + c * 19 + sx * 2.71 - sy * 1.19) * 78.233) * 19341.123;
    const h3 = Math.sin((r * 11 + c * 59 - sx * 1.93 + sy * 3.07) * 45.164) * 28471.77;
    return [
      Math.floor((h1 - Math.floor(h1)) * 255),
      Math.floor((h2 - Math.floor(h2)) * 255),
      Math.floor((h3 - Math.floor(h3)) * 255),
    ];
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

  // Direct canvas drag for Start Noise Seed z0 (ignore Apple Pencil so handwriting stays uninterrupted!)
  function toCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (width / Math.max(1, rect.width)),
      y: (e.clientY - rect.top) * (height / Math.max(1, rect.height)),
    };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') return;
    if (!seedScreenPt || !trajRect) return;
    const pt = toCanvasCoords(e);
    const dist = Math.hypot(pt.x - seedScreenPt.x, pt.y - seedScreenPt.y);
    if (dist <= 24) {
      draggingSeed = true;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!draggingSeed || !trajRect) return;
    const pt = toCanvasCoords(e);
    state.seedX = clamp((pt.x - trajRect.x) / trajRect.w, 0.08, 0.45);
    state.seedY = clamp((pt.y - trajRect.y) / trajRect.h, 0.20, 0.88);
    draw();
  });

  const endDrag = () => {
    if (!draggingSeed) return;
    draggingSeed = false;
    canvas.style.cursor = 'grab';
    renderControlsLite();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function renderPixelArtBox(x, y, size, kind, sim, pal, en) {
    const art = ARTWORKS[state.artwork] || ARTWORKS.sunflower;
    const N = art.grid.length;
    const t = state.progress;

    // Effective clarity combines progress schedule + step discretization error + CFG steering
    const baseProgress = kind === 'flow' ? t : Math.pow(t, 1.72);
    const stepPenalty = kind === 'flow' ? 0 : clamp(sim.landingErr * 1.45, 0, 0.55);
    const lowCfgPenalty = state.cfg < 2.2 ? (2.2 - state.cfg) / 2.2 * 0.45 : 0;
    const overCfgAmount = state.cfg > 6.5 ? clamp((state.cfg - 6.5) / 5.5, 0, 1) : 0;

    const signal = clamp(baseProgress * (1 - stepPenalty * t) * (1 - lowCfgPenalty * t), 0, 1);

    // Card frame
    ctx.save();
    drawRoundedRect(x - 8, y - 8, size + 16, size + 38, 12);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = kind === 'flow' ? (pal.aigc || pal.primary) : pal.warning;
    ctx.stroke();

    const cell = size / N;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const ch = art.grid[r][c];
        const tgt = art.palette[ch] || [30, 41, 59];
        const ns = noiseRGB(r, c);

        // Blend noise -> target
        let rr = ns[0] * (1 - signal) + tgt[0] * signal;
        let gg = ns[1] * (1 - signal) + tgt[1] * signal;
        let bb = ns[2] * (1 - signal) + tgt[2] * signal;

        // Low CFG washes image toward generic fog
        if (lowCfgPenalty > 0.01) {
          const wash = lowCfgPenalty * t * 0.7;
          rr = rr * (1 - wash) + 135 * wash;
          gg = gg * (1 - wash) + 135 * wash;
          bb = bb * (1 - wash) + 145 * wash;
        }

        // High CFG oversaturates / fries highlights & contrast
        if (overCfgAmount > 0.01 && t > 0.25) {
          const fry = overCfgAmount * t;
          const avg = (rr + gg + bb) / 3;
          rr = clamp(avg + (rr - avg) * (1 + fry * 2.6) + fry * 38, 0, 255);
          gg = clamp(avg + (gg - avg) * (1 + fry * 2.6) - fry * 12, 0, 255);
          bb = clamp(avg + (bb - avg) * (1 + fry * 2.6) + fry * 24, 0, 255);
        }

        ctx.fillStyle = `rgb(${Math.round(rr)},${Math.round(gg)},${Math.round(bb)})`;
        ctx.fillRect(x + c * cell, y + r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }

    // Bottom label inside artwork card
    const clarityPct = Math.round(signal * 100 * (1 - overCfgAmount * 0.35 * t));
    const label = kind === 'flow'
      ? (en ? `Flow Matching · Clarity ${clarityPct}%` : `流匹配直道 · 清晰度 ${clarityPct}%`)
      : (en ? `Diffusion · Clarity ${clarityPct}%` : `传统扩散 · 清晰度 ${clarityPct}%`);

    ctx.font = '700 11.5px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = kind === 'flow' ? (pal.aigc || pal.primary) : pal.warning;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + size / 2, y + size + 15);
    ctx.restore();
  }

  function draw() {
    const pal = getPalette();
    const en = getLang() === 'en';
    const aigcCol = pal.aigc || pal.primary;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    const portrait = height > width * 1.05;
    const topHudH = 68;
    const botHudH = 44;
    const pad = 18;
    const availW = width - pad * 2;
    const availH = height - topHudH - botHudH;

    // Define normalized 2D latent trajectory box
    const trajBox = portrait
      ? { x: pad, y: topHudH + availH * 0.48 + 8, w: availW, h: availH * 0.52 - 12 }
      : { x: pad + availW * 0.46 + 10, y: topHudH + 6, w: availW * 0.54 - 10, h: availH - 12 };
    trajRect = trajBox;

    const startNorm = { x: state.seedX, y: state.seedY };
    const endNorm = { x: 0.84, y: 0.24 };

    const flowSim = simulateTrajectory('flow', state.steps, startNorm, endNorm, state.curvature, state.cfg);
    const diffSim = simulateTrajectory('diffusion', state.steps, startNorm, endNorm, state.curvature, state.cfg);

    const activeSim = state.mode === 'diffusion' ? diffSim : flowSim;
    const curStep = Math.round(state.progress * state.steps);

    // 1. Top In-Canvas HUD Banner
    const cfgWarn = state.cfg > 7.5
      ? (en ? ' · CFG Overshoot!' : ' · CFG 过冲过曝！')
      : (state.cfg < 1.8 ? (en ? ' · Weak CFG Drift' : ' · CFG 太弱偏题') : '');

    let bannerText = '';
    if (state.mode === 'compare') {
      bannerText = en
        ? `Compare Mode · Step ${curStep}/${state.steps} · Flow Error ${(flowSim.landingErr * 100).toFixed(0)}% vs Diffusion ${(diffSim.landingErr * 100).toFixed(0)}%${cfgWarn}`
        : `双轨同屏对比 · 第 ${curStep}/${state.steps} 步 · 流匹配误差 ${(flowSim.landingErr * 100).toFixed(0)}% vs 传统扩散 ${(diffSim.landingErr * 100).toFixed(0)}%${cfgWarn}`;
    } else if (state.mode === 'flow') {
      bannerText = en
        ? `Flow Matching (FLUX.1 / Wan2.1) · Step ${curStep}/${state.steps} · Straightness ${(flowSim.straightness * 100).toFixed(0)}%${cfgWarn}`
        : `流匹配 Flow Matching（FLUX.1 / Wan2.1）· 第 ${curStep}/${state.steps} 步 · 直线度 ${(flowSim.straightness * 100).toFixed(0)}%${cfgWarn}`;
    } else {
      bannerText = en
        ? `Traditional Diffusion (DDPM) · Step ${curStep}/${state.steps} · Landing Error ${(diffSim.landingErr * 100).toFixed(0)}%${cfgWarn}`
        : `传统扩散模型（DDPM 弯路）· 第 ${curStep}/${state.steps} 步 · 落点偏移 ${(diffSim.landingErr * 100).toFixed(0)}%${cfgWarn}`;
    }

    ctx.save();
    ctx.font = '700 13.5px -apple-system, "PingFang SC", sans-serif';
    const bw = Math.min(width - 28, ctx.measureText(bannerText).width + 32);
    const bx = (width - bw) / 2;
    const by = 12;
    const bannerAccent = state.cfg > 7.5
      ? pal.danger
      : (state.mode === 'diffusion' ? pal.warning : aigcCol);

    drawRoundedRect(bx, by, bw, 32, 16);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = bannerAccent;
    ctx.stroke();
    ctx.fillStyle = bannerAccent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bannerText, width / 2, by + 16);

    ctx.font = '600 11.5px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.fillText(
      en
        ? 'Drag the Noise Seed (z₀) on the trajectory plane to see how paths & noise adapt live'
        : '提示：可直接拖动右侧「雪花起点 z₀」改变随机种子与轨迹，或切换双轨对比观察少步数差异',
      width / 2,
      by + 45
    );
    ctx.restore();

    // 2. Left (or Top) Artwork Denoising Area
    const artRegion = portrait
      ? { x: pad, y: topHudH + 4, w: availW, h: availH * 0.45 }
      : { x: pad, y: topHudH + 6, w: availW * 0.46 - 8, h: availH - 12 };

    if (state.mode === 'compare') {
      const gap = 22;
      const boxSize = Math.max(96, Math.min((artRegion.w - gap - 36) / 2, artRegion.h - 56, 220));
      const totalW = boxSize * 2 + gap + 16;
      const startX = artRegion.x + (artRegion.w - totalW) / 2 + 8;
      const startY = artRegion.y + (artRegion.h - (boxSize + 32)) / 2;
      renderPixelArtBox(startX, startY, boxSize, 'flow', flowSim, pal, en);
      renderPixelArtBox(startX + boxSize + gap + 16, startY, boxSize, 'diffusion', diffSim, pal, en);
    } else {
      const boxSize = Math.max(120, Math.min(artRegion.w - 36, artRegion.h - 56, 270));
      const startX = artRegion.x + (artRegion.w - boxSize) / 2;
      const startY = artRegion.y + (artRegion.h - (boxSize + 32)) / 2;
      renderPixelArtBox(startX, startY, boxSize, state.mode, activeSim, pal, en);
    }

    // 3. Right (or Bottom) 2D Latent Trajectory Plane
    ctx.save();
    drawRoundedRect(trajBox.x, trajBox.y, trajBox.w, trajBox.h, 14);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = pal.cardBorder;
    ctx.stroke();

    // Panel title
    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(
      en ? 'Latent Space Trajectory (Noise z₀ → Target Image x₁)' : '潜空间去噪轨迹平面（随机雪花 z₀ → 目标图像 x₁）',
      trajBox.x + 14,
      trajBox.y + 11
    );

    const mapPt = (p) => ({
      x: trajBox.x + p.x * trajBox.w,
      y: trajBox.y + p.y * trajBox.h,
    });

    // Subtle coordinate grid
    ctx.strokeStyle = pal.grid;
    ctx.lineWidth = 1;
    for (let gx = 1; gx < 6; gx++) {
      const xx = trajBox.x + (trajBox.w * gx) / 6;
      ctx.beginPath();
      ctx.moveTo(xx, trajBox.y + 32);
      ctx.lineTo(xx, trajBox.y + trajBox.h - 12);
      ctx.stroke();
    }
    for (let gy = 1; gy < 5; gy++) {
      const yy = trajBox.y + 32 + ((trajBox.h - 44) * gy) / 5;
      ctx.beginPath();
      ctx.moveTo(trajBox.x + 12, yy);
      ctx.lineTo(trajBox.x + trajBox.w - 12, yy);
      ctx.stroke();
    }

    // Optional Velocity Vector Field arrows
    if (state.showVectorField) {
      const cols = 7;
      const rows = 5;
      ctx.strokeStyle = state.mode === 'diffusion' ? pal.warning : aigcCol;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 1.2;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const ux = 0.1 + (c / (cols - 1)) * 0.8;
          const uy = 0.2 + (r / (rows - 1)) * 0.68;
          const p = mapPt({ x: ux, y: uy });
          let vx = endNorm.x - ux;
          let vy = endNorm.y - uy;
          if (state.mode === 'diffusion') {
            // Swirl perturbation for curved score field
            const swirl = 0.48 * state.curvature;
            const nx = -vy;
            const ny = vx;
            vx += nx * swirl;
            vy += ny * swirl;
          }
          const mag = Math.hypot(vx, vy) || 1;
          const alen = 12;
          const ex = p.x + (vx / mag) * alen;
          const ey = p.y + (vy / mag) * alen;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }

    const sPt = mapPt(startNorm);
    const ePt = mapPt(endNorm);
    seedScreenPt = sPt;

    // Draw exact theoretical curved diffusion reference (faint dashed)
    if (state.mode === 'diffusion' || state.mode === 'compare') {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= 60; i++) {
        const pt = mapPt(diffusionExactPoint(i / 60, startNorm, endNorm, state.curvature));
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = pal.warning;
      ctx.globalAlpha = 0.35;
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();

      // Draw actual discrete N-step Euler polygonal path for Diffusion
      ctx.save();
      ctx.beginPath();
      diffSim.pts.forEach((p, idx) => {
        const mp = mapPt(p);
        if (idx === 0) ctx.moveTo(mp.x, mp.y);
        else ctx.lineTo(mp.x, mp.y);
      });
      ctx.strokeStyle = pal.warning;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Step tick dots (when steps <= 32 so discrete jumps are crystal clear!)
      if (state.steps <= 32) {
        diffSim.pts.forEach((p, idx) => {
          if (idx === 0) return;
          const mp = mapPt(p);
          ctx.fillStyle = pal.warning;
          ctx.beginPath();
          ctx.arc(mp.x, mp.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.restore();
    }

    // Draw Flow Matching straight path
    if (state.mode === 'flow' || state.mode === 'compare') {
      ctx.save();
      ctx.beginPath();
      flowSim.pts.forEach((p, idx) => {
        const mp = mapPt(p);
        if (idx === 0) ctx.moveTo(mp.x, mp.y);
        else ctx.lineTo(mp.x, mp.y);
      });
      ctx.strokeStyle = aigcCol;
      ctx.lineWidth = 3;
      ctx.stroke();

      if (state.steps <= 32) {
        flowSim.pts.forEach((p, idx) => {
          if (idx === 0) return;
          const mp = mapPt(p);
          ctx.fillStyle = aigcCol;
          ctx.beginPath();
          ctx.arc(mp.x, mp.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      ctx.restore();
    }

    // Draw true target bullseye x1
    ctx.save();
    ctx.strokeStyle = pal.success;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ePt.x, ePt.y, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = pal.success;
    ctx.beginPath();
    ctx.arc(ePt.x, ePt.y, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.success;
    ctx.textAlign = 'right';
    ctx.fillText(en ? 'Target x₁' : '清晰目标 x₁', ePt.x - 16, ePt.y - 8);
    ctx.restore();

    // Draw draggable Noise Seed z0
    ctx.save();
    ctx.fillStyle = pal.card;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(sPt.x, sPt.y, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.text;
    ctx.beginPath();
    ctx.arc(sPt.x, sPt.y, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.text;
    ctx.textAlign = 'left';
    ctx.fillText(en ? 'Noise z₀ (Drag)' : '雪花起点 z₀（可拖动）', sPt.x + 12, sPt.y + 4);
    ctx.restore();

    // Active progress particles on trajectories
    const drawLiveDot = (sim, col, label) => {
      const sample = samplePolyline(sim.pts, state.progress);
      const mp = mapPt(sample);
      ctx.save();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(mp.x, mp.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = pal.bg;
      ctx.stroke();

      ctx.font = '700 11px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.fillText(label, mp.x, mp.y - 13);
      ctx.restore();
    };

    if (state.mode === 'diffusion' || state.mode === 'compare') {
      drawLiveDot(diffSim, pal.warning, en ? 'DDPM' : '传统扩散');
    }
    if (state.mode === 'flow' || state.mode === 'compare') {
      drawLiveDot(flowSim, aigcCol, en ? 'Flow' : '流匹配');
    }

    ctx.restore();

    // 4. Bottom In-Canvas KPI Summary Strip
    ctx.save();
    const bottomY = height - 18;
    const footerStr = en
      ? `Steps: ${state.steps}   |   CFG: ${state.cfg.toFixed(1)}   |   Flow Straightness: ${(flowSim.straightness * 100).toFixed(0)}%   |   Diffusion Straightness: ${(diffSim.straightness * 100).toFixed(0)}%`
      : `采样步数 Steps: ${state.steps}   ｜   引导强度 CFG: ${state.cfg.toFixed(1)}   ｜   流匹配直线度: ${(flowSim.straightness * 100).toFixed(0)}%   ｜   传统扩散直线度: ${(diffSim.straightness * 100).toFixed(0)}%`;
    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(footerStr, width / 2, bottomY);
    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    if (state.playing) {
      state.progress += dt * 0.28;
      if (state.progress >= 1) {
        state.progress = 1;
        state.playing = false;
        renderControls();
      } else {
        const range = controlsEl.querySelector('#dfm-prog-range');
        const label = controlsEl.querySelector('#dfm-prog-label');
        if (range) range.value = String(Math.round(state.progress * 100));
        if (label) label.textContent = `${Math.round(state.progress * 100)}% (${Math.round(state.progress * state.steps)}/${state.steps})`;
      }
      draw();
    }
    rafId = requestAnimationFrame(loop);
  }

  function applyPreset(key) {
    if (key === 'flux20') {
      Object.assign(state, { mode: 'flow', steps: 20, cfg: 3.5, curvature: 1.0, progress: 0.0, playing: true });
    } else if (key === 'compare8') {
      Object.assign(state, { mode: 'compare', steps: 8, cfg: 3.5, curvature: 1.2, progress: 0.0, playing: true });
    } else if (key === 'ddpm100') {
      Object.assign(state, { mode: 'diffusion', steps: 100, cfg: 4.5, curvature: 1.1, progress: 0.0, playing: true });
    } else if (key === 'cfg_burn') {
      Object.assign(state, { mode: 'flow', steps: 20, cfg: 11.2, curvature: 1.0, progress: 1.0, playing: false });
    } else if (key === 'overstep200') {
      Object.assign(state, { mode: 'flow', steps: 200, cfg: 3.5, curvature: 1.0, progress: 1.0, playing: false });
    }
    renderControls();
    draw();
  }

  function getInsightText(en, flowSim, diffSim) {
    if (state.cfg > 7.5) {
      return en
        ? `<strong>CFG Overshoot (${state.cfg.toFixed(1)}):</strong> Guidance pushes past Target x₁, frying saturation & contrast — just like cranking CFG too high in ComfyUI!`
        : `<strong>CFG 过冲过曝（${state.cfg.toFixed(1)}）：</strong>引导方向盘打得太死，轨迹直接冲过目标点 x₁，导致画面色彩发炸、对比度焦糊！`;
    }
    if (state.cfg < 1.8) {
      return en
        ? `<strong>Weak CFG (${state.cfg.toFixed(1)}):</strong> Prompt guidance is too faint, so the model stops short of Target x₁ and produces a washed-out image.`
        : `<strong>CFG 过弱偏题（${state.cfg.toFixed(1)}）：</strong>提示词路标太弱，AI 没走到目标点 x₁ 就停下，画面发灰模糊。`;
    }
    if (state.steps <= 12 && (state.mode === 'compare' || state.mode === 'diffusion')) {
      return en
        ? `<strong>Why Straight Paths Win at ${state.steps} Steps:</strong> Big Euler jumps fly off a curved Diffusion road (error ${(diffSim.landingErr * 100).toFixed(0)}%), while Flow Matching stays locked onto the straight line!`
        : `<strong>${state.steps} 步少步数对决：</strong>传统扩散在弯道上迈大步会直接冲出弯道（偏移 ${(diffSim.landingErr * 100).toFixed(0)}%），而流匹配沿着直线迈大步依然精准命中！`;
    }
    if (state.mode === 'flow' && state.steps >= 100) {
      return en
        ? `<strong>Diminishing Returns (${state.steps} Steps):</strong> Flow Matching already lands cleanly by ~20 steps; ${state.steps} steps burns 10× GPU time for virtually identical clarity!`
        : `<strong>步数溢出浪费（${state.steps} 步）：</strong>流匹配 20 步左右已精准抵达终点，硬拉到 ${state.steps} 步只是在原地耗费显卡时间，画质几乎零提升。`;
    }
    return en
      ? `<strong>Reverse Sculpting Intuition:</strong> Adding noise is effortless; generation trains AI to predict which noise to shave off step-by-step. Drag <b>z₀</b> on the right to test a new random seed!`
      : `<strong>逆向雕塑直觉：</strong>前向加噪 0 成本自动造题库；流匹配（FLUX.1 / Wan2.1）把「雪花→成图」拉成直道，20 步稳稳出图。试试拖动右侧 <b>z₀</b> 换个随机种子！`;
  }

  function renderControls() {
    const en = getLang() === 'en';
    const startNorm = { x: state.seedX, y: state.seedY };
    const endNorm = { x: 0.84, y: 0.24 };
    const flowSim = simulateTrajectory('flow', state.steps, startNorm, endNorm, state.curvature, state.cfg);
    const diffSim = simulateTrajectory('diffusion', state.steps, startNorm, endNorm, state.curvature, state.cfg);

    controlsEl.innerHTML = `
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Teaching Presets' : '经典 AIGC 教学情景'}</span>
          <button class="preset-btn" id="dfm-reset" type="button">↺ ${en ? 'Reset' : '重置'}</button>
        </div>
        <div class="preset-grid">
          <button class="preset-btn" data-preset="compare8" type="button">${en ? '① 8-Step Compare!' : '① 8步极速对比！'}</button>
          <button class="preset-btn" data-preset="flux20" type="button">${en ? '② FLUX.1 (20 Steps)' : '② FLUX.1 直道(20步)'}</button>
          <button class="preset-btn" data-preset="ddpm100" type="button">${en ? '③ Classic DDPM' : '③ 传统扩散弯路'}</button>
          <button class="preset-btn" data-preset="cfg_burn" type="button">${en ? '④ CFG Burn (11.2)' : '④ CFG过曝(11.2)'}</button>
          <button class="preset-btn" data-preset="overstep200" type="button">${en ? '⑤ 200-Step Waste' : '⑤ 200步算力浪费'}</button>
        </div>
      </div>

      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Engine & Target Artwork' : '生成引擎与目标画作'}</span>
          <button class="preset-btn" id="dfm-play" type="button">${state.playing ? (en ? '⏸ Pause' : '⏸ 暂停') : (en ? '▶ Play' : '▶ 自动去噪')}</button>
        </div>

        <div class="preset-grid">
          <button class="preset-btn ${state.mode === 'compare' ? 'active' : ''}" data-mode="compare" type="button">${en ? 'Split Compare' : '双轨对比'}</button>
          <button class="preset-btn ${state.mode === 'flow' ? 'active' : ''}" data-mode="flow" type="button">${en ? 'Flow Matching' : '流匹配(直)'}</button>
          <button class="preset-btn ${state.mode === 'diffusion' ? 'active' : ''}" data-mode="diffusion" type="button">${en ? 'Diffusion' : '传统扩散(弯)'}</button>
        </div>

        <div class="preset-grid" style="margin-top:6px;">
          ${Object.entries(ARTWORKS).map(([k, v]) => `
            <button class="preset-btn ${state.artwork === k ? 'active' : ''}" data-art="${k}" type="button">${en ? v.name.en : v.name.bi}</button>
          `).join('')}
        </div>

        <label class="toggle-switch-row" style="margin-top:8px;">
          <span>🧭 ${en ? 'Show Velocity Vector Field' : '显示潜空间速度方向场'}</span>
          <input type="checkbox" id="dfm-vec-toggle" ${state.showVectorField ? 'checked' : ''} />
        </label>
      </div>

      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'ComfyUI / Sampler Knobs' : '采样器核心参数旋钮'}</span>
          <span class="ctrl-sub">${en ? 'Drag or type' : '拖动或手输'}</span>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>🎞️ ${en ? 'Denoising Progress t' : '去噪雕刻进度 t'}</span>
            <span id="dfm-prog-label">${Math.round(state.progress * 100)}% (${Math.round(state.progress * state.steps)}/${state.steps})</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="dfm-prog-range" min="0" max="100" step="1" value="${Math.round(state.progress * 100)}" />
          </div>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>⚡ ${en ? 'Sampling Steps' : '采样步数 Steps'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="dfm-steps-range" min="4" max="200" step="1" value="${state.steps}" />
            <input type="number" class="ctrl-num-input" id="dfm-steps-num" min="4" max="200" step="1" value="${state.steps}" />
          </div>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>🎯 ${en ? 'Guidance Scale (CFG)' : '提示词引导强度 CFG'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="dfm-cfg-range" min="0.5" max="12" step="0.1" value="${state.cfg}" />
            <input type="number" class="ctrl-num-input" id="dfm-cfg-num" min="0.5" max="12" step="0.1" value="${state.cfg}" />
          </div>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>🌀 ${en ? 'Diffusion Path Curvature' : '传统扩散路径弯曲度'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="dfm-curv-range" min="0.2" max="1.6" step="0.05" value="${state.curvature}" />
            <input type="number" class="ctrl-num-input" id="dfm-curv-num" min="0.2" max="1.6" step="0.05" value="${state.curvature}" />
          </div>
        </div>
      </div>

      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Sampler Diagnostics' : '采样器误差与直觉诊断'}</span>
        </div>
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Flow Error' : '流匹配误差'}</div>
            <div class="kpi-value ${flowSim.landingErr > 0.15 ? 'danger' : 'success'}" id="dfm-kpi-flow">${(flowSim.landingErr * 100).toFixed(1)}%</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Diffusion Error' : '传统扩散误差'}</div>
            <div class="kpi-value ${diffSim.landingErr > 0.15 ? 'danger' : 'primary'}" id="dfm-kpi-diff">${(diffSim.landingErr * 100).toFixed(1)}%</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Flow Straightness' : '流匹配直线度'}</div>
            <div class="kpi-value primary" id="dfm-kpi-fs">${(flowSim.straightness * 100).toFixed(0)}%</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Diff Straightness' : '扩散直线度'}</div>
            <div class="kpi-value" id="dfm-kpi-ds">${(diffSim.straightness * 100).toFixed(0)}%</div>
          </div>
        </div>
        <div class="callout-box ${state.cfg > 7.5 ? 'danger' : (state.steps <= 12 ? 'warn' : 'success')}" id="dfm-callout">
          ${getInsightText(en, flowSim, diffSim)}
        </div>
      </div>
    `;

    controlsEl.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });
    controlsEl.querySelector('#dfm-reset').addEventListener('click', () => {
      Object.assign(state, DEFAULT_STATE);
      renderControls();
      draw();
    });
    controlsEl.querySelector('#dfm-play').addEventListener('click', () => {
      if (!state.playing && state.progress >= 0.99) state.progress = 0;
      state.playing = !state.playing;
      renderControls();
    });
    controlsEl.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.mode;
        renderControls();
        draw();
      });
    });
    controlsEl.querySelectorAll('[data-art]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.artwork = btn.dataset.art;
        renderControls();
        draw();
      });
    });
    controlsEl.querySelector('#dfm-vec-toggle').addEventListener('change', (e) => {
      state.showVectorField = e.target.checked;
      draw();
    });

    const progRange = controlsEl.querySelector('#dfm-prog-range');
    progRange.addEventListener('input', () => {
      state.playing = false;
      state.progress = parseFloat(progRange.value) / 100;
      renderControlsLite();
      draw();
    });

    const bindPair = (rSel, nSel, key, parseFn) => {
      const r = controlsEl.querySelector(rSel);
      const n = controlsEl.querySelector(nSel);
      if (!r || !n) return;
      const update = (val) => {
        const parsed = parseFn(val);
        if (!Number.isFinite(parsed)) return;
        state[key] = parsed;
        r.value = String(parsed);
        n.value = String(parsed);
        renderControlsLite();
        draw();
      };
      r.addEventListener('input', () => update(r.value));
      n.addEventListener('change', () => { update(n.value); renderControls(); });
    };

    bindPair('#dfm-steps-range', '#dfm-steps-num', 'steps', (v) => clamp(Math.round(parseFloat(v)), 4, 200));
    bindPair('#dfm-cfg-range', '#dfm-cfg-num', 'cfg', (v) => clamp(Math.round(parseFloat(v) * 10) / 10, 0.5, 12));
    bindPair('#dfm-curv-range', '#dfm-curv-num', 'curvature', (v) => clamp(parseFloat(v), 0.2, 1.6));
  }

  function renderControlsLite() {
    const en = getLang() === 'en';
    const startNorm = { x: state.seedX, y: state.seedY };
    const endNorm = { x: 0.84, y: 0.24 };
    const flowSim = simulateTrajectory('flow', state.steps, startNorm, endNorm, state.curvature, state.cfg);
    const diffSim = simulateTrajectory('diffusion', state.steps, startNorm, endNorm, state.curvature, state.cfg);

    const lbl = controlsEl.querySelector('#dfm-prog-label');
    if (lbl) lbl.textContent = `${Math.round(state.progress * 100)}% (${Math.round(state.progress * state.steps)}/${state.steps})`;
    const kf = controlsEl.querySelector('#dfm-kpi-flow');
    if (kf) kf.textContent = `${(flowSim.landingErr * 100).toFixed(1)}%`;
    const kd = controlsEl.querySelector('#dfm-kpi-diff');
    if (kd) kd.textContent = `${(diffSim.landingErr * 100).toFixed(1)}%`;
    const kfs = controlsEl.querySelector('#dfm-kpi-fs');
    if (kfs) kfs.textContent = `${(flowSim.straightness * 100).toFixed(0)}%`;
    const kds = controlsEl.querySelector('#dfm-kpi-ds');
    if (kds) kds.textContent = `${(diffSim.straightness * 100).toFixed(0)}%`;
    const co = controlsEl.querySelector('#dfm-callout');
    if (co) co.innerHTML = getInsightText(en, flowSim, diffSim);
  }

  renderControls();
  resize();
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => ({ ...state }),
    setState: (next) => {
      Object.assign(state, DEFAULT_STATE, next || {});
      renderControls();
      draw();
    },
    onEnvChange: () => {
      renderControls();
      draw();
    },
    onResize: resize,
    onKeyDown: (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!state.playing && state.progress >= 0.99) state.progress = 0;
        state.playing = !state.playing;
        renderControls();
      } else if (e.key.toLowerCase() === 'r') {
        Object.assign(state, DEFAULT_STATE);
        renderControls();
        draw();
      }
    },
    destroy: () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
  };
}
