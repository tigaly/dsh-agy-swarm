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

test('角色头像同会话稳定、协调者固定且有六种成员变体', () => {
  assert.equal(avatarSeedOf('coordinator'), 0);
  assert.equal(avatarSeedOf(' Coordinator '), 0);
  const names = ['ui', 'api', 'tester', 'docs', 'reviewer', 'researcher', 'frontend', 'backend', 'security'];
  assert.ok(names.every(name => avatarSeedOf(name) === avatarSeedOf(name)));
  assert.deepEqual([...new Set(names.map(avatarSeedOf))].sort(), [1, 2, 3, 4, 5, 6]);
  const svg = avatarSvg('ui', { size: 32 });
  assert.equal(svg, avatarSvg('ui', { size: 32 }));
  assert.match(svg, /viewBox="0 0 24 24"/);
  assert.match(svg, /shape-rendering="crispEdges"/);
  assert.match(svg, /--agy-avatar-hair:/);
  assert.ok((svg.match(/<rect /g) || []).length > 20);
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

test('所有跟踪文件无“蜂群”残留，命令和工具标识未被文案替换破坏', async () => {
  const result = spawnSync('git', ['grep', '-n', '蜂群', '--', '.'], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stdout || result.stderr);
  const [index, tools] = await Promise.all([
    readFile(new URL('../index.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/tools.js', import.meta.url), 'utf8'),
  ]);
  assert.match(index, /ctx\.commands\.register\(\{ name: 'swarm', definitionId: 'dsh-agy-swarm'/);
  assert.match(index, /export const name = 'agy-swarm'/);
  assert.doesNotMatch(index + tools, /\/Whale Pod|agy-Whale Pod/);
  for (const name of ['swarm_assign', 'swarm_post', 'swarm_report', 'swarm_review', 'swarm_manage', 'swarm_finish']) {
    assert.match(tools, new RegExp(`register\\('${name}'`));
  }
});
