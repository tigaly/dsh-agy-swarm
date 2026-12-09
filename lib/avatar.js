// 鲸群头像：平涂 chibi 鲸鱼少女（矢量 path，无位图、无外部引用、无运行时依赖）。
// 64×64 设计栅格，背景整块铺满 viewBox，保证在六边形里按 70% 缩放时没有留白。
// client.js 内嵌同一实现；修改时请同步两侧标记（__AGY_AVATAR_START__/END__）之间的源码。

// 0 号固定给协调者（白金发 + 金色皇冠），1..6 是六位成员。
// 配色思路：协调者走「暖金/藏青」对撞，成员用蓝青粉黄绿紫六种色相，
// 24px 下即使看不清细节也能靠底色一眼区分。
const AVATAR_VARIANTS = [
  {
    // 协调者：白金发 + 金色皇冠，深紫藏青底。白色发丝与六个成员的六种色相都不撞色。
    bg: '#1b1740', bg2: '#413a7d',
    hair: '#eef1fa', hairLight: '#ffffff',
    dress: '#2d2560',
    accent: '#ffd76a', whale: '#7fd0ff', eye: '#3a2a63', blush: '#ff9db4',
    royal: true,
  },
  {
    // 蓝
    bg: '#152238', bg2: '#2b5793',
    hair: '#6fb3f5', hairLight: '#b6dcff',
    dress: '#24456f',
    accent: '#a9dcff', whale: '#9be3ff', eye: '#1d3a63', blush: '#ff9fb0',
    royal: false,
  },
  {
    // 青
    bg: '#0e2b33', bg2: '#1b6f72',
    hair: '#57d9cf', hairLight: '#a8f2ec',
    dress: '#175d63',
    accent: '#b7fff8', whale: '#8cf3ea', eye: '#12424a', blush: '#ff9fb0',
    royal: false,
  },
  {
    // 粉
    bg: '#331a2c', bg2: '#8b3566',
    hair: '#f492bb', hairLight: '#ffc5dd',
    dress: '#7a2f56',
    accent: '#ffd3e6', whale: '#ffb3d1', eye: '#5a1f3c', blush: '#ff8098',
    royal: false,
  },
  {
    // 黄（偏柠檬，和协调者的金色区分开）
    bg: '#2f2913', bg2: '#7d6a12',
    hair: '#f7de3e', hairLight: '#fffa9e',
    dress: '#6f5c12',
    accent: '#fffbc4', whale: '#ffee7a', eye: '#46370b', blush: '#ff9d8a',
    royal: false,
  },
  {
    // 绿
    bg: '#13281d', bg2: '#226b46',
    hair: '#79d894', hairLight: '#bdf3c9',
    dress: '#205c3d',
    accent: '#d6ffe1', whale: '#a8f0bb', eye: '#123a26', blush: '#ff9fb0',
    royal: false,
  },
  {
    // 紫
    bg: '#241a38', bg2: '#5f3d9e',
    hair: '#b78cf5', hairLight: '#e0c9ff',
    dress: '#54337f',
    accent: '#ead6ff', whale: '#cfb0ff', eye: '#3a2260', blush: '#ff9fb0',
    royal: false,
  },
];

const MEMBER_VARIANT_COUNT = AVATAR_VARIANTS.length - 1;

// CSS 变量名沿用 --agy-avatar-* 前缀：status 色板里的键直接映射，皮肤/描边等常量单独补。
const VAR_NAMES = {
  bg: 'bg', bg2: 'bg2', hair: 'hair', hairLight: 'hair-light',
  dress: 'dress', accent: 'accent', whale: 'whale',
  eye: 'eye', blush: 'blush',
};

const SKIN = '#ffe0cf';
const SKIN_SHADE = '#f5bfa9';
const LACE = '#fdfbf6';
const INK = '#2b2440';
const MOUTH = '#c96a76';

/** 协调者固定 0 号；其他名字用 FNV-1a 映射到六大成员变体。 */
function avatarSeedOf(name) {
  const normalized = String(name == null ? '' : name).trim().toLowerCase();
  if (normalized === 'coordinator') return 0;
  let hash = 0x811c9dc5;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return 1 + ((hash >>> 0) % MEMBER_VARIANT_COUNT);
}

function normalizeSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return ((Math.floor(seed) % AVATAR_VARIANTS.length) + AVATAR_VARIANTS.length) % AVATAR_VARIANTS.length;
  }
  return avatarSeedOf(seed);
}

/** 生成内联 style：调色板变量 + 常量 + 旧的兼容变量名（外部覆盖仍生效）。 */
function styleOf(index) {
  const variant = AVATAR_VARIANTS[index];
  const pairs = [];
  for (const [key, cssName] of Object.entries(VAR_NAMES)) {
    if (variant[key] !== undefined) pairs.push(`--agy-avatar-${cssName}:${variant[key]}`);
  }
  pairs.push(`--agy-avatar-skin:${SKIN}`, `--agy-avatar-skin-shade:${SKIN_SHADE}`, `--agy-avatar-lace:${LACE}`);
  pairs.push(`--agy-avatar-ink:${INK}`, `--agy-avatar-mouth:${MOUTH}`);
  return pairs.join(';');
}

/** 后发：整块实心发团（不做中空），只保留外轮廓一条描边，避免出现「头盔」式双层线。 */
function backHair(long) {
  const shape = long
    ? 'M32 4.4C16.6 4.4 6.2 15.4 6.2 30.4c0 9-.9 17.4-2.2 24.6-.4 2.2-1 4.4-1.6 6.4-.4 1.4.6 2.6 2 2.6h55.2c1.4 0 2.4-1.2 2-2.6-.6-2-1.2-4.2-1.6-6.4-1.3-7.2-2.2-15.6-2.2-24.6C57.8 15.4 47.4 4.4 32 4.4z'
    : 'M32 4.4c-14.6 0-25 10.8-25 24.6 0 6.8.9 12.8 2.6 18.2 1.6 5 5.6 8 11 8h22.8c5.4 0 9.4-3 11-8 1.7-5.4 2.6-11.4 2.6-18.2C57 15.2 46.6 4.4 32 4.4z';
  return `<path d="${shape}" fill="var(--agy-avatar-hair)" stroke="var(--agy-avatar-ink)" stroke-width="3" stroke-linejoin="round"/>`;
}

/** 鲸鳍耳：从发丝外探出的两片胸鳍，小尺寸下当「耳朵」读，顺便撑满六边形左右空间。 */
function finEars() {
  const outer = 'M15.6 19.8C9.6 19.6 4.4 23.2 2.2 29c4.8 2.4 11.2 1.2 14.6-2.8 1.4-1.8 1.4-4.6-1.2-6.4z';
  const inner = 'M14.4 21.9C9.9 21.8 5.9 24.4 4.1 28.7c3.7 1.6 8.5.8 11-1.9 1-1.2 1-3.3-.7-4.9z';
  const fin = (flip) => {
    const mirror = flip ? ' transform="translate(64 0) scale(-1 1)"' : '';
    return `<g${mirror}><path d="${outer}" fill="var(--agy-avatar-lace)" stroke="var(--agy-avatar-ink)" stroke-width="3" stroke-linejoin="round"/><path d="${inner}" fill="var(--agy-avatar-whale)"/><path d="${inner}" fill="none" stroke="var(--agy-avatar-ink)" stroke-width="1.4" stroke-linejoin="round" opacity="0.55"/></g>`;
  };
  return fin(false) + fin(true);
}

// 备注：试过按参考图加「白色蕾丝女仆头饰」，但 24–40px 下会读成兜帽/面纱，反而盖住刘海，
// 最终只保留鳍耳 + 鲸尾发夹保证辨识度，取舍记录见 docs/avatars-zh.md。

/** 前发刘海：齐刘海与侧分两种，边缘都压到眉毛上方。 */
function frontHair(bang) {
  if (bang === 0) {
    return '<path d="M13.2 25.2c1.2-12 8.4-19 18.8-19s17.6 7 18.8 19c-2.6-3.4-5.6-5.6-8.8-6.6-2.6-.8-4.6.2-5.8 1.8-1 1.4-1.8 2.2-3.2 2.6 1.4-2.6 1-4.8-.6-6-1.6 3.6-4.6 6-8.6 6.8-3.4.6-6.4 1.4-9.4 1.4z" fill="var(--agy-avatar-hair)" stroke="var(--agy-avatar-ink)" stroke-width="3" stroke-linejoin="round"/>';
  }
  return '<path d="M12.8 26c.4-12.4 8-19.8 19.2-19.8 7.8 0 14 4.4 17 11.8-3.4-2.4-7-2-9.8.6-2.4 2.2-4.6 5.4-8.4 6.6-3.4 1-7.4.8-10.4-2-1.8-1.6-4-1-6.6 1.6z" fill="var(--agy-avatar-hair)" stroke="var(--agy-avatar-ink)" stroke-width="3" stroke-linejoin="round"/>';
}

/** 中分垂发：从发际线垂到双眼之间的一缕，参考图里最有辨识度的一笔。 */
function centerLock() {
  const d = 'M30.6 17.6c1.5 2.6 1.7 5.4-.2 8.2';
  return `<path d="${d}" fill="none" stroke="var(--agy-avatar-ink)" stroke-width="4.2" stroke-linecap="round" opacity="0.9"/>`
    + `<path d="${d}" fill="none" stroke="var(--agy-avatar-hair)" stroke-width="2.2" stroke-linecap="round"/>`;
}

/** 头部装饰：协调者是金色皇冠，成员是鲸尾发夹（左右交替，便于区分同色变体）。 */
function hairOrnament(royal, clip) {
  if (royal) {
    return '<path d="M19.6 13.2l2.6-7 4.4 5 5.4-6.6 5.4 6.6 4.4-5 2.6 7z" fill="var(--agy-avatar-accent)" stroke="var(--agy-avatar-ink)" stroke-width="2.8" stroke-linejoin="round"/>'
      + '<circle cx="32" cy="9.4" r="1.7" fill="var(--agy-avatar-whale)" stroke="var(--agy-avatar-ink)" stroke-width="1.4"/>'
      + '<circle cx="25.4" cy="12.4" r="1.2" fill="var(--agy-avatar-whale)" stroke="var(--agy-avatar-ink)" stroke-width="1.2"/>'
      + '<circle cx="38.6" cy="12.4" r="1.2" fill="var(--agy-avatar-whale)" stroke="var(--agy-avatar-ink)" stroke-width="1.2"/>';
  }
  // 鲸尾发夹：尾鳍 + 一颗水泡，贴在左侧或右侧的发丝上。
  const tail = '<path d="M0 5.4c2.2-3.4 6.8-4 9.6-1.4l4-2.6-1.2 6.2-3.8-1.6c-2.6 2.6-6.4 2.2-8.6-.6z" fill="var(--agy-avatar-whale)" stroke="var(--agy-avatar-ink)" stroke-width="2.6" stroke-linejoin="round"/>'
    + '<circle cx="3.4" cy="4.4" r="1.1" fill="var(--agy-avatar-ink)"/>'
    + '<circle cx="12.6" cy="10.2" r="1.3" fill="var(--agy-avatar-accent)" opacity="0.9"/>';
  return clip
    ? `<g transform="translate(64 0) scale(-1 1)"><g transform="translate(15.2 17) rotate(8)">${tail}</g></g>`
    : `<g transform="translate(44.8 15.6) rotate(-8)">${tail}</g>`;
}

/** 主体：背景 → 后发 → 鳍耳 → 脖子/肩 → 蕾丝领 → 脸 → 刘海 → 高光 → 垂发 → 五官 → 头饰。 */
function avatarMarkup(index) {
  const variant = AVATAR_VARIANTS[index];
  const long = variant.royal || index % 2 === 1;
  const bang = variant.royal ? 1 : index % 2;
  const clip = index % 2 === 0;
  return '<rect width="64" height="64" fill="var(--agy-avatar-bg)"/>'
    + '<rect width="64" height="64" fill="var(--agy-avatar-bg2)" opacity="0.92"/>'
    + '<circle cx="32" cy="26" r="26" fill="var(--agy-avatar-whale)" opacity="0.10"/>'
    + backHair(long)
    + finEars()
    // 脖子与肩
    + '<path d="M27.6 39.6h8.8v8.4h-8.8z" fill="var(--agy-avatar-skin)" stroke="var(--agy-avatar-ink)" stroke-width="2.6"/>'
    + '<path d="M32 45.4c11.4 0 20.2 5.8 22.2 15.2l.9 3.4H8.9l.9-3.4C11.8 51.2 20.6 45.4 32 45.4z" fill="var(--agy-avatar-dress)" stroke="var(--agy-avatar-ink)" stroke-width="3" stroke-linejoin="round"/>'
    + '<path d="M24.6 48.2 32 56.6 39.4 48.2 32 45.4z" fill="var(--agy-avatar-lace)" stroke="var(--agy-avatar-ink)" stroke-width="2.6" stroke-linejoin="round"/>'
    // 围裙上的小鲸鱼
    + '<path d="M27.2 58.4c1-2 3.6-2.8 5.4-1.6l2.4-1.8.4 6.2-2.8-1.6c-1.8 1.2-4.4.6-5.4-1.2z" fill="var(--agy-avatar-whale)" stroke="var(--agy-avatar-ink)" stroke-width="1.8" stroke-linejoin="round"/>'
    + '<circle cx="29.4" cy="57.8" r=".9" fill="var(--agy-avatar-ink)"/>'
    // 脸
    + '<ellipse cx="32" cy="28.6" rx="17.4" ry="16.6" fill="var(--agy-avatar-skin)" stroke="var(--agy-avatar-ink)" stroke-width="3"/>'
    + '<path d="M15.6 30.4c1.2 6.4 4.4 10.6 10.4 11.6-4.4-3.2-6.6-7-7-12z" fill="var(--agy-avatar-skin-shade)" opacity="0.5"/>'
    + frontHair(bang)
    + '<path d="M20.8 15.8c3-2.6 7.2-3.6 11-3.4" fill="none" stroke="var(--agy-avatar-hair-light)" stroke-width="2.4" stroke-linecap="round" opacity="0.62"/>'
    + centerLock()
    // 眼睛（大眼 + 双高光）
    + '<ellipse cx="24" cy="31.4" rx="5.1" ry="6" fill="var(--agy-avatar-eye)"/>'
    + '<ellipse cx="40" cy="31.4" rx="5.1" ry="6" fill="var(--agy-avatar-eye)"/>'
    + '<circle cx="25.8" cy="29.2" r="2" fill="#ffffff"/>'
    + '<circle cx="23" cy="34.2" r="1" fill="#ffffff" opacity="0.75"/>'
    + '<circle cx="41.8" cy="29.2" r="2" fill="#ffffff"/>'
    + '<circle cx="39" cy="34.2" r="1" fill="#ffffff" opacity="0.75"/>'
    // 腮红与嘴（张嘴笑，小尺寸下是一个点，48px 以上能看出笑意）
    + '<ellipse cx="17.6" cy="37.6" rx="3.4" ry="2" fill="var(--agy-avatar-blush)" opacity="0.55"/>'
    + '<ellipse cx="46.4" cy="37.6" rx="3.4" ry="2" fill="var(--agy-avatar-blush)" opacity="0.55"/>'
    + '<path d="M29 38.2h6c0 2.8-1.3 4.3-3 4.3s-3-1.5-3-4.3z" fill="var(--agy-avatar-mouth)" stroke="var(--agy-avatar-ink)" stroke-width="1.1" stroke-linejoin="round"/>'
    + '<path d="M30.8 40.9c.6.7 1.8.7 2.4 0" fill="none" stroke="#ffb3c4" stroke-width="1.2" stroke-linecap="round"/>'
    + hairOrnament(variant.royal, clip);
}

/** 返回可直接内联的 SVG；opts.exited 走灰度 + 虚线，opts.coordinator 强制 0 号。 */
function avatarSvg(seed, opts = {}) {
  const normalized = opts.coordinator ? 0 : normalizeSeed(seed);
  const size = Number.isFinite(opts.size) ? Math.max(8, Math.min(256, Math.floor(opts.size))) : 24;
  const className = opts.exited ? 'agy-avatar-svg is-exited' : 'agy-avatar-svg';
  const filterId = `agy-avatar-gray-${normalized}`;
  const defs = opts.exited
    ? `<defs><filter id="${filterId}" x="0" y="0" width="64" height="64" filterUnits="userSpaceOnUse"><feColorMatrix type="saturate" values="0"/></filter></defs>`
    : '';
  const dashed = opts.exited
    ? '<rect x="1.6" y="1.6" width="60.8" height="60.8" rx="12" fill="none" stroke="var(--agy-avatar-ink)" stroke-width="2.4" stroke-dasharray="5 4" opacity="0.85"/>'
    : '';
  const group = opts.exited ? `<g filter="url(#${filterId})" opacity="0.9">` : '<g>';
  // style 里显式声明 shape-rendering：矢量描边必须走抗锯齿，避免被外部 crispEdges 规则打回锯齿。
  return `<svg xmlns="http://www.w3.org/2000/svg" class="${className}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" focusable="false" style="${styleOf(normalized)};shape-rendering:geometricPrecision">${defs}${group}${avatarMarkup(normalized)}</g>${dashed}</svg>`;
}

export { avatarSvg, avatarSeedOf, AVATAR_VARIANTS };
