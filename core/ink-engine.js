// core/ink-engine.js — Ultra-low-latency Apple Pencil & Mouse Handwriting Engine
// Features:
// - Instant rapid disconnected strokes on iPadOS Safari (kills 300ms double-tap/Scribble delay via capture-phase touchstart preventDefault + O(1) incremental pen drawing)
// - Pen, Highlighter, Stroke Eraser, Fading Laser Pointer
// - Anchored Strokes: 'world' (Desmos-style infinite math coordinates), 'stage' (normalized), 'scratchpad' (normalized)
// - Smart Apple Pencil Auto-Draw (Pencil writes even in Interact mode) + Two-Finger Pinch-Zoom & Pan
// - Undo/Redo, Snapshots serialization, and 2x Composite PNG export.

import { getPalette, t, UI_STRINGS } from './theme-i18n.js';

const LASER_HOLD_MS = 1800; // Full-opacity hold time after releasing laser stroke
const LASER_FADE_MS = 650;  // Uniform whole-stroke fade-out duration

function penWidthFactor(pressure) {
  const p = Math.max(0.05, Math.min(1, Number.isFinite(pressure) ? pressure : 0.55));
  return 0.72 + Math.pow(p, 0.75) * 0.48;
}

function computeCrispDpr() {
  const raw = window.devicePixelRatio || 2;
  // Use 2x supersampling on 1x monitors, and exact native DPR (2x iPad / 3x Pro) on Retina displays
  return raw <= 1 ? 2 : Math.min(raw, 3);
}

/**
 * Corner-preserving 1-pass Laplacian smoothing on recorded stroke points.
 * Smooths subtle hand tremor and quantization noise while keeping crisp corners (e.g. 7, Z, √, 折).
 */
function smoothRecordedPoints(points) {
  const n = points.length;
  if (n < 3) return points;
  const isWorld = points[0].wx !== undefined;
  const xKey = isWorld ? 'wx' : 'nx';
  const yKey = isWorld ? 'wy' : 'ny';

  const out = points.map((pt) => ({ ...pt }));
  for (let i = 1; i < n - 1; i++) {
    const a = points[i - 1];
    const b = points[i];
    const c = points[i + 1];
    const v1x = b[xKey] - a[xKey];
    const v1y = b[yKey] - a[yKey];
    const v2x = c[xKey] - b[xKey];
    const v2y = c[yKey] - b[yKey];
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);

    let keepWeight = 0.56;
    if (l1 > 1e-9 && l2 > 1e-9) {
      const cosAng = (v1x * v2x + v1y * v2y) / (l1 * l2);
      // Preserve intentional sharp corners (angle > ~65 deg turn)
      if (cosAng < 0.42) keepWeight = 0.9;
      else if (cosAng < 0.75) keepWeight = 0.72;
    }
    const sideW = (1 - keepWeight) * 0.5;
    out[i][xKey] = a[xKey] * sideW + b[xKey] * keepWeight + c[xKey] * sideW;
    out[i][yKey] = a[yKey] * sideW + b[yKey] * keepWeight + c[yKey] * sideW;
    if (b.p !== undefined) {
      out[i].p = (a.p ?? b.p) * 0.25 + b.p * 0.5 + (c.p ?? b.p) * 0.25;
    }
  }
  return out;
}

/**
 * Renders a pressure-sensitive Apple Pencil stroke as ONE unified, silky-smooth filled
 * variable-width Bezier ribbon (zero polygonal jaggies, zero beaded segment overlaps).
 */
function drawSmoothVariableRibbon(ctx, localPts, baseSize) {
  const n = localPts.length;
  if (n === 0) return;
  const radiusOf = (p) => Math.max(0.65, 0.5 * baseSize * penWidthFactor(p));

  if (n === 1) {
    ctx.beginPath();
    ctx.arc(localPts[0].x, localPts[0].y, radiusOf(localPts[0].p), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // 1. Subdivide quadratic midpoint Bezier spline into smooth ~2px centerline samples
  const samples = [{ x: localPts[0].x, y: localPts[0].y, r: radiusOf(localPts[0].p) }];
  const pushSample = (x, y, r, force = false) => {
    const prev = samples[samples.length - 1];
    const dist = Math.hypot(x - prev.x, y - prev.y);
    if (force || dist >= 0.45) {
      if (dist < 0.05 && samples.length > 1) return;
      samples.push({ x, y, r });
    }
  };

  if (n === 2) {
    const p0 = localPts[0];
    const p1 = localPts[1];
    const r0 = radiusOf(p0.p);
    const r1 = radiusOf(p1.p);
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const steps = Math.max(1, Math.min(12, Math.ceil(len / 2.0)));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      pushSample(p0.x + (p1.x - p0.x) * t, p0.y + (p1.y - p0.y) * t, r0 + (r1 - r0) * t, s === steps);
    }
  } else {
    let prevMid = { x: localPts[0].x, y: localPts[0].y, r: radiusOf(localPts[0].p) };
    for (let i = 1; i < n; i++) {
      const ctrl = localPts[i];
      const ctrlR = radiusOf(ctrl.p);
      const isLast = i === n - 1;
      const nextMid = isLast
        ? { x: ctrl.x, y: ctrl.y, r: ctrlR }
        : {
            x: (ctrl.x + localPts[i + 1].x) * 0.5,
            y: (ctrl.y + localPts[i + 1].y) * 0.5,
            r: (ctrlR + radiusOf(localPts[i + 1].p)) * 0.5,
          };
      const approxLen =
        Math.hypot(ctrl.x - prevMid.x, ctrl.y - prevMid.y) +
        Math.hypot(nextMid.x - ctrl.x, nextMid.y - ctrl.y);
      const steps = Math.max(1, Math.min(14, Math.ceil(approxLen / 2.0)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const omt = 1 - t;
        const qx = omt * omt * prevMid.x + 2 * omt * t * ctrl.x + t * t * nextMid.x;
        const qy = omt * omt * prevMid.y + 2 * omt * t * ctrl.y + t * t * nextMid.y;
        const qr = omt * omt * prevMid.r + 2 * omt * t * ctrlR + t * t * nextMid.r;
        pushSample(qx, qy, qr, isLast && s === steps);
      }
      prevMid = nextMid;
    }
  }

  const m = samples.length;
  if (m < 2) {
    ctx.beginPath();
    ctx.arc(samples[0].x, samples[0].y, samples[0].r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // 2. Compute smooth unit normals and left/right ribbon outlines
  const leftPts = new Array(m);
  const rightPts = new Array(m);
  const joints = [];

  for (let i = 0; i < m; i++) {
    const s = samples[i];
    let tx = 1;
    let ty = 0;
    if (i === 0) {
      const dx = samples[1].x - s.x;
      const dy = samples[1].y - s.y;
      const d = Math.hypot(dx, dy) || 1;
      tx = dx / d;
      ty = dy / d;
    } else if (i === m - 1) {
      const dx = s.x - samples[i - 1].x;
      const dy = s.y - samples[i - 1].y;
      const d = Math.hypot(dx, dy) || 1;
      tx = dx / d;
      ty = dy / d;
    } else {
      const dx1 = s.x - samples[i - 1].x;
      const dy1 = s.y - samples[i - 1].y;
      const d1 = Math.hypot(dx1, dy1) || 1;
      const t1x = dx1 / d1;
      const t1y = dy1 / d1;

      const dx2 = samples[i + 1].x - s.x;
      const dy2 = samples[i + 1].y - s.y;
      const d2 = Math.hypot(dx2, dy2) || 1;
      const t2x = dx2 / d2;
      const t2y = dy2 / d2;

      const dot = t1x * t2x + t1y * t2y;
      if (dot < -0.25) {
        joints.push(s);
        tx = t2x;
        ty = t2y;
      } else {
        const sx = t1x + t2x;
        const sy = t1y + t2y;
        const sl = Math.hypot(sx, sy);
        if (sl > 1e-6) {
          tx = sx / sl;
          ty = sy / sl;
        } else {
          tx = t2x;
          ty = t2y;
        }
      }
    }

    const nx = -ty;
    const ny = tx;
    leftPts[i] = { x: s.x + nx * s.r, y: s.y + ny * s.r };
    rightPts[i] = { x: s.x - nx * s.r, y: s.y - ny * s.r };
  }

  // 3. Fill unified closed outline with semicircular start & end caps
  const startAng = Math.atan2(leftPts[0].y - samples[0].y, leftPts[0].x - samples[0].x);
  const endAng = Math.atan2(leftPts[m - 1].y - samples[m - 1].y, leftPts[m - 1].x - samples[m - 1].x);

  ctx.beginPath();
  ctx.arc(samples[0].x, samples[0].y, samples[0].r, startAng + Math.PI, startAng, true);
  for (let i = 1; i < m; i++) {
    ctx.lineTo(leftPts[i].x, leftPts[i].y);
  }
  ctx.arc(samples[m - 1].x, samples[m - 1].y, samples[m - 1].r, endAng, endAng + Math.PI, true);
  for (let i = m - 2; i >= 0; i--) {
    ctx.lineTo(rightPts[i].x, rightPts[i].y);
  }
  ctx.closePath();
  ctx.fill();

  for (const j of joints) {
    ctx.beginPath();
    ctx.arc(j.x, j.y, j.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

export class InkEngine {
  constructor({ stageFrameEl, cameraEl, modelStageEl, scratchpadEl, inkCanvasEl, inkDockEl, zoomPillEl, zoomLabelEl, resetZoomBtnEl, onToolChange, onHistoryCommit, onUndoGesture, onEraserToggleGesture }) {
    this.stageFrameEl = stageFrameEl;
    this.cameraEl = cameraEl || stageFrameEl;
    this.modelStageEl = modelStageEl;
    this.scratchpadEl = scratchpadEl;
    this.canvas = inkCanvasEl;
    this.ctx = inkCanvasEl.getContext('2d');
    this.inkDockEl = inkDockEl;
    this.zoomPillEl = zoomPillEl;
    this.zoomLabelEl = zoomLabelEl;
    this.resetZoomBtnEl = resetZoomBtnEl;
    this.onToolChange = onToolChange || (() => {});
    this.onHistoryCommit = onHistoryCommit || (() => {});
    this.onUndoGesture = onUndoGesture || (() => this.undo());
    this.onEraserToggleGesture = onEraserToggleGesture || (() => {});

    this.tool = 'interact'; // 'interact' | 'pen' | 'highlighter' | 'eraser' | 'laser'
    this.lastNonEraserTool = 'pen'; // Remembered for Notability-style Eraser ↔ Pen toggle
    this.color = getPalette().inkDefault;
    this.penSize = 3.8;
    this.fingerDraw = false; // On iPad: false = Apple Pencil writes & 2-finger zooms+pans
    this.zoomPillEnabled = true;

    // Optional infinite-world viewport adapter (e.g. Desmos-style graphing models)
    this.viewportAdapter = null;

    // Fallback CSS camera state (for non-graph models like Braess's Paradox)
    this.view = { x: 0, y: 0, scale: 1 };
    this.touchPoints = new Map();
    this.pinchPrev = null;

    // Multi-finger gesture recognizer (2-finger double-tap = Undo, 3-finger tap = Toggle Eraser)
    this.multiTouch = null;
    this.lastTwoFingerTapTs = 0;

    this.strokes = [];
    this.undoOps = [];
    this.redoOps = [];
    this.activeStroke = null;
    this.activeEraseBatch = null;
    this.activePointerId = null;
    this.isPenOverride = false; // true when Apple Pencil writes during 'interact' mode
    this.penOverrideTool = 'pen';
    this.strokeStartTs = 0;

    // RAF coalescing for full redraws (highlighter, eraser, pan/zoom)
    this.redrawScheduled = false;

    // Laser pointer whole-stroke trails (uniform hold + fade-out together)
    this.laserStrokes = [];
    this.activeLaserStroke = null;
    this.laserRaf = null;

    this.width = 0;
    this.height = 0;
    this.dpr = computeCrispDpr();

    this.bindEvents();
    this.buildColorSwatches();
    this.resize();
    this.applyViewportTransform();
  }

  setViewportAdapter(adapter) {
    this.viewportAdapter = adapter || null;
    this.view = { x: 0, y: 0, scale: 1 };
    if (this.cameraEl && this.cameraEl !== this.stageFrameEl) {
      this.cameraEl.style.transform = '';
    }
    this.updateZoomPill();
    this.scheduleRedraw();
  }

  notifyViewportChanged() {
    this.updateZoomPill();
    this.scheduleRedraw();
  }

  bindEvents() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stageFrameEl);
    this.resizeObserver.observe(this.modelStageEl);

    if (this.resetZoomBtnEl) {
      this.resetZoomBtnEl.addEventListener('click', () => this.resetViewport());
    }

    // Prevent iPadOS Safari native page pinch-zoom inside the stage frame,
    // AND forward macOS Safari desktop trackpad pinch gestures (gesturechange) into smooth zoom!
    this.safariGestureScale = 1;
    this.stageFrameEl.addEventListener('gesturestart', (e) => {
      e.preventDefault();
      this.safariGestureScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
    }, { passive: false });
    this.stageFrameEl.addEventListener('gesturechange', (e) => {
      e.preventDefault();
      // Ignore on multi-touch iPadOS where pointermove already handles 2-finger pinch + pan
      if (this.touchPoints.size >= 2) return;
      const curScale = Number.isFinite(e.scale) && e.scale > 0 ? e.scale : 1;
      const prevScale = this.safariGestureScale || 1;
      const factor = curScale / prevScale;
      this.safariGestureScale = curScale;
      if (Number.isFinite(factor) && factor > 0.5 && factor < 2.0 && Math.abs(factor - 1) > 0.0005) {
        const rect = this.stageFrameEl.getBoundingClientRect();
        const cx = Number.isFinite(e.clientX) && e.clientX !== 0 ? e.clientX : rect.left + rect.width * 0.5;
        const cy = Number.isFinite(e.clientY) && e.clientY !== 0 ? e.clientY : rect.top + rect.height * 0.5;
        this.zoomAtClientPoint(cx, cy, factor);
      }
    }, { passive: false });
    this.stageFrameEl.addEventListener('gestureend', (e) => {
      e.preventDefault();
      this.safariGestureScale = 1;
    }, { passive: false });

    // CRITICAL iPadOS Safari Fix for rapid disconnected Apple Pencil strokes (e.g. "=", "≠", "x", Chinese):
    // Calling preventDefault() on capture-phase touchstart for stylus / multi-touch / active ink tool
    // completely disables Safari's 300ms double-tap, text-selection, callout, and Scribble delay!
    const blockSafariTouchDelay = (e) => {
      if (e.target.closest('.ink-dock') || e.target.closest('.viewport-zoom-pill') || e.target.closest('.scratchpad-header')) return;
      let hasStylus = false;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].touchType === 'stylus') {
          hasStylus = true;
          break;
        }
      }
      if (hasStylus || e.touches.length >= 2 || this.tool !== 'interact') {
        e.preventDefault();
      }
    };
    this.stageFrameEl.addEventListener('touchstart', blockSafariTouchDelay, { passive: false, capture: true });
    this.stageFrameEl.addEventListener('touchmove', blockSafariTouchDelay, { passive: false, capture: true });

    // Capture-phase: (1) Multi-finger pinch/pan & Notability tap gestures, (2) Apple Pencil instant draw / barrel toggle
    this.stageFrameEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.ink-dock') || e.target.closest('.viewport-zoom-pill') || e.target.closest('.scratchpad-header')) return;

      if (e.pointerType === 'touch') {
        const pt = { x: e.clientX, y: e.clientY };
        this.touchPoints.set(e.pointerId, pt);

        if (!this.multiTouch) {
          this.multiTouch = {
            startTs: performance.now(),
            maxFingers: 1,
            moved: false,
            starts: new Map([[e.pointerId, pt]]),
          };
        } else {
          this.multiTouch.starts.set(e.pointerId, pt);
          this.multiTouch.maxFingers = Math.max(this.multiTouch.maxFingers, this.touchPoints.size);
        }

        if (this.touchPoints.size >= 2) {
          this.stageFrameEl.dataset.pinching = '1';
          // Cancel accidental single-finger stroke started just before second finger landed
          if (this.activeStroke && !this.activeStroke.isPen && (performance.now() - this.strokeStartTs < 260)) {
            if (this.strokes[this.strokes.length - 1] === this.activeStroke) {
              this.strokes.pop();
            }
            if (this.undoOps[this.undoOps.length - 1]?.stroke === this.activeStroke) {
              this.undoOps.pop();
            }
            this.activeStroke = null;
            this.activePointerId = null;
            this.scheduleRedraw();
          }
          this.pinchPrev = this.computePinchMetrics();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      // Apple Pencil / Stylus: instant draw in capture phase + barrel/eraser hardware button hooks
      if (e.pointerType === 'pen') {
        // Stylus secondary barrel button (button === 2) -> toggle Eraser ↔ Previous Tool
        if (e.button === 2) {
          e.preventDefault();
          e.stopPropagation();
          const next = this.toggleEraser();
          this.onEraserToggleGesture(next);
          return;
        }
        // Stylus eraser end (button === 5 or buttons & 32) -> temporary eraser stroke
        const isHardwareEraser = e.button === 5 || (e.buttons & 32) !== 0;
        const effectiveTool = isHardwareEraser ? 'eraser' : (this.tool === 'interact' ? 'pen' : this.tool);
        this.isPenOverride = isHardwareEraser || this.tool === 'interact';
        this.penOverrideTool = effectiveTool;
        e.preventDefault();
        e.stopPropagation();
        this.startDrawing(e, effectiveTool);
      }
    }, { capture: true });

    // Suppress context menu on stylus barrel button click inside stage
    this.stageFrameEl.addEventListener('contextmenu', (e) => {
      if (e.pointerType === 'pen' || this.tool !== 'interact') {
        e.preventDefault();
      }
    });

    // Standard drawing on ink-canvas for mouse & optional finger draw when a drawing tool is active
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.tool === 'interact') return;
      if (e.pointerType === 'pen') return; // Already handled in capture phase above
      if (this.touchPoints.size >= 2) {
        e.preventDefault();
        return;
      }
      // Palm / single-finger rejection in Pencil-Only mode
      if (e.pointerType === 'touch' && !this.fingerDraw) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      this.startDrawing(e, this.tool);
    });

    // Desktop / iPad trackpad pinch-zoom & pan across all modes
    this.stageFrameEl.addEventListener('wheel', (e) => {
      if (e.target.closest('.ink-dock') || e.target.closest('.viewport-zoom-pill')) return;
      if (this.tool === 'interact' && !e.ctrlKey) return;
      if (e.ctrlKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.008);
        this.zoomAtClientPoint(e.clientX, e.clientY, factor);
      } else if (this.viewportAdapter) {
        if (this.viewportAdapter.wheelBehavior === 'scroll') {
          e.preventDefault();
          this.panBy(-e.deltaX, -e.deltaY);
        } else {
          // On infinite Desmos graph, wheel in pen mode zooms smoothly too!
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.09 : 0.917;
          this.zoomAtClientPoint(e.clientX, e.clientY, factor);
        }
      } else if (this.isViewportTransformed()) {
        e.preventDefault();
        this.panBy(-e.deltaX, -e.deltaY);
      }
    }, { passive: false });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this.touchPoints.has(e.pointerId)) {
        this.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });

        // Track finger travel so quick 2-finger/3-finger taps are cleanly distinguished from pinch/pan
        if (this.multiTouch && !this.multiTouch.moved) {
          const st = this.multiTouch.starts.get(e.pointerId);
          if (st && Math.hypot(e.clientX - st.x, e.clientY - st.y) > 16) {
            this.multiTouch.moved = true;
          }
        }

        if (this.touchPoints.size >= 2) {
          e.preventDefault();
          const cur = this.computePinchMetrics();
          // Only pan/zoom once fingers actually move past tap threshold (prevents jitter during 2-finger double-tap!)
          if (this.multiTouch?.moved && this.pinchPrev && this.pinchPrev.dist > 8 && cur.dist > 8) {
            const factor = cur.dist / this.pinchPrev.dist;
            if (this.viewportAdapter) {
              const stageRect = this.modelStageEl.getBoundingClientRect();
              this.viewportAdapter.panZoom(
                this.pinchPrev.midX - stageRect.left,
                this.pinchPrev.midY - stageRect.top,
                cur.midX - stageRect.left,
                cur.midY - stageRect.top,
                factor
              );
              this.notifyViewportChanged();
            } else {
              const frameRect = this.stageFrameEl.getBoundingClientRect();
              const prevFocalX = this.pinchPrev.midX - frameRect.left;
              const prevFocalY = this.pinchPrev.midY - frameRect.top;
              const localX = (prevFocalX - this.view.x) / this.view.scale;
              const localY = (prevFocalY - this.view.y) / this.view.scale;

              const nextScale = Math.max(0.5, Math.min(4.0, this.view.scale * factor));
              const nextFocalX = cur.midX - frameRect.left;
              const nextFocalY = cur.midY - frameRect.top;

              this.view.scale = nextScale;
              this.view.x = nextFocalX - localX * nextScale;
              this.view.y = nextFocalY - localY * nextScale;
              this.clampViewport();
              this.applyViewportTransform();
            }
          }
          this.pinchPrev = cur;
          return;
        }
      }

      if (this.activePointerId !== e.pointerId) return;
      e.preventDefault();
      this.continueDrawing(e);
    }, { passive: false });

    const endHandler = (e) => {
      if (e.pointerType === 'touch' && this.touchPoints.has(e.pointerId)) {
        this.touchPoints.delete(e.pointerId);
        if (this.touchPoints.size < 2) {
          this.pinchPrev = null;
        } else {
          this.pinchPrev = this.computePinchMetrics();
        }
        if (this.touchPoints.size === 0) {
          delete this.stageFrameEl.dataset.pinching;
          const g = this.multiTouch;
          this.multiTouch = null;
          if (g && !g.moved && e.type === 'pointerup') {
            const now = performance.now();
            const dur = now - g.startTs;
            if (g.maxFingers === 2 && dur < 340) {
              // Two-finger double-tap => Undo (Notability style!)
              if (now - this.lastTwoFingerTapTs < 480) {
                this.lastTwoFingerTapTs = 0;
                this.onUndoGesture();
              } else {
                this.lastTwoFingerTapTs = now;
              }
            } else if (g.maxFingers === 3 && dur < 360) {
              // Three-finger tap => Quick toggle Eraser ↔ Previous Tool
              this.lastTwoFingerTapTs = 0;
              const next = this.toggleEraser();
              this.onEraserToggleGesture(next);
            }
          }
        }
      }
      if (this.activePointerId !== e.pointerId) return;
      this.finishDrawing();
    };
    window.addEventListener('pointerup', endHandler);
    window.addEventListener('pointercancel', endHandler);
  }

  computePinchMetrics() {
    const pts = Array.from(this.touchPoints.values());
    if (pts.length < 2) return null;
    const p1 = pts[0];
    const p2 = pts[1];
    return {
      midX: (p1.x + p2.x) * 0.5,
      midY: (p1.y + p2.y) * 0.5,
      dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
    };
  }

  isViewportTransformed() {
    if (this.viewportAdapter) {
      return this.viewportAdapter.isTransformed();
    }
    return Math.abs(this.view.scale - 1) > 0.015 || Math.abs(this.view.x) > 2 || Math.abs(this.view.y) > 2;
  }

  clampViewport() {
    const fw = this.stageFrameEl.clientWidth || 800;
    const fh = this.stageFrameEl.clientHeight || 500;
    const scaledW = fw * this.view.scale;
    const scaledH = fh * this.view.scale;
    const keepVisible = Math.min(140, fw * 0.35, fh * 0.35);
    this.view.x = Math.max(keepVisible - scaledW, Math.min(fw - keepVisible, this.view.x));
    this.view.y = Math.max(keepVisible - scaledH, Math.min(fh - keepVisible, this.view.y));
  }

  zoomAtStageCenter(factor) {
    const rect = this.modelStageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.zoomAtClientPoint(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, factor);
  }

  zoomAtClientPoint(clientX, clientY, factor) {
    if (this.viewportAdapter) {
      const stageRect = this.modelStageEl.getBoundingClientRect();
      this.viewportAdapter.zoomAt(clientX - stageRect.left, clientY - stageRect.top, factor);
      this.notifyViewportChanged();
      return;
    }
    const frameRect = this.stageFrameEl.getBoundingClientRect();
    const focalX = clientX - frameRect.left;
    const focalY = clientY - frameRect.top;
    const localX = (focalX - this.view.x) / this.view.scale;
    const localY = (focalY - this.view.y) / this.view.scale;
    const nextScale = Math.max(0.5, Math.min(4.0, this.view.scale * factor));
    this.view.scale = nextScale;
    this.view.x = focalX - localX * nextScale;
    this.view.y = focalY - localY * nextScale;
    this.clampViewport();
    this.applyViewportTransform();
  }

  panBy(dx, dy) {
    if (this.viewportAdapter) {
      this.viewportAdapter.panBy(dx, dy);
      this.notifyViewportChanged();
      return;
    }
    this.view.x += dx;
    this.view.y += dy;
    this.clampViewport();
    this.applyViewportTransform();
  }

  resetViewport() {
    if (this.viewportAdapter) {
      this.viewportAdapter.resetView();
      this.notifyViewportChanged();
      return;
    }
    this.view = { x: 0, y: 0, scale: 1 };
    this.applyViewportTransform();
  }

  setZoomPillEnabled(enabled) {
    this.zoomPillEnabled = !!enabled;
    this.updateZoomPill();
  }

  updateZoomPill() {
    const pct = this.viewportAdapter
      ? this.viewportAdapter.getZoomPercent()
      : Math.round(this.view.scale * 100);
    if (this.zoomLabelEl) {
      this.zoomLabelEl.textContent = `${pct}%`;
    }
    if (this.zoomPillEl) {
      this.zoomPillEl.classList.toggle('hidden', !this.zoomPillEnabled || !this.isViewportTransformed());
    }
  }

  applyViewportTransform() {
    if (!this.viewportAdapter && this.cameraEl && this.cameraEl !== this.stageFrameEl) {
      if (this.isViewportTransformed()) {
        this.cameraEl.style.transform = `translate3d(${this.view.x}px, ${this.view.y}px, 0) scale(${this.view.scale})`;
      } else {
        this.cameraEl.style.transform = '';
      }
    }
    this.updateZoomPill();
  }

  buildColorSwatches() {
    const container = document.getElementById('ink-colors');
    if (!container) return;
    const palette = getPalette();
    const colors = this.tool === 'highlighter'
      ? ['#FFE066', '#86EFAC', '#93C5FD', '#FCA5A5', '#DDD6FE']
      : palette.inkColors;

    if (!colors.includes(this.color)) {
      this.color = colors[0];
    }

    container.innerHTML = '';
    colors.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch' + (c === this.color ? ' active' : '');
      btn.style.background = c;
      btn.title = c;
      btn.addEventListener('click', () => {
        this.color = c;
        container.querySelectorAll('.color-swatch').forEach((el) => el.classList.remove('active'));
        btn.classList.add('active');
      });
      container.appendChild(btn);
    });
  }

  setTool(tool) {
    if (tool !== 'eraser') {
      this.lastNonEraserTool = tool;
    }
    this.tool = tool;
    const isDrawingTool = tool !== 'interact';
    this.canvas.classList.toggle('drawing-active', isDrawingTool);
    this.inkDockEl.classList.toggle('hidden', !isDrawingTool);

    if (tool === 'highlighter') {
      this.color = '#FFE066';
    } else if (tool === 'pen') {
      const palette = getPalette();
      if (!palette.inkColors.includes(this.color)) {
        this.color = palette.inkDefault;
      }
    }
    this.buildColorSwatches();
    this.onToolChange(tool);
  }

  toggleEraser() {
    if (this.tool === 'eraser') {
      const restore = this.lastNonEraserTool && this.lastNonEraserTool !== 'eraser'
        ? this.lastNonEraserTool
        : 'pen';
      this.setTool(restore);
    } else {
      this.lastNonEraserTool = this.tool === 'interact' ? 'pen' : this.tool;
      this.setTool('eraser');
    }
    return this.tool;
  }

  setPenSize(size) {
    this.penSize = size;
  }

  toggleFingerDraw() {
    this.fingerDraw = !this.fingerDraw;
    const btn = document.getElementById('btn-finger-draw');
    if (btn) {
      btn.classList.toggle('active', this.fingerDraw);
      btn.textContent = this.fingerDraw ? t(UI_STRINGS.fingerAlso) : t(UI_STRINGS.pencilOnly);
    }
    return this.fingerDraw;
  }

  onThemeOrLangChange() {
    this.buildColorSwatches();
    const btn = document.getElementById('btn-finger-draw');
    if (btn) {
      btn.textContent = this.fingerDraw ? t(UI_STRINGS.fingerAlso) : t(UI_STRINGS.pencilOnly);
    }
    this.redraw();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.round(rect.width || this.stageFrameEl.clientWidth);
    const h = Math.round(rect.height || this.stageFrameEl.clientHeight);
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.dpr = computeCrispDpr();
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    if (!this.viewportAdapter) {
      this.clampViewport();
      this.applyViewportTransform();
    } else {
      this.updateZoomPill();
    }
    this.redraw();
  }

  getAnchorBox(anchor) {
    if (anchor === 'scratchpad' && !this.scratchpadEl.classList.contains('hidden')) {
      return {
        left: this.scratchpadEl.offsetLeft,
        top: this.scratchpadEl.offsetTop,
        width: Math.max(1, this.scratchpadEl.offsetWidth),
        height: Math.max(1, this.scratchpadEl.offsetHeight),
      };
    }
    return {
      left: this.modelStageEl.offsetLeft,
      top: this.modelStageEl.offsetTop,
      width: Math.max(1, this.modelStageEl.offsetWidth),
      height: Math.max(1, this.modelStageEl.offsetHeight),
    };
  }

  clientToLocal(clientX, clientY) {
    const canvasRect = this.canvas.getBoundingClientRect();
    if (this.viewportAdapter) {
      const sx = canvasRect.width ? (this.width / canvasRect.width) : 1;
      const sy = canvasRect.height ? (this.height / canvasRect.height) : 1;
      return {
        x: (clientX - canvasRect.left) * sx,
        y: (clientY - canvasRect.top) * sy,
      };
    }
    const camRect = this.cameraEl.getBoundingClientRect();
    const s = this.view.scale || 1;
    return {
      x: (clientX - camRect.left) / s,
      y: (clientY - camRect.top) / s,
    };
  }

  detectAnchor(localX, localY) {
    if (!this.scratchpadEl.classList.contains('hidden')) {
      const box = this.getAnchorBox('scratchpad');
      if (localX >= box.left && localX <= box.left + box.width && localY >= box.top && localY <= box.top + box.height) {
        return 'scratchpad';
      }
    }
    return this.viewportAdapter ? 'world' : 'stage';
  }

  localToStrokePoint(anchor, localX, localY, pressure) {
    if (anchor === 'world' && this.viewportAdapter) {
      const box = this.getAnchorBox('stage');
      const wpt = this.viewportAdapter.screenToWorld(localX - box.left, localY - box.top);
      return { wx: wpt.x, wy: wpt.y, p: pressure };
    }
    const box = this.getAnchorBox(anchor);
    return {
      nx: (localX - box.left) / box.width,
      ny: (localY - box.top) / box.height,
      p: pressure,
    };
  }

  strokePointToLocal(anchor, pt, box) {
    if (anchor === 'world' && this.viewportAdapter && pt.wx !== undefined) {
      const sp = this.viewportAdapter.worldToScreen(pt.wx, pt.wy);
      return { x: box.left + sp.x, y: box.top + sp.y, p: pt.p ?? 0.65 };
    }
    return {
      x: box.left + (pt.nx ?? 0) * box.width,
      y: box.top + (pt.ny ?? 0) * box.height,
      p: pt.p ?? 0.65,
    };
  }

  startDrawing(e, effectiveTool) {
    // Always finalize any previous dangling stroke so rapid strokes ("=", "≠", "x") never block!
    if (this.activePointerId !== null && this.activePointerId !== e.pointerId) {
      this.finishDrawing();
    }

    this.activePointerId = e.pointerId;
    this.strokeStartTs = performance.now();
    const local = this.clientToLocal(e.clientX, e.clientY);
    const pressure = e.pointerType === 'pen' ? Math.max(0.15, e.pressure || 0.5) : 0.65;

    if (effectiveTool === 'laser') {
      const ls = {
        points: [{ x: local.x, y: local.y }],
        active: true,
        endTs: null,
      };
      this.laserStrokes.push(ls);
      this.activeLaserStroke = ls;
      this.startLaserLoop();
      return;
    }

    if (effectiveTool === 'eraser') {
      this.activeEraseBatch = [];
      this.eraseAt(local.x, local.y);
      return;
    }

    const anchor = this.detectAnchor(local.x, local.y);
    const pt = this.localToStrokePoint(anchor, local.x, local.y, pressure);

    this.activeStroke = {
      tool: effectiveTool, // 'pen' | 'highlighter'
      color: this.color,
      size: effectiveTool === 'highlighter' ? this.penSize * 4.8 : this.penSize,
      isPen: e.pointerType === 'pen',
      anchor,
      points: [pt],
      _smooth: { x: local.x, y: local.y, p: pressure },
      _rawLast: { x: local.x, y: local.y, p: pressure },
      _lastAccepted: { x: local.x, y: local.y, p: pressure },
      _lastMid: { x: local.x, y: local.y, p: pressure },
    };
    this.strokes.push(this.activeStroke);
    this.undoOps.push({ type: 'add', stroke: this.activeStroke });
    this.redoOps = [];
    this.onHistoryCommit('ink');

    if (effectiveTool === 'pen') {
      // O(1) instant dot on canvas — zero full-canvas clear/redraw lag!
      const ctx = this.ctx;
      const r = (this.activeStroke.size * (this.activeStroke.isPen ? penWidthFactor(pressure) : 1)) * 0.5;
      ctx.save();
      this.clipToStrokeAnchor(ctx, anchor);
      ctx.fillStyle = this.activeStroke.color;
      ctx.beginPath();
      ctx.arc(local.x, local.y, Math.max(0.75, r), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      this.scheduleRedraw();
    }
  }

  continueDrawing(e) {
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const effectiveTool = this.isPenOverride ? this.penOverrideTool : this.tool;

    if (effectiveTool === 'laser') {
      const ls = this.activeLaserStroke;
      if (!ls) return;
      for (const ev of events) {
        const local = this.clientToLocal(ev.clientX, ev.clientY);
        const last = ls.points[ls.points.length - 1];
        if (!last || Math.hypot(local.x - last.x, local.y - last.y) >= 1.8) {
          const sx = last ? last.x + (local.x - last.x) * 0.65 : local.x;
          const sy = last ? last.y + (local.y - last.y) * 0.65 : local.y;
          ls.points.push({ x: sx, y: sy });
        }
      }
      this.startLaserLoop();
      return;
    }

    if (effectiveTool === 'eraser') {
      for (const ev of events) {
        const local = this.clientToLocal(ev.clientX, ev.clientY);
        this.eraseAt(local.x, local.y);
      }
      return;
    }

    const stroke = this.activeStroke;
    if (!stroke) return;

    const ctx = this.ctx;
    const isPenTool = stroke.tool === 'pen';
    let drewIncrement = false;

    if (isPenTool) {
      ctx.save();
      this.clipToStrokeAnchor(ctx, stroke.anchor);
      ctx.strokeStyle = stroke.color;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }

    for (const ev of events) {
      const raw = this.clientToLocal(ev.clientX, ev.clientY);
      const rawP = stroke.isPen ? Math.max(0.1, ev.pressure || e.pressure || 0.5) : 0.65;
      stroke._rawLast = { x: raw.x, y: raw.y, p: rawP };

      // Adaptive velocity-aware EMA smoothing: silky on slow small writing, responsive on fast strokes
      const sm = stroke._smooth;
      const moveDist = Math.hypot(raw.x - sm.x, raw.y - sm.y);
      const posAlpha = moveDist > 10 ? 0.72 : (moveDist > 4 ? 0.56 : 0.42);
      const pAlpha = 0.22;
      sm.x += (raw.x - sm.x) * posAlpha;
      sm.y += (raw.y - sm.y) * posAlpha;
      sm.p += (rawP - sm.p) * pAlpha;

      const prev = stroke._lastAccepted;
      const dx = sm.x - prev.x;
      const dy = sm.y - prev.y;
      if (dx * dx + dy * dy < 3.24) continue; // ~1.8px minimum spacing prevents 1px stair-step jaggies

      const cur = { x: sm.x, y: sm.y, p: sm.p };
      const pt = this.localToStrokePoint(stroke.anchor, cur.x, cur.y, cur.p);
      stroke.points.push(pt);

      if (isPenTool) {
        // O(1) incremental smooth quadratic midpoint Bezier segment!
        const prevMid = stroke._lastMid;
        const nextMid = {
          x: (prev.x + cur.x) * 0.5,
          y: (prev.y + cur.y) * 0.5,
          p: (prev.p + cur.p) * 0.5,
        };
        const pAvg = (prevMid.p + prev.p + nextMid.p) / 3;
        ctx.lineWidth = stroke.isPen
          ? Math.max(1.1, stroke.size * penWidthFactor(pAvg))
          : stroke.size;
        ctx.beginPath();
        ctx.moveTo(prevMid.x, prevMid.y);
        ctx.quadraticCurveTo(prev.x, prev.y, nextMid.x, nextMid.y);
        ctx.stroke();
        stroke._lastMid = nextMid;
        drewIncrement = true;
      }

      stroke._lastAccepted = cur;
    }

    if (isPenTool) {
      ctx.restore();
    } else if (!drewIncrement) {
      this.scheduleRedraw();
    }
  }

  finishDrawing() {
    let shouldRefinedRedraw = false;
    if (this.activeStroke) {
      const stroke = this.activeStroke;
      // Append final endpoint smoothly so fast flicks & short dashes end right at the nib lift
      if (stroke._smooth && stroke._lastAccepted) {
        const endSrc = stroke._rawLast
          ? {
              x: stroke._smooth.x * 0.55 + stroke._rawLast.x * 0.45,
              y: stroke._smooth.y * 0.55 + stroke._rawLast.y * 0.45,
              p: stroke._smooth.p,
            }
          : stroke._smooth;
        const tailDist = Math.hypot(
          endSrc.x - stroke._lastAccepted.x,
          endSrc.y - stroke._lastAccepted.y
        );
        if (tailDist >= 0.8) {
          stroke.points.push(
            this.localToStrokePoint(stroke.anchor, endSrc.x, endSrc.y, endSrc.p)
          );
        }
      }
      if (stroke.points.length >= 3) {
        stroke.points = smoothRecordedPoints(stroke.points);
      }
      delete stroke._smooth;
      delete stroke._rawLast;
      delete stroke._lastAccepted;
      delete stroke._lastMid;
      shouldRefinedRedraw = stroke.tool === 'pen' || stroke.tool === 'highlighter';
    }
    if (this.activeLaserStroke) {
      this.activeLaserStroke.active = false;
      this.activeLaserStroke.endTs = performance.now();
      this.activeLaserStroke = null;
      this.startLaserLoop();
    }
    if (this.activeEraseBatch && this.activeEraseBatch.length > 0) {
      this.undoOps.push({ type: 'erase', items: this.activeEraseBatch });
      this.redoOps = [];
      this.onHistoryCommit('ink');
    }
    this.activeEraseBatch = null;
    this.activeStroke = null;
    this.activePointerId = null;
    this.isPenOverride = false;

    // Render finished stroke with full vector-grade Bezier ribbon / unified smooth spline!
    if (shouldRefinedRedraw) {
      this.scheduleRedraw();
    }
  }

  eraseAt(x, y) {
    const threshold = 16;
    let changed = false;
    const kept = [];

    for (let sIdx = 0; sIdx < this.strokes.length; sIdx++) {
      const stroke = this.strokes[sIdx];
      if (stroke.anchor === 'scratchpad' && this.scratchpadEl.classList.contains('hidden')) {
        kept.push(stroke);
        continue;
      }
      const box = this.getAnchorBox(stroke.anchor === 'scratchpad' ? 'scratchpad' : 'stage');
      let hit = false;
      for (let i = 0; i < stroke.points.length; i++) {
        const p = this.strokePointToLocal(stroke.anchor, stroke.points[i], box);
        if (Math.hypot(p.x - x, p.y - y) <= threshold + stroke.size * 0.4) {
          hit = true;
          break;
        }
      }
      if (hit) {
        if (this.activeEraseBatch) {
          this.activeEraseBatch.push({ stroke, index: sIdx });
        }
        changed = true;
      } else {
        kept.push(stroke);
      }
    }

    if (changed) {
      this.strokes = kept;
      this.scheduleRedraw();
    }
  }

  startLaserLoop() {
    if (this.laserRaf) return;
    const totalLife = LASER_HOLD_MS + LASER_FADE_MS;
    const step = () => {
      const now = performance.now();
      this.laserStrokes = this.laserStrokes.filter((ls) => ls.active || (ls.endTs !== null && now - ls.endTs < totalLife));
      this.redraw();
      if (this.laserStrokes.length > 0) {
        this.laserRaf = requestAnimationFrame(step);
      } else {
        this.laserRaf = null;
      }
    };
    this.laserRaf = requestAnimationFrame(step);
  }

  scheduleRedraw() {
    if (this.redrawScheduled) return;
    this.redrawScheduled = true;
    requestAnimationFrame(() => {
      this.redrawScheduled = false;
      this.redraw();
    });
  }

  clipToStrokeAnchor(ctx, anchor) {
    const box = this.getAnchorBox(anchor === 'scratchpad' ? 'scratchpad' : 'stage');
    ctx.beginPath();
    ctx.rect(box.left, box.top, box.width, box.height);
    ctx.clip();
  }

  redraw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    // Render highlighters first (underneath pen ink)
    for (const stroke of this.strokes) {
      if (stroke.tool === 'highlighter') this.drawStroke(ctx, stroke);
    }
    for (const stroke of this.strokes) {
      if (stroke.tool !== 'highlighter') this.drawStroke(ctx, stroke);
    }

    // Render laser pointer strokes: stay full-bright during hold, then fade out UNIFORMLY as a whole stroke!
    if (this.laserStrokes.length > 0) {
      const now = performance.now();
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const ls of this.laserStrokes) {
        const pts = ls.points;
        if (!pts || pts.length === 0) continue;

        let alpha = 1;
        if (!ls.active && ls.endTs !== null) {
          const elapsed = now - ls.endTs;
          if (elapsed > LASER_HOLD_MS) {
            alpha = Math.max(0, 1 - (elapsed - LASER_HOLD_MS) / LASER_FADE_MS);
          }
        }
        if (alpha <= 0.005) continue;

        ctx.save();
        ctx.globalAlpha = alpha;

        const buildPath = () => {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          if (pts.length === 1) {
            ctx.lineTo(pts[0].x + 0.1, pts[0].y + 0.1);
          } else {
            for (let i = 1; i < pts.length; i++) {
              const prev = pts[i - 1];
              const cur = pts[i];
              const mx = (prev.x + cur.x) * 0.5;
              const my = (prev.y + cur.y) * 0.5;
              ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
            }
            const last = pts[pts.length - 1];
            ctx.lineTo(last.x, last.y);
          }
        };

        // Soft glowing crimson outer halo
        ctx.strokeStyle = 'rgba(255, 45, 45, 0.34)';
        ctx.lineWidth = 10;
        buildPath();
        ctx.stroke();

        // Crisp bright laser core
        ctx.strokeStyle = '#FF2D2D';
        ctx.lineWidth = 4.2;
        ctx.shadowColor = '#FF2D2D';
        ctx.shadowBlur = 10;
        buildPath();
        ctx.stroke();

        // Subtle inner hot-white center for authentic laser beam look
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(255, 230, 230, 0.72)';
        ctx.lineWidth = 1.5;
        buildPath();
        ctx.stroke();

        // Glowing tip dot while actively pointing
        if (ls.active) {
          const head = pts[pts.length - 1];
          ctx.fillStyle = '#FF2D2D';
          ctx.shadowColor = '#FF2D2D';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(head.x, head.y, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }

  drawStroke(ctx, stroke) {
    if (stroke.anchor === 'scratchpad' && this.scratchpadEl.classList.contains('hidden')) {
      return;
    }
    const pts = stroke.points;
    if (!pts || pts.length === 0) return;
    const box = this.getAnchorBox(stroke.anchor === 'scratchpad' ? 'scratchpad' : 'stage');

    const toXY = (pt) => this.strokePointToLocal(stroke.anchor, pt, box);

    ctx.save();
    this.clipToStrokeAnchor(ctx, stroke.anchor);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (stroke.tool === 'highlighter') {
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      const first = toXY(pts[0]);
      ctx.moveTo(first.x, first.y);
      if (pts.length === 1) {
        ctx.lineTo(first.x + 0.1, first.y + 0.1);
      } else {
        for (let i = 1; i < pts.length; i++) {
          const prev = toXY(pts[i - 1]);
          const cur = toXY(pts[i]);
          const mx = (prev.x + cur.x) / 2;
          const my = (prev.y + cur.y) / 2;
          ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
        }
        const last = toXY(pts[pts.length - 1]);
        ctx.lineTo(last.x, last.y);
      }
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;

    if (pts.length === 1) {
      const p0 = toXY(pts[0]);
      const r = (stroke.size * (stroke.isPen ? penWidthFactor(p0.p) : 1)) * 0.5;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, Math.max(0.75, r), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (stroke.isPen) {
      const localPts = pts.map((pt) => toXY(pt));
      drawSmoothVariableRibbon(ctx, localPts, stroke.size);
    } else {
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      const first = toXY(pts[0]);
      ctx.moveTo(first.x, first.y);
      if (pts.length === 2) {
        const second = toXY(pts[1]);
        ctx.lineTo(second.x, second.y);
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const cur = toXY(pts[i]);
          const next = toXY(pts[i + 1]);
          const mx = (cur.x + next.x) * 0.5;
          const my = (cur.y + next.y) * 0.5;
          ctx.quadraticCurveTo(cur.x, cur.y, mx, my);
        }
        const last = toXY(pts[pts.length - 1]);
        ctx.lineTo(last.x, last.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  undo() {
    if (this.undoOps.length === 0) return false;
    const op = this.undoOps.pop();
    if (op.type === 'add') {
      const idx = this.strokes.lastIndexOf(op.stroke);
      if (idx >= 0) this.strokes.splice(idx, 1);
    } else if (op.type === 'erase') {
      // Re-insert erased strokes in original index order
      const sorted = [...op.items].sort((a, b) => a.index - b.index);
      for (const item of sorted) {
        const pos = Math.min(item.index, this.strokes.length);
        this.strokes.splice(pos, 0, item.stroke);
      }
    } else if (op.type === 'clear') {
      this.strokes = [...op.strokes];
    }
    this.redoOps.push(op);
    this.redraw();
    return true;
  }

  redo() {
    if (this.redoOps.length === 0) return false;
    const op = this.redoOps.pop();
    if (op.type === 'add') {
      this.strokes.push(op.stroke);
    } else if (op.type === 'erase') {
      const toRemove = new Set(op.items.map((x) => x.stroke));
      this.strokes = this.strokes.filter((s) => !toRemove.has(s));
    } else if (op.type === 'clear') {
      this.strokes = [];
    }
    this.undoOps.push(op);
    this.redraw();
    return true;
  }

  clear() {
    if (this.strokes.length === 0) return false;
    const prev = [...this.strokes];
    this.strokes = [];
    this.undoOps.push({ type: 'clear', strokes: prev });
    this.redoOps = [];
    this.onHistoryCommit('ink');
    this.redraw();
    return true;
  }

  getStrokes() {
    return JSON.parse(JSON.stringify(
      this.strokes.map(({ _lastLocal, _smooth, _rawLast, _lastAccepted, _lastMid, ...rest }) => rest)
    ));
  }

  setStrokes(strokes) {
    this.strokes = Array.isArray(strokes) ? JSON.parse(JSON.stringify(strokes)) : [];
    this.undoOps = [];
    this.redoOps = [];
    this.redraw();
  }

  // Composite stage canvas + scratchpad paper + ink canvas into a single crisp offscreen canvas
  renderStageComposite(outCtx, outW, outH) {
    const palette = getPalette();
    outCtx.save();
    outCtx.fillStyle = palette.bg;
    outCtx.fillRect(0, 0, outW, outH);

    const frameW = this.stageFrameEl.clientWidth;
    const frameH = this.stageFrameEl.clientHeight;
    if (!frameW || !frameH) {
      outCtx.restore();
      return;
    }

    const scale = Math.min(outW / frameW, outH / frameH);
    const drawW = frameW * scale;
    const drawH = frameH * scale;
    const offsetX = (outW - drawW) / 2;
    const offsetY = (outH - drawH) / 2;

    outCtx.translate(offsetX, offsetY);
    outCtx.beginPath();
    outCtx.rect(0, 0, drawW, drawH);
    outCtx.clip();

    if (!this.viewportAdapter) {
      outCtx.translate(this.view.x * scale, this.view.y * scale);
      outCtx.scale(this.view.scale, this.view.scale);
    }

    // 1. Draw any <canvas> elements inside modelStage
    const stageLeft = this.modelStageEl.offsetLeft;
    const stageTop = this.modelStageEl.offsetTop;
    const canvases = this.modelStageEl.querySelectorAll('canvas');
    canvases.forEach((c) => {
      const cw = c.clientWidth || c.offsetWidth;
      const ch = c.clientHeight || c.offsetHeight;
      if (cw > 0 && ch > 0 && c.width > 0 && c.height > 0) {
        const dx = (stageLeft + c.offsetLeft) * scale;
        const dy = (stageTop + c.offsetTop) * scale;
        outCtx.drawImage(c, dx, dy, cw * scale, ch * scale);
      }
    });

    // 2. Draw scratchpad divider & paper pattern if open
    if (!this.scratchpadEl.classList.contains('hidden')) {
      const sx = this.scratchpadEl.offsetLeft * scale;
      const sy = this.scratchpadEl.offsetTop * scale;
      const sw = this.scratchpadEl.offsetWidth * scale;
      const sh = this.scratchpadEl.offsetHeight * scale;

      outCtx.fillStyle = palette.bg;
      outCtx.fillRect(sx, sy, sw, sh);

      const paper = this.scratchpadEl.dataset.paper || 'blank';
      if (paper === 'dots') {
        outCtx.fillStyle = palette.grid;
        const step = 20 * scale;
        for (let x = sx + step; x < sx + sw; x += step) {
          for (let y = sy + step; y < sy + sh; y += step) {
            outCtx.beginPath();
            outCtx.arc(x, y, 1.3 * scale, 0, Math.PI * 2);
            outCtx.fill();
          }
        }
      } else if (paper === 'grid') {
        outCtx.strokeStyle = palette.grid;
        outCtx.lineWidth = Math.max(1, scale);
        const step = 24 * scale;
        outCtx.beginPath();
        for (let x = sx + step; x < sx + sw; x += step) {
          outCtx.moveTo(x, sy);
          outCtx.lineTo(x, sy + sh);
        }
        for (let y = sy + step; y < sy + sh; y += step) {
          outCtx.moveTo(sx, y);
          outCtx.lineTo(sx + sw, y);
        }
        outCtx.stroke();
      }

      outCtx.strokeStyle = palette.cardBorder;
      outCtx.lineWidth = 1.5 * scale;
      outCtx.setLineDash([6 * scale, 5 * scale]);
      outCtx.beginPath();
      outCtx.moveTo(sx, sy);
      outCtx.lineTo(sx, sy + sh);
      outCtx.stroke();
      outCtx.setLineDash([]);
    }

    // 3. Draw transparent ink canvas on top with high-quality resampling
    if (this.canvas.width > 0 && this.canvas.height > 0) {
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(this.canvas, 0, 0, drawW, drawH);
    }

    outCtx.restore();
  }

  exportCompositePNG(filenamePrefix = 'mathecon-snapshot') {
    const outW = Math.round((this.stageFrameEl.clientWidth || 1200) * 2);
    const outH = Math.round((this.stageFrameEl.clientHeight || 800) * 2);
    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const octx = off.getContext('2d');
    this.renderStageComposite(octx, outW, outH);

    const a = document.createElement('a');
    a.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    a.href = off.toDataURL('image/png');
    a.click();
  }
}
