// models/registry.js — Central Model Catalog Registry
// To add a new model: create models/<id>/model.js exporting createModel({ stageEl, controlsEl, toast })
// and append one metadata entry below.

export const MODELS = [
  {
    id: 'function-transformations',
    icon: '📈',
    subject: 'math',
    defaultCategoryId: 'cat_math_alevel_func',
    programs: ['A-Level', 'AP', 'Foundation'],
    tags: ['Edexcel P1', 'WMA11', 'Transformation', 'Parabola', 'Asymptotes', '函数变换', '平移', '伸缩', '翻折'],
    title: {
      en: 'Transformations of Functions',
      bi: '函数图像变换工作室 (Transformations)',
    },
    subtitle: {
      en: '6 core Edexcel P1 transformations, combined a·f(bx+p)+d order traps, asymptotes & custom f(x).',
      bi: 'Edexcel P1 6种核心变换、复合变换先后顺序陷阱、渐近线联动与自定义 f(x) 演示。',
    },
    loader: () => import('./function-transformations/model.js'),
  },
  {
    id: 'trig-functions-graphs',
    icon: '∿',
    subject: 'math',
    defaultCategoryId: 'cat_math_alevel_func',
    programs: ['A-Level', 'AP', 'Foundation'],
    tags: ['Trigonometry', 'Unit Circle', 'sin', 'cos', 'tan', 'sec', 'cosec', 'cot', 'Radians', 'Degrees', 'Asymptotes', '三角函数图像', '单位圆', '正弦', '余弦', '正切', '正割', '余割', '余切', '描点', '弧度制'],
    title: {
      en: 'Six Trig Functions & Unit Circle Lab',
      bi: '六大三角函数图像与单位圆实验室 (Trig Graphs)',
    },
    subtitle: {
      en: 'Interactive sin, cos, tan, sec, cosec & cot graph generator: draggable unit circle ray (CCW/CW), progressive wave tracing, point plotting, π/degree ticks & asymptotes.',
      bi: '专为 sin/cos/tan/sec/cosec/cot 六大图像打造：可开关单位圆、拖动旋转边实时生成波形、批量/手动描点、π 弧度与角度制均匀细分刻度。',
    },
    loader: () => import('./trig-functions-graphs/model.js'),
  },
  {
    id: 'trig-differentiation',
    icon: '∂',
    subject: 'math',
    defaultCategoryId: 'cat_math_alevel_diff',
    programs: ['A-Level', 'AP', 'Foundation'],
    tags: ['Differentiation', 'Calculus', 'Trigonometry', 'sin', 'cos', 'tan', 'cot', 'sec', 'cosec', 'Chain Rule', 'Product Rule', 'Quotient Rule', 'Inverse Trig', '三角函数求导', '链式法则', '乘法法则', '除法法则', '反三角'],
    title: {
      en: 'Trig & Symbolic Differentiation Studio',
      bi: '三角函数与通用求导分步工作室 (Differentiation)',
    },
    subtitle: {
      en: 'Step-by-step symbolic differentiation for arbitrary functions: all 6 trig & inverse trig formulas, Chain / Product / Quotient rules, simplification & tangent graph.',
      bi: '任意函数符号求导分步板书：涵盖 6 大三角/反三角公式、链式/乘法/除法法则逐行标注、恒等化简与切线斜率图像联动。',
    },
    loader: () => import('./trig-differentiation/model.js'),
  },
  {
    id: 'implicit-differentiation',
    icon: '🧅',
    subject: 'math',
    defaultCategoryId: 'cat_math_alevel_diff',
    programs: ['A-Level', 'AP', 'Foundation'],
    tags: ['Implicit Differentiation', 'Logarithmic Differentiation', 'Unit 12', 'Calculus II', 'Chain Rule', 'Product Rule', 'dy/dx', 'y=f(x)', '隐函数求导', '对数求导', '复合函数', '链式法则'],
    title: {
      en: 'Implicit & Logarithmic Differentiation Lab',
      bi: '隐函数与对数求导分步工作室 (Unit 12 Implicit)',
    },
    subtitle: {
      en: 'Zero-spoiler step-by-step algebraic derivation with live y ↔ f(x) composite-layer X-Ray, all Unit 12 Examples 12.1–12.9, Activities 12.1–12.4, Exercises & implicit curve plotter.',
      bi: '防剧透分步代数变形板书 + y ↔ f(x) 复合层剥洋葱透视：覆盖 Unit 12 全部例题 12.1–12.9、活动 12.1–12.4、习题与自定义隐函数曲线联动。',
    },
    loader: () => import('./implicit-differentiation/model.js'),
  },
  {
    id: 'integration-substitution',
    icon: '∫',
    subject: 'math',
    defaultCategoryId: 'cat_math_alevel_diff',
    programs: ['A-Level', 'AP', 'Foundation'],
    tags: ['Integration by Substitution', 'u-Substitution', 'Reverse Chain Rule', 'Unit 12.2', 'Calculus II', 'Trig Integrals', 'Logarithmic Integrals', 'Definite Integrals', '换元积分法', '换元积分', '凑微分', '不定积分', '定积分', '结构检验'],
    title: {
      en: 'Integration by Substitution',
      bi: '换元积分法工作室 (Integration by Substitution)',
    },
    subtitle: {
      en: 'Unit 12.2 Integration by Substitution: auto-decompose f(g(x))·g′(x), structural feasibility verifier, formula builder lab, textbook trig/log lessons & universal u-sub solver.',
      bi: 'Unit 12.2 换元积分法分步板书：自动拆解 f(g(x))·g′(x) 并检验可行性、公式结构构造沙盒、教材三角/对数主线例题与任意函数换元求解。',
    },
    loader: () => import('./integration-substitution/model.js'),
  },
  {
    id: 'braess-paradox',
    icon: '🌉',
    subject: 'econ',
    defaultCategoryId: 'cat_econ_game',
    programs: ['General', 'A-Level', 'AP'],
    tags: ['Game Theory', 'Nash Equilibrium', 'Price of Anarchy', 'Externality', 'Pigouvian Toll', '布雷斯悖论', '桥', '无政府代价'],
    title: {
      en: "Braess's Paradox & Price of Anarchy",
      bi: '布雷斯悖论与跨江新桥实验室 (Braess)',
    },
    subtitle: {
      en: 'Interactive traffic network showing how a free shortcut worsens congestion, plus Pigouvian tolls & manual split.',
      bi: '动态车流路网演示「免费新桥反而更堵」、车流阈值、庇古过桥费破局与手动分流沙盒。',
    },
    loader: () => import('./braess-paradox/model.js'),
  },
  {
    id: 'diffusion-flow-matching',
    icon: '🎨',
    subject: 'aigc',
    defaultCategoryId: 'cat_aigc_gen',
    programs: ['General'],
    tags: ['AIGC', 'FLUX.1', 'Wan2.1', 'Diffusion', 'DDPM', 'Flow Matching', 'Rectified Flow', 'CFG', '扩散模型', '流匹配', '去噪', '雪花噪点'],
    title: {
      en: 'Diffusion vs Flow Matching (FLUX.1)',
      bi: '扩散模型 vs 流匹配实验室 (FLUX.1)',
    },
    subtitle: {
      en: 'Reverse sculpting from random snow noise: compare curved DDPM vs straight-line Flow Matching, Steps & CFG overshoot.',
      bi: '可视化「雪花噪点逆向雕塑」：双轨对比传统扩散弯路 vs FLUX.1 流匹配直道、采样步数误差与 CFG 过曝机制。',
    },
    loader: () => import('./diffusion-flow-matching/model.js'),
  },
];
