// 鲸群像素头像：24×24 的 SVG 矩形网格，无图片资源或运行时依赖。
// client.js 内嵌同一实现；修改时请同步两侧标记之间的源码。

const AVATAR_PALETTES = [
  { bg: '#211b38', hair: '#9a86d8', dress: '#55438d', accent: '#f2cf66' },
  { bg: '#17233b', hair: '#64b5f6', dress: '#3459a6', accent: '#b8e3ff' },
  { bg: '#102f3a', hair: '#5de4e7', dress: '#167d8d', accent: '#d5ffff' },
  { bg: '#3a2033', hair: '#f4a7c3', dress: '#a64d79', accent: '#ffe0ec' },
  { bg: '#352b1c', hair: '#f4d35e', dress: '#9a6a24', accent: '#fff0b0' },
  { bg: '#173327', hair: '#7bd88f', dress: '#2f7d59', accent: '#d8f8df' },
  { bg: '#281f3d', hair: '#c4a1ff', dress: '#7154b8', accent: '#eadcff' },
];

const AVATAR_COLORS = {
  B: 'bg', H: 'hair', D: 'dress', A: 'accent',
  F: 'skin', W: 'lace', E: 'ink', M: 'mouth', T: 'whale',
};

/** 协调者固定 0 号；其他名字用 FNV-1a 映射到六种成员变体。 */
function avatarSeedOf(name) {
  const normalized = String(name == null ? '' : name).trim().toLowerCase();
  if (normalized === 'coordinator') return 0;
  let hash = 0x811c9dc5;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return 1 + ((hash >>> 0) % 6);
}

function avatarGrid(seed) {
  const grid = Array.from({ length: 24 }, () => Array(24).fill('.'));
  const paint = (x, y, width, height, color) => {
    for (let row = Math.max(0, y); row < Math.min(24, y + height); row += 1) {
      for (let column = Math.max(0, x); column < Math.min(24, x + width); column += 1) {
        grid[row][column] = color;
      }
    }
  };
  paint(0, 0, 24, 24, 'B');
  // 鲸尾从女仆裙后方伸出，保留原角色的海洋生物辨识度。
  paint(19, 12, 2, 7, 'T');
  paint(20, 11, 3, 2, 'T');
  paint(21, 10, 2, 2, 'T');
  paint(19, 18, 3, 2, 'T');
  // 长卷发、头部与蕾丝发带。
  paint(5, 4, 14, 13, 'H');
  paint(4, 7, 3, 11, 'H');
  paint(17, 7, 3, 11, 'H');
  paint(6, 16, 3, 5, 'H');
  paint(16, 16, 3, 5, 'H');
  paint(7, 7, 10, 8, 'F');
  paint(6, 10, 1, 3, 'F');
  paint(17, 10, 1, 3, 'F');
  paint(7, 6, 10, 2, 'H');
  paint(7, 7, 3, 2, 'H');
  paint(13, 7, 4, 1, 'H');
  paint(5, 5, 14, 1, 'W');
  paint(6, 4, 2, 1, 'W');
  paint(10, 4, 2, 1, 'W');
  paint(15, 4, 2, 1, 'W');
  if (seed === 0) {
    // 协调者的小皇冠与女仆发带叠加，固定使用 0 号变体。
    paint(8, 1, 2, 3, 'C');
    paint(14, 1, 2, 3, 'C');
    paint(11, 2, 2, 2, 'C');
    paint(8, 3, 8, 2, 'C');
    paint(10, 3, 4, 1, 'A');
  } else {
    // 六种成员变体除配色外，再用左右交错的发夹区分轮廓。
    const clipX = seed % 2 ? 4 : 18;
    paint(clipX, 7, 2, 2, 'A');
    paint(clipX + (seed % 2 ? 0 : 1), 6, 1, 1, 'W');
  }
  // 眼睛、微笑与颈部。
  paint(9, 10, 2, 2, 'E');
  paint(14, 10, 2, 2, 'E');
  paint(10, 10, 1, 1, 'W');
  paint(15, 10, 1, 1, 'W');
  paint(11, 13, 2, 1, 'M');
  paint(10, 15, 4, 2, 'F');
  // 深蓝/彩色女仆裙、蕾丝领与白色围裙。
  paint(6, 17, 12, 7, 'D');
  paint(4, 18, 3, 5, 'D');
  paint(17, 18, 3, 5, 'D');
  paint(3, 20, 2, 3, 'W');
  paint(19, 20, 2, 3, 'W');
  paint(8, 16, 8, 2, 'W');
  paint(10, 17, 4, 2, 'D');
  paint(9, 18, 6, 6, 'W');
  // 围裙上的小蓝鲸图案。
  paint(10, 20, 4, 2, 'T');
  paint(13, 19, 1, 1, 'T');
  paint(14, 20, 1, 1, 'T');
  paint(10, 21, 1, 1, 'E');
  return grid;
}

/** 返回可直接内联的 SVG；opts.exited 只增加语义类，灰度由组件 CSS 控制。 */
function avatarSvg(seed, opts = {}) {
  const numericSeed = typeof seed === 'number' && Number.isFinite(seed)
    ? ((Math.floor(seed) % AVATAR_PALETTES.length) + AVATAR_PALETTES.length) % AVATAR_PALETTES.length
    : avatarSeedOf(seed);
  const normalized = opts.coordinator ? 0 : numericSeed;
  const palette = AVATAR_PALETTES[normalized];
  const size = Number.isFinite(opts.size) ? Math.max(8, Math.min(256, Math.floor(opts.size))) : 24;
  const variables = [
    `--agy-avatar-bg:${palette.bg}`,
    `--agy-avatar-hair:${palette.hair}`,
    `--agy-avatar-dress:${palette.dress}`,
    `--agy-avatar-accent:${palette.accent}`,
    '--agy-avatar-skin:#f7d7c4',
    '--agy-avatar-lace:#f4f1ea',
    '--agy-avatar-ink:#252139',
    '--agy-avatar-mouth:#b96872',
    '--agy-avatar-whale:#77c8f2',
  ].join(';');
  const rows = avatarGrid(normalized);
  const rects = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < 24) {
      const color = row[x];
      let end = x + 1;
      while (end < 24 && row[end] === color) end += 1;
      if (color !== '.') {
        const variable = color === 'C' ? 'accent' : AVATAR_COLORS[color];
        rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="var(--agy-avatar-${variable})"/>`);
      }
      x = end;
    }
  });
  const className = opts.exited ? 'agy-avatar-svg is-exited' : 'agy-avatar-svg';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true" focusable="false" style="${variables}">${rects.join('')}</svg>`;
}

export { avatarSvg, avatarSeedOf };
