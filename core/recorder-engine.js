// core/recorder-engine.js — Configurable Screen & Canvas Recording Studio
// Supports:
//  1) Zero-Popup Canvas Direct mode (composites active model canvas + scratchpad + ink at exact 720p~4K & 24/30/60fps)
//  2) Browser Region / Tab Capture (getDisplayMedia + CropTarget when available, resampled to exact W x H & FPS)
//  3) Optional Microphone Audio track + live level meter
//  4) MP4 H.264 priority (Jianying/PR ready) with automatic WebM VP9/VP8 fallback
//  5) iPad Safari detection & clean-stage helper

import { getPalette, getLang } from './theme-i18n.js';
import { remuxFragmentedMp4Blob } from './mp4-remuxer.js';

const RESOLUTION_MAP = {
  '720': { w: 1280, h: 720 },
  '1080': { w: 1920, h: 1080 },
  '1440': { w: 2560, h: 1440 },
  '2160': { w: 3840, h: 2160 },
};

export function detectBestMimeType() {
  if (typeof MediaRecorder === 'undefined') {
    return { supported: false, mimeType: '', ext: 'mp4', label: 'MediaRecorder unavailable' };
  }
  const candidates = [
    { mime: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 High + AAC · 剪映直导)' },
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4', label: 'MP4 (H.264 + AAC · 剪映直导)' },
    { mime: 'video/mp4', ext: 'mp4', label: 'MP4 (原生容器 · 剪映直导)' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm', label: 'WebM (VP9 高清 + Opus)' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm', label: 'WebM (VP8 + Opus)' },
    { mime: 'video/webm', ext: 'webm', label: 'WebM (通用)' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) {
      return { supported: true, mimeType: c.mime, ext: c.ext, label: c.label };
    }
  }
  return { supported: true, mimeType: '', ext: 'webm', label: 'Default WebM' };
}

export function isIPadOrIOS() {
  const ua = navigator.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export class RecorderEngine {
  constructor({ stageFrameEl, fullWorkspaceEl, inkEngine, onStateChange, onRecordingReady }) {
    this.stageFrameEl = stageFrameEl;
    this.fullWorkspaceEl = fullWorkspaceEl;
    this.inkEngine = inkEngine;
    this.onStateChange = onStateChange || (() => {});
    this.onRecordingReady = onRecordingReady || (() => {});

    this.isRecording = false;
    this.mediaRecorder = null;
    this.chunks = [];
    this.startTime = 0;
    this.timerInterval = null;

    this.displayStream = null;
    this.micStream = null;
    this.videoEl = null;
    this.compositorCanvas = null;
    this.compositorRaf = null;
    this.activeCodec = detectBestMimeType();

    // Mic preview analyzer
    this.previewMicStream = null;
    this.audioCtx = null;
    this.meterRaf = null;
  }

  getCapabilities() {
    const codec = detectBestMimeType();
    const hasDisplayMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
    const hasCropTarget = typeof window.CropTarget !== 'undefined' && typeof window.CropTarget.fromElement === 'function';
    const hasCanvasCapture = typeof HTMLCanvasElement !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
    const isIOS = isIPadOrIOS();
    return { codec, hasDisplayMedia, hasCropTarget, hasCanvasCapture, isIOS };
  }

  computeDimensions(resKey, aspect) {
    const base = RESOLUTION_MAP[resKey] || RESOLUTION_MAP['1080'];
    if (aspect === '9:16') {
      return { width: base.h, height: base.w };
    }
    if (aspect === 'free') {
      const rect = this.stageFrameEl.getBoundingClientRect();
      const ratio = rect.width && rect.height ? rect.width / rect.height : 16 / 9;
      if (ratio >= 1) {
        return { width: base.w, height: Math.round((base.w / ratio) / 2) * 2 };
      }
      return { width: Math.round((base.h * ratio) / 2) * 2, height: base.h };
    }
    return { width: base.w, height: base.h };
  }

  async startMicPreview(barEl) {
    this.stopMicPreview();
    try {
      this.previewMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContextCtor();
      const src = this.audioCtx.createMediaStreamSource(this.previewMicStream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!this.previewMicStream) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const level = Math.min(100, Math.round((sum / data.length) * 1.4));
        if (barEl) barEl.style.width = `${level}%`;
        this.meterRaf = requestAnimationFrame(tick);
      };
      this.meterRaf = requestAnimationFrame(tick);
      return true;
    } catch (err) {
      console.warn('Mic permission denied:', err);
      return false;
    }
  }

  stopMicPreview() {
    if (this.meterRaf) {
      cancelAnimationFrame(this.meterRaf);
      this.meterRaf = null;
    }
    if (this.previewMicStream) {
      this.previewMicStream.getTracks().forEach((tr) => tr.stop());
      this.previewMicStream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  async start(options) {
    if (this.isRecording) return;
    this.stopMicPreview();

    const {
      engine = 'canvas-direct', // 'canvas-direct' | 'region-capture'
      scope = 'stage',          // 'stage' | 'full'
      resolution = '1080',
      aspect = '16:9',
      fps = 60,
      bitrate = 8000000,
      includeMic = false,
      countdown = 3,
      modelSlug = 'model',
    } = options;

    this.activeCodec = detectBestMimeType();
    if (!this.activeCodec.supported) {
      throw new Error(getLang() === 'en'
        ? 'This browser does not support MediaRecorder. Please use Clean Stage + System Screen Recording.'
        : '当前浏览器不支持 MediaRecorder，请点击「纯净舞台」配合系统录屏。');
    }

    const { width, height } = this.computeDimensions(resolution, aspect);
    const numFps = parseInt(fps, 10) || 30;
    const numBitrate = parseInt(bitrate, 10) || 8000000;

    // Acquire Mic first if requested
    if (includeMic) {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
    }

    // Prepare compositor canvas at exact requested resolution
    this.compositorCanvas = document.createElement('canvas');
    this.compositorCanvas.width = width;
    this.compositorCanvas.height = height;
    const compCtx = this.compositorCanvas.getContext('2d', { alpha: false });

    const useRegion = engine === 'region-capture' || scope === 'full';
    if (useRegion) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        this.cleanupStreams();
        throw new Error(getLang() === 'en'
          ? 'Region/Tab capture requires desktop Chrome/Edge. Try Zero-Popup Canvas Direct or System Screen Recording.'
          : '区域/整窗录屏需要桌面端 Chrome/Edge，请改用「零弹窗直录」或系统录屏。');
      }

      this.displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: 'browser',
          frameRate: { ideal: numFps, max: numFps },
        },
        audio: false,
        preferCurrentTab: true,
      });

      const videoTrack = this.displayStream.getVideoTracks()[0];
      videoTrack.addEventListener('ended', () => {
        if (this.isRecording) this.stop();
      });

      // Use Chromium Region Capture (CropTarget) to isolate only the target element
      const targetEl = scope === 'full' ? this.fullWorkspaceEl : this.stageFrameEl;
      if (typeof window.CropTarget !== 'undefined' && typeof videoTrack.cropTo === 'function') {
        try {
          const cropTarget = await window.CropTarget.fromElement(targetEl);
          await videoTrack.cropTo(cropTarget);
        } catch (cropErr) {
          console.warn('CropTarget fallback:', cropErr);
        }
      }

      this.videoEl = document.createElement('video');
      this.videoEl.srcObject = this.displayStream;
      this.videoEl.muted = true;
      this.videoEl.playsInline = true;
      await this.videoEl.play();
    }

    // Optional countdown before recording begins
    if (countdown > 0) {
      await this.runCountdown(countdown);
    }

    // Draw a single composited frame to the offscreen recording canvas
    const drawOneFrame = () => {
      if (useRegion && this.videoEl && this.videoEl.readyState >= 2) {
        const vw = this.videoEl.videoWidth || width;
        const vh = this.videoEl.videoHeight || height;
        compCtx.fillStyle = getPalette().outerBg;
        compCtx.fillRect(0, 0, width, height);
        const scale = Math.min(width / vw, height / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        compCtx.drawImage(this.videoEl, (width - dw) / 2, (height - dh) / 2, dw, dh);
      } else {
        this.inkEngine.renderStageComposite(compCtx, width, height);
      }
    };

    // Paint initial frame synchronously BEFORE captureStream starts (prevents black frame 0 & timestamp jump)
    drawOneFrame();

    // Paced compositor loop matching target FPS (avoids 120Hz ProMotion over-rendering & frame-interval jitter)
    const minFrameIntervalMs = (1000 / numFps) * 0.92;
    let lastPaintTs = 0;
    const renderFrame = (ts) => {
      if (!this.isRecording) return;
      if (!lastPaintTs || ts - lastPaintTs >= minFrameIntervalMs) {
        lastPaintTs = ts;
        drawOneFrame();
      }
      this.compositorRaf = requestAnimationFrame(renderFrame);
    };

    const canvasStream = this.compositorCanvas.captureStream(numFps);
    const tracks = [...canvasStream.getVideoTracks()];
    if (this.micStream) {
      tracks.push(...this.micStream.getAudioTracks());
    }
    const combinedStream = new MediaStream(tracks);

    const recorderOpts = { videoBitsPerSecond: numBitrate };
    if (this.activeCodec.mimeType) {
      recorderOpts.mimeType = this.activeCodec.mimeType;
    }

    this.chunks = [];
    this.mediaRecorder = new MediaRecorder(combinedStream, recorderOpts);
    this.mediaRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
    };

    const recordMeta = {
      width,
      height,
      fps: numFps,
      bitrate: numBitrate,
      ext: this.activeCodec.ext,
      mimeType: this.activeCodec.mimeType || 'video/webm',
      modelSlug,
    };

    this.mediaRecorder.onstop = async () => {
      const wallDurationSec = Math.max(0.5, (Date.now() - this.startTime) / 1000);
      const rawBlob = new Blob(this.chunks, { type: recordMeta.mimeType });
      this.chunks = [];
      this.cleanupStreams();

      let finalBlob = rawBlob;
      let finalDurationSec = wallDurationSec;
      let remuxed = false;
      let fixedDurations = 0;

      // Automatically remux browser fragmented MP4 (Safari/WebKit iso5/hlsf & Chrome fMP4)
      // into a 100% standard Fast-Start MP4 with sanitized timestamps & full seek tables!
      if (recordMeta.ext === 'mp4' || recordMeta.mimeType.includes('mp4')) {
        const res = await remuxFragmentedMp4Blob(rawBlob);
        finalBlob = res.blob;
        remuxed = res.remuxed;
        fixedDurations = res.fixedDurations;
        if (res.durationSec && res.durationSec > 0.2) {
          finalDurationSec = res.durationSec;
        }
        if (fixedDurations > 0) {
          console.info(`[MathEcon Recorder] Auto-repaired ${fixedDurations} browser fMP4 timestamp(s) into standard Fast-Start MP4.`);
        }
      }

      this.onStateChange({ isRecording: false, elapsedSec: 0 });
      this.onRecordingReady({
        blob: finalBlob,
        durationSec: finalDurationSec,
        remuxed,
        fixedDurations,
        ...recordMeta,
      });
    };

    this.isRecording = true;
    this.startTime = Date.now();
    this.mediaRecorder.start(1000);
    this.compositorRaf = requestAnimationFrame(renderFrame);

    this.onStateChange({ isRecording: true, elapsedSec: 0 });
    this.timerInterval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - this.startTime) / 1000);
      this.onStateChange({ isRecording: true, elapsedSec });
    }, 500);
  }

  stop() {
    if (!this.isRecording) return;
    this.isRecording = false;
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.compositorRaf) {
      cancelAnimationFrame(this.compositorRaf);
      this.compositorRaf = null;
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    } else {
      this.cleanupStreams();
      this.onStateChange({ isRecording: false, elapsedSec: 0 });
    }
  }

  cleanupStreams() {
    if (this.displayStream) {
      this.displayStream.getTracks().forEach((tr) => tr.stop());
      this.displayStream = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((tr) => tr.stop());
      this.micStream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
      this.videoEl = null;
    }
  }

  runCountdown(seconds) {
    return new Promise((resolve) => {
      const overlay = document.getElementById('countdown-overlay');
      const numEl = document.getElementById('countdown-num');
      if (!overlay || !numEl) return resolve();

      let rem = seconds;
      overlay.classList.remove('hidden');
      numEl.textContent = String(rem);

      const id = setInterval(() => {
        rem -= 1;
        if (rem <= 0) {
          clearInterval(id);
          overlay.classList.add('hidden');
          resolve();
        } else {
          numEl.textContent = String(rem);
        }
      }, 1000);
    });
  }
}

export function formatTimeMMSS(totalSec) {
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(Math.floor(totalSec % 60)).padStart(2, '0');
  return `${m}:${s}`;
}
