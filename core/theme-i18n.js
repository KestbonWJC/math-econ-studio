// core/theme-i18n.js — Theme palettes & EN / Bilingual i18n manager

const STORAGE_THEME = 'mathecon_theme_v1';
const STORAGE_LANG = 'mathecon_lang_v1';

let currentTheme = localStorage.getItem(STORAGE_THEME) || 'cream';
let currentLang = localStorage.getItem(STORAGE_LANG) || 'bilingual'; // 'bilingual' | 'en'
const listeners = new Set();

export const PALETTES = {
  cream: {
    bg: '#FFFDF8',
    outerBg: '#FAF6EE',
    card: '#FFFDF8',
    cardBorder: '#E3D9C6',
    grid: '#EFE8DA',
    axis: '#3A3F47',
    text: '#1F2328',
    muted: '#6E6557',
    primary: '#1A73E8',
    danger: '#D93025',
    success: '#188038',
    warning: '#D97706',
    aigc: '#7C3AED',
    highlight: 'rgba(255, 224, 102, 0.42)',
    origCurve: '#8C959F',
    intermediateCurve: '#1A73E8',
    roadTrack: '#E8DFCF',
    inkDefault: '#1F2328',
    inkColors: ['#1F2328', '#D93025', '#1A73E8', '#188038', '#9333EA', '#D97706'],
  },
  dark: {
    bg: '#171B23',
    outerBg: '#13161C',
    card: '#1E2430',
    cardBorder: '#323D4F',
    grid: '#242B38',
    axis: '#9AA5B8',
    text: '#F0F3F8',
    muted: '#9AA5B8',
    primary: '#4DA3FF',
    danger: '#FF6B6B',
    success: '#4CD97B',
    warning: '#FFD166',
    aigc: '#A78BFA',
    highlight: 'rgba(255, 224, 102, 0.25)',
    origCurve: '#7A8699',
    intermediateCurve: '#4DA3FF',
    roadTrack: '#2A3343',
    inkDefault: '#F8FAFC',
    inkColors: ['#F8FAFC', '#FF6B6B', '#4DA3FF', '#4CD97B', '#C084FC', '#FFE066'],
  },
  black: {
    bg: '#000000',
    outerBg: '#000000',
    card: '#0D0D0D',
    cardBorder: '#2C2C2C',
    grid: '#181818',
    axis: '#A3A3A3',
    text: '#FFFFFF',
    muted: '#A3A3A3',
    primary: '#38BDF8',
    danger: '#FF5A5F',
    success: '#4ADE80',
    warning: '#FFE066',
    aigc: '#C084FC',
    highlight: 'rgba(255, 224, 102, 0.28)',
    origCurve: '#737373',
    intermediateCurve: '#38BDF8',
    roadTrack: '#1F1F1F',
    inkDefault: '#FFFFFF',
    inkColors: ['#FFFFFF', '#FF5A5F', '#38BDF8', '#4ADE80', '#E879F9', '#FFE066'],
  },
  green: {
    bg: '#00B140',
    outerBg: '#00B140',
    card: 'rgba(11, 18, 21, 0.88)',
    cardBorder: 'rgba(255, 255, 255, 0.35)',
    grid: 'rgba(255, 255, 255, 0.16)',
    axis: '#FFFFFF',
    text: '#FFFFFF',
    muted: '#E8F7EE',
    primary: '#FFE066',
    danger: '#FF3B30',
    success: '#A7F3D0',
    warning: '#FFE066',
    aigc: '#F472B6',
    highlight: 'rgba(255, 224, 102, 0.42)',
    origCurve: 'rgba(255, 255, 255, 0.65)',
    intermediateCurve: '#38BDF8',
    roadTrack: 'rgba(11, 18, 21, 0.55)',
    inkDefault: '#FFFFFF',
    inkColors: ['#FFFFFF', '#FFE066', '#FF3B30', '#111827', '#38BDF8', '#F472B6'],
  },
};

export const UI_STRINGS = {
  library: { en: 'Library', bi: '模型库' },
  toolInteract: { en: 'Interact', bi: '操控' },
  toolPen: { en: 'Pen', bi: '钢笔' },
  toolHighlight: { en: 'Highlight', bi: '荧光笔' },
  toolEraser: { en: 'Eraser', bi: '橡皮' },
  toolLaser: { en: 'Laser', bi: '激光' },
  clearNotes: { en: 'Clear Ink', bi: '清空笔记' },
  scratchpad: { en: 'Scratchpad', bi: '演草区' },
  snapshots: { en: 'Snapshots', bi: '快照' },
  recPreview: { en: 'Preview', bi: '预演' },
  recPreviewActive: { en: 'Rec Framing Preview', bi: '录屏预演画幅' },
  recLiveActive: { en: 'Recording · Outside UI not captured', bi: '正在录制 · 框外调节面板不会被录到' },
  exitPreview: { en: 'Exit', bi: '退出预演' },
  record: { en: 'Record', bi: '录屏' },
  brandSub: { en: 'MATH · ECON · AIGC Interactive Lab', bi: 'MATH · ECON · AIGC 互动教学模型库' },
  categoryMenu: { en: 'Categories (L1–L3)', bi: '自定义分类菜单 (1-3级)' },
  manageCategories: { en: '⚙️ Manage', bi: '⚙️ 管理分类' },
  doneManageCategories: { en: '✓ Done', bi: '✓ 完成管理' },
  addLevel1: { en: '+ New Level 1', bi: '+ 新建一级分类' },
  resetCategories: { en: 'Reset', bi: '恢复默认' },
  exportCategories: { en: 'Export', bi: '导出' },
  importCategories: { en: 'Import', bi: '导入' },
  uncategorized: { en: 'Uncategorized', bi: '未分类' },
  allModels: { en: 'All Models', bi: '全部模型' },
  save: { en: 'Save', bi: '保存' },
  cancel: { en: 'Cancel', bi: '取消' },
  filterSubject: { en: 'Discipline', bi: '学科分类 Subject' },
  filterProgram: { en: 'Curriculum', bi: '课程 Program' },
  all: { en: 'All', bi: '全部' },
  math: { en: 'MATH', bi: 'MATH' },
  econ: { en: 'ECON', bi: 'ECON' },
  aigc: { en: 'AIGC', bi: 'AIGC' },
  foundation: { en: 'Foundation', bi: '预科' },
  general: { en: 'General / ZPD', bi: '通识/ZPD' },
  scratchpadTitle: { en: 'Algebra & Notes Scratchpad', bi: '代数推导 / 手写草稿区' },
  paperBlank: { en: 'Blank', bi: '纯白' },
  paperDots: { en: 'Dots', bi: '点阵' },
  paperGrid: { en: 'Grid', bi: '方格' },
  pencilOnly: { en: 'Pencil Only', bi: '仅 Pencil 写' },
  fingerAlso: { en: 'Finger + Pencil', bi: '手指也可写' },
  resetViewport: { en: '↺ Reset View', bi: '↺ 重置视角' },
  stopRec: { en: 'Stop Recording', bi: '停止录制' },
  toggleInk: { en: '✏️ Ink', bi: '✏️ 笔迹' },
  exitClean: { en: 'Exit Clean Stage (H)', bi: '退出纯净模式 (H)' },
  recStudioTitle: { en: 'Screen Recording Studio', bi: '录屏工作台 / Recording Studio' },
  recCaptureEngine: { en: 'Capture Engine', bi: '录制方式 Capture Engine' },
  recScope: { en: 'Capture Scope', bi: '录制范围 Target' },
  recResolution: { en: 'Resolution', bi: '输出分辨率 Resolution' },
  recAspect: { en: 'Aspect Ratio', bi: '视频画幅 Aspect Ratio' },
  recFps: { en: 'Frame Rate', bi: '帧率 Frame Rate' },
  recBitrate: { en: 'Bitrate Quality', bi: '画质码率 Bitrate' },
  recCountdown: { en: 'Countdown', bi: '开录倒计时 Countdown' },
  recMic: { en: 'Include Microphone Audio', bi: '同步录制麦克风人声 / Mic Audio' },
  ipadCleanBtn: { en: 'Clean Stage (for System Rec)', bi: '纯净舞台（配合 iPad 系统录屏）' },
  startRecNow: { en: 'Start Recording', bi: '开始录制' },
  recDoneTitle: { en: 'Recording Ready', bi: '录制完成 / Recording Ready' },
  filename: { en: 'Filename', bi: '文件名' },
  discard: { en: 'Discard', bi: '丢弃' },
  downloadVideo: { en: '⬇ Save Video', bi: '⬇ 保存录像到本地' },
  snapshotsTitle: { en: 'Lesson Snapshots', bi: '课堂快照存档 / Lesson Snapshots' },
  snapshotsSub: { en: 'Save & restore model parameters + ink strokes + scratchpad', bi: '同时保存「模型参数 + 手写笔迹 + 草稿区」，一键还原' },
  saveSnapshot: { en: 'Save Current', bi: '保存当前状态' },
  exportPng: { en: '📷 Export PNG', bi: '📷 导出画面 PNG' },
  exportJson: { en: '⬇ Export JSON', bi: '⬇ 导出 JSON 备份' },
  importJson: { en: '⬆ Import JSON', bi: '⬆ 导入 JSON' },
};

export function getTheme() {
  return currentTheme;
}

export function getLang() {
  return currentLang;
}

export function getPalette() {
  return PALETTES[currentTheme] || PALETTES.cream;
}

export function t(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (currentLang === 'en') return value.en ?? value.bi ?? value.zh ?? '';
  return value.bi ?? value.zh ?? value.en ?? '';
}

export function setTheme(theme) {
  if (!PALETTES[theme]) return;
  currentTheme = theme;
  localStorage.setItem(STORAGE_THEME, theme);
  document.documentElement.setAttribute('data-theme', theme);
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', PALETTES[theme].outerBg);
  document.querySelectorAll('.theme-dot').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === theme);
  });
  notify('theme');
}

export function setLang(lang) {
  currentLang = lang === 'en' ? 'en' : 'bilingual';
  localStorage.setItem(STORAGE_LANG, currentLang);
  applyStaticI18n();
  notify('lang');
}

export function toggleLang() {
  setLang(currentLang === 'en' ? 'bilingual' : 'en');
}

export function applyStaticI18n() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n;
    if (UI_STRINGS[key]) {
      el.textContent = t(UI_STRINGS[key]);
    }
  });
  const langBtn = document.getElementById('btn-lang');
  if (langBtn) {
    langBtn.textContent = currentLang === 'en' ? 'EN' : '中/EN';
  }
  const searchEl = document.getElementById('catalog-search');
  if (searchEl) {
    searchEl.placeholder = currentLang === 'en' ? 'Search models...' : '搜索模型 / Search models...';
  }
  const snapInput = document.getElementById('snapshot-name-input');
  if (snapInput) {
    snapInput.placeholder = currentLang === 'en'
      ? 'Snapshot title, e.g. Example 2 horizontal stretch...'
      : '输入快照名称，如：例题2-水平伸缩陷阱...';
  }
}

export function onEnvChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(reason) {
  listeners.forEach((fn) => {
    try { fn(reason, { theme: currentTheme, lang: currentLang }); } catch (e) { console.error(e); }
  });
}

export function initEnv() {
  setTheme(currentTheme);
  applyStaticI18n();
}
