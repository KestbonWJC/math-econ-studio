// core/shell.js — Main Application Shell: Catalog, Model Plugin Loader, Ink, Recorder, Snapshots, Shortcuts

import { MODELS } from '../models/registry.js';
import { initEnv, setTheme, toggleLang, getLang, t, onEnvChange, UI_STRINGS } from './theme-i18n.js';
import { InkEngine } from './ink-engine.js';
import { RecorderEngine, formatTimeMMSS } from './recorder-engine.js';
import {
  loadCategoryStore,
  resetCategoryStore,
  addCategory,
  renameCategory,
  deleteCategory,
  assignModelCategory,
  findCategoryPath,
  getCategoryPathLabel,
  getSubtreeCategoryIds,
  flattenCategories,
  countModelsInCategory,
  collectAllCategoryIds,
  parseImportedCategoryJSON,
} from './catalog-categories.js';

const SNAPSHOTS_KEY = 'mathecon_snapshots_v1';

const SUBJECT_META = {
  math: { code: 'MATH', en: 'MATH · Mathematics', bi: 'MATH · 数学' },
  econ: { code: 'ECON', en: 'ECON · Economics', bi: 'ECON · 经济学' },
  aigc: { code: 'AIGC', en: 'AIGC · Generative AI', bi: 'AIGC · 生成式 AI' },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class StudioShell {
  constructor() {
    this.activeModelMeta = null;
    this.activeModelInstance = null;
    this.categoryStore = loadCategoryStore(MODELS);
    this.selectedCategoryId = '__all__'; // '__all__' | '__uncategorized__' | categoryId
    this.expandedCategories = new Set();
    this.categoryManageMode = false;
    this.categoryEditorState = null; // { mode: 'add'|'rename', parentId, catId, depth }
    this.searchQuery = '';
    this.pendingRecording = null;
    this.recPreviewMode = false;
    this.recPreviewAspect = '16:9';
    this.isRecordingOrPreparing = false;
    this.recordingAspect = '16:9';
    this.actionHistory = [];
    this.actionRedo = [];

    // Expand all Level 1 & Level 2 categories initially so the 3-level hierarchy is immediately clear
    for (const n1 of this.categoryStore.tree) {
      this.expandedCategories.add(n1.id);
      for (const n2 of n1.children || []) {
        this.expandedCategories.add(n2.id);
      }
    }

    this.els = {
      catalogDrawer: document.getElementById('catalog-drawer'),
      catalogBackdrop: document.getElementById('catalog-backdrop'),
      catalogList: document.getElementById('catalog-list'),
      catalogCount: document.getElementById('catalog-count'),
      catalogSearch: document.getElementById('catalog-search'),
      categoryTree: document.getElementById('category-tree'),
      categoryManageBtn: document.getElementById('btn-manage-categories'),
      categoryManageTools: document.getElementById('category-manage-tools'),
      categoryInlineEditor: document.getElementById('category-inline-editor'),
      categoryEditorTitle: document.getElementById('cat-editor-title'),
      categoryEditorInput: document.getElementById('cat-editor-input'),
      catalogBreadcrumb: document.getElementById('catalog-active-breadcrumb'),
      catalogFilteredCount: document.getElementById('catalog-filtered-count'),
      headerTitle: document.getElementById('header-model-title'),
      headerSubjectBadge: document.getElementById('header-subject-badge'),
      headerBadge: document.getElementById('header-model-badge'),
      stageViewport: document.getElementById('stage-viewport'),
      stageFramingBody: document.getElementById('stage-framing-body'),
      stageFrameSlot: document.getElementById('stage-frame-slot'),
      stageFrame: document.getElementById('record-target-stage'),
      stageCamera: document.getElementById('stage-camera'),
      recPreviewBtn: document.getElementById('btn-rec-preview'),
      recPreviewBar: document.getElementById('rec-preview-bar'),
      recLiveBar: document.getElementById('rec-live-bar'),
      recLiveAspectTag: document.getElementById('rec-live-aspect-tag'),
      viewportZoomPill: document.getElementById('viewport-zoom-pill'),
      viewportZoomLabel: document.getElementById('viewport-zoom-label'),
      btnResetViewport: document.getElementById('btn-reset-viewport'),
      fullWorkspace: document.getElementById('record-target-full'),
      modelStage: document.getElementById('model-stage'),
      modelControls: document.getElementById('model-controls'),
      controlsPane: document.getElementById('controls-pane'),
      scratchpadPane: document.getElementById('scratchpad-pane'),
      inkCanvas: document.getElementById('ink-canvas'),
      inkDock: document.getElementById('ink-dock'),
      recordModal: document.getElementById('record-modal'),
      previewModal: document.getElementById('preview-modal'),
      snapshotsModal: document.getElementById('snapshots-modal'),
      cleanHud: document.getElementById('clean-hud'),
      cleanRecIndicator: document.getElementById('clean-rec-indicator'),
      btnCleanStopRec: document.getElementById('btn-clean-stop-rec'),
      recordBtn: document.getElementById('btn-record-open'),
      recordBtnLabel: document.getElementById('record-btn-label'),
      toast: document.getElementById('toast'),
    };

    initEnv();
    this.ink = new InkEngine({
      stageFrameEl: this.els.stageFrame,
      cameraEl: this.els.stageCamera,
      modelStageEl: this.els.modelStage,
      scratchpadEl: this.els.scratchpadPane,
      inkCanvasEl: this.els.inkCanvas,
      inkDockEl: this.els.inkDock,
      zoomPillEl: this.els.viewportZoomPill,
      zoomLabelEl: this.els.viewportZoomLabel,
      resetZoomBtnEl: this.els.btnResetViewport,
      onToolChange: (tool) => {
        this.syncToolButtons(tool);
        if (this.recPreviewMode || this.isRecordingOrPreparing) {
          requestAnimationFrame(() => this.fitStageFrameToSlot());
        }
      },
      onHistoryCommit: () => {
        this.actionHistory.push({ kind: 'ink' });
        if (this.actionHistory.length > 120) this.actionHistory.shift();
        this.actionRedo = [];
      },
      onUndoGesture: () => this.performUndo(),
      onEraserToggleGesture: (nextTool) => this.announceToolToggle(nextTool),
    });

    this.recorder = new RecorderEngine({
      stageFrameEl: this.els.stageFrame,
      fullWorkspaceEl: this.els.fullWorkspace,
      inkEngine: this.ink,
      onStateChange: (st) => this.handleRecordingState(st),
      onRecordingReady: (payload) => this.openPreviewModal(payload),
    });

    this.bindUI();
    this.renderCatalog();
    this.registerServiceWorker();

    if (this.els.stageFrameSlot && typeof ResizeObserver !== 'undefined') {
      this.slotResizeObserver = new ResizeObserver(() => this.fitStageFrameToSlot());
      this.slotResizeObserver.observe(this.els.stageFrameSlot);
    }

    onEnvChange(() => {
      this.renderCatalog();
      this.updateHeaderMeta();
      this.ink.onThemeOrLangChange();
      if (this.activeModelInstance && this.activeModelInstance.onEnvChange) {
        this.activeModelInstance.onEnvChange();
      }
      this.refreshRecorderModalInfo();
    });

    // Load model from URL hash or default to first model
    const loadFromHash = () => {
      const hashId = new URLSearchParams(location.hash.replace(/^#/, '')).get('model');
      if (hashId && this.activeModelMeta?.id !== hashId) {
        const matched = MODELS.find((m) => m.id === hashId);
        if (matched) this.loadModel(matched.id);
      }
    };
    window.addEventListener('hashchange', loadFromHash);
    const hashId = new URLSearchParams(location.hash.replace(/^#/, '')).get('model');
    const initial = MODELS.find((m) => m.id === hashId) || MODELS[0];
    if (initial) this.loadModel(initial.id);
  }

  showToast(msg) {
    const el = this.els.toast;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  bindUI() {
    // Catalog drawer
    const openCatalog = () => {
      this.els.catalogDrawer.classList.add('open');
      this.els.catalogBackdrop.classList.remove('hidden');
    };
    const closeCatalog = () => {
      this.els.catalogDrawer.classList.remove('open');
      this.els.catalogBackdrop.classList.add('hidden');
    };
    document.getElementById('btn-toggle-catalog').addEventListener('click', openCatalog);
    document.getElementById('btn-close-catalog').addEventListener('click', closeCatalog);
    this.els.catalogBackdrop.addEventListener('click', closeCatalog);
    if (this.els.headerSubjectBadge) {
      this.els.headerSubjectBadge.addEventListener('click', () => {
        const assignedCat = this.activeModelMeta ? this.categoryStore.assignments[this.activeModelMeta.id] : null;
        if (assignedCat) {
          const path = findCategoryPath(this.categoryStore.tree, assignedCat);
          path.forEach((n) => this.expandedCategories.add(n.id));
          this.selectedCategoryId = assignedCat;
        } else {
          this.selectedCategoryId = '__all__';
        }
        this.renderCatalog();
        openCatalog();
      });
    }

    this.els.catalogSearch.addEventListener('input', (e) => {
      this.searchQuery = e.target.value.trim().toLowerCase();
      this.renderCatalog();
    });

    // 3-Level Category Management controls
    if (this.els.categoryManageBtn) {
      this.els.categoryManageBtn.addEventListener('click', () => {
        this.categoryManageMode = !this.categoryManageMode;
        if (!this.categoryManageMode) {
          this.closeCategoryEditor();
        }
        this.renderCatalog();
      });
    }

    const addL1Btn = document.getElementById('btn-add-l1-cat');
    if (addL1Btn) {
      addL1Btn.addEventListener('click', () => this.openCategoryEditor({ mode: 'add', parentId: null, depth: 1 }));
    }

    const editorSaveBtn = document.getElementById('btn-cat-editor-save');
    const editorCancelBtn = document.getElementById('btn-cat-editor-cancel');
    if (editorSaveBtn) editorSaveBtn.addEventListener('click', () => this.commitCategoryEditor());
    if (editorCancelBtn) editorCancelBtn.addEventListener('click', () => this.closeCategoryEditor());
    if (this.els.categoryEditorInput) {
      this.els.categoryEditorInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.commitCategoryEditor();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.closeCategoryEditor();
        }
      });
    }

    const resetCatsBtn = document.getElementById('btn-reset-cats');
    if (resetCatsBtn) {
      resetCatsBtn.addEventListener('click', () => {
        const en = getLang() === 'en';
        const ok = window.confirm(en
          ? 'Reset all custom 1–3 level categories and model assignments to defaults?'
          : '确定恢复默认的一级/二级/三级分类与模型归类吗？');
        if (!ok) return;
        this.categoryStore = resetCategoryStore(MODELS);
        this.selectedCategoryId = '__all__';
        this.expandedCategories.clear();
        for (const n1 of this.categoryStore.tree) {
          this.expandedCategories.add(n1.id);
          for (const n2 of n1.children || []) this.expandedCategories.add(n2.id);
        }
        this.closeCategoryEditor();
        this.renderCatalog();
        this.updateHeaderMeta();
        this.showToast(en ? 'Categories reset to defaults' : '已恢复默认分类结构');
      });
    }

    const exportCatsBtn = document.getElementById('btn-export-cats');
    if (exportCatsBtn) {
      exportCatsBtn.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(this.categoryStore, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `mathecon-categories_${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        this.showToast(getLang() === 'en' ? 'Categories exported' : '已导出分类配置 JSON');
      });
    }

    const importCatsInput = document.getElementById('input-import-cats');
    if (importCatsInput) {
      importCatsInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            this.categoryStore = parseImportedCategoryJSON(reader.result, MODELS);
            this.selectedCategoryId = '__all__';
            this.expandedCategories.clear();
            for (const n1 of this.categoryStore.tree) {
              this.expandedCategories.add(n1.id);
              for (const n2 of n1.children || []) this.expandedCategories.add(n2.id);
            }
            this.renderCatalog();
            this.updateHeaderMeta();
            this.showToast(getLang() === 'en' ? 'Categories imported' : '已导入自定义分类配置');
          } catch {
            this.showToast(getLang() === 'en' ? 'Invalid category JSON file' : '分类 JSON 文件格式无效');
          }
        };
        reader.readAsText(file);
        e.target.value = '';
      });
    }

    // Tool buttons (clicking Eraser while already active toggles back to previous tool, Notability-style!)
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tool;
        if (target === 'eraser' && this.ink.tool === 'eraser') {
          const next = this.ink.toggleEraser();
          this.announceToolToggle(next);
        } else {
          this.ink.setTool(target);
        }
      });
    });

    // Global bridge for native iPad WKWebView UIPencilInteraction double-tap if wrapped later
    window.matheconToggleEraser = () => {
      const next = this.ink.toggleEraser();
      this.announceToolToggle(next);
      return next;
    };
    window.addEventListener('apple-pencil-double-tap', () => window.matheconToggleEraser());

    // Recording Preview Mode (toggle recording aspect framing before recording)
    if (this.els.recPreviewBtn) {
      this.els.recPreviewBtn.addEventListener('click', () => this.toggleRecPreview());
    }
    const exitPreviewBtn = document.getElementById('btn-exit-rec-preview');
    if (exitPreviewBtn) {
      exitPreviewBtn.addEventListener('click', () => this.toggleRecPreview(false));
    }
    document.querySelectorAll('[data-preview-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setRecPreviewAspect(btn.dataset.previewAspect);
      });
    });

    // Ink dock controls
    document.querySelectorAll('#ink-sizes .size-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#ink-sizes .size-dot').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.ink.setPenSize(parseFloat(btn.dataset.size));
      });
    });
    document.getElementById('btn-ink-undo').addEventListener('click', () => this.performUndo());
    document.getElementById('btn-ink-redo').addEventListener('click', () => this.performRedo());
    const clearAllInk = () => {
      const hadStrokes = this.ink.clear();
      this.showToast(hadStrokes
        ? (getLang() === 'en' ? 'All notes cleared (Undo available)' : '已一键清空全部笔记（可按撤销恢复）')
        : (getLang() === 'en' ? 'No notes to clear' : '当前没有手写笔记'));
    };
    document.getElementById('btn-ink-clear').addEventListener('click', clearAllInk);
    document.getElementById('btn-header-clear-ink').addEventListener('click', clearAllInk);
    document.getElementById('btn-ink-png').addEventListener('click', () => {
      this.ink.exportCompositePNG(this.activeModelMeta?.id || 'model');
      this.showToast(getLang() === 'en' ? 'PNG exported' : '已导出合成截图 PNG');
    });
    document.getElementById('btn-finger-draw').addEventListener('click', () => {
      const on = this.ink.toggleFingerDraw();
      this.showToast(on
        ? (getLang() === 'en' ? 'Finger + Apple Pencil drawing enabled (2-finger zoom/pan still works)' : '已开启：手指与 Apple Pencil 均可书写（双指仍可缩放/平移视角）')
        : (getLang() === 'en' ? 'Pencil Only: Apple Pencil draws, 2 fingers zoom & pan stage' : '仅 Pencil 模式：Apple Pencil 书写，双指自由缩放/拖动观察窗口'));
    });

    // Scratchpad
    document.getElementById('btn-toggle-scratchpad').addEventListener('click', () => this.toggleScratchpad());
    document.querySelectorAll('[data-paper-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-paper-style]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.els.scratchpadPane.dataset.paper = btn.dataset.paperStyle;
      });
    });

    // Theme & Language
    document.getElementById('btn-lang').addEventListener('click', () => toggleLang());
    document.querySelectorAll('.theme-dot').forEach((btn) => {
      btn.addEventListener('click', () => setTheme(btn.dataset.themeChoice));
    });

    // Controls collapse & Clean Stage
    document.getElementById('btn-toggle-controls').addEventListener('click', () => {
      this.els.controlsPane.classList.toggle('collapsed');
      setTimeout(() => this.triggerResize(), 50);
    });
    document.getElementById('btn-clean-stage').addEventListener('click', () => this.toggleCleanStage(true));
    document.getElementById('btn-exit-clean').addEventListener('click', () => this.toggleCleanStage(false));
    document.getElementById('btn-clean-ink-toggle').addEventListener('click', () => {
      this.ink.setTool(this.ink.tool === 'interact' ? 'pen' : 'interact');
    });
    this.els.btnCleanStopRec.addEventListener('click', () => this.recorder.stop());

    // Recording Studio Modal
    this.els.recordBtn.addEventListener('click', () => {
      if (this.recorder.isRecording) {
        this.recorder.stop();
      } else {
        this.openRecordModal();
      }
    });
    document.getElementById('btn-close-record-modal').addEventListener('click', () => this.closeRecordModal());
    document.getElementById('rec-aspect').addEventListener('change', (e) => {
      const aspect = e.target.value;
      if (aspect === '16:9' || aspect === '9:16') {
        this.recPreviewAspect = aspect;
        this.syncPreviewAspectChips();
      }
      if (this.recPreviewMode) {
        this.syncFramingLayout();
      }
    });
    document.getElementById('rec-scope').addEventListener('change', (e) => {
      if (e.target.value === 'full') {
        document.getElementById('rec-engine').value = 'region-capture';
      }
      this.refreshRecorderModalInfo();
    });
    document.getElementById('rec-engine').addEventListener('change', () => this.refreshRecorderModalInfo());
    document.getElementById('rec-mic').addEventListener('change', async (e) => {
      const wrap = document.getElementById('mic-meter-wrap');
      const bar = document.getElementById('mic-meter-bar');
      if (e.target.checked) {
        wrap.classList.remove('hidden');
        const ok = await this.recorder.startMicPreview(bar);
        if (!ok) {
          e.target.checked = false;
          wrap.classList.add('hidden');
          this.showToast(getLang() === 'en' ? 'Microphone access denied' : '未能获取麦克风权限');
        }
      } else {
        this.recorder.stopMicPreview();
        wrap.classList.add('hidden');
      }
    });
    document.getElementById('btn-ipad-clean-stage').addEventListener('click', () => {
      this.closeRecordModal();
      this.toggleCleanStage(true);
      this.showToast(getLang() === 'en' ? 'Clean stage ready — start iPadOS Screen Recording!' : '已进入纯净舞台，可直接下拉 iPad 控制中心开录！');
    });
    document.getElementById('btn-start-recording').addEventListener('click', async () => {
      const opts = {
        engine: document.getElementById('rec-engine').value,
        scope: document.getElementById('rec-scope').value,
        resolution: document.getElementById('rec-resolution').value,
        aspect: document.getElementById('rec-aspect').value,
        fps: document.getElementById('rec-fps').value,
        bitrate: document.getElementById('rec-bitrate').value,
        countdown: parseInt(document.getElementById('rec-countdown').value, 10),
        includeMic: document.getElementById('rec-mic').checked,
        modelSlug: this.activeModelMeta?.id || 'model',
      };
      this.closeRecordModal();
      this.isRecordingOrPreparing = true;
      this.recordingAspect = opts.aspect;
      this.syncFramingLayout();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      try {
        await this.recorder.start(opts);
      } catch (err) {
        console.error(err);
        this.isRecordingOrPreparing = false;
        this.syncFramingLayout();
        this.showToast(err.message || 'Recording failed');
      }
    });

    // Preview Modal
    document.getElementById('btn-close-preview').addEventListener('click', () => this.closePreviewModal());
    document.getElementById('btn-discard-recording').addEventListener('click', () => this.closePreviewModal());
    document.getElementById('btn-download-recording').addEventListener('click', () => {
      if (!this.pendingRecording) return;
      const nameInput = document.getElementById('preview-filename').value.trim();
      const ext = this.pendingRecording.ext || 'mp4';
      const safeName = (nameInput || `mathecon-${Date.now()}`).replace(/[\\/:*?"<>|]/g, '_');
      const finalName = safeName.endsWith(`.${ext}`) ? safeName : `${safeName}.${ext}`;
      const a = document.createElement('a');
      a.href = this.pendingRecording.url;
      a.download = finalName;
      a.click();
      this.showToast(getLang() === 'en' ? `Saved ${finalName}` : `已保存录像：${finalName}`);
    });

    // Snapshots Modal
    document.getElementById('btn-snapshots').addEventListener('click', () => this.openSnapshotsModal());
    document.getElementById('btn-close-snapshots').addEventListener('click', () => {
      this.els.snapshotsModal.classList.add('hidden');
    });
    document.getElementById('btn-save-snapshot').addEventListener('click', () => this.saveSnapshot());
    document.getElementById('btn-export-png-modal').addEventListener('click', () => {
      this.ink.exportCompositePNG(this.activeModelMeta?.id || 'model');
    });
    document.getElementById('btn-export-json').addEventListener('click', () => this.exportSnapshotsJSON());
    document.getElementById('input-import-json').addEventListener('change', (e) => this.importSnapshotsJSON(e));

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      // Cmd/Ctrl + '+', '-', '0' always zoom the active model stage (sharp vector reflow, never blurry browser chrome zoom!)
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const isZoomIn = e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd';
        const isZoomOut = e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract';
        const isZoomReset = e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0';
        if (isZoomIn) {
          e.preventDefault();
          this.ink.zoomAtStageCenter(1.12);
          return;
        }
        if (isZoomOut) {
          e.preventDefault();
          this.ink.zoomAtStageCenter(1 / 1.12);
          return;
        }
        if (isZoomReset) {
          e.preventDefault();
          this.ink.resetViewport();
          return;
        }
      }

      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.performRedo();
        else this.performUndo();
        return;
      }

      const key = e.key.toLowerCase();
      if (key === 'v') this.ink.setTool('interact');
      else if (key === 'd') this.ink.setTool('pen');
      else if (key === 'g') this.ink.setTool('highlighter');
      else if (key === 'e') {
        const next = this.ink.toggleEraser();
        this.announceToolToggle(next);
      }
      else if (key === 'l') this.ink.setTool('laser');
      else if (key === 'p') this.toggleRecPreview();
      else if (key === 's') this.toggleScratchpad();
      else if (key === 'h') this.toggleCleanStage();
      else if (key === 'm') {
        const isOpen = this.els.catalogDrawer.classList.contains('open');
        if (isOpen) {
          this.els.catalogDrawer.classList.remove('open');
          this.els.catalogBackdrop.classList.add('hidden');
        } else {
          this.els.catalogDrawer.classList.add('open');
          this.els.catalogBackdrop.classList.remove('hidden');
        }
      } else if (this.activeModelInstance && this.activeModelInstance.onKeyDown) {
        this.activeModelInstance.onKeyDown(e);
      }
    });
  }

  syncToolButtons(tool) {
    document.querySelectorAll('.tool-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tool === tool);
    });
  }

  announceToolToggle(tool) {
    const en = getLang() === 'en';
    const map = {
      eraser: en ? '🧹 Switched to Eraser' : '🧹 已切换至橡皮擦',
      pen: en ? '✏️ Back to Pen' : '✏️ 已切回钢笔',
      highlighter: en ? '🖍️ Back to Highlighter' : '🖍️ 已切回荧光笔',
      laser: en ? '🔴 Back to Laser' : '🔴 已切回激光笔',
      interact: en ? '🖱️ Back to Interact' : '🖱️ 已切回操控',
    };
    this.showToast(map[tool] || tool);
  }

  pushModelUndo(beforeState, afterState) {
    if (!beforeState || !afterState) return;
    if (JSON.stringify(beforeState) === JSON.stringify(afterState)) return;
    this.actionHistory.push({ kind: 'model', before: beforeState, after: afterState });
    if (this.actionHistory.length > 120) this.actionHistory.shift();
    this.actionRedo = [];
  }

  performUndo() {
    if (this.actionHistory.length === 0) {
      this.showToast(getLang() === 'en' ? 'Nothing to undo' : '没有可撤销的操作');
      return false;
    }
    const entry = this.actionHistory.pop();
    if (entry.kind === 'ink') {
      const ok = this.ink.undo();
      if (ok) {
        this.actionRedo.push(entry);
        this.showToast(getLang() === 'en' ? '↶ Undo stroke' : '↶ 已撤销上一笔');
        return true;
      }
      return false;
    }
    if (entry.kind === 'model' && this.activeModelInstance?.setState) {
      this.activeModelInstance.setState(entry.before);
      this.actionRedo.push(entry);
      this.showToast(getLang() === 'en' ? '↶ Undo parameter change' : '↶ 已撤销上一步参数改动');
      return true;
    }
    return false;
  }

  performRedo() {
    if (this.actionRedo.length === 0) {
      this.showToast(getLang() === 'en' ? 'Nothing to redo' : '没有可重做的操作');
      return false;
    }
    const entry = this.actionRedo.pop();
    if (entry.kind === 'ink') {
      const ok = this.ink.redo();
      if (ok) {
        this.actionHistory.push(entry);
        this.showToast(getLang() === 'en' ? '↷ Redo stroke' : '↷ 已重做笔迹');
        return true;
      }
      return false;
    }
    if (entry.kind === 'model' && this.activeModelInstance?.setState) {
      this.activeModelInstance.setState(entry.after);
      this.actionHistory.push(entry);
      this.showToast(getLang() === 'en' ? '↷ Redo parameter change' : '↷ 已重做参数改动');
      return true;
    }
    return false;
  }

  syncPreviewAspectChips() {
    document.querySelectorAll('[data-preview-aspect]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.previewAspect === this.recPreviewAspect);
    });
    const recAspectSel = document.getElementById('rec-aspect');
    if (recAspectSel && (this.recPreviewAspect === '16:9' || this.recPreviewAspect === '9:16')) {
      recAspectSel.value = this.recPreviewAspect;
    }
  }

  setRecPreviewAspect(aspect) {
    this.recPreviewAspect = aspect;
    this.syncPreviewAspectChips();
    if (this.recPreviewMode) {
      this.syncFramingLayout();
    }
  }

  fitStageFrameToSlot() {
    const slot = this.els.stageFrameSlot;
    const frame = this.els.stageFrame;
    if (!slot || !frame) return;

    const isFramed = this.recPreviewMode || this.isRecordingOrPreparing;
    const aspect = frame.dataset.aspect || 'free';

    if (!isFramed || aspect === 'free') {
      if (frame.style.width || frame.style.height) {
        frame.style.width = '';
        frame.style.height = '';
        this.triggerResize();
      }
      return;
    }

    const slotW = slot.clientWidth;
    const slotH = slot.clientHeight;
    if (!slotW || !slotH) return;

    const ratio = aspect === '9:16' ? (9 / 16) : (16 / 9);
    let targetW;
    let targetH;
    if (slotW / slotH > ratio) {
      targetH = Math.floor(slotH);
      targetW = Math.floor(targetH * ratio);
    } else {
      targetW = Math.floor(slotW);
      targetH = Math.floor(targetW / ratio);
    }

    const nextW = `${Math.max(120, targetW)}px`;
    const nextH = `${Math.max(120, targetH)}px`;
    if (frame.style.width !== nextW || frame.style.height !== nextH) {
      frame.style.width = nextW;
      frame.style.height = nextH;
      this.triggerResize();
    }
  }

  syncFramingLayout() {
    const isRec = this.isRecordingOrPreparing || this.recorder.isRecording;
    const isPreview = this.recPreviewMode;
    const isFramed = isPreview || isRec;
    const activeAspect = isRec ? this.recordingAspect : (isPreview ? this.recPreviewAspect : 'free');

    this.els.stageViewport?.classList.toggle('rec-framed-mode', isFramed);
    this.els.stageViewport?.classList.toggle('rec-preview-active', isPreview && !isRec);
    this.els.stageViewport?.classList.toggle('rec-recording-active', isRec);
    if (this.els.stageViewport) {
      this.els.stageViewport.dataset.framingAspect = activeAspect;
    }

    this.els.stageFrame.dataset.aspect = activeAspect;
    this.els.stageFrame.classList.toggle('rec-preview-active', isPreview && !isRec);
    this.els.stageFrame.classList.toggle('rec-recording-active', isRec);

    this.els.recPreviewBtn?.classList.toggle('active', isPreview);
    this.els.recPreviewBar?.classList.toggle('hidden', !isPreview || isRec);
    this.els.recLiveBar?.classList.toggle('hidden', !isRec);
    if (this.els.recLiveAspectTag) {
      this.els.recLiveAspectTag.textContent = activeAspect === 'free' ? 'FREE' : activeAspect;
    }
    document.body.classList.toggle('is-recording', isRec);

    requestAnimationFrame(() => {
      this.fitStageFrameToSlot();
      setTimeout(() => {
        this.fitStageFrameToSlot();
        this.triggerResize();
      }, 50);
    });
  }

  toggleRecPreview(force) {
    const next = force !== undefined ? force : !this.recPreviewMode;
    this.recPreviewMode = next;

    const recAspectSel = document.getElementById('rec-aspect');
    if (next) {
      const selVal = recAspectSel?.value;
      if (selVal === '16:9' || selVal === '9:16') {
        this.recPreviewAspect = selVal;
      }
      this.syncPreviewAspectChips();
    }

    this.syncFramingLayout();
    if (next) {
      this.showToast(getLang() === 'en'
        ? `Recording framing preview (${this.recPreviewAspect}) active — toolbars stay outside frame`
        : `已进入录屏预演视角（${this.recPreviewAspect} 画幅），调节栏已移至框外`);
    } else {
      this.showToast(getLang() === 'en' ? 'Exited recording preview' : '已退出录屏预演，恢复自由窗口');
    }
  }

  toggleScratchpad(forceState) {
    const isHidden = this.els.scratchpadPane.classList.contains('hidden');
    const shouldShow = forceState !== undefined ? forceState : isHidden;
    this.els.scratchpadPane.classList.toggle('hidden', !shouldShow);
    document.getElementById('btn-toggle-scratchpad').classList.toggle('active', shouldShow);
    setTimeout(() => this.triggerResize(), 40);
  }

  toggleCleanStage(force) {
    const next = force !== undefined ? force : !document.body.classList.contains('clean-stage');
    document.body.classList.toggle('clean-stage', next);
    this.els.cleanHud.classList.toggle('hidden', !next);
    setTimeout(() => this.triggerResize(), 60);
  }

  triggerResize() {
    this.ink.resize();
    if (this.activeModelInstance && this.activeModelInstance.onResize) {
      this.activeModelInstance.onResize();
    }
  }

  openCategoryEditor({ mode, parentId = null, catId = null, depth = 1, currentName = '' }) {
    const en = getLang() === 'en';
    this.categoryEditorState = { mode, parentId, catId, depth };
    if (!this.els.categoryInlineEditor || !this.els.categoryEditorInput) return;

    if (mode === 'rename') {
      this.els.categoryEditorTitle.textContent = en ? `Rename Category` : `重命名分类`;
    } else {
      const parentPath = parentId ? getCategoryPathLabel(this.categoryStore.tree, parentId, ' › ') : '';
      const levelNamesEn = ['', 'Level 1 Category', 'Level 2 Subcategory', 'Level 3 Subcategory'];
      const levelNamesBi = ['', '一级分类', '二级分类', '三级分类'];
      const lvlTxt = en ? levelNamesEn[depth] : levelNamesBi[depth];
      this.els.categoryEditorTitle.textContent = parentPath
        ? (en ? `New ${lvlTxt} under "${parentPath}"` : `在「${parentPath}」下新建${lvlTxt}`)
        : (en ? `New ${lvlTxt}` : `新建${lvlTxt}`);
    }

    this.els.categoryEditorInput.value = currentName || '';
    this.els.categoryEditorInput.placeholder = en ? 'Enter category name...' : '输入分类名称（回车保存）...';
    this.els.categoryInlineEditor.classList.remove('hidden');
    requestAnimationFrame(() => {
      this.els.categoryEditorInput.focus();
      this.els.categoryEditorInput.select();
    });
  }

  closeCategoryEditor() {
    this.categoryEditorState = null;
    if (this.els.categoryInlineEditor) {
      this.els.categoryInlineEditor.classList.add('hidden');
    }
  }

  commitCategoryEditor() {
    if (!this.categoryEditorState || !this.els.categoryEditorInput) return;
    const en = getLang() === 'en';
    const val = this.els.categoryEditorInput.value.trim();
    if (!val) {
      this.showToast(en ? 'Please enter a category name' : '请输入分类名称');
      return;
    }

    const { mode, parentId, catId } = this.categoryEditorState;
    if (mode === 'add') {
      const res = addCategory(this.categoryStore, parentId, val);
      if (res.ok) {
        if (parentId) {
          const path = findCategoryPath(this.categoryStore.tree, parentId);
          path.forEach((n) => this.expandedCategories.add(n.id));
        }
        this.expandedCategories.add(res.node.id);
        this.showToast(en ? `Added "${val}"` : `已新建分类「${val}」`);
      }
    } else if (mode === 'rename' && catId) {
      if (renameCategory(this.categoryStore, catId, val)) {
        this.showToast(en ? `Renamed to "${val}"` : `已重命名为「${val}」`);
      }
    }

    this.closeCategoryEditor();
    this.renderCatalog();
    this.updateHeaderMeta();
  }

  renderCategoryTree() {
    const treeEl = this.els.categoryTree;
    if (!treeEl) return;
    const en = getLang() === 'en';

    if (this.els.categoryManageBtn) {
      this.els.categoryManageBtn.classList.toggle('active', this.categoryManageMode);
      this.els.categoryManageBtn.textContent = this.categoryManageMode
        ? t(UI_STRINGS.doneManageCategories)
        : t(UI_STRINGS.manageCategories);
    }
    if (this.els.categoryManageTools) {
      this.els.categoryManageTools.classList.toggle('hidden', !this.categoryManageMode);
    }

    treeEl.innerHTML = '';

    const makeSpecialRow = (id, icon, label, count) => {
      const row = document.createElement('div');
      row.className = `cat-node-row depth-0${this.selectedCategoryId === id ? ' active' : ''}`;
      row.innerHTML = `
        <button class="cat-node-main" type="button">
          <span class="cat-node-icon">${icon}</span>
          <span class="cat-node-label">${escapeHtml(label)}</span>
          <span class="cat-node-count">${count}</span>
        </button>
      `;
      row.querySelector('.cat-node-main').addEventListener('click', () => {
        this.selectedCategoryId = id;
        this.renderCatalog();
      });
      return row;
    };

    treeEl.appendChild(makeSpecialRow('__all__', '📚', t(UI_STRINGS.allModels), MODELS.length));
    const uncatCount = countModelsInCategory(this.categoryStore, MODELS, '__uncategorized__');
    if (uncatCount > 0 || this.selectedCategoryId === '__uncategorized__' || this.categoryManageMode) {
      treeEl.appendChild(makeSpecialRow('__uncategorized__', '📌', t(UI_STRINGS.uncategorized), uncatCount));
    }

    const renderNode = (node, depth) => {
      const hasChildren = Array.isArray(node.children) && node.children.length > 0;
      const isExpanded = this.expandedCategories.has(node.id);
      const count = countModelsInCategory(this.categoryStore, MODELS, node.id);
      const isSelected = this.selectedCategoryId === node.id;

      const wrap = document.createElement('div');
      wrap.className = `cat-branch depth-${depth}`;

      const row = document.createElement('div');
      row.className = `cat-node-row depth-${depth}${isSelected ? ' active' : ''}`;

      const toggleHtml = depth < 3
        ? `<button class="cat-chevron${hasChildren ? '' : ' leaf'}" type="button" aria-label="Toggle">${hasChildren ? (isExpanded ? '▾' : '▸') : '•'}</button>`
        : `<span class="cat-chevron leaf">•</span>`;

      const levelTag = depth === 1 ? 'L1' : (depth === 2 ? 'L2' : 'L3');
      const manageActionsHtml = this.categoryManageMode
        ? `<span class="cat-node-actions">
            ${depth < 3 ? `<button class="cat-act-btn add" data-act="add-child" type="button" title="${en ? `Add Level ${depth + 1}` : `新建${depth === 1 ? '二' : '三'}级分类`}">+${depth + 1}</button>` : ''}
            <button class="cat-act-btn" data-act="rename" type="button" title="${en ? 'Rename' : '重命名'}">✎</button>
            <button class="cat-act-btn del" data-act="delete" type="button" title="${en ? 'Delete' : '删除'}">×</button>
          </span>`
        : '';

      row.innerHTML = `
        ${toggleHtml}
        <button class="cat-node-main" type="button" title="${escapeHtml(node.name)}">
          <span class="cat-level-pill l${depth}">${levelTag}</span>
          <span class="cat-node-label">${escapeHtml(node.name)}</span>
          <span class="cat-node-count">${count}</span>
        </button>
        ${manageActionsHtml}
      `;

      const chev = row.querySelector('button.cat-chevron');
      if (chev && hasChildren) {
        chev.addEventListener('click', (e) => {
          e.stopPropagation();
          if (this.expandedCategories.has(node.id)) this.expandedCategories.delete(node.id);
          else this.expandedCategories.add(node.id);
          this.renderCategoryTree();
        });
      }

      row.querySelector('.cat-node-main').addEventListener('click', () => {
        this.selectedCategoryId = node.id;
        if (hasChildren && !this.expandedCategories.has(node.id)) {
          this.expandedCategories.add(node.id);
        }
        this.renderCatalog();
      });

      if (this.categoryManageMode) {
        const addBtn = row.querySelector('[data-act="add-child"]');
        if (addBtn) {
          addBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.openCategoryEditor({ mode: 'add', parentId: node.id, depth: depth + 1 });
          });
        }
        const renBtn = row.querySelector('[data-act="rename"]');
        if (renBtn) {
          renBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.openCategoryEditor({ mode: 'rename', catId: node.id, depth, currentName: node.name });
          });
        }
        const delBtn = row.querySelector('[data-act="delete"]');
        if (delBtn) {
          delBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const ok = window.confirm(en
              ? `Delete "${node.name}" and its subcategories? Models inside will become Uncategorized.`
              : `确定删除分类「${node.name}」及其子分类吗？其中模型将移至「未分类」。`);
            if (!ok) return;
            const removedIds = getSubtreeCategoryIds(this.categoryStore.tree, node.id);
            deleteCategory(this.categoryStore, node.id);
            if (removedIds.has(this.selectedCategoryId)) {
              this.selectedCategoryId = '__all__';
            }
            this.closeCategoryEditor();
            this.renderCatalog();
            this.updateHeaderMeta();
            this.showToast(en ? `Deleted "${node.name}"` : `已删除分类「${node.name}」`);
          });
        }
      }

      wrap.appendChild(row);

      if (hasChildren && isExpanded) {
        const childContainer = document.createElement('div');
        childContainer.className = 'cat-children';
        node.children.forEach((child) => childContainer.appendChild(renderNode(child, depth + 1)));
        wrap.appendChild(childContainer);
      }

      return wrap;
    };

    this.categoryStore.tree.forEach((n1) => {
      treeEl.appendChild(renderNode(n1, 1));
    });
  }

  renderCatalog() {
    this.els.catalogCount.textContent = String(MODELS.length);
    const en = getLang() === 'en';
    const validCatIds = collectAllCategoryIds(this.categoryStore.tree);

    // Ensure selectedCategoryId still exists
    if (
      this.selectedCategoryId !== '__all__' &&
      this.selectedCategoryId !== '__uncategorized__' &&
      !validCatIds.has(this.selectedCategoryId)
    ) {
      this.selectedCategoryId = '__all__';
    }

    this.renderCategoryTree();

    // Active category filter set
    let allowedCatIds = null;
    if (this.selectedCategoryId !== '__all__' && this.selectedCategoryId !== '__uncategorized__') {
      allowedCatIds = getSubtreeCategoryIds(this.categoryStore.tree, this.selectedCategoryId);
    }

    // Update breadcrumb label
    if (this.els.catalogBreadcrumb) {
      if (this.selectedCategoryId === '__all__') {
        this.els.catalogBreadcrumb.textContent = t(UI_STRINGS.allModels);
      } else if (this.selectedCategoryId === '__uncategorized__') {
        this.els.catalogBreadcrumb.textContent = t(UI_STRINGS.uncategorized);
      } else {
        this.els.catalogBreadcrumb.textContent = getCategoryPathLabel(this.categoryStore.tree, this.selectedCategoryId, ' › ');
      }
    }

    const filtered = MODELS.filter((m) => {
      const assigned = this.categoryStore.assignments[m.id];
      const hasValidCat = assigned && validCatIds.has(assigned);

      if (this.selectedCategoryId === '__uncategorized__' && hasValidCat) return false;
      if (allowedCatIds && !allowedCatIds.has(assigned)) return false;

      if (this.searchQuery) {
        const catPathText = hasValidCat ? getCategoryPathLabel(this.categoryStore.tree, assigned, ' ') : '';
        const hay = [
          m.id,
          m.subject,
          SUBJECT_META[m.subject]?.code || '',
          m.title.en,
          m.title.bi,
          m.subtitle.en,
          m.subtitle.bi,
          catPathText,
          ...m.programs,
          ...m.tags,
        ].join(' ').toLowerCase();
        if (!hay.includes(this.searchQuery)) return false;
      }
      return true;
    });

    if (this.els.catalogFilteredCount) {
      this.els.catalogFilteredCount.textContent = `${filtered.length}`;
    }

    const flatCats = flattenCategories(this.categoryStore.tree);

    this.els.catalogList.innerHTML = '';
    if (filtered.length === 0) {
      this.els.catalogList.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted);font-size:13px;">${en ? 'No models in this category yet' : '该分类下暂无模型'}</div>`;
      return;
    }

    const createCard = (m) => {
      const subjCode = SUBJECT_META[m.subject]?.code || m.subject.toUpperCase();
      const assigned = this.categoryStore.assignments[m.id];
      const validAssigned = assigned && validCatIds.has(assigned) ? assigned : '';
      const catLabel = validAssigned
        ? getCategoryPathLabel(this.categoryStore.tree, validAssigned, ' › ')
        : t(UI_STRINGS.uncategorized);

      const card = document.createElement('div');
      card.className = 'model-card' + (this.activeModelMeta?.id === m.id ? ' active' : '');
      card.innerHTML = `
        <div class="model-card-head">
          <div class="model-card-title">${m.icon || '📐'} ${escapeHtml(t(m.title))}</div>
          <span class="subject-badge ${m.subject}">${subjCode}</span>
        </div>
        <div class="model-card-desc">${escapeHtml(t(m.subtitle))}</div>
        <div class="model-card-cat-row">
          <span class="model-cat-pill${validAssigned ? '' : ' uncat'}" title="${escapeHtml(catLabel)}">📂 ${escapeHtml(catLabel)}</span>
          <select class="model-cat-select" aria-label="${en ? 'Assign Category' : '修改分类'}" title="${en ? 'Move model to category' : '将模型归类到任意1-3级分类'}">
            <option value="">${en ? 'Uncategorized' : '未分类'}</option>
            ${flatCats.map((c) => `<option value="${escapeHtml(c.id)}" ${c.id === validAssigned ? 'selected' : ''}>${escapeHtml(c.optionLabel)}</option>`).join('')}
          </select>
        </div>
        <div class="model-card-tags">
          ${m.programs.map((p) => `<span class="mini-tag">${escapeHtml(p)}</span>`).join('')}
        </div>
      `;

      const selectEl = card.querySelector('.model-cat-select');
      if (selectEl) {
        selectEl.addEventListener('click', (e) => e.stopPropagation());
        selectEl.addEventListener('change', (e) => {
          e.stopPropagation();
          const nextCatId = e.target.value || null;
          assignModelCategory(this.categoryStore, m.id, nextCatId);
          this.renderCatalog();
          this.updateHeaderMeta();
          const newLabel = nextCatId
            ? getCategoryPathLabel(this.categoryStore.tree, nextCatId, ' › ')
            : t(UI_STRINGS.uncategorized);
          this.showToast(en ? `Moved to "${newLabel}"` : `已归类到「${newLabel}」`);
        });
      }

      card.addEventListener('click', () => {
        this.loadModel(m.id);
        this.els.catalogDrawer.classList.remove('open');
        this.els.catalogBackdrop.classList.add('hidden');
      });
      return card;
    };

    filtered.forEach((m) => this.els.catalogList.appendChild(createCard(m)));
  }

  updateHeaderMeta() {
    if (!this.activeModelMeta) return;
    this.els.headerTitle.textContent = t(this.activeModelMeta.title);
    if (this.els.headerSubjectBadge) {
      const subj = this.activeModelMeta.subject;
      this.els.headerSubjectBadge.className = `subject-badge ${subj} header-subject-btn`;
      this.els.headerSubjectBadge.textContent = SUBJECT_META[subj]?.code || subj.toUpperCase();
    }
    const assigned = this.categoryStore.assignments[this.activeModelMeta.id];
    const catPath = assigned ? getCategoryPathLabel(this.categoryStore.tree, assigned, ' › ') : '';
    this.els.headerBadge.textContent = catPath || this.activeModelMeta.programs.slice(0, 2).join(' · ');
  }

  async loadModel(modelId) {
    const meta = MODELS.find((m) => m.id === modelId);
    if (!meta) return;

    if (this.activeModelInstance && this.activeModelInstance.destroy) {
      this.activeModelInstance.destroy();
    }
    this.els.modelStage.innerHTML = '';
    this.els.modelControls.innerHTML = '';
    this.actionHistory = [];
    this.actionRedo = [];
    this.ink.setViewportAdapter(null);
    this.ink.setZoomPillEnabled(true);
    this.ink.setStrokes([]);
    this.ink.resetViewport();

    this.activeModelMeta = meta;
    this.updateHeaderMeta();
    this.renderCatalog();
    history.replaceState(null, '', `#model=${encodeURIComponent(meta.id)}`);

    const mod = await meta.loader();
    this.activeModelInstance = mod.createModel({
      stageEl: this.els.modelStage,
      controlsEl: this.els.modelControls,
      toast: (msg) => this.showToast(msg),
      onViewportChange: () => this.ink.notifyViewportChanged(),
      setZoomPillVisible: (visible) => this.ink.setZoomPillEnabled(visible),
      pushModelUndo: (before, after) => this.pushModelUndo(before, after),
    });
    this.ink.setViewportAdapter(this.activeModelInstance?.viewportAdapter || null);
    setTimeout(() => this.triggerResize(), 40);
  }

  // ---- Recording Modal & State ----
  openRecordModal() {
    this.refreshRecorderModalInfo();
    this.els.recordModal.classList.remove('hidden');
  }

  closeRecordModal() {
    this.recorder.stopMicPreview();
    document.getElementById('mic-meter-wrap').classList.add('hidden');
    this.els.recordModal.classList.add('hidden');
  }

  refreshRecorderModalInfo() {
    const caps = this.recorder.getCapabilities();
    const badge = document.getElementById('rec-format-badge');
    const banner = document.getElementById('rec-ipad-banner');
    const tip = document.getElementById('rec-tip-text');
    const engineSel = document.getElementById('rec-engine');

    badge.textContent = caps.codec.supported
      ? `${getLang() === 'en' ? 'Output Format' : '自动输出编码'}：${caps.codec.label}`
      : 'MediaRecorder unavailable';

    if (caps.isIOS) {
      banner.classList.remove('hidden');
      banner.textContent = getLang() === 'en'
        ? 'iPadOS detected: Zero-Popup Canvas Direct works for canvas models where supported, or tap "Clean Stage" below and use iPadOS Control Center Screen Recording for crisp 60fps MP4.'
        : '检测到 iPadOS：可直接尝试「零弹窗直录」，或点击左下角「纯净舞台」隐藏菜单栏，再下拉 iPad 控制中心用系统原声 60fps 录屏（画质最稳、零发热）。';
    } else {
      banner.classList.add('hidden');
    }

    if (engineSel.value === 'canvas-direct') {
      tip.textContent = getLang() === 'en'
        ? 'Zero-Popup Direct mode renders the active model canvas + scratchpad + ink strokes straight at your exact target resolution (720p–4K) and FPS with no browser share popup.'
        : '「零弹窗直录」直接按你设定的精确分辨率（720p~4K）与帧率合成「模型画布 + 演草区 + 手写笔迹」，不会弹出浏览器共享确认框，适合高效出素材。';
    } else {
      tip.textContent = getLang() === 'en'
        ? 'Browser Region Capture records any DOM elements (including side parameter panels). In Chrome/Edge, select "This Tab" when prompted.'
        : '「浏览器区域/整窗录屏」可连同右侧参数面板一起录下；点击开始后在弹窗中选择「此标签页」即可自动精准裁切录制。';
    }
  }

  handleRecordingState({ isRecording, elapsedSec }) {
    this.els.recordBtn.classList.toggle('recording', isRecording);
    if (isRecording) {
      const mmss = formatTimeMMSS(elapsedSec);
      this.els.recordBtnLabel.textContent = `REC ${mmss}`;
      this.els.cleanRecIndicator.textContent = `● REC ${mmss}`;
      this.els.cleanRecIndicator.classList.remove('hidden');
      this.els.btnCleanStopRec.classList.remove('hidden');
    } else {
      this.isRecordingOrPreparing = false;
      this.syncFramingLayout();
      this.els.recordBtnLabel.textContent = t(UI_STRINGS.record);
      this.els.cleanRecIndicator.classList.add('hidden');
      this.els.btnCleanStopRec.classList.add('hidden');
    }
  }

  openPreviewModal(payload) {
    this.closePreviewModal();
    const url = URL.createObjectURL(payload.blob);
    this.pendingRecording = { ...payload, url };

    const video = document.getElementById('preview-video');
    video.src = url;
    const mb = (payload.blob.size / (1024 * 1024)).toFixed(2);
    const stdTag = payload.remuxed
      ? (getLang() === 'en' ? ' · Standard Fast-Start MP4' : ' · 标准 Fast-Start MP4（QuickTime/剪映直导）')
      : '';
    document.getElementById('preview-meta').textContent =
      `${payload.width}×${payload.height} · ${payload.fps}fps · ${payload.durationSec.toFixed(1)}s · ${mb} MB · .${payload.ext.toUpperCase()}${stdTag}`;

    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    document.getElementById('preview-filename').value = `${payload.modelSlug}_${payload.width}x${payload.height}_${payload.fps}fps_${stamp}.${payload.ext}`;
    this.els.previewModal.classList.remove('hidden');
  }

  closePreviewModal() {
    if (this.pendingRecording?.url) {
      URL.revokeObjectURL(this.pendingRecording.url);
    }
    this.pendingRecording = null;
    const video = document.getElementById('preview-video');
    if (video) video.src = '';
    this.els.previewModal.classList.add('hidden');
  }

  // ---- Snapshots (Model State + Ink + Scratchpad) ----
  readAllSnapshots() {
    try {
      return JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]');
    } catch {
      return [];
    }
  }

  writeAllSnapshots(list) {
    localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(list));
  }

  openSnapshotsModal() {
    this.renderSnapshotsList();
    this.els.snapshotsModal.classList.remove('hidden');
  }

  saveSnapshot() {
    if (!this.activeModelMeta || !this.activeModelInstance) return;
    const input = document.getElementById('snapshot-name-input');
    const name = input.value.trim() || `${t(this.activeModelMeta.title)} · ${new Date().toLocaleTimeString()}`;
    const snap = {
      id: `snap_${Date.now()}`,
      name,
      modelId: this.activeModelMeta.id,
      createdAt: new Date().toISOString(),
      modelState: this.activeModelInstance.getState ? this.activeModelInstance.getState() : {},
      inkStrokes: this.ink.getStrokes(),
      scratchpadOpen: !this.els.scratchpadPane.classList.contains('hidden'),
      scratchpadPaper: this.els.scratchpadPane.dataset.paper || 'blank',
    };
    const all = this.readAllSnapshots();
    all.unshift(snap);
    this.writeAllSnapshots(all);
    input.value = '';
    this.renderSnapshotsList();
    this.showToast(getLang() === 'en' ? 'Snapshot saved' : '课堂快照已保存');
  }

  renderSnapshotsList() {
    const listEl = document.getElementById('snapshots-list');
    const all = this.readAllSnapshots().filter((s) => s.modelId === this.activeModelMeta?.id);
    if (all.length === 0) {
      listEl.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted);font-size:12.5px;">${
        getLang() === 'en' ? 'No saved snapshots for this model yet.' : '当前模型还没有保存的课堂快照。'
      }</div>`;
      return;
    }

    listEl.innerHTML = '';
    all.forEach((snap) => {
      const row = document.createElement('div');
      row.className = 'snapshot-item';
      const strokeCount = (snap.inkStrokes || []).length;
      row.innerHTML = `
        <div>
          <div class="snapshot-item-title">${snap.name}</div>
          <div class="snapshot-item-meta">${new Date(snap.createdAt).toLocaleString()} · ${strokeCount} ${getLang() === 'en' ? 'strokes' : '条笔迹'}</div>
        </div>
        <div class="snapshot-item-actions">
          <button class="preset-btn" data-act="load" type="button">${getLang() === 'en' ? 'Load' : '还原'}</button>
          <button class="preset-btn" data-act="del" type="button">✕</button>
        </div>
      `;
      row.querySelector('[data-act="load"]').addEventListener('click', () => {
        if (this.activeModelInstance?.setState && snap.modelState) {
          this.activeModelInstance.setState(snap.modelState);
        }
        this.toggleScratchpad(!!snap.scratchpadOpen);
        if (snap.scratchpadPaper) this.els.scratchpadPane.dataset.paper = snap.scratchpadPaper;
        setTimeout(() => {
          this.ink.setStrokes(snap.inkStrokes || []);
        }, 60);
        this.els.snapshotsModal.classList.add('hidden');
        this.showToast(getLang() === 'en' ? `Restored "${snap.name}"` : `已还原快照「${snap.name}」`);
      });
      row.querySelector('[data-act="del"]').addEventListener('click', () => {
        const next = this.readAllSnapshots().filter((item) => item.id !== snap.id);
        this.writeAllSnapshots(next);
        this.renderSnapshotsList();
      });
      listEl.appendChild(row);
    });
  }

  exportSnapshotsJSON() {
    const data = JSON.stringify(this.readAllSnapshots(), null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mathecon-snapshots_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  importSnapshotsJSON(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result));
        if (!Array.isArray(imported)) throw new Error('Invalid JSON');
        const existing = this.readAllSnapshots();
        const map = new Map(existing.map((s) => [s.id, s]));
        imported.forEach((s) => { if (s && s.id) map.set(s.id, s); });
        this.writeAllSnapshots(Array.from(map.values()));
        this.renderSnapshotsList();
        this.showToast(getLang() === 'en' ? 'Snapshots imported' : '已成功导入快照备份');
      } catch {
        this.showToast(getLang() === 'en' ? 'Invalid JSON file' : 'JSON 格式无效');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  registerServiceWorker() {
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__STUDIO__ = new StudioShell();
});
