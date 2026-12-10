import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { avatarSeedOf, avatarSvg } from '../lib/avatar.js';

const clientUrl = new URL('../lib/client.js', import.meta.url);

test('鲸群四页签 IA、计数徽标与设置父级顺序保持稳定', async () => {
  const source = await readFile(clientUrl, 'utf8');
  assert.match(source, /id: `overview`[\s\S]*id: `messages`[\s\S]*count: board\.posts\.length[\s\S]*id: `members`[\s\S]*count: board\.members\.length[\s\S]*id: `graph`/);
  assert.match(source, /name: `settings\.section`, id: `agy-swarm`, order: 12/);
  assert.match(source, /name: `settings\.section\.icon`, id: `agy-swarm`, order: 12/);
});

test('角色头像同会话稳定、协调者固定且成员变体覆盖十个角色', () => {
  assert.equal(avatarSeedOf('coordinator'), 0);
  assert.equal(avatarSeedOf(' Coordinator '), 0);
  const names = ['ui', 'api', 'tester', 'docs', 'reviewer', 'researcher', 'frontend', 'backend', 'security'];
  assert.ok(names.every(name => avatarSeedOf(name) === avatarSeedOf(name)));
  // FNV 落桶在 10 个桶里不保证 9 个名字全不同，但必须都在成员区间内且分散开
  const seeds = [...new Set(names.map(avatarSeedOf))].sort((left, right) => left - right);
  assert.ok(seeds.every(seed => seed >= 1 && seed <= 10), `种子越界: ${seeds}`);
  assert.ok(seeds.length >= 5, `变体分布过于集中: ${seeds}`);
  const svg = avatarSvg('ui', { size: 32 });
  assert.equal(svg, avatarSvg('ui', { size: 32 }));
  assert.match(svg, /viewBox="0 0 256 256"/);
  assert.match(svg, /shape-rendering:geometricPrecision/);
  assert.match(svg, /--agy-avatar-hair:/);
  // 真实素材：内联 WebP data URI，不再有手绘 path
  assert.match(svg, /<image href="data:image\/webp;base64,[A-Za-z0-9+/=]+"/);
  assert.doesNotMatch(svg, /<path /);
  assert.match(avatarSvg('ui', { exited: true }), /is-exited/);
  assert.equal(avatarSvg('ui', { coordinator: true }), avatarSvg(0));
});

test('讨论板正序滚底、上滚未读与回底清未读逻辑存在', async () => {
  const source = await readFile(clientUrl, 'utf8');
  assert.match(source, /followRef\.current = true; setShowLatest\(false\); setUnread\(0\)/);
  assert.match(source, /\[tab, board\?\.id, query, member\]/);
  assert.match(source, /if \(followRef\.current\) scrollToLatest\(\)/);
  assert.match(source, /else \{ setUnread\(value => value \+ added\); setShowLatest\(true\) \}/);
  assert.match(source, /className: `agy-latest-button`.*scrollToLatest\(`smooth`\)/);
  assert.match(source, /followRef\.current = atBottom; setShowLatest\(!atBottom\)/);
});

test('会话页改成宿主滚动 + 吸顶页签，面板自己不再是滚动容器', async () => {
  const source = await readFile(clientUrl, 'utf8');
  // 0.4.2 起：面板 height:auto / overflow:visible，页签行 sticky 吸顶，滚轮直接驱动宿主容器。
  assert.match(source, /\.agy-session\{[^}]*height:auto[^}]*overflow:visible\}/);
  assert.match(source, /\.agy-session-scroll\{[^}]*overflow:visible[^}]*overscroll-behavior:auto/);
  assert.match(source, /\.agy-session-header\{position:sticky;top:0;z-index:20/);
  assert.match(source, /\.agy-session-content\{flex:0 0 auto;overflow:visible\}/);
  // 吸顶祖先链上不能出现 transform/filter/will-change，否则 sticky 失效。
  for (const rule of ['.agy-session', '.agy-session-body', '.agy-session-stage', '.agy-session-scroll', '.agy-session-inner', '.agy-session-content']) {
    const block = new RegExp(`${rule.replace('.', '\\.')}\\{[^}]*\\}`).exec(source);
    assert.ok(block, `${rule} rule missing`);
    assert.doesNotMatch(block[0], /transform|filter|will-change|perspective|contain:/, `${rule} must stay free of transform/filter/will-change`);
    assert.doesNotMatch(block[0], /overflow:(auto|scroll|hidden)/, `${rule} must not create its own scrollport or clip box`);
  }
  // 面板自己不能再出现「内层滚动容器」的写法：overflow:auto + overscroll-behavior:contain 的组合
  // 在真机上会让滚轮被一个不可滚的 scroll container 吞掉。
  assert.doesNotMatch(source, /\.agy-session-scroll\{[^}]*overscroll-behavior:contain/);
  // 「最新 ↓」要固定在视口上（面板随宿主滚动，absolute 会滚出屏幕），并抬到宿主 composer 之上。
  assert.match(source, /\.agy-latest-button\{position:fixed;right:24px;bottom:calc\(var\(--dsh-composer-height,152px\) \+ 176px\)/);
  // 吸顶过滤条排在页签行下面：偏移量走 --agy-sticky-tabs，且窄屏覆写必须写在基础值之后
  // （同优先级下源序靠后者才生效，写反了会在过滤条上方漏出一条 6px 的内容缝）。
  assert.match(source, /top:var\(--agy-sticky-tabs,58px\)/);
  const stickyBase = source.indexOf('--agy-sticky-tabs:58px');
  const stickyNarrow = source.lastIndexOf('--agy-sticky-tabs:52px');
  assert.ok(stickyBase > 0 && stickyNarrow > stickyBase, `narrow sticky offset must override the base one: ${stickyBase} / ${stickyNarrow}`);
  // smooth 只能出现在显式的「最新 ↓」点击里，不能挂在滚动容器上。
  assert.doesNotMatch(source, /\.agy-session-scroll\{[^}]*scroll-behavior:smooth/);
  assert.match(source, /className: `agy-latest-button`.*scrollToLatest\(`smooth`\)/);
  // 全屏关系图铺满视口。
  assert.match(source, /\.agy-graph-card\.is-fullscreen,\.agy-graph-card:fullscreen\{[^}]*width:100vw;height:100vh/);
  // 0.5.2 起节点是圆形：半径入口 rx === ry，节点用 <circle> 画（不再是 polygon）。
  assert.match(source, /const HEX_WIDE = 1\b/);
  assert.match(source, /function hexRadii\(ry\)/);
  assert.match(source, /let radiusX = hexRadii\(radiusY\)\.rx/);
  assert.match(source, /h\(`circle`, \{ className: `agy-hex-shape`, cx: node\.x, cy: node\.y, r: Math\.min\(node\.rx, node\.ry\) \}\)/);
  assert.doesNotMatch(source, /h\(`polygon`, \{ className: `agy-hex-shape`/);
  assert.doesNotMatch(source, /\* 1\.45|1\.45\)/);
  assert.match(source, /function hexAvatarLayout\(rx, ry, count\)/);
  // 1 人 70%、2 人并排约 46%（0.56 预算扣掉 3px 留白）、多人网格整体 78%，都不叠放。
  assert.match(source, /const budget = rows > 1 \? 0\.78 : columns > 1 \? 0\.56 : 0\.7;/);
  assert.match(source, /\.agy-hex-avatars \.agy-avatar\{[^}]*border-radius:50%/);
  assert.match(source, /\.agy-hex-label\{[^}]*padding-top:8px/);
  assert.match(source, /buildHoneycomb\(board, position, \{ compact, box: fullscreen \? canvasBox : null \}\)/);
});

test('所有跟踪文件无旧中文产品名残留，命令和工具标识未被文案替换破坏', async () => {
  const legacyName = ['蜂', '群'].join('');
  const result = spawnSync('git', ['grep', '-n', legacyName, '--', '.'], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stdout || result.stderr);
  const [index, tools, remote, board] = await Promise.all([
    readFile(new URL('../index.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/tools.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/remote.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/board.js', import.meta.url), 'utf8'),
  ]);
  assert.match(index, /ctx\.commands\.register\(\{ name: 'swarm', definitionId: 'dsh-agy-swarm'/);
  assert.match(index, /export const name = 'agy-swarm'/);
  assert.doesNotMatch(index + tools, /\/Whale Pod|agy-Whale Pod/);
  assert.match(remote, /用户停止了本轮 Whale Pod/);
  assert.match(board, /Whale Pod stopped at an unreadable board record/);
  assert.doesNotMatch(remote + board, /用户停止了本轮 Swarm|Swarm stopped at an unreadable board record/);
  for (const name of ['swarm_assign', 'swarm_post', 'swarm_report', 'swarm_review', 'swarm_manage', 'swarm_finish']) {
    assert.match(tools, new RegExp(`register\\('${name}'`));
  }
});

// ---- 文案与图形一致性（0.5.2 起节点是圆形，不是正六边形） ------------------------

// 用户可见文案里不允许再出现「六边形 / 蜂巢 / hexagon」。
// 白名单只有两类，且都必须自带出处：
//   1. 代码注释（说明「为什么改名」的历史沿革，不等于现状描述）；
//   2. 同一行明确写了 `0.5.2` 或 `历史` 的发布记录 / 测试边界说明。
// 变量名与 CSS 类名（agy-hex-*、hexRadii、buildHoneycomb）是历史命名，保留不改。
test('用户可见文案不再出现六边形/蜂巢/hexagon（历史注释与 0.5.2 记录除外）', async () => {
  // 断言串拼出来，避免测试自身命中同一规则（同「旧产品名」用例的写法）。
  const english = ['hexa', 'gon'].join('');
  const termLabel = [['六', '边形'].join(''), ['蜂', '巢'].join(''), english].join(' / ');
  const terms = new RegExp([['六', '边形'].join(''), ['蜂', '巢'].join(''), english].join('|'), 'i');
  const files = spawnSync('git', ['ls-files'], { encoding: 'utf8' }).stdout
    .split('\n')
    .map(line => line.trim())
    .filter(file => /\.(m?js|md)$/.test(file));
  assert.ok(files.includes('lib/client.js'), 'git ls-files must run inside the repository');

  const stripBlockComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '');
  const isCode = file => /\.m?js$/.test(file);
  const violations = [];
  for (const file of files) {
    const source = stripBlockComments(await readFile(new URL(`../${file}`, import.meta.url), 'utf8'));
    for (const [index, line] of source.split('\n').entries()) {
      // 整行代码注释（// ...）是允许保留的历史说明，不进入扫描。
      if (isCode(file) && line.trim().startsWith('//')) continue;
      // 行尾注释按「// 前面是空白」剥离，避免误伤 http:// 这类字符串。
      const code = isCode(file) ? line.replace(/(^|\s)\/\/.*$/, '$1') : line;
      if (!terms.test(code)) continue;
      if (/0\.5\.2|历史/.test(code)) continue;
      violations.push(`${file}:${index + 1}: ${code.trim()}`);
    }
  }
  assert.deepEqual(violations, [], `用户可见文案仍把节点说成 ${termLabel}，请改成「圆形 / 协作图」：\n${violations.join('\n')}`);
});

// 节点主标签（@name）与「验收 @name」只用主题 token 上色，不写死色值；
// 圆内小字号文字靠 token 在深色/浅色主题下各自保证对比度，验收行不得退回 tertiary。
test('节点主标签与验收行只用主题 token 上色，且不使用字面色值', async () => {
  const source = await readFile(clientUrl, 'utf8');
  const rule = (selector) => {
    const match = new RegExp(`${selector.replace('.', '\\.')}\\{[^}]*\\}`).exec(source);
    assert.ok(match, `${selector} rule missing`);
    return match[0];
  };
  const alias = rule('.agy-hex-alias');
  const reviewer = rule('.agy-hex-reviewer');
  assert.match(alias, /color:var\(--dsw-alias-label-primary\)/, '节点主标签必须用 label-primary token');
  assert.match(reviewer, /color:var\(--dsw-alias-label-secondary\)/, '验收行必须用正文级 label-secondary token');
  assert.doesNotMatch(reviewer, /label-tertiary/, '验收行不能退回 tertiary（小字号对比度不足）');
  for (const [name, block] of [['alias', alias], ['reviewer', reviewer]]) {
    assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i, `${name} 不得写死色值`);
    assert.match(block, /color:var\(--dsw-alias-label-[a-z-]+\)/, `${name} 必须用 label token`);
  }
  // 0.6.2 起节点不再画外框（头像本身就是圆的）：形状层必须透明，页面不能靠写死底色撑观感。
  const shape = rule('.agy-hex-shape');
  assert.match(shape, /fill:none/, '节点形状层必须透明（不再画外框）');
  assert.doesNotMatch(shape, /stroke:(?!none)/, '节点形状层不得再画描边');
});

test('消息头像下方的身份标签对所有真实成员都有回退（含协调者/监控者/验收者）', async () => {
  const source = await readFile(clientUrl, 'utf8');
  // 显示名 → 实时配置 → 结构角色名；每个成员都有标签，不再出现空着的位置
  assert.match(source, /const label = member \? memberLabel\(member, names\) \|\| t\(`role\.\$\{member\.role\}`\) : ``/);
  assert.match(source, /className: `agy-post-alias`, title: `@\$\{post\.from\} · \$\{label\}`/);
  // 角色名必须是中文：执行者 / 监控者（英文 Worker / Monitor 曾出现在成员徽标与监控节点上）
  assert.match(source, /'role\.worker': `执行者`/);
  assert.match(source, /'role\.monitor': `监控者`/);
});

test('验收通过帖按正文 @别名 归属，概览与关系图共用同一判定', async () => {
  const source = await readFile(clientUrl, 'utf8');
  assert.match(source, /function reviewTargets\(text, name\)/);
  assert.match(source, /post\.kind === 'review' && reviewTargets\(post\.text, name\)/);
  // 概览的工作线也走 posts 口径，避免与关系图两套算法
  assert.match(source, /const line = worklineFor\(member, posts\)/);
  assert.match(source, /const worklines = liveWorkers\.map\(item => worklineFor\(item, board\?\.posts\)\)/);
  assert.match(source, /const passedCount = worklines\.filter\(item => item\.passed\)\.length/);
});
