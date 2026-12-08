const workers = [
  {
    name: 'ui-designer', role: 'designer', group: 'product', cwd: 'D:\\pi\\wt-ui',
    brief: '审查桌面设置页的信息层级、间距、响应式布局与键盘可访问性，并给出可验收的设计建议。',
    provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max',
  },
  {
    name: 'ui-implementer', role: 'frontend', group: 'product', cwd: 'D:\\pi\\wt-ui',
    brief: '实现 React 客户端布局，覆盖 560px 窄屏、加载失败、保存反馈和 focus-visible 状态。',
    provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max',
  },
  {
    name: 'ui-verifier', role: 'reviewer', group: 'product', cwd: 'D:\\pi\\wt-preview',
    brief: '独立复核 UI 变更，运行截图与交互检查，逐条给出通过或返工结论。',
    provider: 'moma', model: 'moma/deepseek-latest-flash', reasoningEffort: 'high',
  },
  {
    name: 'api-builder', role: 'backend', group: 'engine', cwd: 'D:\\pi\\wt-api',
    brief: '实现并验证远端接口、错误边界和 15 秒超时降级，保持向后兼容。',
    provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max',
  },
  {
    name: 'quality-reviewer', role: 'reviewer', group: 'engine', cwd: 'D:\\pi\\wt-audit',
    brief: '审查配置归一化与团队路由，执行回归测试并记录可复现证据。',
    provider: 'moma', model: 'moma/deepseek-latest-flash', reasoningEffort: 'max',
  },
  {
    name: 'docs-publisher', role: 'docs', group: 'release', cwd: 'D:\\pi\\wt-docs',
    brief: '整理中文交付文档，核对截图、命令和提交哈希，准备 Confluence 发布材料。',
    provider: 'moma', model: 'moma/deepseek-latest-flash', reasoningEffort: 'high',
  },
];

const roles = [
  ['designer', 'ui-designer', '体验设计', '审查设置页和会话页的布局与可访问性。'],
  ['frontend', 'ui-implementer', '前端实现', '实现 React 布局、交互和响应式样式。'],
  ['reviewer', 'quality-reviewer', '独立验收', '运行测试与截图检查，给出独立 verdict。'],
  ['backend', 'api-builder', '接口实现', '实现宿主接口、异常处理和兼容性降级。'],
  ['docs', 'docs-publisher', '文档发布', '编写交付文档并准备发布材料。'],
].map(([id, alias, label, brief]) => ({ id, alias, label, brief }));

const providerModels = Object.fromEntries(['gateway', 'moma'].map((provider) => [provider, {
  provider,
  models: [
    { id: 'moma/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', description: '复杂协作、设计与多步验收' },
    { id: 'moma/deepseek-latest-flash', name: 'DeepSeek Latest Flash', description: '独立验证、检索与轻量任务' },
  ],
}]));

export function createOptions() {
  return {
    taskTypes: [
      { id: 'frontend', label: '前端与体验', keywords: ['前端', '界面', '按钮', '样式', '截图', '可访问性'] },
      { id: 'release', label: '接口与发布', keywords: ['接口', '测试', '配置', '文档', '发布', 'Confluence'] },
    ],
    roles,
    teamTemplates: [
      { id: 'ui', label: '界面交付三人组', taskTypes: ['frontend'], roles: ['designer', 'frontend', 'reviewer'] },
      { id: 'ship', label: '接口发布三人组', taskTypes: ['release'], roles: ['backend', 'reviewer', 'docs'] },
    ],
    providers: [{ id: 'gateway', name: '网关' }, { id: 'moma', name: '移动云' }],
    currentSettings: { provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max' },
    providerModels,
    reasoningEfforts: ['low', 'medium', 'high', 'max'],
    pluginVersion: '0.2.0-preview',
  };
}

export function createConfig() {
  return {
    autoAssign: true,
    quietMs: 250,
    rules: [
      {
        id: 'rule-frontend-ui', name: '前端体验交付', keywords: ['界面', '按钮', '截图'],
        taskTypes: ['frontend'], workers: ['ui-designer', 'ui-implementer', 'quality-reviewer']
          .map((name) => ({ ...workers.find((worker) => worker.name === name) })),
      },
      {
        id: 'rule-release-docs', name: '接口、质量与发布', keywords: ['接口', '测试', '发布'],
        taskTypes: ['release'], workers: ['api-builder', 'quality-reviewer', 'docs-publisher']
          .map((name) => ({ ...workers.find((worker) => worker.name === name) })),
      },
    ],
    workers: workers.map((worker) => ({ ...worker })),
  };
}

export function createBoard() {
  return {
    version: 3,
    id: 'session-preview',
    sessionId: 'session-preview',
    title: '蜂群插件 UI 与配置可靠性验收',
    objective: '以静态数据复核设置页、会话拓扑、成员状态和失败降级，不连接真实 DSH。',
    phase: 'active',
    members: [
      {
        id: 'agent-coordinator', name: 'coordinator', role: 'coordinator', state: 'working',
        started: '2026-12-08T08:00:00.000Z', brief: '拆解目标、协调团队并整合最终交付。',
        route: { provider: 'gateway', model: 'moma/kimi-k3.1-pro', reasoningEffort: 'max' },
        group: 'product', cwd: 'D:\\pi\\wt-preview',
      },
      {
        id: 'agent-monitor', name: 'monitor', role: 'monitor', state: 'waiting',
        started: '2026-12-08T08:01:00.000Z', brief: '监听完成通知并提醒待验收事项。',
        route: { provider: 'moma', model: 'moma/deepseek-latest-flash', reasoningEffort: 'high' },
        group: 'engine', cwd: 'D:\\pi\\wt-audit',
      },
      {
        id: 'agent-verifier', name: 'verifier', role: 'verifier', state: 'waiting',
        started: '2026-12-08T08:02:00.000Z', brief: '独立检查截图、命令输出和缺陷定位证据。',
        route: { provider: 'moma', model: 'moma/deepseek-latest-flash', reasoningEffort: 'max' },
        report: '三档视口截图均可重复生成；等待最终复核。',
        verdict: 'pending', group: 'product', cwd: 'D:\\pi\\wt-preview',
      },
    ],
    posts: [
      { no: 1, from: 'coordinator', to: ['monitor', 'verifier'], kind: 'brief', text: '请检查设置页主操作区、加载失败态和会话拓扑图。', at: '2026-12-08T08:10:00.000Z' },
      { no: 2, from: 'monitor', to: ['coordinator'], kind: 'notice', text: '已收到 3 条 board 消息，成员状态和路由数据完整。', at: '2026-12-08T08:11:00.000Z' },
      { no: 3, from: 'verifier', to: ['coordinator'], kind: 'report', text: '800×800、560×720、1200×760 三档截图已纳入验收清单。', at: '2026-12-08T08:12:00.000Z' },
    ],
  };
}

export function createPreviewData() {
  return { config: createConfig(), options: createOptions(), board: createBoard() };
}
