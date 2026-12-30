// core/catalog-categories.js — 3-Level Custom Model Classification System (Level 1 / Level 2 / Level 3)
// Persists user-created category trees and model assignments in localStorage with JSON import/export.

const STORAGE_KEY = 'mathecon_categories_v1';

export function buildDefaultCategoryStore() {
  return {
    version: 1,
    tree: [
      {
        id: 'cat_math',
        name: 'MATH 数学',
        children: [
          {
            id: 'cat_math_alevel',
            name: 'A-Level / 预科数学',
            children: [
              { id: 'cat_math_alevel_func', name: '函数与图像 (Functions)' },
              { id: 'cat_math_alevel_diff', name: '微积分：求导与积分 (Calculus)' },
            ],
          },
          {
            id: 'cat_math_ap',
            name: 'AP Calculus',
            children: [],
          },
        ],
      },
      {
        id: 'cat_econ',
        name: 'ECON 经济学',
        children: [
          {
            id: 'cat_econ_game',
            name: '博弈论与微观 (Game Theory)',
            children: [],
          },
        ],
      },
      {
        id: 'cat_aigc',
        name: 'AIGC 生成式 AI',
        children: [
          {
            id: 'cat_aigc_gen',
            name: '扩散与流匹配原理',
            children: [],
          },
        ],
      },
    ],
    assignments: {
      'function-transformations': 'cat_math_alevel_func',
      'trig-functions-graphs': 'cat_math_alevel_func',
      'trig-differentiation': 'cat_math_alevel_diff',
      'implicit-differentiation': 'cat_math_alevel_diff',
      'integration-substitution': 'cat_math_alevel_diff',
      'braess-paradox': 'cat_econ_game',
      'diffusion-flow-matching': 'cat_aigc_gen',
    },
    knownModelIds: [
      'function-transformations',
      'trig-functions-graphs',
      'trig-differentiation',
      'implicit-differentiation',
      'integration-substitution',
      'braess-paradox',
      'diffusion-flow-matching',
    ],
  };
}

function genCatId() {
  return `cat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function sanitizeTree(rawTree) {
  if (!Array.isArray(rawTree)) return [];
  return rawTree
    .filter((n1) => n1 && typeof n1.id === 'string' && typeof n1.name === 'string' && n1.name.trim())
    .map((n1) => ({
      id: n1.id,
      name: n1.name.trim(),
      children: Array.isArray(n1.children)
        ? n1.children
            .filter((n2) => n2 && typeof n2.id === 'string' && typeof n2.name === 'string' && n2.name.trim())
            .map((n2) => ({
              id: n2.id,
              name: n2.name.trim(),
              children: Array.isArray(n2.children)
                ? n2.children
                    .filter((n3) => n3 && typeof n3.id === 'string' && typeof n3.name === 'string' && n3.name.trim())
                    .map((n3) => ({
                      id: n3.id,
                      name: n3.name.trim(),
                    }))
                : [],
            }))
        : [],
    }));
}

export function collectAllCategoryIds(tree) {
  const ids = new Set();
  for (const n1 of tree) {
    ids.add(n1.id);
    for (const n2 of n1.children || []) {
      ids.add(n2.id);
      for (const n3 of n2.children || []) {
        ids.add(n3.id);
      }
    }
  }
  return ids;
}

export function loadCategoryStore(models = []) {
  let store = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.tree)) {
        const tree = sanitizeTree(parsed.tree);
        const validIds = collectAllCategoryIds(tree);
        const assignments = {};
        if (parsed.assignments && typeof parsed.assignments === 'object') {
          for (const [mid, cid] of Object.entries(parsed.assignments)) {
            if (cid && validIds.has(cid)) {
              assignments[mid] = cid;
            } else {
              assignments[mid] = null;
            }
          }
        }
        const knownModelIds = Array.isArray(parsed.knownModelIds) ? [...parsed.knownModelIds] : [];
        store = { version: 1, tree, assignments, knownModelIds };
      }
    }
  } catch {
    store = null;
  }

  if (!store) {
    store = buildDefaultCategoryStore();
  }

  // Auto-seed newly added models if they carry defaultCategoryId and exist in the tree
  const validIds = collectAllCategoryIds(store.tree);
  const knownSet = new Set(store.knownModelIds);
  let dirty = false;
  for (const m of models) {
    if (!knownSet.has(m.id)) {
      knownSet.add(m.id);
      if (m.defaultCategoryId && validIds.has(m.defaultCategoryId) && store.assignments[m.id] === undefined) {
        store.assignments[m.id] = m.defaultCategoryId;
      }
      dirty = true;
    }
  }
  if (dirty) {
    store.knownModelIds = Array.from(knownSet);
    saveCategoryStore(store);
  }
  return store;
}

export function saveCategoryStore(store) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch (err) {
    console.warn('Failed to save category store:', err);
  }
}

export function resetCategoryStore(models = []) {
  const fresh = buildDefaultCategoryStore();
  const validIds = collectAllCategoryIds(fresh.tree);
  for (const m of models) {
    if (m.defaultCategoryId && validIds.has(m.defaultCategoryId)) {
      fresh.assignments[m.id] = m.defaultCategoryId;
    }
    if (!fresh.knownModelIds.includes(m.id)) {
      fresh.knownModelIds.push(m.id);
    }
  }
  saveCategoryStore(fresh);
  return fresh;
}

export function findCategoryPath(tree, catId) {
  if (!catId) return [];
  for (const n1 of tree) {
    if (n1.id === catId) return [n1];
    for (const n2 of n1.children || []) {
      if (n2.id === catId) return [n1, n2];
      for (const n3 of n2.children || []) {
        if (n3.id === catId) return [n1, n2, n3];
      }
    }
  }
  return [];
}

export function getCategoryPathLabel(tree, catId, sep = ' / ') {
  const path = findCategoryPath(tree, catId);
  return path.map((n) => n.name).join(sep);
}

export function getSubtreeCategoryIds(tree, catId) {
  const set = new Set();
  if (!catId) return set;
  for (const n1 of tree) {
    if (n1.id === catId) {
      set.add(n1.id);
      for (const n2 of n1.children || []) {
        set.add(n2.id);
        for (const n3 of n2.children || []) set.add(n3.id);
      }
      return set;
    }
    for (const n2 of n1.children || []) {
      if (n2.id === catId) {
        set.add(n2.id);
        for (const n3 of n2.children || []) set.add(n3.id);
        return set;
      }
      for (const n3 of n2.children || []) {
        if (n3.id === catId) {
          set.add(n3.id);
          return set;
        }
      }
    }
  }
  return set;
}

export function flattenCategories(tree) {
  const list = [];
  for (const n1 of tree) {
    list.push({ id: n1.id, name: n1.name, depth: 1, pathText: n1.name, optionLabel: n1.name });
    for (const n2 of n1.children || []) {
      const p2 = `${n1.name} / ${n2.name}`;
      list.push({ id: n2.id, name: n2.name, depth: 2, pathText: p2, optionLabel: `　└ ${n2.name}` });
      for (const n3 of n2.children || []) {
        const p3 = `${p2} / ${n3.name}`;
        list.push({ id: n3.id, name: n3.name, depth: 3, pathText: p3, optionLabel: `　　└ ${n3.name}` });
      }
    }
  }
  return list;
}

export function addCategory(store, parentId, rawName) {
  const name = String(rawName || '').trim();
  if (!name) return { ok: false, error: 'empty' };

  if (!parentId) {
    const node = { id: genCatId(), name, children: [] };
    store.tree.push(node);
    saveCategoryStore(store);
    return { ok: true, node, depth: 1 };
  }

  for (const n1 of store.tree) {
    if (n1.id === parentId) {
      if (!Array.isArray(n1.children)) n1.children = [];
      const node = { id: genCatId(), name, children: [] };
      n1.children.push(node);
      saveCategoryStore(store);
      return { ok: true, node, depth: 2 };
    }
    for (const n2 of n1.children || []) {
      if (n2.id === parentId) {
        if (!Array.isArray(n2.children)) n2.children = [];
        const node = { id: genCatId(), name };
        n2.children.push(node);
        saveCategoryStore(store);
        return { ok: true, node, depth: 3 };
      }
    }
  }
  return { ok: false, error: 'max_depth' };
}

export function renameCategory(store, catId, rawName) {
  const name = String(rawName || '').trim();
  if (!name) return false;
  const path = findCategoryPath(store.tree, catId);
  if (!path.length) return false;
  path[path.length - 1].name = name;
  saveCategoryStore(store);
  return true;
}

export function deleteCategory(store, catId) {
  const toRemove = getSubtreeCategoryIds(store.tree, catId);
  if (toRemove.size === 0) return false;

  store.tree = store.tree
    .filter((n1) => !toRemove.has(n1.id))
    .map((n1) => ({
      ...n1,
      children: (n1.children || [])
        .filter((n2) => !toRemove.has(n2.id))
        .map((n2) => ({
          ...n2,
          children: (n2.children || []).filter((n3) => !toRemove.has(n3.id)),
        })),
    }));

  for (const mid of Object.keys(store.assignments)) {
    if (toRemove.has(store.assignments[mid])) {
      store.assignments[mid] = null;
    }
  }
  saveCategoryStore(store);
  return true;
}

export function assignModelCategory(store, modelId, catId) {
  const validIds = collectAllCategoryIds(store.tree);
  store.assignments[modelId] = catId && validIds.has(catId) ? catId : null;
  if (!store.knownModelIds.includes(modelId)) {
    store.knownModelIds.push(modelId);
  }
  saveCategoryStore(store);
}

export function countModelsInCategory(store, models, catId) {
  if (catId === '__all__') return models.length;
  if (catId === '__uncategorized__') {
    const validIds = collectAllCategoryIds(store.tree);
    return models.filter((m) => !store.assignments[m.id] || !validIds.has(store.assignments[m.id])).length;
  }
  const sub = getSubtreeCategoryIds(store.tree, catId);
  return models.filter((m) => sub.has(store.assignments[m.id])).length;
}

export function parseImportedCategoryJSON(jsonText, models = []) {
  const parsed = JSON.parse(String(jsonText || ''));
  if (!parsed || !Array.isArray(parsed.tree)) {
    throw new Error('Invalid category JSON');
  }
  const tree = sanitizeTree(parsed.tree);
  const validIds = collectAllCategoryIds(tree);
  const assignments = {};
  if (parsed.assignments && typeof parsed.assignments === 'object') {
    for (const [mid, cid] of Object.entries(parsed.assignments)) {
      assignments[mid] = cid && validIds.has(cid) ? cid : null;
    }
  }
  const store = {
    version: 1,
    tree,
    assignments,
    knownModelIds: models.map((m) => m.id),
  };
  saveCategoryStore(store);
  return store;
}
