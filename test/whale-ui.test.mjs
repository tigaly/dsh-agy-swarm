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
  assert.match(source, /\.agy-latest-button\{position:fixed;right:24px;bottom:calc\(var\(--dsh-composer-height,152px\) \+ 16px\)/);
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
  // 1 人 70%、2 人并排约 54%（正六边形几何上限）、多人网格整体 78%，都不叠放。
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
