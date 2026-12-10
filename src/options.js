import { DEFAULT_MAX_WORKERS_PER_ROUND } from './config.js'

const locale = (zh, en) => Object.freeze({ zh, en })

export const TASK_TYPES = Object.freeze([
  { id: 'frontend', label: locale('前端', 'Frontend'), description: locale('页面、交互、样式与响应式体验', 'Pages, interaction, styling and responsive UX'),
    keywords: ['前端', 'frontend', 'UI', 'UE', 'UX', '界面', '页面', '配置页面', '设置页', '样式', '按钮', '布局', '错位', '配色', '间距', '交互', '响应式', '组件', 'CSS', '界面丑'] },
  { id: 'backend', label: locale('后端', 'Backend'), description: locale('接口、服务、数据与业务逻辑', 'APIs, services, data and business logic'),
    keywords: ['后端', 'backend', 'API', '接口'] },
  { id: 'debug', label: locale('调试修复', 'Debugging'), description: locale('复现问题、定位根因并修复缺陷', 'Reproduce, diagnose and fix defects'),
    keywords: ['调试', '修复', 'bug', 'debug'] },
  { id: 'refactor', label: locale('重构优化', 'Refactoring'), description: locale('改善结构、性能与可维护性', 'Improve structure, performance and maintainability'),
    keywords: ['重构', '优化', 'refactor', '性能'] },
  { id: 'testing', label: locale('测试验收', 'Testing'), description: locale('测试设计、回归验证与质量验收', 'Test design, regression and acceptance'),
    keywords: ['测试', '验收', 'test', '回归'] },
  { id: 'docs', label: locale('文档', 'Documentation'), description: locale('说明、教程、README 与交付文档', 'Guides, tutorials, README and delivery docs'),
    keywords: ['文档', 'docs', 'README', '说明'] },
  { id: 'research', label: locale('调研', 'Research'), description: locale('资料调研、方案对比与技术选型', 'Research, tradeoff analysis and technology selection'),
    keywords: ['调研', '研究', 'research', '选型'] },
  { id: 'security', label: locale('安全', 'Security'), description: locale('威胁分析、漏洞排查与安全审计', 'Threat analysis, vulnerability review and security audit'),
    keywords: ['安全', 'security', '漏洞', '审计'] },
].map(item => Object.freeze(item)))

export const ROLES = Object.freeze([
  { id: 'developer', alias: 'developer', label: locale('通用开发', 'Developer'), description: locale('实现明确的开发任务并自验', 'Implement a focused development task and self-check'),
    brief: locale('负责分配给你的实现任务。先确认范围和约束，只修改职责内的文件；完成后运行相关检查，交付变更摘要、文件路径和实际验证结果。', 'Own the assigned implementation. Confirm scope and constraints, change only files within your responsibility, run relevant checks, and deliver a summary with file paths and actual verification results.') },
  { id: 'frontend', alias: 'frontend', label: locale('前端工程师', 'Frontend engineer'), description: locale('实现界面、交互和客户端质量', 'Build UI, interaction and client-side quality'),
    brief: locale('负责前端界面与交互实现，覆盖响应式、键盘操作和可访问性。只修改职责内的前端文件，交付变更说明、涉及路径以及实际运行的构建或测试结果。', 'Own frontend UI and interaction, including responsive layout, keyboard operation and accessibility. Change only assigned client files and deliver changes, paths and the build or test results you actually ran.') },
  { id: 'backend', alias: 'backend', label: locale('后端工程师', 'Backend engineer'), description: locale('实现接口、服务和数据逻辑', 'Build APIs, services and data logic'),
    brief: locale('负责后端接口、业务逻辑与数据处理。明确边界条件和错误处理，只修改职责内的文件；交付接口或行为变化、涉及路径及实际验证结果。', 'Own backend APIs, business logic and data handling. Cover boundary conditions and errors, change only assigned files, and deliver behavior changes, paths and actual verification results.') },
  { id: 'debugger', alias: 'debugger', label: locale('调试专家', 'Debugger'), description: locale('复现缺陷并定位根因', 'Reproduce defects and find root causes'),
    brief: locale('负责复现和定位问题，先给出可验证的根因证据，再做最小修复并补充回归检查。交付复现步骤、根因、修复路径和测试结果。', 'Reproduce and diagnose the issue. Establish evidence for the root cause before making a minimal fix and adding regression coverage. Deliver reproduction steps, root cause, changed paths and test results.') },
  { id: 'refactorer', alias: 'refactorer', label: locale('重构工程师', 'Refactoring engineer'), description: locale('优化结构并保持行为兼容', 'Improve structure while preserving behavior'),
    brief: locale('负责在保持既有行为和兼容性的前提下改善结构或性能。先识别约束与回归风险，交付重构说明、涉及路径以及对比或回归验证结果。', 'Improve structure or performance without changing existing behavior or compatibility. Identify constraints and regression risks first; deliver the rationale, paths and comparison or regression results.') },
  { id: 'tester', alias: 'tester', label: locale('测试工程师', 'Test engineer'), description: locale('设计并执行边界和回归测试', 'Design and run boundary and regression tests'),
    brief: locale('负责测试设计与执行，覆盖正常、边界和失败路径。独立运行相关测试，不修改生产实现来迎合用例；交付用例范围、命令、结果和未覆盖风险。', 'Design and execute tests for normal, boundary and failure paths. Run them independently and never weaken production code to fit a test. Deliver coverage, commands, results and remaining risks.') },
  { id: 'reviewer', alias: 'reviewer', label: locale('代码评审', 'Code reviewer'), description: locale('检查实现、兼容性与交付证据', 'Review implementation, compatibility and evidence'),
    brief: locale('负责独立代码评审，检查需求覆盖、兼容性、安全与测试证据。按严重程度列出可定位的问题；没有问题时明确说明已检查的范围和残余风险。', 'Independently review requirement coverage, compatibility, security and test evidence. Report locatable issues by severity; if none, state the inspected scope and residual risks explicitly.') },
  { id: 'docs', alias: 'docs', label: locale('文档工程师', 'Documentation writer'), description: locale('编写准确清晰的用户与开发文档', 'Write accurate user and developer documentation'),
    brief: locale('负责与实现一致的用户或开发文档，核对入口、参数、示例和限制。只修改分配的文档，交付变更路径、内容摘要和事实核对结果。', 'Write user or developer documentation that matches the implementation. Verify entry points, parameters, examples and limitations. Change only assigned docs and deliver paths, a summary and fact-check results.') },
  { id: 'researcher', alias: 'researcher', label: locale('调研员', 'Researcher'), description: locale('收集证据并比较可行方案', 'Gather evidence and compare options'),
    brief: locale('负责调研和方案对比，优先使用权威来源并记录日期与链接。区分事实、推断和建议，交付结论、关键证据、权衡及未解决问题。', 'Research and compare options using authoritative, dated and linked sources. Separate facts, inference and recommendations; deliver conclusions, evidence, tradeoffs and open questions.') },
  { id: 'security', alias: 'security', label: locale('安全工程师', 'Security engineer'), description: locale('评估威胁、漏洞与修复风险', 'Assess threats, vulnerabilities and remediations'),
    brief: locale('负责安全审查，检查输入边界、鉴权、数据暴露和滥用路径。提供可复现证据与分级建议，不执行破坏性验证；交付发现、影响、修复建议和残余风险。', 'Review input boundaries, authorization, data exposure and abuse paths. Provide reproducible evidence and severity-rated recommendations without destructive testing. Deliver findings, impact, remediations and residual risks.') },
].map(item => Object.freeze(item)))

export const TEAM_TEMPLATES = Object.freeze([
  { id: 'lean', label: locale('精简协作', 'Lean delivery'), description: locale('一名开发与一名测试，适合边界清晰的小任务', 'One developer and one tester for a focused task'), roles: ['developer', 'tester'], taskTypes: ['debug'] },
  { id: 'fullstack', label: locale('前后端协同', 'Full-stack team'), description: locale('前端、后端、测试与评审完整协作', 'Frontend, backend, testing and review'), roles: ['frontend', 'backend', 'tester', 'reviewer'], taskTypes: ['frontend', 'backend'] },
  { id: 'frontend', label: locale('前端体验', 'Frontend experience'), description: locale('专注界面实现、体验测试与代码评审', 'UI implementation, UX testing and review'), roles: ['frontend', 'tester', 'reviewer'], taskTypes: ['frontend'] },
  { id: 'quality', label: locale('质量交付', 'Quality delivery'), description: locale('实现、测试、评审与安全检查', 'Implementation, testing, review and security'), roles: ['developer', 'tester', 'reviewer', 'security'], taskTypes: ['testing', 'security'] },
  { id: 'docs-research', label: locale('文档调研', 'Docs and research'), description: locale('调研证据、文档产出与独立评审', 'Research evidence, documentation and review'), roles: ['researcher', 'docs', 'reviewer'], taskTypes: ['docs', 'research'] },
  { id: 'maintenance', label: locale('维护优化', 'Maintenance'), description: locale('根因定位、重构、回归测试与评审', 'Diagnosis, refactoring, regression and review'), roles: ['debugger', 'refactorer', 'tester', 'reviewer'], taskTypes: ['debug', 'refactor'] },
].map(item => Object.freeze(item)))

export function configurationOptions(config = {}) {
  return structuredClone({ version: 1, taskTypes: TASK_TYPES, roles: ROLES, teamTemplates: TEAM_TEMPLATES,
    blockedModels: config.blockedModels ?? [], maxWorkersPerRound: config.maxWorkersPerRound ?? DEFAULT_MAX_WORKERS_PER_ROUND })
}
