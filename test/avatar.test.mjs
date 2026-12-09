import test from 'node:test';
import assert from 'node:assert/strict';
import { avatarSeedOf, avatarSvg } from '../lib/avatar.js';

const ALL_SEEDS = [0, 1, 2, 3, 4, 5, 6];

/**
 * 把 SVG 路径解析成绝对坐标点（支持大写/小写命令与隐式重复参数）。
 * 相对命令的增量不是坐标，必须累计后才能判断是否真的越界。
 */
function absolutePoints(d) {
  const tokens = d.match(/[a-zA-Z]|-?\d*\.?\d+/g) || [];
  const points = [];
  let index = 0;
  let x = 0;
  let y = 0;
  let command = '';
  const num = () => Number(tokens[index++]);
  const push = (nx, ny) => {
    x = nx;
    y = ny;
    points.push([x, y]);
  };
  while (index < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[index])) command = tokens[index++];
    if (!command) break;
    const upper = command.toUpperCase();
    const relative = command !== upper;
    const baseX = relative ? x : 0;
    const baseY = relative ? y : 0;
    if (upper === 'Z') { command = ''; continue; }
    if (upper === 'H') { push(baseX + num(), y); continue; }
    if (upper === 'V') { push(x, baseY + num()); continue; }
    if (upper === 'M' || upper === 'L') {
      push(baseX + num(), baseY + num());
      // M 之后的隐式坐标按 L 处理
      command = relative ? 'l' : 'L';
      continue;
    }
    const groups = { C: 3, S: 2, Q: 2, T: 1, A: 1 }[upper];
    if (groups === undefined) { index += 1; continue; }
    if (upper === 'A') {
      // rx ry rotation large-arc sweep x y —— 只有最后两个数是终点
      index += 5;
      push(baseX + num(), baseY + num());
      continue;
    }
    for (let group = 0; group < groups; group += 1) {
      const px = baseX + num();
      const py = baseY + num();
      if (group === groups - 1) push(px, py);
      else points.push([px, py]);
    }
  }
  return points;
}

/** 收集所有几何点（路径端点/控制点 + 形状属性），用来检查是否铺满画布。 */
function geometryPoints(svg) {
  const points = [];
  for (const match of svg.matchAll(/\sd="([^"]+)"/g)) points.push(...absolutePoints(match[1]));
  for (const match of svg.matchAll(/\s(?:cx|x)="(-?[\d.]+)"[^>]*\s(?:cy|y)="(-?[\d.]+)"/g)) {
    points.push([Number(match[1]), Number(match[2])]);
  }
  return points;
}

test('头像种子：协调者固定 0 号，其余按名字稳定映射到 1..6', () => {
  assert.equal(avatarSeedOf('coordinator'), 0);
  assert.equal(avatarSeedOf(' Coordinator '), 0);
  assert.equal(avatarSeedOf('COORDINATOR'), 0);
  const names = ['ui', 'api', 'tester', 'docs', 'reviewer', 'researcher', 'frontend', 'backend', 'security'];
  for (const name of names) {
    assert.equal(avatarSeedOf(name), avatarSeedOf(name), `${name} 必须稳定`);
    assert.ok(avatarSeedOf(name) >= 1 && avatarSeedOf(name) <= 6, `${name} 必须落在成员区间`);
  }
  assert.deepEqual([...new Set(names.map(avatarSeedOf))].sort(), [1, 2, 3, 4, 5, 6]);
  // 空值与非字符串输入不能抛出，也不能越界
  for (const weird of [null, undefined, '', 42, {}, []]) {
    const seed = avatarSeedOf(weird);
    assert.ok(seed >= 0 && seed <= 6, `异常输入 ${String(weird)} 的种子越界`);
  }
});

test('七个变体两两不同，且协调者始终固定 0 号', () => {
  const svgs = ALL_SEEDS.map((seed) => avatarSvg(seed, { size: 32 }));
  assert.equal(new Set(svgs).size, ALL_SEEDS.length, '七个变体的 SVG 必须两两不同');
  const hairs = svgs.map((svg) => /--agy-avatar-hair:(#[0-9a-f]{6})/i.exec(svg)?.[1]);
  assert.equal(new Set(hairs).size, ALL_SEEDS.length, '七个变体的主发色必须互不相同');
  assert.equal(avatarSvg('ui', { coordinator: true }), avatarSvg(0));
  assert.equal(avatarSvg('coordinator'), avatarSvg(0));
  // 数字种子按变体数循环取模，负数和超界值都能落回 0..6
  assert.equal(avatarSvg(7), avatarSvg(0));
  assert.equal(avatarSvg(-1), avatarSvg(6));
});

test('SVG 合法、自包含、无外部引用', () => {
  for (const seed of ALL_SEEDS) {
    const svg = avatarSvg(seed, { size: 40 });
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" /);
    assert.match(svg, /viewBox="0 0 64 64"/);
    assert.match(svg, /aria-hidden="true"/);
    assert.match(svg, /style="[^"]*shape-rendering:geometricPrecision"/, '必须显式声明抗锯齿，避免被外部 crispEdges 规则打回锯齿');
    assert.doesNotMatch(svg, /crispEdges/);
    // 外部引用 / 脚本 / 位图一律不允许：头像会被内联进会话面板
    assert.doesNotMatch(svg, /<script|<image|<use|xlink:|href=|url\((?!#)/i);
    assert.doesNotMatch(svg, /url\(https?:/i);
    // 所有 url(#id) 必须能在同一份 SVG 里找到定义
    for (const reference of svg.matchAll(/url\(#([^)]+)\)/g)) {
      assert.match(svg, new RegExp(`id="${reference[1]}"`), `缺少 id=${reference[1]} 的定义`);
    }
    assert.equal((svg.match(/<g[ >]/g) || []).length, (svg.match(/<\/g>/g) || []).length, '<g> 必须成对闭合');
    assert.equal((svg.match(/<svg/g) || []).length, (svg.match(/<\/svg>/g) || []).length);
  }
});

test('头像内容铺满 viewBox，不溢出也不留大片空白', () => {
  for (const seed of ALL_SEEDS) {
    const svg = avatarSvg(seed, { size: 64 });
    // 背景整块盖住画布：六边形里按 70% 缩放时四角不会有底色露白
    assert.match(svg, /<rect width="64" height="64" fill="var\(--agy-avatar-bg\)"\/>/, '整块背景必须存在');
    const points = geometryPoints(svg);
    const xs = points.map(([px]) => px);
    const ys = points.map(([, py]) => py);
    assert.ok(Math.min(...xs) >= -3 && Math.max(...xs) <= 67, `横向越界：${Math.min(...xs)}..${Math.max(...xs)}`);
    assert.ok(Math.min(...ys) >= -3 && Math.max(...ys) <= 67, `纵向越界：${Math.min(...ys)}..${Math.max(...ys)}`);
    // 主体必须真的顶到画布边缘（否则六边形里会显得空）
    // 短发变体的轮廓天生比长发窄一点（约 89% 画布宽度），所以左右贴边按 8 单位容差检查
    assert.ok(Math.min(...xs) <= 8, `左侧应贴边，实际 ${Math.min(...xs)}`);
    assert.ok(Math.max(...xs) >= 56, `右侧应贴边，实际 ${Math.max(...xs)}`);
    assert.ok(Math.min(...ys) <= 5, `顶部应贴边，实际 ${Math.min(...ys)}`);
    assert.ok(Math.max(...ys) >= 63, `底部应贴边，实际 ${Math.max(...ys)}`);
  }
});

test('退出成员：类名 + 灰度滤镜 + 虚线边框，且滤镜 id 按变体唯一', () => {
  const alive = avatarSvg(2, { size: 32 });
  const exited = avatarSvg(2, { size: 32, exited: true });
  assert.match(exited, /class="agy-avatar-svg is-exited"/);
  assert.doesNotMatch(alive, /is-exited/);
  assert.match(exited, /<filter id="agy-avatar-gray-2"/);
  assert.match(exited, /<feColorMatrix type="saturate" values="0"\/>/);
  assert.match(exited, /filter="url\(#agy-avatar-gray-2\)"/);
  assert.match(exited, /stroke-dasharray="5 4"/, '退出成员要有一圈虚线');
  assert.doesNotMatch(alive, /<filter|stroke-dasharray/);
  const ids = new Set(ALL_SEEDS.filter((seed) => seed !== 0).map((seed) => /id="agy-avatar-gray-(\d+)"/.exec(avatarSvg(seed, { exited: true }))?.[1]));
  assert.equal(ids.size, 6, '不同变体的滤镜 id 不能重复，否则同页内联会互相覆盖');
});

test('尺寸参数有边界，且不改变返回类型', () => {
  assert.match(avatarSvg(1), /width="24" height="24"/, '默认 24px');
  assert.match(avatarSvg(1, { size: 33.7 }), /width="33" height="33"/, '小数向下取整');
  assert.match(avatarSvg(1, { size: 999 }), /width="256" height="256"/, '上限 256');
  assert.match(avatarSvg(1, { size: 1 }), /width="8" height="8"/, '下限 8');
  assert.match(avatarSvg(1, { size: Number.NaN }), /width="24" height="24"/, '非法尺寸回退默认值');
  assert.equal(typeof avatarSvg('ui'), 'string');
  assert.equal(avatarSvg('ui'), avatarSvg('ui'), '同输入必须逐字节稳定');
});

test('名字内容不会被拼进 SVG（无注入面）', () => {
  const nasty = '"><script>alert(1)</script><image href="http://evil.example/x.png">';
  const svg = avatarSvg(nasty, { size: 32 });
  assert.doesNotMatch(svg, /<script|<image|evil\.example/i);
  assert.match(svg, /^<svg /);
});

test('保留旧版 CSS 变量名，外部主题覆盖仍然生效', () => {
  const svg = avatarSvg(1, { size: 32 });
  for (const name of ['bg', 'hair', 'dress', 'accent', 'whale', 'ink', 'skin', 'lace', 'mouth']) {
    assert.match(svg, new RegExp(`--agy-avatar-${name}:#?[0-9a-z]`), `缺少兼容变量 --agy-avatar-${name}`);
  }
  assert.doesNotMatch(svg, /undefined|NaN/, '变量表不能带 undefined/NaN');
});
