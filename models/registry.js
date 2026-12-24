// models/registry.js — Central Model Catalog Registry
// To add a new model: create models/<id>/model.js exporting createModel({ stageEl, controlsEl, toast })
// and append one metadata entry below.

export const MODELS = [
  {
    id: 'function-transformations',
    icon: '📈',
    subject: 'math',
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
    id: 'braess-paradox',
    icon: '🌉',
    subject: 'econ',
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
];
