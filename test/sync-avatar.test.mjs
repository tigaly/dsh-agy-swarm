import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { detectEol, pureBlockOf, spliceBlock } from '../tools/sync-avatar.mjs';

const START = '// __AGY_AVATAR_START__';
const END = '// __AGY_AVATAR_END__';

const SOURCE_LF = [
  '// 头部注释',
  'const AVATAR_VARIANTS = [1];',
  'function avatarSeedOf(name) { return 0; }',
  'function avatarSvg(seed, opts) { return String(seed) + String(opts); }',
  '',
  'export { avatarSvg, avatarSeedOf };',
  '',
].join('\n');

function clientWith(block, eol = '\n') {
  return [
    'const before = 1;',
    START,
    block,
    END,
    'const after = 2;',
    '',
  ].join(eol);
}

test('pureBlockOf：剥掉 export、换行归一为 LF', () => {
  const block = pureBlockOf(SOURCE_LF);
  assert.doesNotMatch(block, /export \{/);
  assert.match(block, /const AVATAR_VARIANTS/);
  assert.match(block, /function avatarSvg/);
  // CRLF 检出的源码也要归一成 LF，区块的字节表示才能跨机器一致
  assert.equal(block, pureBlockOf(SOURCE_LF.replace(/\n/g, '\r\n')));
  assert.doesNotMatch(block, /\r/);
  assert.match(block, /function avatarSeedOf\(name\) \{ return 0; \}/);
  assert.match(block, /function avatarSvg\(seed, opts\) \{ return String\(seed\) \+ String\(opts\); \}$/, '区块应以最后一段实现结尾');
});

test('pureBlockOf：结构不符时拒绝同步', () => {
  assert.throws(() => pureBlockOf('const x = 1;\n'), /找不到 `export \{`/);
  assert.throws(() => pureBlockOf('const AVATAR_VARIANTS = [];\nfunction avatarSvg() {}\nexport { avatarSvg };\n'), /缺少 function avatarSeedOf/);
});

test('detectEol：出现 CRLF 就按 CRLF 写', () => {
  assert.equal(detectEol('a\nb\n'), '\n');
  assert.equal(detectEol('a\r\nb\r\n'), '\r\n');
  assert.equal(detectEol('a\r\nb\nc\n'), '\r\n');
});

test('LF 目标：只替换标记之间，且二次拼接是幂等的', () => {
  const client = clientWith('// 旧实现\nconst old = true;', '\n');
  const block = pureBlockOf(SOURCE_LF);
  const next = spliceBlock(client, block);
  assert.match(next, /const before = 1;\n\/\/ __AGY_AVATAR_START__\n\/\/ 头部注释\n/);
  assert.match(next, /function avatarSvg\(seed, opts\) \{ return String\(seed\) \+ String\(opts\); \}\n\/\/ __AGY_AVATAR_END__/);
  assert.match(next, /const after = 2;\n$/);
  assert.doesNotMatch(next, /const old = true;/);
  assert.equal(next, clientWith(block, '\n'), '拼出来的字节应与期望完全一致');
  assert.equal(spliceBlock(next, block), next, '第二次拼接必须原样返回');
});

test('CRLF 目标：整篇保持一致行尾，不写进裸 LF（verifier #19 的根因）', () => {
  const block = pureBlockOf(SOURCE_LF);
  const client = clientWith('// 旧实现', '\r\n');
  const next = spliceBlock(client, block);
  assert.equal(detectEol(next), '\r\n');
  // 把所有 CRLF 去掉后不能再剩下换行 —— 说明没有夹生的裸 LF
  assert.doesNotMatch(next.replace(/\r\n/g, ''), /\n/);
  assert.match(next, /\/\/ __AGY_AVATAR_START__\r\n\/\/ 头部注释\r\nconst AVATAR_VARIANTS/);
  assert.equal(next, clientWith(block.replace(/\n/g, '\r\n'), '\r\n'));
  assert.equal(spliceBlock(next, block), next, '第二次拼接必须原样返回（否则门禁永远报警）');
});

test('混合行尾的历史文件：一次拼接即收敛，再来一次不变', () => {
  // 模拟旧版工具写出来的「CRLF 文件夹一段 LF」：这正是干净检出上报不一致的原因
  const block = pureBlockOf(SOURCE_LF);
  const mixed = `const before = 1;\r\n${START}\n${block}\n${END}\r\nconst after = 2;\r\n`;
  const once = spliceBlock(mixed, block);
  assert.notEqual(once, mixed, '第一次应判定为需要修正');
  assert.doesNotMatch(once.replace(/\r\n/g, ''), /\n/, '修正后不得再有裸 LF');
  const twice = spliceBlock(once, block);
  assert.equal(twice, once, '收敛后必须稳定（门禁才能退出 0）');
});

test('标记缺失或顺序反了都要报错，不能静默写出半截文件', () => {
  const block = pureBlockOf(SOURCE_LF);
  assert.throws(() => spliceBlock('const x = 1;\n', block), /找不到/);
  assert.throws(() => spliceBlock(`${START}\nconst x = 1;\n`, block), /找不到/);
  assert.throws(() => spliceBlock(`${END}\nconst x = 1;\n${START}\n`, block), /顺序反了/);
});

test('对仓库真实文件：拼接幂等，且不改变标记外的内容', async () => {
  const [source, client] = await Promise.all([
    readFile(new URL('../lib/avatar.js', import.meta.url), 'utf8'),
    readFile(new URL('../lib/client.js', import.meta.url), 'utf8'),
  ]);
  const block = pureBlockOf(source);
  const once = spliceBlock(client, block);
  assert.equal(spliceBlock(once, block), once, '真实文件上二次拼接也必须稳定');
  // 标记之外的字节一个都不能动
  const head = client.slice(0, client.indexOf(START));
  const tail = client.slice(client.indexOf(END) + END.length);
  assert.ok(once.startsWith(head), '标记之前的内容必须原样保留');
  assert.ok(once.endsWith(tail), '标记之后的内容必须原样保留');
});
