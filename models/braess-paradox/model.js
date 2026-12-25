// models/braess-paradox/model.js
// Deep Interactive Lab: Braess's Paradox, Wardrop Equilibria, Price of Anarchy & Pigouvian Toll

import { getPalette, getLang, t } from '../../core/theme-i18n.js';

const DEFAULT_STATE = {
  bridgeOpen: false,
  totalCars: 4000,
  narrowSlope: 1.0,    // minutes per 100 cars on narrow bridges
  highwayTime: 45,     // constant minutes on wide highways
  bridgeToll: 0,       // travel time + Pigouvian toll equivalent on new bridge (minutes)
  routingMode: 'nash', // 'nash' | 'opt' | 'manual'
  manualZShare: 1.0,   // fraction of cars taking Z-shortcut when manual & bridgeOpen
  manualNorthShare: 0.5, // fraction of remaining cars taking North vs South
  playing: true,
};

function solveNetwork(st) {
  const N = st.totalCars;
  const a = st.narrowSlope;
  const C = st.highwayTime;
  const tau = st.bridgeToll;

  // Baseline: No Bridge (symmetric split)
  const noBridgeTime = a * (N / 200) + C;

  // Nash Equilibrium (with bridge if open)
  let neZ = 0, neN = N / 2, neS = N / 2;
  if (st.bridgeOpen) {
    if (a * (N / 100) + tau <= C) {
      neZ = N; neN = 0; neS = 0;
    } else if (a * (N / 200) + tau >= C) {
      neZ = 0; neN = N / 2; neS = N / 2;
    } else {
      neZ = Math.max(0, Math.min(N, (200 * (C - tau)) / a - N));
      neN = (N - neZ) / 2;
      neS = (N - neZ) / 2;
    }
  }

  // Social Optimum (with bridge if open)
  let optZ = 0, optN = N / 2, optS = N / 2;
  if (st.bridgeOpen) {
    optZ = Math.max(0, Math.min(N, (100 * (C - tau)) / a - N));
    optN = (N - optZ) / 2;
    optS = (N - optZ) / 2;
  }

  // Active allocation
  let fN, fS, fZ;
  if (!st.bridgeOpen) {
    if (st.routingMode === 'manual') {
      fZ = 0;
      fN = Math.round(N * st.manualNorthShare);
      fS = N - fN;
    } else {
      fZ = 0; fN = N / 2; fS = N / 2;
    }
  } else if (st.routingMode === 'nash') {
    fN = neN; fS = neS; fZ = neZ;
  } else if (st.routingMode === 'opt') {
    fN = optN; fS = optS; fZ = optZ;
  } else {
    fZ = Math.round(N * st.manualZShare);
    const rem = N - fZ;
    fN = Math.round(rem * st.manualNorthShare);
    fS = rem - fN;
  }

  const evalFlow = (fn, fs, fz) => {
    const fNW = fn + fz;
    const fNE = fn;
    const fSW = fs;
    const fSE = fs + fz;
    const fBr = fz;

    const tNW = a * (fNW / 100);
    const tNE = C;
    const tSW = C;
    const tSE = a * (fSE / 100);
    const tBr = tau;

    const pathN = tNW + tNE;
    const pathS = tSW + tSE;
    const pathZ = tNW + tBr + tSE;

    const totalLatency = fn * pathN + fs * pathS + fz * pathZ;
    const avgTime = N > 0 ? totalLatency / N : 0;

    return { fNW, fNE, fSW, fSE, fBr, tNW, tNE, tSW, tSE, tBr, pathN, pathS, pathZ, avgTime };
  };

  const active = evalFlow(fN, fS, fZ);
  const neEval = evalFlow(neN, neS, neZ);
  const optEval = evalFlow(optN, optS, optZ);

  const poa = optEval.avgTime > 0 ? neEval.avgTime / optEval.avgTime : 1;
  const deltaVsNoBridge = active.avgTime - noBridgeTime;
  const paradoxMinN = Math.max(0, (200 * (C - tau)) / (3 * a));
  const paradoxMaxN = Math.max(0, (200 * (C - tau)) / a);
  const paradoxActive = st.bridgeOpen && neEval.avgTime > noBridgeTime + 0.05;

  return {
    ...active,
    fN, fS, fZ,
    noBridgeTime,
    neAvg: neEval.avgTime,
    optAvg: optEval.avgTime,
    poa,
    deltaVsNoBridge,
    paradoxMinN,
    paradoxMaxN,
    paradoxActive,
  };
}

function fmt1(n) {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function createModel({ stageEl, controlsEl, toast }) {
  const state = { ...DEFAULT_STATE };

  // Build canvas stage
  stageEl.innerHTML = `<canvas class="braess-canvas" style="width:100%;height:100%;display:block;cursor:pointer;"></canvas>`;
  const canvas = stageEl.querySelector('canvas');
  const ctx = canvas.getContext('2d');

  // Particle system for smooth animated car flows
  const particles = [];
  for (let i = 0; i < 64; i++) {
    particles.push({
      lane: i % 5, // 0:NW, 1:NE, 2:SW, 3:SE, 4:Bridge
      t: Math.random(),
      jitter: (Math.random() - 0.5) * 6,
    });
  }

  let width = 800;
  let height = 500;
  let dpr = Math.min(window.devicePixelRatio || 2, 2.5);
  let rafId = null;
  let lastTs = performance.now();
  let bridgeHitBox = null;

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
    draw(0);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(stageEl);

  // Click directly on center bridge on canvas to build/demolish!
  canvas.addEventListener('click', (e) => {
    if (!bridgeHitBox) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (e.clientX - rect.left) * (width / rect.width);
    const y = (e.clientY - rect.top) * (height / rect.height);
    if (x >= bridgeHitBox.x && x <= bridgeHitBox.x + bridgeHitBox.w &&
        y >= bridgeHitBox.y && y <= bridgeHitBox.y + bridgeHitBox.h) {
      state.bridgeOpen = !state.bridgeOpen;
      renderControls();
      toast(state.bridgeOpen
        ? (getLang() === 'en' ? 'Shortcut Bridge Built!' : '已修建免费跨江新桥！观察车流变化')
        : (getLang() === 'en' ? 'Shortcut Bridge Demolished!' : '已拆除跨江新桥！'));
    }
  });

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function roadColor(flow, maxRef, isCongestible, pal) {
    if (flow <= 1) return pal.muted;
    if (!isCongestible) return pal.primary;
    const ratio = flow / Math.max(1, maxRef);
    if (ratio >= 0.82) return pal.danger;
    if (ratio >= 0.52) return pal.warning;
    return pal.primary;
  }

  function drawArrowHead(x1, y1, x2, y2, color, size = 10) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const tipX = x2 - Math.cos(angle) * 26;
    const tipY = y2 - Math.sin(angle) * 26;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - size * Math.cos(angle - 0.45), tipY - size * Math.sin(angle - 0.45));
    ctx.lineTo(tipX - size * Math.cos(angle + 0.45), tipY - size * Math.sin(angle + 0.45));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function draw(dt) {
    const pal = getPalette();
    const en = getLang() === 'en';
    const res = solveNetwork(state);

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, width, height);

    // Responsive coordinate frame
    const padX = Math.max(54, width * 0.11);
    const topHudH = 74;
    const botHudH = 66;
    const cy = topHudH + (height - topHudH - botHudH) * 0.5;
    const spanY = Math.min((height - topHudH - botHudH) * 0.38, 175);
    const leftX = padX;
    const rightX = width - padX;
    const midX = (leftX + rightX) * 0.5;

    const S = { x: leftX, y: cy };
    const A = { x: midX, y: cy - spanY };
    const B = { x: midX, y: cy + spanY };
    const T = { x: rightX, y: cy };

    // Top HUD Banner (rendered on canvas so clean recordings always show live metrics!)
    const pillText = !state.bridgeOpen
      ? (en ? `No Bridge · Commute: ${fmt1(res.avgTime)} min` : `没修新桥 · 平均耗时 ${fmt1(res.avgTime)} 分钟`)
      : res.deltaVsNoBridge > 0.1
        ? (en ? `PARADOX ACTIVE · ${fmt1(res.avgTime)} min (+${fmt1(res.deltaVsNoBridge)} min slower!)` : `布雷斯悖论触发 · ${fmt1(res.avgTime)} 分钟（慢了 +${fmt1(res.deltaVsNoBridge)} 分钟！）`)
        : res.deltaVsNoBridge < -0.1
          ? (en ? `Bridge Helps · ${fmt1(res.avgTime)} min (${fmt1(res.deltaVsNoBridge)} min faster)` : `新桥提速 · ${fmt1(res.avgTime)} 分钟（快了 ${fmt1(-res.deltaVsNoBridge)} 分钟）`)
          : (en ? `Bridge Open · ${fmt1(res.avgTime)} min (No Change)` : `新桥已通车 · ${fmt1(res.avgTime)} 分钟（耗时持平）`);

    ctx.save();
    ctx.font = '700 14px -apple-system, "PingFang SC", sans-serif';
    const badgeW = Math.min(width - 36, ctx.measureText(pillText).width + 34);
    const badgeX = (width - badgeW) / 2;
    const badgeY = 16;
    const badgeColor = res.deltaVsNoBridge > 0.1 ? pal.danger : (res.deltaVsNoBridge < -0.1 ? pal.success : pal.primary);

    drawRoundedRect(badgeX, badgeY, badgeW, 34, 17);
    ctx.fillStyle = pal.card;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = badgeColor;
    ctx.stroke();

    ctx.fillStyle = badgeColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, width / 2, badgeY + 17);

    // Subtle mode subtitle
    const modeSub = state.routingMode === 'nash'
      ? (en ? 'Mode: Selfish Nash Equilibrium (Click center bridge to toggle)' : '当前模式：自私纳什均衡（可直接点击中间大桥建桥/拆桥）')
      : state.routingMode === 'opt'
        ? (en ? 'Mode: Central Planner Social Optimum' : '当前模式：上帝视角·社会最优分流')
        : (en ? 'Mode: Manual Split Sandbox' : '当前模式：手动分流沙盒');
    ctx.font = '600 11.5px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.fillText(modeSub, width / 2, badgeY + 48);
    ctx.restore();

    // Segment definitions
    const segments = [
      { id: 'NW', from: S, to: A, flow: res.fNW, time: res.tNW, wide: false, active: res.fNW > 0 },
      { id: 'NE', from: A, to: T, flow: res.fNE, time: res.tNE, wide: true, active: res.fNE > 0 },
      { id: 'SW', from: S, to: B, flow: res.fSW, time: res.tSW, wide: true, active: res.fSW > 0 },
      { id: 'SE', from: B, to: T, flow: res.fSE, time: res.tSE, wide: false, active: res.fSE > 0 },
      { id: 'BR', from: A, to: B, flow: res.fBr, time: res.tBr, wide: false, active: state.bridgeOpen && res.fBr > 0, isBridge: true },
    ];

    // Draw base road tracks
    segments.forEach((seg) => {
      if (seg.isBridge) {
        ctx.save();
        if (!state.bridgeOpen) {
          ctx.setLineDash([7, 7]);
          ctx.strokeStyle = pal.cardBorder;
          ctx.lineWidth = 3;
        } else {
          ctx.strokeStyle = res.fBr > 0 ? pal.warning : pal.cardBorder;
          ctx.lineWidth = 14;
          ctx.globalAlpha = 0.25;
        }
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(seg.from.x, seg.from.y);
        ctx.lineTo(seg.to.x, seg.to.y);
        ctx.stroke();
        ctx.restore();

        if (state.bridgeOpen) {
          ctx.save();
          ctx.strokeStyle = res.fBr > 0 ? pal.warning : pal.muted;
          ctx.lineWidth = res.fBr > 0 ? 5 : 3;
          ctx.beginPath();
          ctx.moveTo(seg.from.x, seg.from.y);
          ctx.lineTo(seg.to.x, seg.to.y);
          ctx.stroke();
          drawArrowHead(seg.from.x, seg.from.y, seg.to.x, seg.to.y, res.fBr > 0 ? pal.warning : pal.muted, 11);
          ctx.restore();
        }
        return;
      }

      const col = roadColor(seg.flow, state.totalCars, !seg.wide, pal);
      // Outer road bed
      ctx.save();
      ctx.strokeStyle = pal.roadTrack;
      ctx.lineWidth = seg.wide ? 18 : 11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(seg.from.x, seg.from.y);
      ctx.lineTo(seg.to.x, seg.to.y);
      ctx.stroke();

      // Active colored flow line
      ctx.strokeStyle = col;
      ctx.globalAlpha = seg.flow > 0 ? 0.92 : 0.25;
      ctx.lineWidth = seg.flow > 0 ? (seg.wide ? 5 : 5.5) : 2.5;
      ctx.beginPath();
      ctx.moveTo(seg.from.x, seg.from.y);
      ctx.lineTo(seg.to.x, seg.to.y);
      ctx.stroke();
      ctx.restore();

      if (seg.flow > 0) {
        drawArrowHead(seg.from.x, seg.from.y, seg.to.x, seg.to.y, col, 10);
      }
    });

    // Update & render moving car particles
    particles.forEach((p, idx) => {
      const seg = segments[p.lane];
      if (!seg || seg.flow <= 1 || (seg.isBridge && !state.bridgeOpen)) return;

      // Only show proportional count of particles per segment
      const maxParticlesOnLane = Math.max(2, Math.round((seg.flow / Math.max(1, state.totalCars)) * 13));
      const rankInLane = Math.floor(idx / 5);
      if (rankInLane >= maxParticlesOnLane) return;

      // Speed inversely scales with travel time (congested = crawls!)
      const speed = seg.isBridge ? 0.55 : Math.max(0.11, 0.52 - (seg.time / 110));
      if (state.playing && dt > 0) {
        p.t = (p.t + speed * dt) % 1;
      }

      const px = seg.from.x + (seg.to.x - seg.from.x) * p.t;
      const py = seg.from.y + (seg.to.y - seg.from.y) * p.t;
      const dx = seg.to.x - seg.from.x;
      const dy = seg.to.y - seg.from.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const j = seg.wide ? p.jitter : p.jitter * 0.45;

      const col = seg.isBridge ? pal.warning : roadColor(seg.flow, state.totalCars, !seg.wide, pal);
      ctx.save();
      ctx.fillStyle = pal.bg;
      ctx.beginPath();
      ctx.arc(px + nx * j, py + ny * j, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px + nx * j, py + ny * j, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Road label cards (cleanly offset outside the diamond edges)
    const drawEdgeCard = (cx, cyCard, title, sub, accent, dashed = false) => {
      ctx.save();
      ctx.font = '700 12.5px -apple-system, "PingFang SC", sans-serif';
      const w1 = ctx.measureText(title).width;
      ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
      const w2 = ctx.measureText(sub).width;
      const cw = Math.max(w1, w2) + 24;
      const ch = 44;
      const rx = cx - cw / 2;
      const ry = cyCard - ch / 2;

      drawRoundedRect(rx, ry, cw, ch, 10);
      ctx.fillStyle = pal.card;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = accent;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = pal.text;
      ctx.fillText(title, cx, ry + 15);

      ctx.font = '700 11.5px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(sub, cx, ry + 32);
      ctx.restore();
      return { x: rx, y: ry, w: cw, h: ch };
    };

    const nwCol = roadColor(res.fNW, state.totalCars, true, pal);
    const seCol = roadColor(res.fSE, state.totalCars, true, pal);
    const neCol = res.fNE > 0 ? pal.primary : pal.muted;
    const swCol = res.fSW > 0 ? pal.primary : pal.muted;

    drawEdgeCard(
      (S.x + A.x) / 2 - 42,
      (S.y + A.y) / 2 - 34,
      en ? 'North Narrow Bridge' : '北窄桥（易堵）',
      en ? `${Math.round(res.fNW)} cars · ${fmt1(res.tNW)} min` : `${Math.round(res.fNW)} 辆 · ${fmt1(res.tNW)} 分钟`,
      nwCol
    );
    drawEdgeCard(
      (A.x + T.x) / 2 + 42,
      (A.y + T.y) / 2 - 34,
      en ? 'North Wide Highway' : '北宽高速（恒定）',
      en ? `${Math.round(res.fNE)} cars · ${fmt1(res.tNE)} min` : `${Math.round(res.fNE)} 辆 · ${fmt1(res.tNE)} 分钟`,
      neCol
    );
    drawEdgeCard(
      (S.x + B.x) / 2 - 42,
      (S.y + B.y) / 2 + 36,
      en ? 'South Wide Highway' : '南宽高速（恒定）',
      en ? `${Math.round(res.fSW)} cars · ${fmt1(res.tSW)} min` : `${Math.round(res.fSW)} 辆 · ${fmt1(res.tSW)} 分钟`,
      swCol
    );
    drawEdgeCard(
      (B.x + T.x) / 2 + 42,
      (B.y + T.y) / 2 + 36,
      en ? 'South Narrow Bridge' : '南窄桥（易堵）',
      en ? `${Math.round(res.fSE)} cars · ${fmt1(res.tSE)} min` : `${Math.round(res.fSE)} 辆 · ${fmt1(res.tSE)} 分钟`,
      seCol
    );

    // Center Bridge interactive badge (click to toggle)
    bridgeHitBox = drawEdgeCard(
      midX,
      cy,
      !state.bridgeOpen
        ? (en ? 'No Bridge (Click to Build)' : '未修新桥（点此建桥）')
        : (state.bridgeToll > 0
          ? (en ? `Shortcut Bridge (Toll τ=${fmt1(state.bridgeToll)})` : `新桥（庇古费 τ=${fmt1(state.bridgeToll)}分）`)
          : (en ? 'Free Shortcut Bridge ↓' : '免费跨江新桥 ↓')),
      !state.bridgeOpen
        ? (en ? 'North & South disconnected' : '南北互不连通')
        : (en ? `${Math.round(res.fBr)} cars · ${fmt1(res.tBr)} min` : `${Math.round(res.fBr)} 辆经过 · ${fmt1(res.tBr)} 分钟`),
      state.bridgeOpen ? (res.fBr > 0 ? pal.warning : pal.muted) : pal.muted,
      !state.bridgeOpen
    );

    // Draw 4 Network Nodes
    const drawNode = (pt, title, sub, highlight) => {
      ctx.save();
      const nw = sub ? 104 : 96;
      const nh = sub ? 52 : 38;
      drawRoundedRect(pt.x - nw / 2, pt.y - nh / 2, nw, nh, 12);
      ctx.fillStyle = pal.card;
      ctx.fill();
      ctx.lineWidth = highlight ? 2.2 : 1.5;
      ctx.strokeStyle = highlight ? pal.primary : pal.cardBorder;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 13px -apple-system, "PingFang SC", sans-serif';
      ctx.fillStyle = pal.text;
      ctx.fillText(title, pt.x, sub ? pt.y - 8 : pt.y);

      if (sub) {
        ctx.font = '600 11.5px -apple-system, "PingFang SC", sans-serif';
        ctx.fillStyle = pal.muted;
        ctx.fillText(sub, pt.x, pt.y + 11);
      }
      ctx.restore();
    };

    drawNode(S, en ? 'Home (S)' : '城西的家', en ? `${state.totalCars} cars` : `${state.totalCars} 辆出发`, true);
    drawNode(A, en ? 'North Hub (A)' : '北中转点', null, false);
    drawNode(B, en ? 'South Hub (B)' : '南中转点', null, false);
    drawNode(T, en ? 'Office (T)' : '城东公司', en ? 'Destination' : '终点', true);

    // Bottom Path Cost Summary Strip (on canvas)
    ctx.save();
    const stripY = height - 42;
    const summaryStr = state.bridgeOpen
      ? (en
        ? `North: ${fmt1(res.pathN)}m (${Math.round(res.fN)})   |   Z-Shortcut: ${fmt1(res.pathZ)}m (${Math.round(res.fZ)})   |   South: ${fmt1(res.pathS)}m (${Math.round(res.fS)})   |   PoA: ${res.poa.toFixed(2)}×`
        : `北路: ${fmt1(res.pathN)}分 (${Math.round(res.fN)}辆)   ｜   Z字捷径: ${fmt1(res.pathZ)}分 (${Math.round(res.fZ)}辆)   ｜   南路: ${fmt1(res.pathS)}分 (${Math.round(res.fS)}辆)   ｜   PoA: ${res.poa.toFixed(2)}×`)
      : (en
        ? `North: ${fmt1(res.pathN)}m (${Math.round(res.fN)})   |   South: ${fmt1(res.pathS)}m (${Math.round(res.fS)})   |   No-Bridge Baseline: ${fmt1(res.noBridgeTime)} min`
        : `北路: ${fmt1(res.pathN)}分 (${Math.round(res.fN)}辆)   ｜   南路: ${fmt1(res.pathS)}分 (${Math.round(res.fS)}辆)   ｜   无桥基准: ${fmt1(res.noBridgeTime)} 分钟`);
    ctx.font = '700 12px -apple-system, "PingFang SC", sans-serif';
    ctx.fillStyle = pal.muted;
    ctx.textAlign = 'center';
    ctx.fillText(summaryStr, width / 2, stripY + 14);
    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    draw(dt);
    rafId = requestAnimationFrame(loop);
  }

  function applyPreset(key) {
    if (key === 'classic') {
      Object.assign(state, { bridgeOpen: true, totalCars: 4000, narrowSlope: 1.0, highwayTime: 45, bridgeToll: 0, routingMode: 'nash' });
    } else if (key === 'baseline') {
      Object.assign(state, { bridgeOpen: false, totalCars: 4000, narrowSlope: 1.0, highwayTime: 45, bridgeToll: 0, routingMode: 'nash' });
    } else if (key === 'weekend') {
      Object.assign(state, { bridgeOpen: true, totalCars: 1000, narrowSlope: 1.0, highwayTime: 45, bridgeToll: 0, routingMode: 'nash' });
    } else if (key === 'toll') {
      Object.assign(state, { bridgeOpen: true, totalCars: 4000, narrowSlope: 1.0, highwayTime: 45, bridgeToll: 25, routingMode: 'nash' });
    } else if (key === 'opt') {
      Object.assign(state, { bridgeOpen: true, totalCars: 4000, narrowSlope: 1.0, highwayTime: 45, bridgeToll: 0, routingMode: 'opt' });
    }
    renderControls();
  }

  function renderControls() {
    const en = getLang() === 'en';
    const res = solveNetwork(state);

    // Compute defection incentive text for teaching
    let insightHtml = '';
    if (!state.bridgeOpen) {
      insightHtml = en
        ? `<strong>Balanced Equilibrium:</strong> Traffic splits symmetrically (${Math.round(res.fN)} / ${Math.round(res.fS)}). Every driver takes <b>${fmt1(res.avgTime)} min</b>.`
        : `<strong>对称均衡：</strong>南北各走一半，全员稳稳 <b>${fmt1(res.avgTime)} 分钟</b>。试着打开「跨江新桥」看看会发生什么！`;
    } else if (state.routingMode === 'manual') {
      const bestAlt = Math.min(res.pathN, res.pathS, res.pathZ);
      const bestName = bestAlt === res.pathZ
        ? (en ? 'Z-Shortcut' : 'Z字捷径')
        : (bestAlt === res.pathN ? (en ? 'North Route' : '北路') : (en ? 'South Route' : '南路'));
      insightHtml = en
        ? `<strong>Single-Driver Incentive:</strong> Fastest route right now is <b>${bestName} (${fmt1(bestAlt)} min)</b>. Selfish drivers will keep switching until all used paths equalize.`
        : `<strong>单车偏离动机：</strong>当前最快路线是 <b>${bestName}（${fmt1(bestAlt)} 分钟）</b>。只要有更快的路线，理性司机就会不断跳槽，直到收敛到纳什均衡！`;
    } else if (res.paradoxActive) {
      const defectTime = Math.min(res.pathN, res.pathS);
      insightHtml = en
        ? `<strong>Paradox Trap Locked!</strong> Everyone spends <b>${fmt1(res.avgTime)} min</b> (+${fmt1(res.deltaVsNoBridge)}m slower than without the bridge). Yet any single driver switching back faces <b>${fmt1(defectTime)} min</b> — nobody dares quit first!`
        : `<strong>全员锁死陷阱！</strong>全员变成 <b>${fmt1(res.avgTime)} 分钟</b>（比没桥慢 ${fmt1(res.deltaVsNoBridge)} 分钟），但此时谁独自退回宽高速都要 <b>${fmt1(defectTime)} 分钟</b>，谁也不敢先退！`;
    } else if (state.bridgeToll > 0 && state.totalCars > (200 * state.highwayTime) / (3 * state.narrowSlope)) {
      insightHtml = en
        ? `<strong>Pigouvian Toll Works!</strong> Charging τ = ${fmt1(state.bridgeToll)} min friction internalizes the congestion externality and cures Braess's Paradox.`
        : `<strong>庇古拥堵费破局！</strong>给新桥加收 τ = ${fmt1(state.bridgeToll)} 分钟等效通行费，成功劝退踩踏车流，全城恢复顺畅！`;
    } else {
      insightHtml = en
        ? `<strong>No Paradox Regime:</strong> At N = ${state.totalCars}, traffic is below the paradox threshold (N > ${Math.round(res.paradoxMinN)}), so the new bridge genuinely saves time!`
        : `<strong>未触发悖论区间：</strong>当前总车流 ${state.totalCars} 辆低于临界阈值（>${Math.round(res.paradoxMinN)} 辆），此时新桥确实能提速！`;
    }

    controlsEl.innerHTML = `
      <!-- Quick Presets -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Scenario Presets' : '经典教学情景一键切换'}</span>
          <button class="preset-btn" id="bp-reset" type="button">↺ ${en ? 'Reset' : '重置'}</button>
        </div>
        <div class="preset-grid">
          <button class="preset-btn" data-preset="baseline" type="button">${en ? '① No Bridge (65m)' : '① 无桥基准 (65分)'}</button>
          <button class="preset-btn" data-preset="classic" type="button">${en ? '② Paradox (80m!)' : '② 经典悖论 (80分!)'}</button>
          <button class="preset-btn" data-preset="weekend" type="button">${en ? '③ Weekend 1000 Cars' : '③ 周末1000车 (不堵)'}</button>
          <button class="preset-btn" data-preset="toll" type="button">${en ? '④ Pigouvian Toll' : '④ 庇古收费破局'}</button>
          <button class="preset-btn" data-preset="opt" type="button">${en ? '⑤ Social Optimum' : '⑤ 上帝视角最优'}</button>
        </div>
      </div>

      <!-- Bridge & Routing Mode -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Network Topology & Routing' : '路网开关与博弈模式'}</span>
          <button class="preset-btn" id="bp-play" type="button">${state.playing ? (en ? '⏸ Pause' : '⏸ 暂停车流') : (en ? '▶ Play' : '▶ 播放车流')}</button>
        </div>

        <label class="toggle-switch-row">
          <span>🌉 ${en ? 'Build Center Shortcut Bridge (A → B)' : '修建中央跨江新桥（北 ↓ 南）'}</span>
          <input type="checkbox" id="bp-bridge-toggle" ${state.bridgeOpen ? 'checked' : ''} />
        </label>

        <div class="preset-grid">
          <button class="preset-btn ${state.routingMode === 'nash' ? 'active' : ''}" data-rmode="nash" type="button">${en ? 'Nash Equilibrium' : '纳什均衡'}</button>
          <button class="preset-btn ${state.routingMode === 'opt' ? 'active' : ''}" data-rmode="opt" type="button">${en ? 'Social Optimum' : '社会最优'}</button>
          <button class="preset-btn ${state.routingMode === 'manual' ? 'active' : ''}" data-rmode="manual" type="button">${en ? 'Manual Sandbox' : '手动分流'}</button>
        </div>

        ${state.routingMode === 'manual' ? `
          ${state.bridgeOpen ? `
            <div class="ctrl-row">
              <div class="ctrl-label-line">
                <span>${en ? 'Z-Shortcut Share' : '走 Z 字新桥车流占比'}</span>
                <span>${Math.round(state.manualZShare * 100)}% (${Math.round(res.fZ)})</span>
              </div>
              <div class="ctrl-slider-line">
                <input type="range" id="bp-man-z" min="0" max="1" step="0.01" value="${state.manualZShare}" />
              </div>
            </div>
          ` : ''}
          <div class="ctrl-row">
            <div class="ctrl-label-line">
              <span>${en ? 'Remaining North / South Split' : '剩余车流北路占比'}</span>
              <span>${Math.round(state.manualNorthShare * 100)}% / ${Math.round((1 - state.manualNorthShare) * 100)}%</span>
            </div>
            <div class="ctrl-slider-line">
              <input type="range" id="bp-man-n" min="0" max="1" step="0.01" value="${state.manualNorthShare}" />
            </div>
          </div>
        ` : ''}
      </div>

      <!-- Parameters Studio -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Network Parameters' : '全参数自由操控'}</span>
          <span class="ctrl-sub">${en ? 'Drag or type' : '拖动或手输'}</span>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>🚗 ${en ? 'Total Traffic (N)' : '总车流量 N（辆）'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="bp-cars-range" min="500" max="6000" step="100" value="${state.totalCars}" />
            <input type="number" class="ctrl-num-input" id="bp-cars-num" min="100" max="12000" step="100" value="${state.totalCars}" />
          </div>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>💰 ${en ? 'New Bridge Toll / Time (τ min)' : '新桥耗时 / 庇古拥堵费 τ（分）'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="bp-toll-range" min="0" max="45" step="1" value="${state.bridgeToll}" />
            <input type="number" class="ctrl-num-input" id="bp-toll-num" min="0" max="90" step="1" value="${state.bridgeToll}" />
          </div>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>🛣️ ${en ? 'Wide Highway Time (C min)' : '宽高速固定耗时 C（分）'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="bp-hw-range" min="15" max="90" step="1" value="${state.highwayTime}" />
            <input type="number" class="ctrl-num-input" id="bp-hw-num" min="5" max="120" step="1" value="${state.highwayTime}" />
          </div>
        </div>

        <div class="ctrl-row">
          <div class="ctrl-label-line">
            <span>⚠️ ${en ? 'Narrow Bridge Slope (min / 100 cars)' : '窄桥拥堵率（每100车增加分钟）'}</span>
          </div>
          <div class="ctrl-slider-line">
            <input type="range" id="bp-slope-range" min="0.2" max="2.5" step="0.1" value="${state.narrowSlope}" />
            <input type="number" class="ctrl-num-input" id="bp-slope-num" min="0.1" max="5" step="0.1" value="${state.narrowSlope}" />
          </div>
        </div>
      </div>

      <!-- KPI & Economics Readout -->
      <div class="ctrl-card">
        <div class="ctrl-card-title">
          <span>${en ? 'Equilibrium Diagnostics' : '博弈均衡与无政府代价诊断'}</span>
        </div>
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Avg Commute' : '当前人均耗时'}</div>
            <div class="kpi-value ${res.deltaVsNoBridge > 0.1 ? 'danger' : (res.deltaVsNoBridge < -0.1 ? 'success' : 'primary')}">${fmt1(res.avgTime)} m</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'vs No Bridge' : '相比修桥前'}</div>
            <div class="kpi-value ${res.deltaVsNoBridge > 0.1 ? 'danger' : (res.deltaVsNoBridge < -0.1 ? 'success' : '')}">${res.deltaVsNoBridge >= 0 ? '+' : ''}${fmt1(res.deltaVsNoBridge)} m</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Price of Anarchy' : '无政府代价 PoA'}</div>
            <div class="kpi-value primary">${res.poa.toFixed(3)}×</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${en ? 'Paradox Window' : '悖论触发车流'}</div>
            <div class="kpi-value" style="font-size:13px;">${Math.round(res.paradoxMinN)}–${Math.round(res.paradoxMaxN)}</div>
          </div>
        </div>
        <div class="callout-box ${res.paradoxActive ? 'danger' : (res.deltaVsNoBridge < -0.1 ? 'success' : 'warn')}">
          ${insightHtml}
        </div>
      </div>
    `;

    // Wire events
    controlsEl.querySelectorAll('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });
    controlsEl.querySelector('#bp-reset').addEventListener('click', () => {
      Object.assign(state, DEFAULT_STATE);
      renderControls();
    });
    controlsEl.querySelector('#bp-play').addEventListener('click', () => {
      state.playing = !state.playing;
      renderControls();
    });
    controlsEl.querySelector('#bp-bridge-toggle').addEventListener('change', (e) => {
      state.bridgeOpen = e.target.checked;
      renderControls();
    });
    controlsEl.querySelectorAll('[data-rmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.routingMode = btn.dataset.rmode;
        renderControls();
      });
    });

    const bindPair = (rangeId, numId, key, parseFn) => {
      const r = controlsEl.querySelector(rangeId);
      const n = controlsEl.querySelector(numId);
      if (!r || !n) return;
      const onChange = (val) => {
        const parsed = parseFn(val);
        if (!Number.isFinite(parsed)) return;
        state[key] = parsed;
        r.value = String(parsed);
        n.value = String(parsed);
        // Lightweight refresh of readouts without losing slider focus
        renderControlsLite();
      };
      r.addEventListener('input', () => onChange(r.value));
      n.addEventListener('change', () => { onChange(n.value); renderControls(); });
    };

    bindPair('#bp-cars-range', '#bp-cars-num', 'totalCars', (v) => Math.max(100, Math.round(parseFloat(v))));
    bindPair('#bp-toll-range', '#bp-toll-num', 'bridgeToll', (v) => Math.max(0, parseFloat(v)));
    bindPair('#bp-hw-range', '#bp-hw-num', 'highwayTime', (v) => Math.max(5, parseFloat(v)));
    bindPair('#bp-slope-range', '#bp-slope-num', 'narrowSlope', (v) => Math.max(0.1, parseFloat(v)));

    const manZ = controlsEl.querySelector('#bp-man-z');
    if (manZ) manZ.addEventListener('input', () => { state.manualZShare = parseFloat(manZ.value); renderControlsLite(); });
    const manN = controlsEl.querySelector('#bp-man-n');
    if (manN) manN.addEventListener('input', () => { state.manualNorthShare = parseFloat(manN.value); renderControlsLite(); });
  }

  function renderControlsLite() {
    // Re-render full controls when not dragging, or update KPI values smoothly in place
    const en = getLang() === 'en';
    const res = solveNetwork(state);
    const kpis = controlsEl.querySelectorAll('.kpi-value');
    if (kpis.length >= 4) {
      kpis[0].textContent = `${fmt1(res.avgTime)} m`;
      kpis[1].textContent = `${res.deltaVsNoBridge >= 0 ? '+' : ''}${fmt1(res.deltaVsNoBridge)} m`;
      kpis[2].textContent = `${res.poa.toFixed(3)}×`;
      kpis[3].textContent = `${Math.round(res.paradoxMinN)}–${Math.round(res.paradoxMaxN)}`;
    }
  }

  renderControls();
  resize();
  rafId = requestAnimationFrame(loop);

  return {
    getState: () => ({ ...state }),
    setState: (next) => {
      Object.assign(state, DEFAULT_STATE, next || {});
      renderControls();
    },
    onEnvChange: () => renderControls(),
    onResize: resize,
    onKeyDown: (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        state.bridgeOpen = !state.bridgeOpen;
        renderControls();
      } else if (e.key.toLowerCase() === 'r') {
        Object.assign(state, DEFAULT_STATE);
        renderControls();
      }
    },
    destroy: () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
  };
}
