// core/ink-engine.js — Apple Pencil pressure-sensitive & mouse handwriting engine
// Supports: Pen, Highlighter, Stroke Eraser, Fading Laser Pointer, Anchored Strokes (stage vs scratchpad),
// Smart Apple Pencil Auto-Draw (Pencil writes even in Interact mode while Finger manipulates the model!),
// Undo/Redo, Snapshots serialization, and Composite PNG export.

import { getPalette, getLang, t, UI_STRINGS } from './theme-i18n.js';

export class InkEngine {
  constructor({ stageFrameEl, cameraEl, modelStageEl, scratchpadEl, inkCanvasEl, inkDockEl, zoomPillEl, zoomLabelEl, resetZoomBtnEl, onToolChange }) {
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

    this.tool = 'interact'; // 'interact' | 'pen' | 'highlighter' | 'eraser' | 'laser'
    this.color = getPalette().inkDefault;
    this.penSize = 3.8;
    this.fingerDraw = false; // On iPad: false = Apple Pencil writes & Finger manipulates / 2-finger zooms+pans

    // Viewport camera state (for 2-finger pinch zoom & pan in Pencil-Only mode)
    this.view = { x: 0, y: 0, scale: 1 };
    this.touchPoints = new Map();
    this.pinchPrev = null;

    this.strokes = [];
    this.redoStack = [];
    this.activeStroke = null;
    this.activePointerId = null;
    this.isPenOverride = false; // true when Apple Pencil writes during 'interact' mode
    this.strokeStartTs = 0;

    // Laser pointer ephemeral trail
    this.laserPoints = [];
    this.laserRaf = null;

    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 2, 2.5);

    this.bindEvents();
    this.buildColorSwatches();
    this.resize();
    this.applyViewportTransform();
  }

  bindEvents() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.stageFrameEl);
    this.resizeObserver.observe(this.modelStageEl);

    if (this.resetZoomBtnEl) {
      this.resetZoomBtnEl.addEventListener('click', () => this.resetViewport());
    }

    // Prevent iPadOS Safari native page pinch-zoom inside the stage frame
    const preventSafariGesture = (e) => e.preventDefault();
    this.stageFrameEl.addEventListener('gesturestart', preventSafariGesture, { passive: false });
    this.stageFrameEl.addEventListener('gesturechange', preventSafariGesture, { passive: false });
    this.stageFrameEl.addEventListener('gestureend', preventSafariGesture, { passive: false });

    // Capture-phase: (1) Apple Pencil auto-draw in interact mode, (2) Two-finger pinch-zoom & pan
    this.stageFrameEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.ink-dock') || e.target.closest('.viewport-zoom-pill') || e.target.closest('.scratchpad-header')) return;

      if (e.pointerType === 'touch') {
        this.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touchPoints.size >= 2) {
          // Enter two-finger zoom/pan cleanly
          this.stageFrameEl.dataset.pinching = '1';
          // Cancel accidental touch stroke started just before second finger landed
          if (this.activeStroke && !this.activeStroke.isPen && (performance.now() - this.strokeStartTs < 240)) {
            if (this.strokes[this.strokes.length - 1] === this.activeStroke) {
              this.strokes.pop();
            }
            this.finishDrawing();
            this.redraw();
          }
          this.pinchPrev = this.computePinchMetrics();
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      if (this.tool === 'interact' && e.pointerType === 'pen') {
        this.isPenOverride = true;
        e.preventDefault();
        e.stopPropagation();
        this.startDrawing(e, 'pen');
      }
    }, { capture: true });

    // Standard drawing on ink-canvas when a drawing tool is active
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.tool === 'interact') return;
      if (this.touchPoints.size >= 2) {
        e.preventDefault();
        return;
      }
      // Palm / finger rejection in Pencil-Only mode (prevent default so Safari passes 2-finger pinch cleanly)
      if (e.pointerType === 'touch' && !this.fingerDraw) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      this.startDrawing(e, this.tool);
    });

    // Desktop / iPad trackpad pinch-zoom & pan while in drawing modes
    this.stageFrameEl.addEventListener('wheel', (e) => {
      if (e.target.closest('.ink-dock') || e.target.closest('.viewport-zoom-pill')) return;
      if (this.tool === 'interact' && !e.ctrlKey) return;
      if (e.ctrlKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.008);
        this.zoomAtClientPoint(e.clientX, e.clientY, factor);
      } else if (this.isViewportTransformed()) {
        e.preventDefault();
        this.panBy(-e.deltaX, -e.deltaY);
      }
    }, { passive: false });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' && this.touchPoints.has(e.pointerId)) {
        this.touchPoints.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touchPoints.size >= 2) {
          e.preventDefault();
          const cur = this.computePinchMetrics();
          if (this.pinchPrev && this.pinchPrev.dist > 8 && cur.dist > 8) {
            const factor = cur.dist / this.pinchPrev.dist;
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

  zoomAtClientPoint(clientX, clientY, factor) {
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
    this.view.x += dx;
    this.view.y += dy;
    this.clampViewport();
    this.applyViewportTransform();
  }

  resetViewport() {
    this.view = { x: 0, y: 0, scale: 1 };
    this.applyViewportTransform();
  }

  applyViewportTransform() {
    if (this.cameraEl && this.cameraEl !== this.stageFrameEl) {
      this.cameraEl.style.transform = `translate3d(${this.view.x}px, ${this.view.y}px, 0) scale(${this.view.scale})`;
    }
    if (this.zoomLabelEl) {
      this.zoomLabelEl.textContent = `${Math.round(this.view.scale * 100)}%`;
    }
    if (this.zoomPillEl) {
      this.zoomPillEl.classList.toggle('hidden', !this.isViewportTransformed());
    }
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
    const w = this.stageFrameEl.clientWidth;
    const h = this.stageFrameEl.clientHeight;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.dpr = Math.min(window.devicePixelRatio || 2, 2.5);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.clampViewport();
    this.applyViewportTransform();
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
    return 'stage';
  }

  startDrawing(e, effectiveTool) {
    this.activePointerId = e.pointerId;
    this.strokeStartTs = performance.now();
    const local = this.clientToLocal(e.clientX, e.clientY);
    const pressure = e.pointerType === 'pen' ? Math.max(0.15, e.pressure || 0.5) : 0.65;

    if (effectiveTool === 'laser') {
      this.laserPoints.push({ x: local.x, y: local.y, ts: performance.now() });
      this.startLaserLoop();
      return;
    }

    if (effectiveTool === 'eraser') {
      this.eraseAt(local.x, local.y);
      return;
    }

    const anchor = this.detectAnchor(local.x, local.y);
    const box = this.getAnchorBox(anchor);
    const nx = (local.x - box.left) / box.width;
    const ny = (local.y - box.top) / box.height;

    this.activeStroke = {
      tool: effectiveTool, // 'pen' | 'highlighter'
      color: this.color,
      size: effectiveTool === 'highlighter' ? this.penSize * 4.8 : this.penSize,
      isPen: e.pointerType === 'pen',
      anchor,
      points: [{ nx, ny, p: pressure }],
    };
    this.strokes.push(this.activeStroke);
    this.redoStack = [];
    this.redraw();
  }

  continueDrawing(e) {
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    const effectiveTool = this.isPenOverride ? 'pen' : this.tool;

    for (const ev of events) {
      const local = this.clientToLocal(ev.clientX, ev.clientY);

      if (effectiveTool === 'laser') {
        this.laserPoints.push({ x: local.x, y: local.y, ts: performance.now() });
        this.startLaserLoop();
        continue;
      }

      if (effectiveTool === 'eraser') {
        this.eraseAt(local.x, local.y);
        continue;
      }

      if (!this.activeStroke) continue;
      const box = this.getAnchorBox(this.activeStroke.anchor);
      const nx = (local.x - box.left) / box.width;
      const ny = (local.y - box.top) / box.height;
      const pressure = ev.pointerType === 'pen' ? Math.max(0.15, ev.pressure || 0.5) : 0.65;

      const pts = this.activeStroke.points;
      const last = pts[pts.length - 1];
      const dx = (nx - last.nx) * box.width;
      const dy = (ny - last.ny) * box.height;
      if (dx * dx + dy * dy >= 1.5) {
        pts.push({ nx, ny, p: pressure });
      }
    }

    if (effectiveTool !== 'laser') {
      this.redraw();
    }
  }

  finishDrawing() {
    this.activeStroke = null;
    this.activePointerId = null;
    this.isPenOverride = false;
  }

  eraseAt(x, y) {
    const threshold = 16;
    let changed = false;
    const kept = [];

    for (const stroke of this.strokes) {
      if (stroke.anchor === 'scratchpad' && this.scratchpadEl.classList.contains('hidden')) {
        kept.push(stroke);
        continue;
      }
      const box = this.getAnchorBox(stroke.anchor);
      let hit = false;
      for (let i = 0; i < stroke.points.length; i++) {
        const pt = stroke.points[i];
        const px = box.left + pt.nx * box.width;
        const py = box.top + pt.ny * box.height;
        if (Math.hypot(px - x, py - y) <= threshold + stroke.size * 0.4) {
          hit = true;
          break;
        }
      }
      if (hit) {
        this.redoStack.push(stroke);
        changed = true;
      } else {
        kept.push(stroke);
      }
    }

    if (changed) {
      this.strokes = kept;
      this.redraw();
    }
  }

  startLaserLoop() {
    if (this.laserRaf) return;
    const step = () => {
      const now = performance.now();
      this.laserPoints = this.laserPoints.filter((pt) => now - pt.ts < 750);
      this.redraw();
      if (this.laserPoints.length > 0) {
        this.laserRaf = requestAnimationFrame(step);
      } else {
        this.laserRaf = null;
      }
    };
    this.laserRaf = requestAnimationFrame(step);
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

    // Render laser trail
    if (this.laserPoints.length > 0) {
      const now = performance.now();
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < this.laserPoints.length; i++) {
        const p0 = this.laserPoints[i - 1];
        const p1 = this.laserPoints[i];
        const age = (now - p1.ts) / 750;
        const alpha = Math.max(0, 1 - age);
        ctx.strokeStyle = `rgba(255, 45, 45, ${alpha * 0.85})`;
        ctx.lineWidth = 6 * alpha + 1.5;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      const head = this.laserPoints[this.laserPoints.length - 1];
      ctx.fillStyle = '#FF2D2D';
      ctx.shadowColor = '#FF2D2D';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawStroke(ctx, stroke) {
    if (stroke.anchor === 'scratchpad' && this.scratchpadEl.classList.contains('hidden')) {
      return;
    }
    const pts = stroke.points;
    if (!pts || pts.length === 0) return;
    const box = this.getAnchorBox(stroke.anchor);

    const toXY = (pt) => ({
      x: box.left + pt.nx * box.width,
      y: box.top + pt.ny * box.height,
      p: pt.p ?? 0.65,
    });

    ctx.save();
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

    // Pen: pressure-sensitive segments for Apple Pencil, smooth quadratic curve for mouse
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;

    if (pts.length === 1) {
      const p0 = toXY(pts[0]);
      const r = (stroke.size * (stroke.isPen ? 0.5 + p0.p * 0.85 : 1)) / 2;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, Math.max(1, r), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    if (stroke.isPen) {
      for (let i = 1; i < pts.length; i++) {
        const p0 = toXY(pts[i - 1]);
        const p1 = toXY(pts[i]);
        const pAvg = (p0.p + p1.p) * 0.5;
        ctx.lineWidth = Math.max(1, stroke.size * (0.45 + pAvg * 0.95));
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      const first = toXY(pts[0]);
      ctx.moveTo(first.x, first.y);
      for (let i = 1; i < pts.length; i++) {
        const prev = toXY(pts[i - 1]);
        const cur = toXY(pts[i]);
        const mx = (prev.x + cur.x) / 2;
        const my = (prev.y + cur.y) / 2;
        ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
      }
      const last = toXY(pts[pts.length - 1]);
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  undo() {
    if (this.strokes.length === 0) return false;
    this.redoStack.push(this.strokes.pop());
    this.redraw();
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.strokes.push(this.redoStack.pop());
    this.redraw();
    return true;
  }

  clear() {
    if (this.strokes.length === 0) return;
    this.redoStack.push(...this.strokes);
    this.strokes = [];
    this.redraw();
  }

  getStrokes() {
    return JSON.parse(JSON.stringify(this.strokes));
  }

  setStrokes(strokes) {
    this.strokes = Array.isArray(strokes) ? JSON.parse(JSON.stringify(strokes)) : [];
    this.redoStack = [];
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

    // Fit stageFrame into outW x outH cleanly (contain)
    const scale = Math.min(outW / frameW, outH / frameH);
    const drawW = frameW * scale;
    const drawH = frameH * scale;
    const offsetX = (outW - drawW) / 2;
    const offsetY = (outH - drawH) / 2;

    outCtx.translate(offsetX, offsetY);
    outCtx.beginPath();
    outCtx.rect(0, 0, drawW, drawH);
    outCtx.clip();

    // Apply current viewport camera pan & zoom
    outCtx.translate(this.view.x * scale, this.view.y * scale);
    outCtx.scale(this.view.scale, this.view.scale);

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

    // 3. Draw transparent ink canvas on top
    if (this.canvas.width > 0 && this.canvas.height > 0) {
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
