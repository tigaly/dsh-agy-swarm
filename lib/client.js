window.__ModuleLoader__.load({id:`dsh-agy-swarm`,factory:require=>{var module={exports:{}};var exports=module.exports;Object.defineProperty(exports,Symbol.toStringTag,{value:`Module`});

const PACKAGE = `dsh-agy-swarm`
const NS = PACKAGE
const ENDPOINTS = Object.freeze([`config`, `saveConfig`, `options`, `models`, `modelInfo`, `start`, `post`, `tell`, `revise`, `removeMember`, `stop`, `setMode`])

// __AGY_PURE_START__
// __AGY_AVATAR_START__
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
// __AGY_AVATAR_END__
function isPlainObject(value) {
  return typeof value === `object` && value !== null && !Array.isArray(value)
}

function unwrapRemoteResult(result) {
  if (isPlainObject(result) && result.ok === true && Object.prototype.hasOwnProperty.call(result, `value`)) return result.value
  if (isPlainObject(result) && result.ok === false) {
    const remote = isPlainObject(result.error) ? result.error : {}
    const error = new Error(typeof remote.message === `string` ? remote.message : `Remote swarm operation failed`)
    if (remote.code !== undefined) error.code = remote.code
    error.remote = true
    throw error
  }
  return result
}

function argsCodec() {
  return { mode: `strict`, typeSymbol: `${PACKAGE}/typert#EndpointArgs`, create: () => ({
    parse(value) {
      if (value === undefined) return {}
      if (!isPlainObject(value)) throw new TypeError(`Expected endpoint arguments object`)
      return value
    },
  }) }
}

function descriptorsFor(packageName, endpoints) {
  return endpoints.map(name => ({
    id: `${packageName}#${packageName}/${name}`, service: packageName, namespace: packageName,
    method: name, invocation: { kind: `direct` },
    parameters: [{ name: `args`, wire: `args`, source: `json`, codec: argsCodec() }],
    result: { mode: `src-json` },
  }))
}

let localId = 0
function createLocalId(prefix = `rule`) {
  localId += 1
  return `${prefix}-${Date.now().toString(36)}-${localId.toString(36)}`
}

function text(value) {
  return typeof value === `string` ? value : ``
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(`,`)}]`
  if (isPlainObject(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(`,`)}}`
  return JSON.stringify(value)
}

function createWorker(role, route = {}, usedNames = []) {
  return {
    name: role ? uniqueAlias(role.alias, usedNames) : ``,
    brief: text(role?.brief), role: text(role?.id), provider: text(route.provider), model: text(route.model),
    reasoningEffort: text(route.reasoningEffort), group: ``, cwd: ``,
  }
}

function normalizeWorker(value) {
  const worker = isPlainObject(value) ? value : {}
  return {
    name: text(worker.name), brief: text(worker.brief), role: text(worker.role), provider: text(worker.provider),
    model: text(worker.model), reasoningEffort: text(worker.reasoningEffort),
    group: text(worker.group), cwd: text(worker.cwd),
  }
}

function createRule() {
  return { id: createLocalId(), name: ``, enabled: true, match: `any`, taskTypes: [], keywords: [], workers: [createWorker()] }
}

function normalizeRule(value) {
  const rule = isPlainObject(value) ? value : {}
  return {
    id: text(rule.id).trim() || createLocalId(), name: text(rule.name), enabled: rule.enabled !== false,
    match: rule.match === `all` ? `all` : `any`, taskTypes: uniqueStrings(rule.taskTypes),
    keywords: Array.isArray(rule.keywords) ? uniqueStrings(rule.keywords) : [],
    workers: Array.isArray(rule.workers) ? rule.workers.map(normalizeWorker) : [],
  }
}

function normalizeConfig(value) {
  const config = isPlainObject(value) ? value : {}
  return {
    autoAssign: config.autoAssign !== false,
    quietMs: config.quietMs === undefined ? 30000 : config.quietMs,
    rules: Array.isArray(config.rules) ? config.rules.map(normalizeRule) : [],
  }
}

function cleanConfig(value) {
  const config = normalizeConfig(value)
  return {
    autoAssign: config.autoAssign,
    quietMs: Number(config.quietMs),
    rules: config.rules.map(rule => ({
      id: rule.id.trim(), name: rule.name.trim(), enabled: rule.enabled, match: rule.match,
      taskTypes: uniqueStrings(rule.taskTypes), keywords: uniqueStrings(rule.keywords),
      workers: rule.workers.map(worker => {
        const next = {
          name: worker.name.trim(), brief: worker.brief.trim(), provider: worker.provider.trim(), model: worker.model.trim(),
        }
        for (const key of [`role`, `reasoningEffort`, `group`, `cwd`]) {
          const field = worker[key].trim()
          if (field) next[key] = field
        }
        return next
      }),
    })),
  }
}

const aliasPattern = /^[a-z][a-z0-9-]{0,31}$/
const reservedNames = new Set([`coordinator`, `monitor`, `lead`, `user`, `system`, `all`, `workers`, `verifiers`])
function validAlias(value) {
  return aliasPattern.test(value) && !reservedNames.has(value) && !/^verifier(?:-|$)/.test(value)
}

function utf8Length(value) {
  let bytes = 0
  for (const character of String(value)) {
    const point = character.codePointAt(0)
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4
  }
  return bytes
}

function validateConfig(value) {
  const config = normalizeConfig(value)
  const issues = []
  const add = (path, code, value) => issues.push({ path, code, ...(value === undefined ? {} : { value }) })
  const maxText = (path, value, limit) => { if (text(value).trim().length > limit) add(path, `tooLong`, limit) }
  if (!Number.isSafeInteger(config.quietMs) || config.quietMs < 0 || config.quietMs > 3600000) add(`quietMs`, `quietMs`)
  if (config.rules.length > 50) add(`rules`, `tooMany`, 50)
  const ruleNames = new Map()
  const ruleIds = new Set()
  const workerNames = new Map()
  const groups = []
  let workerCount = 0
  let workerCountReported = false
  config.rules.forEach((rule, ruleIndex) => {
    const base = `rules.${ruleIndex}`
    const name = rule.name.trim()
    maxText(`${base}.id`, rule.id, 64)
    if (!name) add(`${base}.name`, `required`)
    else {
      maxText(`${base}.name`, name, 80)
      const key = name.toLocaleLowerCase()
      if (ruleNames.has(key)) add(`${base}.name`, `duplicateRule`)
      ruleNames.set(key, ruleIndex)
    }
    if (!rule.id.trim()) add(`${base}.id`, `required`)
    if (ruleIds.has(rule.id)) add(`${base}.id`, `duplicateRuleId`)
    ruleIds.add(rule.id)
    if (rule.taskTypes.length > 16) add(`${base}.taskTypes`, `tooMany`, 16)
    rule.taskTypes.forEach((taskType, taskIndex) => {
      if (!taskType.trim()) add(`${base}.taskTypes.${taskIndex}`, `required`)
      maxText(`${base}.taskTypes.${taskIndex}`, taskType, 64)
    })
    if (rule.keywords.length > 32) add(`${base}.keywords`, `tooMany`, 32)
    rule.keywords.forEach((keyword, keywordIndex) => maxText(`${base}.keywords.${keywordIndex}`, keyword, 120))
    if (!rule.keywords.length) add(`${base}.keywords`, `keywords`)
    if (rule.workers.length > 32) add(`${base}.workers`, `tooMany`, 32)
    if (!rule.workers.length) add(`${base}.workers`, `workers`)
    workerCount += rule.workers.length
    if (workerCount > 128 && !workerCountReported) { add(`rules`, `tooManyWorkers`, 128); workerCountReported = true }
    const localWorkers = new Set()
    rule.workers.forEach((worker, workerIndex) => {
      const workerBase = `${base}.workers.${workerIndex}`
      const workerName = worker.name.trim()
      if (!workerName) add(`${workerBase}.name`, `required`)
      else if (!validAlias(workerName)) add(`${workerBase}.name`, `alias`)
      else {
        if (localWorkers.has(workerName)) add(`${workerBase}.name`, `duplicateWorker`)
        localWorkers.add(workerName)
        if (workerNames.has(workerName)) add(`${workerBase}.name`, `duplicateWorkerGlobal`)
        workerNames.set(workerName, workerBase)
      }
      for (const [key, limit] of [[`brief`, 10000], [`role`, 64], [`provider`, 128], [`model`, 256], [`reasoningEffort`, 64], [`cwd`, 1024]]) {
        maxText(`${workerBase}.${key}`, worker[key], limit)
      }
      if (!worker.brief.trim()) add(`${workerBase}.brief`, `required`)
      if (!worker.provider.trim()) add(`${workerBase}.provider`, `required`)
      if (!worker.model.trim()) add(`${workerBase}.model`, `required`)
      const group = worker.group.trim()
      if (group) {
        if (!validAlias(group)) add(`${workerBase}.group`, `alias`)
        groups.push({ name: group, path: `${workerBase}.group` })
      }
    })
  })
  for (const group of groups) if (workerNames.has(group.name)) add(group.path, `groupCollision`)
  if (utf8Length(JSON.stringify(cleanConfig(config))) > 262144) add(`config`, `tooManyBytes`, 262144)
  return issues
}

function parseKeywords(value) {
  const result = []
  const seen = new Set()
  for (const part of String(value ?? ``).split(/[,，\n\r]+/)) {
    const keyword = part.trim()
    const key = keyword.toLocaleLowerCase()
    if (!keyword || seen.has(key)) continue
    seen.add(key)
    result.push(keyword)
  }
  return result
}

function uniqueStrings(value) {
  const result = [], seen = new Set()
  if (!Array.isArray(value)) return result
  for (const item of value) {
    const textValue = text(item).trim()
    const key = textValue.toLocaleLowerCase()
    if (!textValue || seen.has(key)) continue
    seen.add(key)
    result.push(textValue)
  }
  return result
}

function localized(value, language) {
  if (!isPlainObject(value)) return text(value)
  return text(value[language] ?? value.zh ?? value.en)
}

function prepareOptions(value, language = `zh`) {
  if (!isPlainObject(value) || !Array.isArray(value.taskTypes) || !Array.isArray(value.roles) ||
    !Array.isArray(value.teamTemplates)) throw new Error(`validation.malformed`)
  const taskTypes = value.taskTypes.map(item => ({
    id: text(item?.id), label: localized(item?.label, language), description: localized(item?.description, language),
    keywords: uniqueStrings(item?.keywords),
  }))
  const roles = value.roles.map(item => ({
    id: text(item?.id), alias: text(item?.alias), label: localized(item?.label, language),
    description: localized(item?.description, language), brief: localized(item?.brief, language),
  }))
  const roleIds = new Set(roles.map(role => role.id))
  const teamTemplates = value.teamTemplates.map(item => ({
    id: text(item?.id), label: localized(item?.label, language), description: localized(item?.description, language),
    roles: uniqueStrings(item?.roles), taskTypes: uniqueStrings(item?.taskTypes),
  }))
  const providers = (Array.isArray(value.providers) ? value.providers : []).map(item => ({ id: text(item?.id), name: text(item?.name ?? item?.id) }))
  if (taskTypes.some(item => !item.id || !item.label || !item.keywords.length) ||
    roles.some(item => !item.id || !item.label || !validAlias(item.alias) || !item.brief) ||
    teamTemplates.some(item => !item.id || !item.label || !item.roles.length || item.roles.some(role => !roleIds.has(role))) ||
    providers.some(item => !item.id)) throw new Error(`validation.malformed`)
  return { taskTypes, roles, teamTemplates, providers, providerError: text(value.providerError) }
}

function inferTaskTypes(rule, definitions) {
  const keywords = new Set(rule.keywords.map(keyword => keyword.toLocaleLowerCase()))
  return definitions.filter(definition => definition.keywords.some(keyword => keywords.has(keyword.toLocaleLowerCase()))).map(item => item.id)
}

function deriveRuleName(taskIds, definitions, template) {
  const selected = definitions.filter(item => taskIds.includes(item.id)).map(item => item.label)
  if (template?.label) selected.push(template.label)
  return selected.join(` · `).slice(0, 80)
}

function uniqueRuleName(base, rules) {
  const names = new Set(rules.map(rule => rule.name.trim().toLocaleLowerCase()))
  const root = base.trim().slice(0, 80) || `Whale Pod`
  if (!names.has(root.toLocaleLowerCase())) return root
  for (let count = 2; ; count++) {
    const suffix = ` (${count})`
    const candidate = root.slice(0, 80 - suffix.length).trimEnd() + suffix
    if (!names.has(candidate.toLocaleLowerCase())) return candidate
  }
}

function uniqueAlias(base, usedNames = []) {
  const used = new Set(usedNames)
  let root = text(base).trim().toLocaleLowerCase().replace(/[^a-z0-9-]+/g, `-`).replace(/^-+|-+$/g, ``)
  if (!/^[a-z]/.test(root)) root = `worker-${root}`
  root = root.slice(0, 32).replace(/-+$/g, ``) || `worker`
  if (!validAlias(root)) root = `worker-${root}`.slice(0, 32).replace(/-+$/g, ``)
  if (!used.has(root)) return root
  for (let count = 2; ; count++) {
    const suffix = `-${count}`
    const candidate = root.slice(0, 32 - suffix.length).replace(/-+$/g, ``) + suffix
    if (!used.has(candidate)) return candidate
  }
}

function teamSelectionKey(taskIds, template) {
  return `${uniqueStrings(taskIds).sort().join(`,`)}::${text(template?.id)}`
}

function findMatchingTeam(rules, taskIds, template) {
  const key = uniqueStrings(taskIds).sort().join(`,`)
  const roles = template?.roles?.join(`,`)
  return rules.find(rule => uniqueStrings(rule.taskTypes).sort().join(`,`) === key &&
    rule.workers.map(worker => worker.role).join(`,`) === roles)
}

function addTeamRule(config, taskIds, template, options, route) {
  const existing = findMatchingTeam(config.rules, taskIds, template)
  if (existing) return { config, rule: existing, added: false }
  const rule = buildRule(taskIds, template, options, route, config.rules)
  return { config: { ...config, rules: [...config.rules, rule] }, rule, added: true }
}

function buildRule(taskIds, template, options, route, existingRules = []) {
  const taskTypes = options.taskTypes.filter(item => taskIds.includes(item.id)).map(item => item.id)
  const usedNames = existingRules.flatMap(rule => rule.workers.map(worker => worker.name))
  return {
    id: createLocalId(), name: uniqueRuleName(deriveRuleName(taskTypes, options.taskTypes, template), existingRules),
    enabled: true, match: `any`, taskTypes,
    keywords: uniqueStrings(options.taskTypes.filter(item => taskTypes.includes(item.id)).flatMap(item => item.keywords)),
    workers: template.roles.map(roleId => {
      const role = options.roles.find(item => item.id === roleId)
      const worker = createWorker(role, route, usedNames)
      usedNames.push(worker.name)
      return worker
    }),
  }
}

function updateRuleTaskTypes(rule, taskIds, definitions) {
  const taskTypes = definitions.filter(item => taskIds.includes(item.id)).map(item => item.id)
  const managed = new Set(definitions.filter(item => rule.taskTypes.includes(item.id)).flatMap(item => item.keywords.map(keyword => keyword.toLocaleLowerCase())))
  const custom = rule.keywords.filter(keyword => !managed.has(keyword.toLocaleLowerCase()))
  return { ...rule, taskTypes, name: rule.name.trim() || deriveRuleName(taskTypes, definitions),
    keywords: uniqueStrings([...definitions.filter(item => taskTypes.includes(item.id)).flatMap(item => item.keywords), ...custom]) }
}

function withWorkerRole(worker, role, otherNames, reset = false) {
  return { ...worker, role: role.id,
    name: reset || !text(worker.name).trim() ? uniqueAlias(role.alias, otherNames) : worker.name,
    brief: reset || !text(worker.brief).trim() ? role.brief : worker.brief }
}

function commonWorkerRoute(workers) {
  const route = firstWorkerRoute(workers)
  const mixed = [`provider`, `model`, `reasoningEffort`].some(key => workers.some(worker => text(worker[key]) !== route[key]))
  return { route: mixed ? { provider: ``, model: ``, reasoningEffort: `` } : route, mixed }
}

function firstWorkerRoute(workers) {
  const worker = workers[0]
  return { provider: text(worker?.provider), model: text(worker?.model), reasoningEffort: text(worker?.reasoningEffort) }
}

function withConfigurationMetadata(value, options) {
  const config = normalizeConfig(value)
  return { ...config, rules: config.rules.map(rule => ({
    ...rule,
    taskTypes: rule.taskTypes.length ? rule.taskTypes : inferTaskTypes(rule, options.taskTypes),
    workers: rule.workers.map(worker => ({ ...worker,
      role: worker.role || options.roles.find(role => role.alias === worker.name)?.id || `` })),
  })) }
}

function moveItem(items, from, to) {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items.slice()
  const next = items.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

function commandBoardId(content) {
  const line = String(content ?? ``).split(/\r?\n/, 1)[0]
  return line.match(/^\/swarm\s+board\s+([^\s@]+)/i)?.[1] ?? null
}

function commandMatchesBoard(content, board) {
  if (!board || typeof board !== `object`) return false
  const value = String(content ?? ``)
  return commandBoardId(value) === board.id || value.startsWith(`Swarm [${board.id}]\n`) || value.startsWith(`Whale Pod [${board.id}]\n`) ||
    (typeof board.title === `string` && board.title.length > 0 && value.startsWith(`${board.title} [`))
}

function boardStats(board) {
  const members = Array.isArray(board?.members) ? board.members : []
  const workers = members.filter(member => member.role === `worker` && member.state !== `killed`)
  return {
    members: members.filter(member => member.state !== `killed`).length,
    workers: workers.length,
    working: members.filter(member => member.state === `working`).length,
    pending: workers.filter(member => member.report > 0 && member.verdict === `pending`).length,
    passed: workers.filter(member => member.verdict === `pass`).length,
    posts: Array.isArray(board?.posts) ? board.posts.length : 0,
  }
}

function filterPosts(board, query = ``, member = ``) {
  const needle = String(query).trim().toLocaleLowerCase()
  return (Array.isArray(board?.posts) ? board.posts : []).filter(post => {
    if (member && post.from !== member && !(Array.isArray(post.to) && post.to.includes(member))) return false
    if (!needle) return true
    const haystack = [post.no !== undefined ? `#${post.no}` : ``, post.from, ...(post.to ?? []), post.kind, post.text]
      .join(` `).toLocaleLowerCase()
    return haystack.includes(needle)
  })
}

function buildGraph(board) {
  const members = Array.isArray(board?.members) ? board.members : []
  const nodes = []
  const place = (lane, y) => lane.forEach((member, index) => nodes.push({
    id: member.name, member, x: Math.round((index + 1) * 960 / (lane.length + 1)), y,
  }))
  place(members.filter(member => member.role === `coordinator` || member.role === `monitor`), 62)
  place(members.filter(member => member.role === `verifier`), 202)
  place(members.filter(member => member.role !== `coordinator` && member.role !== `monitor` && member.role !== `verifier`), 342)
  const byName = new Map(nodes.map(node => [node.id, node]))
  const edgeMap = new Map()
  const addEdge = (from, to, kind) => {
    if (from === to || !byName.has(from) || !byName.has(to)) return
    const key = `${from}\0${to}`
    const current = edgeMap.get(key)
    if (current) current.count += 1
    else edgeMap.set(key, { id: key, from, to, kind, count: 1 })
  }
  for (const member of members) if (member.reviewer) addEdge(member.name, member.reviewer, `review`)
  for (const post of Array.isArray(board?.posts) ? board.posts : []) {
    for (const to of post.to ?? []) addEdge(post.from, to, post.kind)
  }
  const edges = [...edgeMap.values()].map(edge => ({ ...edge, source: byName.get(edge.from), target: byName.get(edge.to) }))
  return { width: 960, height: 420, nodes, edges }
}
  // 讨论板是否处于跟随最新状态；预留 72px 容差，避免亚像素造成误判。
  function isTimelineAtBottom(metrics, threshold = 72) {
    if (!metrics) return true;
    const bottom = Number(metrics.scrollHeight) - Number(metrics.clientHeight);
    return bottom <= 0 || Number(metrics.scrollTop) >= bottom - threshold;
  }

  // 滚动模型（0.4.2）：面板自己不再兜住滚动，所以「滚动器」有三种可能，必须一处判定：
  //   1. 面板自身——只有宿主把确定高度传下来、内层真的溢出时才会出现；
  //   2. 最近的 overflow auto/scroll 且真的有溢出的祖先——DSH 真机的 .scrollBody
  //      （.root{height:100%;overflow:hidden} → .body{flex:1;min-height:0}
  //      → .scrollBody{flex:1;min-height:0;overflow-y:auto}）；
  //   3. 都不成立时退回 document.scrollingElement —— 宿主把视图放进普通文档流时，
  //      滚轮驱动的是 window。
  const TIMELINE_OVERFLOW = [`auto`, `scroll`, `overlay`]

  function timelineStyle(element) {
    return typeof getComputedStyle === `function` ? getComputedStyle(element) : null
  }

  function isTimelinePageScroller(element) {
    if (typeof document === `undefined`) return false
    return element === document.scrollingElement || element === document.documentElement || element === document.body
  }

  function scrollsItself(element) {
    return Boolean(element) && Number(element.scrollHeight) > Number(element.clientHeight) + 1
  }

  // 只看 overflow 祖先（不含面板自身），保留旧名字给旧调用方与测试。
  function timelineOuterScroller(element) {
    if (typeof document === `undefined`) return null
    let current = element?.parentElement
    while (current && current !== document.documentElement) {
      const overflow = timelineStyle(current)?.overflowY || ``
      if (scrollsItself(current) && TIMELINE_OVERFLOW.includes(overflow)) return current
      current = current.parentElement
    }
    const page = document.scrollingElement
    return scrollsItself(page) ? page : null
  }

  // 真正吃滚轮的那个元素：面板自身可滚就滚自己，否则滚真正的祖先/页面。
  function timelineScroller(element) {
    if (!element || typeof document === `undefined`) return null
    if (scrollsItself(element)) return element
    return timelineOuterScroller(element)
  }

  // scroll 事件的订阅目标：文档级滚动器要挂在 window 上才会收到事件。
  function timelineScrollTarget(element) {
    const scroller = timelineScroller(element)
    if (!scroller) return null
    return isTimelinePageScroller(scroller) ? window : scroller
  }

  function scrollTimelineToLatest(element, behavior = `instant`) {
    const target = timelineScroller(element)
    if (!target) return
    const top = isTimelinePageScroller(target)
      ? Math.max(target.scrollHeight, document?.scrollingElement?.scrollHeight || 0)
      : target.scrollHeight
    if (typeof target.scrollTo === `function`) target.scrollTo({ top, behavior })
    else target.scrollTop = top
  }

  function timelineFollowsLatest(element) {
    const target = timelineScroller(element)
    if (!target) return true
    return isTimelineAtBottom(target)
  }

  // 工作线的四个里程碑均来自真实数据：收到简报、提交报告、完成评审、验收通过。
  function worklineFor(member, posts = null) {
    const name = member && member.name;
    const own = Array.isArray(posts) ? posts.filter((post) => post.from === name || (post.to || []).includes(name)) : [];
    const latest = (predicate) => own.filter(predicate).at(-1) || null;
    const briefPost = latest((post) => (post.to || []).includes(name) && ['brief', 'message'].includes(post.kind));
    const reportPost = latest((post) => post.from === name && post.kind === 'report');
    const reviewPost = latest((post) => (post.to || []).includes(name) && post.kind === 'review');
    const brief = briefPost?.text || (posts === null ? member?.brief : '') || '';
    const report = reportPost || (posts === null && member?.report ? { no: member.report, text: member.report_text || '' } : null);
    const review = reviewPost || (posts === null && member?.verdict ? { no: member.report, verdict: member.verdict } : null);
    const passed = posts === null ? member?.verdict === 'pass' : reviewPost?.text.includes('[pass]');
    const milestones = [Boolean(brief), Boolean(report), Boolean(review), passed];
    const title = String(brief || name || '').split('\n')[0].replace(/^\[[^\]]+\]\s*/, '').trim();
    return {
      member, brief, report, review, passed,
      done: milestones.filter(Boolean).length,
      total: milestones.length,
      title: title || String(name || ''),
      acceptance: String(brief || '').split('\n').slice(1).join(' ').trim() || String(brief || ''),
      latest: own.at(-1) || null,
    };
  }

  function replayStatus(posts, cursor) {
    const list = Array.isArray(posts) ? posts : [];
    const position = Math.max(0, Math.min(list.length, Number(cursor) || 0));
    const current = position ? list[position - 1] : null;
    const previous = position > 1 ? list[position - 2] : null;
    return {
      position,
      total: list.length,
      current,
      deltaSeconds: (() => { const timeOf = post => typeof post?.at === `number` ? post.at : Date.parse(post?.at); return current && previous && Number.isFinite(timeOf(current)) && Number.isFinite(timeOf(previous)) ? Math.max(0, Math.round((timeOf(current) - timeOf(previous)) / 1000)) : 0 })(),
    };
  }

  // 正六边形的宽高比：顶点为 (±rx, 0)、(±rx/2, ±ry) 时，六条边等长的唯一条件是
  // ry = rx·√3/2，也就是 rx = ry·2/√3 ≈ 1.1547·ry。0.4.1 用的是 1.45，六边形被横向
  // 拉宽三成，视觉上就是用户说的「压扁」。所有半径都必须由这一个常量派生。
  const HEX_WIDE = 2 / Math.sqrt(3)

  function hexPoints(x, y, rx, ry) {
    return [[-rx, 0], [-rx / 2, -ry], [rx / 2, -ry], [rx, 0], [rx / 2, ry], [-rx / 2, ry]]
      .map(([dx, dy]) => `${x + dx},${y + dy}`).join(' ');
  }

  // 六边形半径的唯一入口：给定竖向半高 ry 反推 rx，保证任何视图都画正六边形。
  function hexRadii(ry) {
    const height = Math.max(1, Number(ry) || 0)
    return { rx: height * HEX_WIDE, ry: height }
  }

  function worklineTitleLines(title) {
    const text = String(title || '').trim();
    if (text.length <= 14) return [text, ''];
    return [text.slice(0, 14), text.length > 28 ? `${text.slice(14, 27)}…` : text.slice(14, 28)];
  }

  // 六边形连线：从两个节点的真实边界出发，按方向弯折；全屏网格与提及图共用。
  function hexLinkPath(source, target, bend = 0.14) {
    const dx = target.x - source.x;
    const dy = target.y - source.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / length;
    const uy = dy / length;
    const x1 = source.x + ux * source.rx * 0.8;
    const y1 = source.y + uy * source.ry * 0.8;
    const x2 = target.x - ux * target.rx * 0.8;
    const y2 = target.y - uy * target.ry * 0.8;
    const curve = Math.min(110, Math.max(26, length * bend));
    const cx = (x1 + x2) / 2 - uy * curve;
    const cy = (y1 + y2) / 2 + ux * curve;
    return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
  }

  // honeycomb 使用确定性布局：常规视图双列居中，全屏时按视口尺寸重新计算网格并铺满。
  function buildHoneycomb(board, upto, options = {}) {
    const compact = Boolean(options.compact);
    const box = !compact && options.box && options.box.width > 0 && options.box.height > 0 ? options.box : null;
    const posts = Array.isArray(board?.posts) ? board.posts : [];
    const cursor = Math.max(0, Math.min(posts.length, upto == null ? posts.length : Number(upto) || 0));
    const shown = posts.slice(0, cursor);
    const members = Array.isArray(board?.members) ? board.members : [];
    const coordinator = members.find((member) => member.role === 'coordinator');
    const workers = members.filter((member) => member.role === 'worker' && member.state !== 'killed');
    let width = compact ? 360 : 1000;
    let height = compact
      ? Math.max(660, 380 + Math.max(0, workers.length - 1) * 276 + 194)
      : Math.max(580, 122 + Math.max(0, Math.ceil(workers.length / 2) - 1) * 262 + 186);
    let radiusY = 93;
    let radiusX = hexRadii(radiusY).rx;
    let center = { x: compact ? 180 : 500, y: compact ? 125 : height / 2 };
    let taskSlots = null;
    let labelHeight = 63;
    if (box) {
      labelHeight = 47;
      // 全屏：协调者居中列，工作线在左右两侧各最多两列，六边形按格宽/格高一起铺开。
      width = Math.max(720, Math.round(box.width));
      height = Math.max(520, Math.round(box.height));
      const padX = Math.round(Math.min(40, Math.max(10, width * 0.02)));
      const padY = 8;
      const perSide = Math.ceil(workers.length / 2);
      const leftCount = Math.min(workers.length, perSide);
      const rightCount = workers.length - leftCount;
      const plan = columnsPerSide => {
        const rows = Math.max(1, Math.ceil(Math.max(leftCount, rightCount, 1) / columnsPerSide));
        const columns = columnsPerSide * 2 + 1;
        const cellWidth = (width - padX * 2) / columns;
        const cellHeight = (height - padY * 2) / rows;
        // 正六边形：竖向半高受格高限制（六边形高 2·ry = √3·rx），横向半宽受格宽限制。
        // rx = ry·2/√3，所以用 rx 表达上下界再反推 ry，六个顶点永远等边。
        const rx = Math.max(26 * HEX_WIDE,
          Math.min(cellWidth * 0.46, (cellHeight - labelHeight - 6) / Math.sqrt(3)));
        const ry = rx / HEX_WIDE;
        return { columnsPerSide, rows, columns, cellWidth, cellHeight, rx, ry };
      };
      const single = plan(1);
      const double = plan(2);
      const chosen = double.ry > single.ry ? double : single;
      radiusY = chosen.ry;
      radiusX = chosen.rx;
      const centerColumn = chosen.columnsPerSide;
      const slot = (index, count, side) => {
        const columns = chosen.columnsPerSide;
        const row = Math.floor(index / columns);
        const inRow = Math.min(columns, count - row * columns);
        // 末行不满时在可用列宽内居中，避免整行贴到外侧。
        const column = (index % columns) + (columns - inRow) / 2;
        const rows = Math.max(1, Math.ceil(count / columns));
        const columnIndex = side < 0 ? centerColumn - 1 - column : centerColumn + 1 + column;
        return {
          x: padX + (columnIndex + 0.5) * chosen.cellWidth,
          y: height / 2 + (row - (rows - 1) / 2) * chosen.cellHeight,
        };
      };
      taskSlots = workers.map((member, index) => index < leftCount
        ? slot(index, leftCount, -1)
        : slot(index - leftCount, rightCount, 1));
      center = { x: padX + (centerColumn + 0.5) * chosen.cellWidth, y: height / 2 };
    }
    const worklines = workers.map((member, index) => {
      const row = Math.floor(index / 2);
      const line = worklineFor(member, shown);
      const relevant = shown.filter((post) => post.from === member.name || (post.to || []).includes(member.name));
      const latest = relevant.at(-1) || null;
      const position = taskSlots?.[index];
      return {
        ...line,
        id: member.name,
        kind: 'task',
        x: position ? position.x : compact ? 180 : index % 2 === 0 ? 215 : 785,
        y: position ? position.y : compact ? 380 + index * 276 : 122 + row * 262,
        rx: radiusX,
        ry: radiusY,
        labelHeight,
        members: [member, members.find((candidate) => candidate.name === member.reviewer)].filter(Boolean),
        latest,
        fresh: Boolean(latest && shown.at(-1)?.no === latest.no),
      };
    });
    const coordinatorNode = {
      id: 'coordinator', kind: 'coordinator', ...center,
      rx: radiusX * 1.06,
      ry: radiusY * 1.06,
      labelHeight,
      members: [coordinator, members.find((member) => member.role === 'monitor')].filter(Boolean),
      completed: worklines.filter((line) => line.passed).length,
      total: worklines.length,
    };
    const edges = worklines.map((line) => {
      let path;
      if (taskSlots) path = hexLinkPath(coordinatorNode, line);
      else if (compact) path = `M ${center.x} ${center.y + coordinatorNode.ry * 0.86} C ${center.x} ${center.y + 155}, ${line.x} ${line.y - 155}, ${line.x} ${line.y - line.ry * 0.9}`;
      else {
        const direction = Math.sign(line.x - center.x) || 1;
        const x1 = center.x + direction * coordinatorNode.rx * 0.82;
        const x2 = line.x - direction * line.rx * 0.82;
        const bend = Math.max(36, Math.abs(x2 - x1) * 0.45);
        path = `M ${x1} ${center.y} C ${x1 + direction * bend} ${center.y}, ${x2 - direction * bend} ${line.y}, ${x2} ${line.y}`;
      }
      return {
        id: line.id,
        path,
        kind: line.latest?.kind || 'waiting',
        complete: line.passed,
        fresh: line.fresh,
      };
    });
    return { width, height, cursor, coordinator: coordinatorNode, tasks: worklines, edges, filled: Boolean(taskSlots) };
  }

  // 六边形内的头像排版：1 人取短边 70%；2 人横向并排；3 人以上 2×N 网格。
  // 所有圆都必须落在六边形内，且彼此不重叠（间距由 ry 派生，视觉上 6–8px）。
  // 正六边形下并排两人的物理上限约短边的 0.536（斜边内切圆半径就是 ry），
  // 所以两人档的预算写成 0.56 再由 fits 兜住，不再出现「预算 0.62 但只能画 0.52」的误导。
  function hexAvatarLayout(rx, ry, count) {
    const total = Math.max(1, count);
    const columns = total <= 1 ? 1 : total === 2 ? 2 : Math.min(3, Math.ceil(Math.sqrt(total)));
    const rows = Math.max(1, Math.ceil(total / columns));
    const gap = Math.max(4, Math.round(ry * 0.07));
    // 六边形边界用「圆心到六条边的距离 ≥ 半径」精确判定（不再用 8 方向采样：
    // 斜边法线方向不在 45° 上，采样会在超大 ry + 多人同框时漏掉最多 2.5px 的越界）。
    // 顶点为 (±rx, 0)、(±rx/2, ±ry)：上下边为水平线，其余四条斜边法线为 (ry, rx/2)。
    // 斜边方程：x + (rx / (2·ry))·|y| = rx，法向缩放后分母为 hypot(2·ry, rx)。
    // 正六边形下 hypot(2·ry, rx) = 2·ry（因为 rx/ry = 2/√3），判定与比例无关，仍然精确。
    const slantedNormal = Math.hypot(2 * ry, rx);
    const inside = (cx, cy, radius) => {
      const absX = Math.abs(cx);
      const absY = Math.abs(cy);
      if (absY + radius > ry) return false;
      const distance = (2 * ry * (rx - absX) - rx * absY) / slantedNormal;
      return distance >= radius;
    };
    const positionsFor = (size) => Array.from({ length: total }, (_, index) => ({
      x: (index % columns - (columns - 1) / 2) * (size + gap),
      y: (Math.floor(index / columns) - (rows - 1) / 2) * (size + gap),
    }));
    const fits = size => positionsFor(size).every(({ x, y }) => inside(x, y, size / 2));
    // 单人 70%、两人各约 54%（并排后仍是短边的 54%，正六边形的几何上限）、多人网格整体 ≤ 78%。
    const budget = rows > 1 ? 0.78 : columns > 1 ? 0.56 : 0.7;
    let size = Math.round((budget * ry * 2 - (rows - 1) * gap) / rows);
    while (size > 12 && !fits(size)) size -= 2;
    const width = columns * size + (columns - 1) * gap;
    const height = rows * size + (rows - 1) * gap;
    return { size, gap, columns, rows, width, height, ratio: Math.round(height / (2 * ry) * 1000) / 1000, positions: positionsFor(size) };
  }

  // 提及图复用六边形布局，但连线完全来自游标内消息的真实 from→to 关系。
  function buildMentionEdges(board, model, upto) {
    const nodes = [model.coordinator, ...model.tasks]
    const byMember = new Map()
    for (const node of nodes) for (const member of node.members) byMember.set(member.name, node)
    const posts = Array.isArray(board?.posts) ? board.posts.slice(0, Math.max(0, Math.min(board.posts.length, upto))) : []
    const latestNo = posts.at(-1)?.no
    const aggregated = new Map()
    for (const post of posts) {
      const source = byMember.get(post.from)
      for (const name of post.to || []) {
        const target = byMember.get(name)
        if (!source || !target || source.id === target.id) continue
        const key = `${source.id}\0${target.id}`
        const current = aggregated.get(key)
        if (current) { current.count += 1; current.kind = post.kind; current.fresh = post.no === latestNo }
        else aggregated.set(key, { id: key, source, target, count: 1, kind: post.kind, fresh: post.no === latestNo })
      }
    }
    return [...aggregated.values()].map((edge, index) => {
      const { source, target } = edge
      const dx = target.x - source.x; const dy = target.y - source.y
      const length = Math.max(1, Math.hypot(dx, dy))
      const x1 = source.x + dx / length * source.rx * .72; const y1 = source.y + dy / length * source.ry * .72
      const x2 = target.x - dx / length * target.rx * .72; const y2 = target.y - dy / length * target.ry * .72
      const bend = (index % 2 ? -1 : 1) * Math.min(80, length * .16)
      const cx = (x1 + x2) / 2 - dy / length * bend; const cy = (y1 + y2) / 2 + dx / length * bend
      return { id: edge.id, path: `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`, kind: edge.kind, complete: false, fresh: edge.fresh,
        label: `@${source.id} → @${target.id} · ${edge.count}` }
    })
  }

// __AGY_PURE_END__

const zh = {
  'settings.locale': `zh`, 'settings.builder': `三步创建鲸群团队`, 'settings.builder.hint': `先选任务，再选团队，最后选模型。无需填写关键词或成员简报。`,
  'settings.step.tasks': `1. 选择任务类型`, 'settings.step.template': `2. 选择团队模板`, 'settings.step.model': `3. 选择团队模型`,
  'template.recommended': `适合已选任务`,
  'settings.taskTypes.hint': `可多选；系统会自动生成规则名和匹配关键词。`, 'settings.template.hint': `模板会一键生成角色、唯一别名和职责简报。`,
  'settings.defaultModel': `团队默认模型`, 'settings.defaultModel.hint': `创建团队时应用到所有成员；推理强度可保留模型默认。`, 'settings.defaultModel.ruleHint': `这是批量路由设置：选择后点击“应用到全部成员”；成员仍可在高级设置中单独覆盖。`, 'settings.defaultModel.apply': `应用到全部成员`,
  'settings.defaultModel.mixed': `成员使用多个路由值`, 'settings.defaultModel.mixedHint': `当前成员路由不一致。此处显示为待选择，不会自动统一；请重新选择并明确应用。`,
  'settings.createRule': `生成并添加团队`, 'settings.createRule.hint': `请至少选择一种任务类型、一个团队模板以及 Provider 和模型。`, 'settings.teamAdded': `已添加“{value}”。检查成员后点击保存即可生效。`,
  'settings.viewRule': `查看团队`, 'settings.existingRule.hint': `相同任务和角色组合的团队已存在；不会重复添加。`, 'settings.teamExists': `“{value}”已存在，已为你定位；未重复添加。`,
  'settings.teams': `已配置团队`, 'settings.teams.hint': `每条团队规则独立匹配任务；命中多条时合并成员。`, 'settings.addBlankRule': `添加空白规则`,
  'settings.advanced': `高级自定义`, 'settings.globalAdvanced': `全局高级设置`, 'settings.optionsError': `无法加载任务、角色或 Provider 目录`,
  'settings.optionsLoading': `正在加载任务类型、团队模板和模型目录…`, 'settings.actions': `保存与重置`, 'settings.members.count': `{value} 名成员`,
  'rule.tasks': `任务类型`, 'rule.keywords.auto': `关键词随任务类型自动维护；旧规则中的自定义关键词会保留。`, 'rule.custom': `自定义规则`,
  'worker.role': `Agent 角色`, 'worker.addRole': `添加角色`, 'worker.role.custom': `自定义 / 未设置角色`, 'worker.routeNotSet': `尚未选择模型`, 'worker.modelSummary': `模型`,
  'worker.resetRole': `重置为角色默认`, 'worker.resetRole.hint': `切换角色会保留已填写的别名和职责；仅在字段为空时自动补齐。`,
  'catalog.selectProvider': `选择 Provider`, 'catalog.selectModel': `选择模型`, 'catalog.modelDefault': `模型默认`, 'catalog.loading': `正在加载模型目录…`,
  'catalog.error': `目录加载失败`, 'catalog.providersError': `Provider 目录暂不可用`, 'catalog.keepWorking': `已有配置和高级字段仍可编辑；保存不会丢弃旧路由。`, 'catalog.modelsEmpty': `该 Provider 没有可用模型，请更换 Provider。`, 'catalog.noEffort': `该模型未列出推理强度，将使用模型默认。`,
  'catalog.unavailable': `{value}（不可用）`, 'catalog.unverified': `{value}（未验证）`, 'catalog.unavailableShort': `不可用`,
  'worker.routeOverride': `高级设置中可单独修改该成员模型；Provider 和模型必须成对选择。`,
  'catalog.unavailableProvider': `当前 Provider 不在目录中。原值已保留；请另选 Provider，或重试目录。`,
  'catalog.unavailableModel': `当前模型不在此 Provider 的目录中。原值已保留；请从列表另选模型以修正，或重试目录。`,
  'catalog.unavailableEffort': `当前推理强度不在模型能力目录中。原值已保留；请改选实际强度或“模型默认”。`,
  'catalog.keepRoute': `旧路由不会被自动替换。`,
  'mode.label': `启用鲸群协作`, 'mode.description': `开启后，本会话每条消息都会自动开一轮鲸群，不必再输入 /swarm。关闭只停用自动开班，不影响正在进行的鲸群。`,
  'mode.failed': `无法确认鲸群协作设置已保存：{message}`,
  'tab': `鲸群`, 'settings.tab': `鲸群`, 'settings.title': `鲸群自动组队`, 'settings.intro': `用任务类型、团队模板和真实模型目录完成配置；高级用户仍可逐项自定义。`,
  'settings.general': `全局行为`, 'settings.autoAssign': `自动组队`, 'settings.autoAssign.hint': `启动 /swarm 时，按目标文本匹配下面的规则。关闭后保持原来的协调者 followup。`,
  'settings.quietMs': `空闲提醒等待（毫秒）`, 'settings.quietMs.hint': `全员空闲后，monitor 提醒协调者前的等待时间；必须是非负整数。`,
  'settings.rules': `任务规则`, 'settings.rules.count': `{value} 条规则`, 'settings.addRule': `添加规则`, 'settings.emptyRules': `还没有自动组队规则`, 'settings.emptyRules.hint': `在上方选择任务类型、团队模板和模型，一键生成团队。`,
  'rule.enable': `启用规则`, 'rule.name': `规则名称`, 'rule.name.placeholder': `例如：前端体验优化`, 'rule.match': `关键词匹配`, 'rule.match.hint': `any 命中任一关键词；all 要求全部关键词命中。`, 'rule.match.any': `任一关键词（any）`, 'rule.match.all': `全部关键词（all）`,
  'rule.keywords': `关键词`, 'rule.keywords.placeholder': `用逗号分隔，例如：前端, UI, 响应式`, 'rule.keywords.hint': `匹配不区分大小写；重复关键词会自动去重。`, 'rule.workers': `命中后加入的 worker`,
  'rule.moveUp': `上移规则`, 'rule.moveDown': `下移规则`, 'rule.delete': `删除规则`, 'rule.number': `规则 {value}`, 'rule.actions': `规则操作`,
  'worker.add': `添加 worker`, 'worker.delete': `删除 worker`, 'worker.untitled': `未命名 worker`, 'worker.name': `名称（@别名）`, 'worker.name.placeholder': `例如：frontend`,
  'worker.brief': `任务简报`, 'worker.brief.placeholder': `说明职责、文件边界、交付物和验收标准`, 'worker.provider': `Provider`, 'worker.provider.placeholder': `例如：gateway`,
  'worker.model': `模型`, 'worker.model.placeholder': `例如：moma/kimi-k3.1-pro`, 'worker.reasoningEffort': `推理强度（可选）`, 'worker.reasoningEffort.placeholder': `例如：max`,
  'worker.group': `通信组（可选）`, 'worker.group.placeholder': `例如：design`, 'worker.cwd': `工作目录（可选）`, 'worker.cwd.placeholder': `留空则继承当前工作区`,
  'action.save': `保存配置`, 'action.saving': `保存中…`, 'action.reset': `重置`, 'action.reset.confirm': `重置将丢弃所有未保存修改，确定继续吗？`, 'action.retry': `重试`, 'action.add': `添加`,
  'state.loading': `正在读取鲸群配置…`, 'state.dirty': `有未保存的修改`, 'state.clean': `配置已同步`, 'state.saved': `配置已保存，下一次启动鲸群时生效。`, 'state.savedNewer': `请求时快照已保存；你在保存期间的后续修改仍未保存。`, 'state.restored': `已恢复未保存修改。`,
  'state.validation': `请先修正 {value} 处配置问题。`, 'state.loadError': `无法读取鲸群配置`, 'state.saveError': `配置保存失败`,
  'state.timeout': `宿主未在 {value} 秒内响应，可能是插件与 Harness 版本不匹配。请重试，或更新插件后重启。`,
  'validation.required': `此字段不能为空。`, 'validation.quietMs': `等待时间必须是 0 到 3600000 之间的整数。`, 'validation.duplicateRule': `规则名称不能重复（不区分大小写）。`, 'validation.duplicateRuleId': `规则内部 ID 不能重复，请重置为服务器配置后重试。`,
  'validation.alias': `使用小写字母开头，仅含小写字母、数字和连字符，最长 32 位，且不能使用保留名称。`,
    'validation.tooLong': `{path} 最多允许 {value} 个字符。`, 'validation.tooMany': `{path} 最多允许 {value} 项。`,
  'validation.tooManyWorkers': `全部规则合计最多允许 {value} 个 worker。`, 'validation.tooManyBytes': `配置序列化后不能超过 {value} 字节，请缩短任务简报或减少规则。`,
  'validation.keywords': `每条规则至少需要一个关键词。`, 'validation.workers': `每条规则至少需要一个 worker。`, 'validation.duplicateWorker': `同一规则内 worker 名称不能重复。`,
  'validation.duplicateWorkerGlobal': `worker 名称在全部规则中必须唯一，避免命中多条规则时发生冲突。`, 'validation.groupCollision': `通信组不能与任何 worker 同名。`, 'validation.malformed': `Host 返回了不完整的数据，请检查插件版本。`,
  'session.loading': `正在同步当前会话的鲸群视图…`, 'session.unavailable': `当前没有可用的会话标识，无法操作鲸群。`, 'session.eyebrow': `SESSION · WHALE POD`,
  'session.entryHint': `本会话没有鲸群时，这里是建队入口；已有团队可在此查看目标、成员、简报与通信。`,
  'session.progress': `本轮进度 {value} 已通过`, 'session.next': `下一步`,
  'session.next.archived': `本轮已结束，无需继续操作。`, 'session.next.addWorker': `由协调者添加 worker。`,
  'session.next.revise': `@{value} 根据验收意见修改并重新交付。`, 'session.next.review': `@{value} 验收待审交付。`,
  'session.next.working': `等待 {value} 完成当前动作。`, 'session.next.start': `@{value} 开始执行简报。`,
  'session.objective': `目标`, 'session.expand': `展开`, 'session.collapse': `收起`, 'session.stop': `停止本轮`, 'session.stop.confirm': `停止后只能查看归档，确定停止本轮鲸群？`, 'session.stop.yes': `确认停止`, 'action.cancel': `取消`,
  'phase.active': `进行中`, 'phase.complete': `已完成`, 'phase.stopped': `已停止`, 'phase.archived': `本轮已结束，通信和成员信息保留为只读归档。`,
  'stats.members': `活跃成员`, 'stats.workers': `Worker`, 'stats.working': `工作中`, 'stats.pending': `待验收`, 'stats.passed': `已通过`, 'stats.posts': `通信`,
  'view.overview': `概览`, 'view.messages': `讨论板`, 'view.members': `成员`, 'view.graph': `关系图`, 'view.overview.label': `鲸群概览`, 'view.messages.label': `讨论板`, 'view.members.label': `成员列表`, 'view.graph.label': `成员关系图`,
  'session.goal': `目标`, 'session.team': `团队`, 'session.live': `实时`, 'session.ended': `已结束`, 'session.coordinatorDescription': `目标拆解、任务分派、通信协调与交付验收。`, 'session.exited': `已退出`, 'session.unread': `{value} 条新消息`, 'member.open': `查看 @{value} 的通信`,
  'overview.goal': `目标`, 'overview.completed': `{done} / {total} 项任务已完成`, 'overview.worklines': `工作线`, 'overview.team': `团队`, 'overview.team.summary': `{members} 位成员 · {workers} 条工作线 · {passed} 项已通过`, 'overview.empty': `暂无工作线`,
  'live.active': `实时`, 'live.ended': `已结束`, 'members.search': `搜索成员`, 'members.search.placeholder': `搜索 @名称、角色、模型或摘要`, 'members.exited': `已退出 {value}`,
  'timeline.latestButton': `最新 ↓`, 'timeline.unread': `{value} 条新消息`, 'workline.complete': `完成`, 'workline.latest': `最近动态`, 'member.noSummary': `尚无任务摘要`,
  'workline.title': `工作线`, 'workline.completion': `{passed} / {total} 项任务已完成`, 'workline.progress': `{done} / {total}`, 'workline.open': `查看 {title} 明细`,
  'board.jump': `按消息 #编号定位`, 'board.jump.placeholder': `消息 #编号`, 'board.jump.action': `定位`, 'board.jump.missing': `当前筛选中没有这条消息`, 'board.member': `成员筛选`, 'session.filter.kind': `全部类型`, 'session.latest': `最新 ↓`,
  'graph.actual': `按真实时间`, 'graph.legend.complete': `已完成任务`, 'graph.legend.fresh': `刚发送消息`, 'graph.legend.waiting': `等待对象`, 'graph.completed': `已完成 {done} / {total}`, 'graph.first': `首条`, 'graph.last': `末条`, 'graph.position': `{position} of {total}`, 'graph.timing': `#{no} at {time} (+{delta}s)`, 'graph.mode': `关系图模式`, 'graph.honeycomb': `蜂巢图`, 'graph.mentions': `提及图`, 'graph.viewTools': `画布工具`, 'graph.zoomOut': `缩小`, 'graph.zoomIn': `放大`,
  'graph.player': `按消息序号回放关系图`, 'graph.previous': `上一条`, 'graph.next': `下一条`, 'graph.play': `播放`, 'graph.pause': `暂停`, 'graph.live': `回到实时`, 'graph.mode.honeycomb': `蜂巢图`, 'graph.mode.mentions': `提及图`, 'graph.uniform': `匀速回放`, 'graph.speed': `回放速度`, 'graph.zoom.out': `缩小`, 'graph.zoom.in': `放大`, 'graph.fullscreen': `全屏`, 'graph.exitFullscreen': `退出全屏`, 'graph.fullscreen.exit': `退出全屏`, 'graph.legend.done': `已完成任务`, 'graph.legend.sent': `刚发送消息`, 'graph.legend.waiting': `等待对象`,
  'filter.search': `搜索通信`, 'filter.search.placeholder': `搜索内容、成员、类型或 #编号`, 'filter.member': `全部成员`, 'filter.clear': `清除筛选`, 'filter.results': `{value} 条通信`,
  'timeline.latest': `最新通信`, 'timeline.all': `全部通信`, 'timeline.empty': `没有符合条件的通信`, 'timeline.empty.hint': `尝试更换关键词或成员筛选。`, 'timeline.showMore': `显示更早的 {value} 条`, 'timeline.open': `查看 #{value}`,
  'post.public': `公开`, 'post.to': `发送给`, 'post.expand': `展开全文`, 'post.collapse': `收起全文`,
  'kind.goal': `目标`, 'kind.brief': `简报`, 'kind.post': `消息`, 'kind.report': `交付`, 'kind.review': `验收`, 'kind.monitor': `提醒`, 'kind.notice': `通知`, 'kind.finish': `总结`,
  'role.coordinator': `协调者`, 'role.worker': `Worker`, 'role.verifier': `验收者`, 'role.monitor': `Monitor`, 'role.user': `用户`, 'role.system': `系统`,
  'member.waiting': `等待`, 'member.working': `工作中`, 'member.paused': `已暂停`, 'member.killed': `已移除`, 'member.notStarted': `尚未启动`, 'member.started': `已启动`,
  'member.brief': `任务简报`, 'member.assignment': `派给它的任务`, 'member.assignment.none': `暂无定向任务`, 'member.latestPost': `最近一条通信`, 'member.latestPost.none': `尚未发言`, 'member.activity': `当前动作`, 'member.activity.none': `暂无通信动作`, 'member.routePending': `等待模型路由`, 'member.noReport': `尚未提交 report`, 'member.report': `Report #{value}`, 'member.reviewer': `验收 @{value}`,
  'verdict.pending': `待验收`, 'verdict.changes': `需修改`, 'verdict.pass': `通过`, 'member.fault': `故障`, 'member.filter': `查看通信`,
  'member.tell': `定向消息`, 'member.revise': `修改简报`, 'member.remove': `移除成员`, 'member.remove.confirm': `确定移除 @{value}？该操作会终止其本轮参与。`, 'member.remove.yes': `确认移除`,
  'member.revise.label': `新的任务简报`, 'member.revise.save': `保存并重新派发`, 'member.revise.success': `已向 @{value} 派发新简报。`, 'member.remove.success': `已移除 @{value}。`,
  'members.empty': `当前筛选下没有成员`, 'members.showAll': `查看全部成员`,
  'members.noWorkers': `还没有 worker`, 'members.noWorkers.hint': `请到“鲸群”设置页创建并保存团队规则，或让协调者直接使用 swarm_assign 添加成员。`, 'member.actions': `@{value} 的成员操作`,
  'graph.hint': `连线表示通信和验收关系；选择成员节点可筛选其通信。`, 'graph.empty': `暂无可绘制的关系`, 'graph.relations': `关系统计`, 'graph.edge.count': `{value} 次`,
  'composer.public': `公开发帖`, 'composer.direct': `定向消息`, 'composer.target': `接收成员`, 'composer.noTarget': `当前没有可接收定向消息的 worker 或 verifier。`,
  'composer.placeholder.public': `向鲸群公开发言。可 @lead、@all、@成员或 @通信组`, 'composer.placeholder.direct': `只发送给选中的成员，不会写入公开时间线`,
  'composer.mentions': `快捷提及`, 'composer.send': `发布到鲸群`, 'composer.send.direct': `定向发送`, 'composer.sending': `发送中…`, 'composer.shortcut': `Ctrl / ⌘ + Enter 发送，Enter 换行`,
  'composer.public.success': `消息已发布。`, 'composer.direct.success': `定向消息已发送给 @{value}。`,
  'composer.error': `消息发送失败`, 'composer.draftKept': `草稿已保留，可直接重试。`,
  'start.title': `为本次会话启动一个鲸群`, 'start.hint': `描述目标后，协调者会接管任务；若命中自动组队规则，将同时创建配置的 worker 和独立 verifier。`,
  'start.label': `鲸群目标`, 'start.placeholder': `例如：为插件补齐设置页和会话鲸群工作台，并完成测试与验收`, 'start.action': `启动鲸群`, 'start.starting': `正在启动…`, 'start.command': `也可以在对话输入框使用 /swarm <任务>。`,
  'start.auto': `鲸群已启动：命中规则并自动建队。`, 'start.followup': `鲸群已启动：由协调者继续规划。`, 'start.success': `鲸群已启动。`, 'start.error': `操作未完成`, 'stop.success': `已停止本轮鲸群。`,
  'legacy.replay': `回放`, 'legacy.play': `播放`, 'legacy.pause': `暂停`, 'legacy.exitReplay': `退出回放`, 'legacy.follow': `跟随最新`, 'legacy.position': `回放进度`,
  'error.generic': `鲸群操作失败`, 'error.remoteMissing': `Remote 服务尚未就绪，请确认 Host 插件已启用。`,
}

const en = {
  'settings.locale': `en`, 'settings.builder': `Build a Whale Pod team in three steps`, 'settings.builder.hint': `Choose the task, team and model. No keyword or assignment typing is needed.`,
  'settings.step.tasks': `1. Choose task types`, 'settings.step.template': `2. Choose a team template`, 'settings.step.model': `3. Choose a team model`,
  'template.recommended': `Matches selected tasks`,
  'settings.taskTypes.hint': `Select one or more. Rule names and matching keywords are generated automatically.`, 'settings.template.hint': `A template creates roles, unique aliases and assignment briefs in one click.`,
  'settings.defaultModel': `Team default model`, 'settings.defaultModel.hint': `Applied to every member when the team is created. Reasoning can stay at the model default.`, 'settings.defaultModel.ruleHint': `This is a batch route editor: choose values and explicitly apply them. Members can still override routes in advanced settings.`, 'settings.defaultModel.apply': `Apply to all members`,
  'settings.defaultModel.mixed': `Members use multiple route values`, 'settings.defaultModel.mixedHint': `Member routes differ. The batch editor is intentionally blank; reselect values and explicitly apply them instead of silently unifying routes.`,
  'settings.createRule': `Generate and add team`, 'settings.createRule.hint': `Select at least one task type, one team template, and a Provider and model.`, 'settings.teamAdded': `Added “{value}”. Review the members and save to activate it.`,
  'settings.viewRule': `View team`, 'settings.existingRule.hint': `A team with these tasks and roles already exists; it will not be duplicated.`, 'settings.teamExists': `“{value}” already exists and is now in focus; no duplicate was added.`,
  'settings.teams': `Configured teams`, 'settings.teams.hint': `Each team rule matches independently; workers from all matching rules are combined.`, 'settings.addBlankRule': `Add blank rule`,
  'settings.advanced': `Advanced customization`, 'settings.globalAdvanced': `Advanced global settings`, 'settings.optionsError': `Could not load tasks, roles or the Provider catalog`,
  'settings.optionsLoading': `Loading task types, team templates and model catalogs…`, 'settings.actions': `Save and reset`, 'settings.members.count': `{value} members`,
  'rule.tasks': `Task types`, 'rule.keywords.auto': `Task selections maintain keywords automatically; custom keywords from legacy rules are preserved.`, 'rule.custom': `Custom rule`,
  'worker.role': `Agent role`, 'worker.addRole': `Add role`, 'worker.role.custom': `Custom / no role`, 'worker.routeNotSet': `No model selected`, 'worker.modelSummary': `Model`,
  'worker.resetRole': `Reset to role defaults`, 'worker.resetRole.hint': `Switching roles keeps your alias and responsibilities; only empty fields receive defaults.`,
  'catalog.selectProvider': `Select Provider`, 'catalog.selectModel': `Select model`, 'catalog.modelDefault': `Model default`, 'catalog.loading': `Loading model catalog…`,
  'catalog.error': `Could not load catalog`, 'catalog.providersError': `Provider catalog unavailable`, 'catalog.keepWorking': `Existing rules and advanced fields remain editable; saving preserves unavailable routes.`, 'catalog.modelsEmpty': `This Provider has no available models. Choose another Provider.`, 'catalog.noEffort': `This model lists no reasoning efforts, so the model default will be used.`,
  'catalog.unavailable': `{value} (unavailable)`, 'catalog.unverified': `{value} (unverified)`, 'catalog.unavailableShort': `unavailable`,
  'worker.routeOverride': `Override this member’s model in advanced settings. Provider and model must be selected together.`,
  'catalog.unavailableProvider': `The current Provider is absent from the catalog. Its value is preserved; choose another Provider or retry.`,
  'catalog.unavailableModel': `The current model is absent from this Provider’s catalog. Its value is preserved; choose a listed model to fix it, or retry.`,
  'catalog.unavailableEffort': `The current reasoning effort is absent from the model capability catalog. Its value is preserved; choose a listed effort or “Model default”.`,
  'catalog.keepRoute': `Legacy routes are never replaced automatically.`,
  'mode.label': `Enable Whale Pod cooperation`, 'mode.description': `Every message in this conversation starts a Whale Pod round automatically, so /swarm is optional. Turning it off only stops new automatic rounds; the current round keeps running.`,
  'mode.failed': `Could not confirm the Whale Pod setting was saved: {message}`,
  'tab': `Whale Pod`, 'settings.tab': `Whale Pod`, 'settings.title': `Automatic Whale Pod teams`, 'settings.intro': `Configure with task types, team templates and live model catalogs; advanced users can still customize every field.`,
  'settings.general': `General behavior`, 'settings.autoAssign': `Auto-assign workers`, 'settings.autoAssign.hint': `Match these rules against the objective when /swarm starts. Disable to retain the original coordinator followup.`,
  'settings.quietMs': `Idle reminder delay (ms)`, 'settings.quietMs.hint': `How long monitor waits before reminding an idle coordinator. Use a non-negative integer.`,
  'settings.rules': `Task rules`, 'settings.rules.count': `{value} rules`, 'settings.addRule': `Add rule`, 'settings.emptyRules': `No staffing rules yet`, 'settings.emptyRules.hint': `Choose task types, a team template and a model above to generate a team in one click.`,
  'rule.enable': `Enable rule`, 'rule.name': `Rule name`, 'rule.name.placeholder': `e.g. Frontend experience`, 'rule.match': `Keyword matching`, 'rule.match.hint': `any matches one keyword; all requires every keyword.`, 'rule.match.any': `Any keyword (any)`, 'rule.match.all': `All keywords (all)`,
  'rule.keywords': `Keywords`, 'rule.keywords.placeholder': `Comma separated: frontend, UI, responsive`, 'rule.keywords.hint': `Case-insensitive. Duplicate keywords are removed.`, 'rule.workers': `Workers added on a match`,
  'rule.moveUp': `Move rule up`, 'rule.moveDown': `Move rule down`, 'rule.delete': `Delete rule`, 'rule.number': `Rule {value}`, 'rule.actions': `Rule actions`,
  'worker.add': `Add worker`, 'worker.delete': `Delete worker`, 'worker.untitled': `Unnamed worker`, 'worker.name': `Name (@alias)`, 'worker.name.placeholder': `e.g. frontend`,
  'worker.brief': `Assignment brief`, 'worker.brief.placeholder': `Describe scope, ownership, deliverables and acceptance criteria`, 'worker.provider': `Provider`, 'worker.provider.placeholder': `e.g. gateway`,
  'worker.model': `Model`, 'worker.model.placeholder': `e.g. moma/kimi-k3.1-pro`, 'worker.reasoningEffort': `Reasoning effort (optional)`, 'worker.reasoningEffort.placeholder': `e.g. max`,
  'worker.group': `Message group (optional)`, 'worker.group.placeholder': `e.g. design`, 'worker.cwd': `Working directory (optional)`, 'worker.cwd.placeholder': `Leave empty to inherit the workspace`,
  'action.save': `Save configuration`, 'action.saving': `Saving…`, 'action.reset': `Reset`, 'action.reset.confirm': `Resetting will discard every unsaved change. Continue?`, 'action.retry': `Retry`, 'action.add': `Add`,
  'state.loading': `Loading Whale Pod configuration…`, 'state.dirty': `Unsaved changes`, 'state.clean': `Configuration synchronized`, 'state.saved': `Saved. The next Whale Pod launch will use this configuration.`, 'state.savedNewer': `The requested snapshot was saved; edits you made while it was saving remain unsaved.`, 'state.restored': `Restored unsaved changes.`,
  'state.validation': `Fix {value} configuration issues before saving.`, 'state.loadError': `Could not load Whale Pod configuration`, 'state.saveError': `Could not save configuration`,
  'state.timeout': `The host did not respond within {value} seconds. The plugin and Harness versions may be incompatible. Retry, or update the plugin and restart.`,
  'validation.required': `This field is required.`, 'validation.quietMs': `Delay must be an integer from 0 to 3600000.`, 'validation.duplicateRule': `Rule names must be unique (case-insensitive).`, 'validation.duplicateRuleId': `Internal rule IDs must be unique. Reset to the server configuration and retry.`,
  'validation.alias': `Start with a lowercase letter; use only lowercase letters, numbers and hyphens, up to 32 characters, without reserved names.`,
    'validation.tooLong': `{path} allows at most {value} characters.`, 'validation.tooMany': `{path} allows at most {value} entries.`,
  'validation.tooManyWorkers': `All rules combined allow at most {value} workers.`, 'validation.tooManyBytes': `Serialized configuration exceeds {value} bytes. Shorten briefs or remove rules.`,
  'validation.keywords': `Each rule needs at least one keyword.`, 'validation.workers': `Each rule needs at least one worker.`, 'validation.duplicateWorker': `Worker names must be unique within a rule.`,
  'validation.duplicateWorkerGlobal': `Worker names must be unique across rules so merged matches cannot conflict.`, 'validation.groupCollision': `A message group cannot share a worker name.`, 'validation.malformed': `The Host returned incomplete data. Check that plugin versions match.`,
  'session.loading': `Synchronizing this session’s Whale Pod…`, 'session.unavailable': `No session id is available for Whale Pod operations.`, 'session.eyebrow': `SESSION · WHALE POD`,
  'session.entryHint': `If this session has no Whale Pod, this tab is where you create one. Existing teams show their objective, members, briefs and messages here.`,
  'session.progress': `Round progress: {value} passed`, 'session.next': `Next`,
  'session.next.archived': `This round is complete; no further action is needed.`, 'session.next.addWorker': `The coordinator should add a worker.`,
  'session.next.revise': `@{value} should address review changes and report again.`, 'session.next.review': `@{value} should review the pending report.`,
  'session.next.working': `Wait for {value} to finish the current activity.`, 'session.next.start': `@{value} should start the assignment brief.`,
  'session.objective': `Objective`, 'session.expand': `Expand`, 'session.collapse': `Collapse`, 'session.stop': `Stop round`, 'session.stop.confirm': `Stop this Whale Pod round? It will become a read-only archive.`, 'session.stop.yes': `Stop round`, 'action.cancel': `Cancel`,
  'phase.active': `Active`, 'phase.complete': `Complete`, 'phase.stopped': `Stopped`, 'phase.archived': `This round has ended. Communication and members are read-only.`,
  'stats.members': `Active members`, 'stats.workers': `Workers`, 'stats.working': `Working`, 'stats.pending': `Needs review`, 'stats.passed': `Passed`, 'stats.posts': `Posts`,
  'view.overview': `Overview`, 'view.messages': `Board`, 'view.members': `Members`, 'view.graph': `Graph`, 'view.overview.label': `Whale Pod overview`, 'view.messages.label': `Discussion board`, 'view.members.label': `Member list`, 'view.graph.label': `Member relationship graph`,
  'session.goal': `Objective`, 'session.team': `Team`, 'session.live': `Live`, 'session.ended': `Ended`, 'session.coordinatorDescription': `Breaks down goals, assigns work, coordinates messages and reviews delivery.`, 'session.exited': `Exited`, 'session.unread': `{value} new messages`, 'member.open': `View messages from @{value}`,
  'overview.goal': `Objective`, 'overview.completed': `{done} / {total} tasks complete`, 'overview.worklines': `Worklines`, 'overview.team': `Team`, 'overview.team.summary': `{members} members · {workers} worklines · {passed} passed`, 'overview.empty': `No worklines yet`,
  'live.active': `Live`, 'live.ended': `Ended`, 'members.search': `Search members`, 'members.search.placeholder': `Search @name, role, model or summary`, 'members.exited': `Exited {value}`,
  'timeline.latestButton': `Latest ↓`, 'timeline.unread': `{value} new messages`, 'workline.complete': `Complete`, 'workline.latest': `Latest activity`, 'member.noSummary': `No task summary yet`,
  'workline.title': `Worklines`, 'workline.completion': `{passed} / {total} tasks complete`, 'workline.progress': `{done} / {total}`, 'workline.open': `Open details for {title}`,
  'board.jump': `Locate a message by #number`, 'board.jump.placeholder': `Message #number`, 'board.jump.action': `Locate`, 'board.jump.missing': `That message is absent from the current filter`, 'board.member': `Member filter`, 'session.filter.kind': `All kinds`, 'session.latest': `Latest ↓`,
  'graph.actual': `Real time`, 'graph.legend.complete': `Completed task`, 'graph.legend.fresh': `Recent message`, 'graph.legend.waiting': `Waiting recipient`, 'graph.completed': `Completed {done} / {total}`, 'graph.first': `First message`, 'graph.last': `Last message`, 'graph.position': `{position} of {total}`, 'graph.timing': `#{no} at {time} (+{delta}s)`, 'graph.mode': `Graph mode`, 'graph.honeycomb': `Honeycomb`, 'graph.mentions': `Mentions`, 'graph.viewTools': `Canvas tools`, 'graph.zoomOut': `Zoom out`, 'graph.zoomIn': `Zoom in`,
  'graph.player': `Replay graph by message number`, 'graph.previous': `Previous message`, 'graph.next': `Next message`, 'graph.play': `Play`, 'graph.pause': `Pause`, 'graph.live': `Return to live`, 'graph.mode.honeycomb': `Honeycomb`, 'graph.mode.mentions': `Mentions`, 'graph.uniform': `Uniform replay`, 'graph.speed': `Replay speed`, 'graph.zoom.out': `Zoom out`, 'graph.zoom.in': `Zoom in`, 'graph.fullscreen': `Fullscreen`, 'graph.exitFullscreen': `Exit fullscreen`, 'graph.fullscreen.exit': `Exit fullscreen`, 'graph.legend.done': `Completed task`, 'graph.legend.sent': `Recently sent`, 'graph.legend.waiting': `Waiting for recipient`,
  'filter.search': `Search messages`, 'filter.search.placeholder': `Search text, members, kinds or #number`, 'filter.member': `All members`, 'filter.clear': `Clear filters`, 'filter.results': `{value} messages`,
  'timeline.latest': `Latest messages`, 'timeline.all': `All messages`, 'timeline.empty': `No messages match`, 'timeline.empty.hint': `Try another search or member filter.`, 'timeline.showMore': `Show {value} earlier`, 'timeline.open': `Open #{value}`,
  'post.public': `Public`, 'post.to': `To`, 'post.expand': `Show full text`, 'post.collapse': `Show less`,
  'kind.goal': `Goal`, 'kind.brief': `Brief`, 'kind.post': `Post`, 'kind.report': `Report`, 'kind.review': `Review`, 'kind.monitor': `Monitor`, 'kind.notice': `Notice`, 'kind.finish': `Finish`,
  'role.coordinator': `Coordinator`, 'role.worker': `Worker`, 'role.verifier': `Verifier`, 'role.monitor': `Monitor`, 'role.user': `User`, 'role.system': `System`,
  'member.waiting': `Waiting`, 'member.working': `Working`, 'member.paused': `Paused`, 'member.killed': `Removed`, 'member.notStarted': `Not started`, 'member.started': `Started`,
  'member.brief': `Assignment brief`, 'member.assignment': `Assigned task`, 'member.assignment.none': `No direct assignment`, 'member.latestPost': `Latest message`, 'member.latestPost.none': `No messages sent`, 'member.activity': `Current activity`, 'member.activity.none': `No messages yet`, 'member.routePending': `Route pending`, 'member.noReport': `No report yet`, 'member.report': `Report #{value}`, 'member.reviewer': `Review @{value}`,
  'verdict.pending': `Pending`, 'verdict.changes': `Changes`, 'verdict.pass': `Pass`, 'member.fault': `Fault`, 'member.filter': `View messages`,
  'member.tell': `Direct message`, 'member.revise': `Revise brief`, 'member.remove': `Remove member`, 'member.remove.confirm': `Remove @{value} from this round?`, 'member.remove.yes': `Remove`,
  'member.revise.label': `Replacement brief`, 'member.revise.save': `Save and redispatch`, 'member.revise.success': `New brief sent to @{value}.`, 'member.remove.success': `Removed @{value}.`,
  'members.empty': `No members match this filter`, 'members.showAll': `View all members`,
  'members.noWorkers': `No workers yet`, 'members.noWorkers.hint': `Create and save a team rule on the Whale Pod settings page, or ask the coordinator to add a member directly with swarm_assign.`, 'member.actions': `Member actions for @{value}`,
  'graph.hint': `Edges show communication and review relationships. Select a member node to filter messages.`, 'graph.empty': `No relationships to draw yet`, 'graph.relations': `Relationship counts`, 'graph.edge.count': `{value} interactions`,
  'composer.public': `Public post`, 'composer.direct': `Direct message`, 'composer.target': `Recipient`, 'composer.noTarget': `No active worker or verifier can receive a direct message.`,
  'composer.placeholder.public': `Speak to the Whale Pod. Mention @lead, @all, @member or @group`, 'composer.placeholder.direct': `Send only to the selected member; this will not appear on the public timeline`,
  'composer.mentions': `Quick mentions`, 'composer.send': `Post to Whale Pod`, 'composer.send.direct': `Send direct`, 'composer.sending': `Sending…`, 'composer.shortcut': `Ctrl / ⌘ + Enter to send; Enter for a new line`,
  'composer.public.success': `Message posted.`, 'composer.direct.success': `Direct message sent to @{value}.`,
  'composer.error': `Message was not sent`, 'composer.draftKept': `Your draft is preserved; you can retry it directly.`,
  'start.title': `Start a Whale Pod for this session`, 'start.hint': `Describe the objective. The coordinator takes over; matching rules also create their workers and independent verifiers.`,
  'start.label': `Whale Pod objective`, 'start.placeholder': `e.g. Add settings and a session Whale Pod workspace to this plugin, with tests and review`, 'start.action': `Start Whale Pod`, 'start.starting': `Starting…`, 'start.command': `You can also use /swarm <task> in the conversation composer.`,
  'start.auto': `Whale Pod started with automatic staffing.`, 'start.followup': `Whale Pod started with coordinator planning.`, 'start.success': `Whale Pod started.`, 'start.error': `Operation failed`, 'stop.success': `Whale Pod round stopped.`,
  'legacy.replay': `Replay`, 'legacy.play': `Play`, 'legacy.pause': `Pause`, 'legacy.exitReplay': `Exit replay`, 'legacy.follow': `Follow latest`, 'legacy.position': `Replay position`,
  'error.generic': `Whale Pod operation failed`, 'error.remoteMissing': `Remote service is unavailable. Make sure the Host plugin is enabled.`,
}

const CSS = `
.agy-swarm,.agy-swarm *{box-sizing:border-box}.agy-swarm{color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55;min-width:0}.agy-swarm button,.agy-swarm input,.agy-swarm textarea,.agy-swarm select{font:inherit}.agy-swarm button{color:inherit}.agy-swarm h1,.agy-swarm h2,.agy-swarm h3,.agy-swarm p{margin:0}.agy-swarm input,.agy-swarm textarea,.agy-swarm select{width:100%;min-width:0;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);padding:8px 10px;outline:none;transition:border-color .16s,box-shadow .16s}.agy-swarm input{min-height:36px}.agy-swarm textarea{resize:vertical;min-height:74px;line-height:1.55}.agy-swarm input:hover,.agy-swarm textarea:hover,.agy-swarm select:hover{border-color:var(--dsw-alias-border-l3)}.agy-swarm input:focus,.agy-swarm textarea:focus,.agy-swarm select:focus{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary) 18%,transparent)}.agy-swarm input[aria-invalid=true],.agy-swarm textarea[aria-invalid=true],.agy-swarm select[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}.agy-swarm button:focus-visible,.agy-swarm summary:focus-visible,.agy-swarm [tabindex]:focus-visible{outline:2px solid var(--dsw-alias-state-business-primary);outline-offset:2px}.agy-swarm button:disabled,.agy-swarm input:disabled,.agy-swarm textarea:disabled,.agy-swarm select:disabled{opacity:.48;cursor:not-allowed}.agy-sr{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}
.agy-btn{border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform);min-height:34px;padding:6px 11px;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-weight:500;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,transform .15s}.agy-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l3)}.agy-btn:active:not(:disabled){transform:translateY(1px)}.agy-btn.primary{background:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-on-color)}.agy-btn.primary:hover:not(:disabled){background:var(--dsw-alias-state-business-primary);filter:brightness(1.06)}.agy-btn.ghost{background:transparent;border-color:transparent;color:var(--dsw-alias-label-secondary)}.agy-btn.ghost:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}.agy-btn.danger{color:var(--dsw-alias-state-error-primary);background:transparent}.agy-btn.small{min-height:32px;padding:5px 9px;font-size:13px}.agy-btn.icon-only{width:34px;min-width:34px;padding:6px}.agy-icon{flex:none;display:block}.agy-spinner{width:13px;height:13px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:agy-spin .7s linear infinite}@keyframes agy-spin{to{transform:rotate(360deg)}}
.agy-badge{display:inline-flex;align-items:center;gap:4px;max-width:100%;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;padding:1px 7px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-module-platform);font-size:12px;line-height:18px;white-space:nowrap}.agy-badge.primary{color:var(--dsw-alias-state-business-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary) 40%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 8%,transparent)}.agy-badge.error{color:var(--dsw-alias-state-error-primary);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 38%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,transparent)}.agy-badge.neutral{color:var(--dsw-alias-label-tertiary)}
.agy-card{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-module-platform);min-width:0}.agy-field{display:flex;flex-direction:column;gap:5px;min-width:0}.agy-field-label{font-size:13px;font-weight:550;color:var(--dsw-alias-label-secondary)}.agy-field-hint{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}.agy-field-error{font-size:12px;color:var(--dsw-alias-state-error-primary)}.agy-keyword-wrap{display:flex;flex-direction:column;gap:6px}.agy-keyword-preview{display:flex;flex-wrap:wrap;gap:4px;min-height:0}.agy-keyword-preview:empty{display:none}.agy-keyword-chip{display:inline-flex;align-items:center;max-width:100%;padding:2px 7px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.5;overflow-wrap:anywhere}.agy-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.agy-field.full{grid-column:1/-1}.agy-empty{padding:30px 20px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:8px;color:var(--dsw-alias-label-secondary)}.agy-empty-icon{width:42px;height:42px;border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-interactive-bg-hover);display:grid;place-items:center;color:var(--dsw-alias-state-business-primary);margin-bottom:3px}.agy-empty-title{font-weight:600;color:var(--dsw-alias-label-primary);font-size:14px}.agy-empty-body{max-width:520px;font-size:13px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}.agy-alert{display:flex;align-items:flex-start;gap:9px;padding:10px 12px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 36%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,transparent);color:var(--dsw-alias-state-error-primary);border-radius:var(--dsw-radius-md,12px);overflow-wrap:anywhere}.agy-alert.neutral{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary)}.agy-alert-body{flex:1;min-width:0}.agy-alert-title{font-weight:600}.agy-alert-text{white-space:pre-wrap;font-size:13px}.agy-status{font-size:13px;color:var(--dsw-alias-state-business-primary)}
.agy-switch{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-width:36px;min-height:36px;margin:0;padding:8px 1px;border:0;background:transparent;color:inherit;cursor:pointer;user-select:none}.agy-switch-track{width:34px;height:20px;border-radius:999px;background:var(--dsw-alias-border-l3);padding:2px;transition:background .18s;flex:none}.agy-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-on-color);box-shadow:0 1px 3px color-mix(in srgb,var(--dsw-alias-label-primary) 18%,transparent);transition:transform .18s}.agy-switch[aria-checked=true] .agy-switch-track{background:var(--dsw-alias-state-business-primary)}.agy-switch[aria-checked=true] .agy-switch-thumb{transform:translateX(14px)}.agy-switch-label{font-weight:550}.agy-tabs{display:flex;align-items:center;gap:4px;min-width:0;overflow-x:auto;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-module-platform)}.agy-tab{border:0;background:transparent;border-radius:var(--dsw-radius-md,12px);padding:6px 12px;display:inline-flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap;min-height:32px}.agy-tab:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}.agy-tab[aria-selected=true]{background:var(--dsw-alias-interactive-bg-hover-solid);color:var(--dsw-alias-label-primary);font-weight:600;box-shadow:0 1px 3px color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent)}.agy-tab-count{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.agy-mode-row{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:34px;margin:0;padding:0 8px;border-radius:var(--dsw-radius-md,12px);color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}.agy-mode-row:hover{background:var(--dsw-alias-interactive-bg-hover)}.agy-mode-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:default}.agy-mode-row .agy-switch{min-width:34px;min-height:20px;padding:0;flex:none}.agy-mode-row .agy-switch:disabled{cursor:default;opacity:.6}
.agy-settings{padding:2px 0 76px;max-width:1080px}.agy-settings-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:18px}.agy-settings-title{font-size:20px;line-height:1.35;font-weight:650;letter-spacing:-.02em}.agy-settings-intro{color:var(--dsw-alias-label-secondary);margin-top:6px!important;max-width:700px}.agy-settings-stack{display:flex;flex-direction:column;gap:14px}.agy-general{padding:16px;display:grid;grid-template-columns:minmax(240px,1.2fr) minmax(220px,.8fr);gap:18px;align-items:center}.agy-toggle-row{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.agy-toggle-copy{min-width:0}.agy-toggle-title{font-weight:600}.agy-toggle-description{color:var(--dsw-alias-label-tertiary);font-size:13px;margin-top:3px!important}.agy-section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:10px 0}.agy-section-title-wrap{display:flex;align-items:center;gap:9px}.agy-section-title{font-size:15px;font-weight:650}.agy-section-subtitle{font-size:13px;color:var(--dsw-alias-label-tertiary)}.agy-rule{overflow:hidden}.agy-rule[data-disabled=true]{opacity:.74}.agy-rule-head{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);background:color-mix(in srgb,var(--dsw-alias-bg-module-platform) 80%,var(--dsw-alias-interactive-bg-hover))}.agy-rule-index{font-size:12px;letter-spacing:.08em;color:var(--dsw-alias-label-tertiary);text-transform:uppercase;min-width:54px}.agy-rule-name{flex:1;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.agy-rule-actions{display:flex;gap:2px}.agy-rule-body{padding:16px;display:flex;flex-direction:column;gap:16px}.agy-worker-area{display:flex;flex-direction:column;gap:10px}.agy-worker-list{display:flex;flex-direction:column;gap:10px}.agy-worker{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base);overflow:hidden}.agy-worker-head{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--dsw-alias-border-l1)}.agy-worker-avatar,.agy-avatar{display:grid;place-items:center;flex:none;border-radius:9px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 12%,transparent);color:var(--dsw-alias-state-business-primary);font-weight:700;text-transform:uppercase}.agy-worker-avatar{width:27px;height:27px;font-size:12px}.agy-worker-title{font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.agy-worker-route{font-size:12px;color:var(--dsw-alias-label-tertiary);max-width:36%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.agy-worker-body{padding:12px}.agy-savebar{position:sticky;bottom:12px;z-index:5;margin-top:16px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,16px);background:color-mix(in srgb,var(--dsw-alias-bg-module-platform) 92%,transparent);backdrop-filter:blur(16px);box-shadow:0 8px 30px color-mix(in srgb,var(--dsw-alias-label-primary) 13%,transparent);display:flex;align-items:center;gap:10px}.agy-savebar-state{flex:1;display:flex;align-items:center;gap:7px;color:var(--dsw-alias-label-secondary);font-size:13px}.agy-dirty-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}.agy-skeleton{border-radius:var(--dsw-radius-md,12px);background:linear-gradient(90deg,var(--dsw-alias-interactive-bg-hover),var(--dsw-alias-border-l1),var(--dsw-alias-interactive-bg-hover));background-size:200% 100%;animation:agy-shimmer 1.5s ease infinite;min-height:90px}@keyframes agy-shimmer{to{background-position:-200% 0}}
.agy-settings-actions{display:flex;gap:8px;flex-wrap:wrap}.agy-settings-loading{display:flex;align-items:center;justify-content:center;gap:9px;min-height:180px;color:var(--dsw-alias-label-secondary)}.agy-builder{padding:18px;display:flex;flex-direction:column;gap:18px;background:linear-gradient(145deg,color-mix(in srgb,var(--dsw-alias-state-business-primary) 5%,var(--dsw-alias-bg-module-platform)),var(--dsw-alias-bg-module-platform))}.agy-builder-head h2{font-size:16px;font-weight:650}.agy-builder-head p{margin-top:4px!important;color:var(--dsw-alias-label-secondary)}.agy-builder-step{display:flex;flex-direction:column;gap:9px}.agy-builder-step>h3,.agy-subsection-title{font-size:14px;font-weight:650}.agy-choice-group{border:0;padding:0;margin:0;min-width:0}.agy-choice-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-top:8px}.agy-choice-grid.templates{grid-template-columns:repeat(3,minmax(0,1fr))}.agy-choice-card{position:relative;text-align:left;display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;min-height:118px;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-alias-radius-md,6px);background:var(--dsw-alias-bg-base);cursor:pointer;transition:border-color .15s,background .15s,transform .15s}.agy-choice-card:hover{border-color:var(--dsw-alias-state-business-primary);transform:translateY(-1px)}.agy-choice-card[aria-pressed=true]{border-color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 8%,var(--dsw-alias-bg-base));box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary) 25%,transparent)}.agy-choice-title{font-weight:650;color:var(--dsw-alias-label-primary)}.agy-choice-title-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.agy-choice-description{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5}.agy-choice-keywords,.agy-template-roles{margin-top:auto;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}.agy-choice-check{position:absolute;right:9px;top:9px;width:17px;height:17px;display:grid;place-items:center;border:1px solid var(--dsw-alias-border-l2);border-radius:50%;font-size:12px;color:var(--dsw-alias-label-on-color)}.agy-choice-card[aria-pressed=true] .agy-choice-check{background:var(--dsw-alias-state-business-primary);border-color:var(--dsw-alias-state-business-primary)}.agy-choice-card.template .agy-choice-title{padding-right:18px}.agy-builder-footer{display:flex;justify-content:space-between;align-items:center;gap:14px;padding-top:2px}.agy-route-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.agy-catalog-status{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 32%,transparent);border-radius:var(--dsw-alias-radius-md,6px);color:var(--dsw-alias-state-error-primary);font-size:12px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 5%,transparent)}.agy-field-warning{font-size:12px;color:var(--dsw-alias-state-error-primary)}.agy-team-route{padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-alias-radius-md,6px);background:var(--dsw-alias-bg-base);display:flex;flex-direction:column;gap:12px}.agy-team-route-head{display:flex;align-items:center;justify-content:space-between;gap:12px}.agy-generated-match{display:flex;align-items:flex-start;gap:12px;padding:10px 12px;border-radius:var(--dsw-alias-radius-md,6px);background:var(--dsw-alias-interactive-bg-hover);font-size:12px;color:var(--dsw-alias-label-secondary)}.agy-generated-match>span{flex:none;font-weight:600}.agy-generated-match .agy-keyword-preview{flex:1}.agy-role-select,.agy-role-add{flex:none;width:150px}.agy-role-select select,.agy-role-add select{min-height:30px;padding:4px 8px;font-size:12px}.agy-worker-details>summary,.agy-advanced>summary{cursor:pointer;color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:550;padding:9px 11px;outline-offset:2px}.agy-worker-details{border-top:1px solid var(--dsw-alias-border-l1)}.agy-worker-details>summary{display:flex;justify-content:space-between;gap:10px}.agy-details-summary{font-weight:400;color:var(--dsw-alias-label-tertiary);font-size:12px}.agy-worker-details-body,.agy-advanced-body{padding:13px;display:flex;flex-direction:column;gap:14px;border-top:1px solid var(--dsw-alias-border-l1)}.agy-advanced{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-alias-radius-md,6px);background:var(--dsw-alias-bg-base)}.agy-worker-name{font-weight:650}.agy-status{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-state-business-primary);font-size:13px}.agy-alert-body ul{margin:6px 0 0;padding-left:18px}.agy-savebar-state .agy-dirty-dot{display:inline-block;margin-right:6px}
.agy-session{position:relative;display:block;height:auto;background:var(--dsw-alias-bg-base);overflow:visible}.agy-session-scroll{overflow:visible;overscroll-behavior:auto;padding:20px;scroll-behavior:auto}.agy-session-inner{max-width:1380px;margin:0 auto;display:flex;flex-direction:column;gap:14px;min-height:auto}.agy-hero{position:relative;overflow:hidden;padding:18px 20px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-module-platform)}.agy-hero:before{content:"";position:absolute;inset:0 auto 0 0;width:3px;background:var(--dsw-alias-state-business-primary)}.agy-hero-top{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.agy-eyebrow{font-size:11px;letter-spacing:.16em;color:var(--dsw-alias-state-business-primary);font-weight:700;margin-bottom:5px!important}.agy-title{font-size:20px;line-height:1.35;font-weight:650;letter-spacing:-.015em;overflow-wrap:anywhere;white-space:pre-wrap}.agy-objective-label{font-size:12px;color:var(--dsw-alias-label-tertiary);margin:12px 0 3px!important}.agy-objective{color:var(--dsw-alias-label-secondary);font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere}.agy-objective.clamped{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.agy-link{border:0;background:transparent;padding:0;color:var(--dsw-alias-state-business-primary);cursor:pointer;font-size:13px}.agy-link:hover{text-decoration:underline}.agy-stats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:16px}.agy-stat{padding:9px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base);min-width:0}.agy-stat-value{font-size:19px;font-weight:650;line-height:1.2;font-variant-numeric:tabular-nums}.agy-stat-label{font-size:12px;color:var(--dsw-alias-label-tertiary);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.agy-session-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px}.agy-live-note{font-size:12px;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center;gap:6px}.agy-live-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-business-primary)}.agy-confirm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:9px 11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 30%,transparent);border-radius:var(--dsw-radius-md,12px);color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 6%,transparent)}
.agy-filterbar{display:flex;align-items:flex-end;gap:10px;padding:12px}.agy-search{flex:1;position:relative;min-width:180px}.agy-search input{padding-left:32px}.agy-search-icon{position:absolute;left:10px;bottom:10px;color:var(--dsw-alias-label-tertiary);pointer-events:none}.agy-member-filter{width:210px;flex:none}.agy-filter-count{font-size:12px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;padding-bottom:9px}.agy-overview-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(310px,.75fr);gap:14px;align-items:start}.agy-panel{padding:14px}.agy-panel-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}.agy-panel-title{font-size:14px;font-weight:650;display:flex;align-items:center;gap:7px}.agy-panel-actions{display:flex;align-items:center;gap:8px}.agy-member-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.agy-member-grid.overview{grid-template-columns:1fr}.agy-member-card{padding:13px;display:flex;flex-direction:column;gap:10px;position:relative;min-width:0}.agy-member-card[data-state=killed]{opacity:.65}.agy-member-head{display:flex;align-items:flex-start;gap:9px}.agy-avatar{width:34px;height:34px;font-size:13px;border-radius:var(--dsw-radius-md,12px)}.agy-avatar.verifier{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary-bluish)}.agy-avatar.coordinator{background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-label-on-color)}.agy-avatar.monitor{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}.agy-member-identity{flex:1;min-width:0}.agy-member-name-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.agy-member-name{font-weight:650;overflow-wrap:anywhere}.agy-member-model{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}.agy-member-state{flex:none}.agy-member-brief{font-size:13px;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}.agy-member-brief.clamped{display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.agy-member-meta{display:flex;gap:5px;flex-wrap:wrap}.agy-member-report{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1);font-size:12px;color:var(--dsw-alias-label-tertiary)}.agy-member-fault{padding:8px 9px;border-radius:var(--dsw-radius-md,12px);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 7%,transparent);color:var(--dsw-alias-state-error-primary);font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}.agy-member-actions{display:flex;gap:5px;flex-wrap:wrap;margin-top:auto}.agy-member-path{font:11px ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}.agy-edit-box{display:flex;flex-direction:column;gap:8px}.agy-edit-actions{display:flex;justify-content:flex-end;gap:6px}
.agy-timeline{display:flex;flex-direction:column;gap:0;position:relative}.agy-post{display:grid;grid-template-columns:34px minmax(0,1fr);gap:10px;position:relative;padding:0 0 16px;outline:none}.agy-post:not(:last-child):before{content:"";position:absolute;left:16px;top:37px;bottom:0;width:1px;background:var(--dsw-alias-border-l1)}.agy-post-body{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform);padding:10px 12px;min-width:0}.agy-post[data-highlight=true] .agy-post-body{border-color:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary) 12%,transparent)}.agy-post-head{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.agy-post-author{font-weight:650;overflow-wrap:anywhere}.agy-post-no{font:10px ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--dsw-alias-label-tertiary)}.agy-post-time{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}.agy-post-recipients{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:5px;font-size:11px;color:var(--dsw-alias-label-tertiary)}.agy-recipient{border:0;background:transparent;padding:0;color:var(--dsw-alias-state-business-primary);cursor:pointer}.agy-post-text{font-size:13px;line-height:1.65;color:var(--dsw-alias-label-primary);white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px!important}.agy-post-text mark{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 20%,transparent);color:inherit;border-radius:2px;padding:0 1px}.agy-show-more{display:flex;justify-content:center;margin-bottom:14px}
.agy-graph-card{padding:14px;overflow:hidden}.agy-graph-scroll{overflow:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base)}.agy-graph{display:block;width:100%;min-width:680px;height:auto;max-height:560px}.agy-graph-edge{fill:none;stroke:var(--dsw-alias-border-l3);stroke-width:1.4;opacity:.72}.agy-graph-edge.review{stroke:var(--dsw-alias-state-business-primary);stroke-dasharray:5 4}.agy-graph-edge-label{font-size:11px;fill:var(--dsw-alias-label-tertiary);paint-order:stroke;stroke:var(--dsw-alias-bg-base);stroke-width:4px}.agy-graph-node{cursor:pointer;outline:none}.agy-legacy-graph-node rect{fill:var(--dsw-alias-bg-module-platform);stroke:var(--dsw-alias-border-l2);stroke-width:1}.agy-legacy-graph-node:hover rect,.agy-legacy-graph-node:focus-visible rect{stroke:var(--dsw-alias-state-business-primary);stroke-width:2}.agy-legacy-graph-node[data-role=coordinator] rect{stroke:var(--dsw-alias-state-business-primary)}.agy-graph-node[data-state=killed]{opacity:.5}.agy-graph-name{font-size:13px;font-weight:650;fill:var(--dsw-alias-label-primary)}.agy-graph-role{font-size:11px;fill:var(--dsw-alias-label-tertiary)}.agy-graph-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-tertiary);margin-top:10px}.agy-relations{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:12px 0 0;padding:0;list-style:none}.agy-relation{padding:7px 9px;background:var(--dsw-alias-bg-base);border-radius:var(--dsw-radius-md,12px);font-size:12px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.agy-composer-wrap{flex:none;border-top:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-module-platform);padding:12px 20px}.agy-composer{max-width:1380px;margin:0 auto}.agy-composer-top{display:flex;align-items:center;gap:10px;margin-bottom:8px}.agy-segmented{display:inline-flex;padding:2px;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1)}.agy-segment{border:0;background:transparent;color:var(--dsw-alias-label-secondary);border-radius:calc(var(--dsw-radius-md,12px) - 2px);padding:4px 9px;cursor:pointer;font-size:13px}.agy-segment[aria-pressed=true]{background:var(--dsw-alias-interactive-bg-hover-solid);color:var(--dsw-alias-label-primary);font-weight:600}.agy-target{width:230px}.agy-target input,.agy-target select{min-height:30px;padding:4px 8px;font-size:13px}.agy-mentions{display:flex;align-items:center;gap:5px;flex-wrap:wrap;margin-bottom:8px}.agy-mentions-label{font-size:12px;color:var(--dsw-alias-label-tertiary);margin-right:2px}.agy-mention{border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-state-business-primary);padding:1px 7px;font-size:12px;cursor:pointer}.agy-mention:hover{background:var(--dsw-alias-interactive-bg-hover)}.agy-composer-input{display:flex;align-items:flex-end;gap:9px}.agy-composer-input textarea{min-height:66px;max-height:180px;background:var(--dsw-alias-bg-base)}.agy-composer-send{margin-bottom:1px}.agy-composer-foot{display:flex;justify-content:space-between;gap:12px;font-size:11px;color:var(--dsw-alias-label-tertiary);margin-top:5px}.agy-start{height:100%;overflow:auto;padding:30px 20px;background:var(--dsw-alias-bg-base)}.agy-start-card{max-width:720px;margin:6vh auto 0;padding:28px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-module-platform)}.agy-start-icon{width:48px;height:48px;border-radius:15px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 11%,transparent);color:var(--dsw-alias-state-business-primary);display:grid;place-items:center;margin-bottom:16px}.agy-start-title{font-size:22px;line-height:1.35;font-weight:650;letter-spacing:-.02em}.agy-start-hint{color:var(--dsw-alias-label-secondary);margin:8px 0 20px!important}.agy-start-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px}.agy-start-command{font-size:12px;color:var(--dsw-alias-label-tertiary)}
.agy-compact{max-height:520px;overflow:auto;padding:12px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-base);min-width:320px}.agy-compact-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px}.agy-compact-title{font-size:14px;font-weight:650;overflow-wrap:anywhere}.agy-compact-objective{font-size:12px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}.agy-compact .agy-tabs{margin-bottom:10px}.agy-compact .agy-filterbar{padding:0 0 10px;flex-wrap:wrap}.agy-compact .agy-member-filter{width:150px}.agy-compact .agy-member-grid{grid-template-columns:1fr}.agy-compact .agy-post-text{font-size:12px}.agy-compact .agy-graph{min-width:580px}.agy-replay{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:10px;padding:8px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform)}.agy-replay input{padding:0;min-height:0;box-shadow:none;border:0;background:transparent;flex:1;min-width:100px}.agy-command{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--dsw-alias-label-secondary)}
.agy-error-summary{margin:4px 0 0;padding-left:18px}.agy-error-link{border:0;background:transparent;padding:2px 0;text-align:left;color:inherit;text-decoration:underline;cursor:pointer;overflow-wrap:anywhere}.agy-settings-intro,.agy-choice-title,.agy-choice-description,.agy-choice-keywords,.agy-template-roles,.agy-builder-head,.agy-team-route,.agy-role-reset,.agy-worker-model,.agy-field-warning{overflow-wrap:anywhere;word-break:break-word;min-width:0}.agy-role-reset{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.agy-route-fields,.agy-route-fields>.agy-field{min-width:0}
 /* Settings layout refinements: stable action groups, intrinsic grids and consistent focus targets. */
.agy-settings{width:100%;margin:0 auto;padding:4px 0 28px}.agy-settings-head>div:first-child{min-width:0}.agy-settings-actions{align-items:center;justify-content:flex-end;flex:none}.agy-general{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:16px 18px}.agy-general .agy-toggle-copy{flex:1}.agy-general>.agy-switch{flex:none}.agy-builder{background:var(--dsw-alias-bg-module-platform);border-top:2px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 55%,transparent)}.agy-choice-grid{grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}.agy-choice-grid.templates{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.agy-choice-card{min-height:126px;padding:13px;border-radius:var(--dsw-radius-md,12px)}.agy-choice-card[aria-checked=true]{border-color:var(--dsw-alias-state-business-primary);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 8%,var(--dsw-alias-bg-base));box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-state-business-primary) 25%,transparent)}.agy-choice-card:not(.template) .agy-choice-title{padding-right:22px}.agy-choice-description{font-size:13px}.agy-choice-keywords,.agy-template-roles{font-size:12px;line-height:1.5}.agy-rule-head{justify-content:space-between;flex-wrap:wrap;gap:10px 16px}.agy-rule-heading{display:flex;align-items:center;gap:10px;flex:1;min-width:0}.agy-rule-heading .agy-badge{flex:none}.agy-rule-controls{display:flex;align-items:center;gap:8px;flex:none}.agy-rule-actions{gap:3px;padding-left:8px;border-left:1px solid var(--dsw-alias-border-l1)}.agy-rule-name{font-size:14px}.agy-worker-head{display:grid;grid-template-columns:28px minmax(0,1fr) minmax(150px,190px) 34px;grid-template-areas:"avatar identity role action";align-items:center;gap:10px}.agy-worker-head>.agy-worker-avatar{grid-area:avatar}.agy-worker-head>.agy-worker-identity{grid-area:identity}.agy-worker-head>.agy-role-select{grid-area:role;width:100%;max-width:100%;min-width:0}.agy-worker-head>.agy-btn{grid-area:action}.agy-advanced>summary,.agy-worker-details>summary{list-style:none;cursor:pointer}.agy-advanced>summary::-webkit-details-marker,.agy-worker-details>summary::-webkit-details-marker{display:none}.agy-worker-details>summary{gap:8px}.agy-worker-details>summary>.agy-details-summary{flex:1}.agy-advanced>summary:after,.agy-worker-details>summary:after{content:"›";margin-left:auto;color:var(--dsw-alias-label-tertiary);font-size:18px;line-height:1;transform:rotate(0deg);transition:transform .16s}.agy-advanced[open]>summary:after,.agy-worker-details[open]>summary:after{transform:rotate(90deg)}.agy-route-fields{grid-template-columns:repeat(auto-fit,minmax(190px,1fr))}.agy-alert{flex-wrap:wrap}.agy-alert-body{flex:1 1 240px;min-width:0}.agy-alert>.agy-btn{margin-left:auto;flex:none}.agy-catalog-status{flex-wrap:wrap}.agy-catalog-status>.agy-btn{flex:none}.agy-generated-match{align-items:flex-start}.agy-section-head{flex-wrap:wrap}.agy-role-add{max-width:100%}.agy-error-link{min-height:32px}.agy-savebar{gap:12px}.agy-savebar-state{min-width:0;flex-wrap:wrap}
 /* Final IA and overflow guards: one action bar, collapsible rule summaries and contained intrinsic content. */
 .agy-settings{max-width:1080px;padding-bottom:88px}.agy-settings,.agy-settings-stack,.agy-builder,.agy-builder-step,.agy-rule,.agy-rule-body,.agy-session-inner,.agy-panel,.agy-member-card{min-width:0;max-width:100%}.agy-settings-inline-status{display:flex;align-items:center;gap:8px;color:var(--dsw-alias-label-secondary);font-size:13px;padding:0 2px}.agy-rule>summary.agy-rule-head{list-style:none;cursor:pointer;border-bottom-color:transparent}.agy-rule>summary.agy-rule-head::-webkit-details-marker{display:none}.agy-rule>summary.agy-rule-head::before{content:"▾";flex:none;color:var(--dsw-alias-label-tertiary);transition:transform .15s}.agy-rule:not([open])>summary.agy-rule-head::before{transform:rotate(-90deg)}.agy-rule[open]>summary.agy-rule-head{border-bottom-color:var(--dsw-alias-border-l1)}.agy-rule-title-block{flex:1;min-width:0}.agy-rule-title-row{display:flex;align-items:center;gap:8px;min-width:0}.agy-rule-title-row .agy-rule-name{flex:0 1 auto}.agy-rule-summary{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;min-width:0;margin-top:4px;font-size:12px;color:var(--dsw-alias-label-tertiary)}.agy-rule-route{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.agy-rule-actions{flex-wrap:wrap}.agy-role-select,.agy-role-select select,.agy-route-fields select,.agy-route-fields input:not([type=checkbox]){max-width:100%;min-width:0;box-sizing:border-box}.agy-role-select select,.agy-route-fields select,.agy-route-fields input:not([type=checkbox]){width:100%}.agy-savebar{position:sticky;bottom:0;z-index:4;display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:100%;min-width:0;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);background:var(--dsw-alias-bg-module-platform);box-shadow:0 -8px 24px color-mix(in srgb,var(--dsw-alias-bg-base) 88%,transparent)}.agy-savebar-state{min-width:0;overflow-wrap:anywhere}.agy-member-name-row{min-width:0}.agy-member-name{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;overflow-wrap:normal}.agy-member-model{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;overflow-wrap:normal}.agy-member-meta,.agy-member-actions{min-width:0;max-width:100%;flex-wrap:wrap}.agy-member-meta .agy-badge{min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis}.agy-member-actions{gap:6px}.agy-hero-actions{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap;min-width:0}.agy-graph-scroll{max-width:100%;overflow-x:hidden}.agy-graph,.agy-compact .agy-graph{min-width:0;max-width:none}.agy-confirm{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;max-width:100%}.agy-confirm>span{flex:1;min-width:180px;overflow-wrap:anywhere}.agy-composer-wrap .agy-alert{margin-top:8px}
@media(max-width:1000px){.agy-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.agy-overview-grid{grid-template-columns:1fr}.agy-member-grid.overview{grid-template-columns:repeat(2,minmax(0,1fr))}.agy-general{grid-template-columns:1fr}.agy-choice-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.agy-choice-grid.templates{grid-template-columns:repeat(2,minmax(0,1fr))}.agy-session-scroll{padding:14px}.agy-composer-wrap{padding:10px 14px}}
@media(max-width:680px){.agy-settings{padding-bottom:140px}.agy-rule-summary{align-items:flex-start;flex-direction:column;gap:2px}.agy-rule-route{white-space:normal;overflow-wrap:anywhere}.agy-savebar{padding:10px 12px}.agy-hero-actions{justify-content:flex-start}.agy-confirm>span{flex-basis:100%;min-width:0}.agy-form-grid,.agy-route-fields,.agy-member-grid,.agy-member-grid.overview,.agy-relations,.agy-choice-grid,.agy-choice-grid.templates{grid-template-columns:1fr}.agy-settings-head,.agy-hero-top,.agy-session-toolbar,.agy-start-actions{align-items:stretch;flex-direction:column}.agy-settings-head{gap:12px;margin-bottom:14px}.agy-settings-title{font-size:18px}.agy-settings-intro{font-size:13px}.agy-settings-head>.agy-settings-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%}.agy-settings-head>.agy-settings-actions .agy-btn{width:100%}.agy-builder,.agy-general,.agy-rule-body{padding:12px}.agy-general{gap:14px}.agy-choice-card{min-height:0}.agy-builder-footer,.agy-team-route-head{align-items:stretch;flex-direction:column}.agy-builder-footer .agy-btn,.agy-team-route-head .agy-btn,.agy-settings-actions .agy-btn{white-space:normal;min-width:0}.agy-builder-footer .agy-btn,.agy-team-route-head .agy-btn{width:100%}.agy-compact{min-width:0}.agy-rule-head{align-items:flex-start;padding:12px}.agy-rule-heading{flex-basis:100%;flex-wrap:wrap;gap:7px 9px}.agy-rule-index{min-width:0}.agy-rule-name{flex:1 1 160px;white-space:normal;overflow-wrap:anywhere}.agy-rule-controls{width:100%;justify-content:space-between}.agy-rule-actions{margin-left:auto}.agy-worker-head{grid-template-columns:28px minmax(0,1fr) 34px;grid-template-areas:"avatar identity action" "role role role";align-items:start;padding:10px}.agy-role-select select{min-height:38px}.agy-worker-details>summary>.agy-details-summary{display:none}.agy-generated-match{flex-direction:column}.agy-section-head>.agy-btn,.agy-section-head>.agy-role-add{width:100%}.agy-role-reset{align-items:stretch;flex-direction:column}.agy-role-reset .agy-btn{width:100%}.agy-catalog-status{align-items:flex-start;flex-direction:column}.agy-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.agy-filterbar{flex-wrap:wrap}.agy-search{flex-basis:100%}.agy-member-filter{flex:1;width:auto}.agy-filter-count{padding-bottom:9px}.agy-composer-input{align-items:stretch;flex-direction:column}.agy-composer-send{align-self:flex-end}.agy-composer-foot{flex-direction:column;gap:2px}.agy-target{width:100%}.agy-composer-top{flex-wrap:wrap}.agy-title{font-size:17px}.agy-start-card{padding:20px;margin-top:2vh}.agy-savebar{bottom:8px;flex-wrap:wrap;padding:10px 12px}.agy-savebar-state{flex-basis:100%}.agy-savebar>.agy-settings-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));width:100%}.agy-savebar>.agy-settings-actions .agy-btn{width:100%}}
.agy-session-entry-hint{margin-top:6px!important;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.55;overflow-wrap:anywhere}.agy-session-guidance{display:flex;align-items:flex-start;gap:4px 12px;flex-wrap:wrap;min-width:0;margin-top:9px;padding:8px 10px;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base);font-size:12px}.agy-session-guidance>strong{color:var(--dsw-alias-state-business-primary);white-space:nowrap}.agy-session-guidance>span{min-width:0;flex:1;overflow-wrap:anywhere}.agy-member-activity{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:6px 9px;min-width:0;padding:8px 10px;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base)}.agy-member-activity-link{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}.agy-member-activity-empty{min-width:0;color:var(--dsw-alias-label-tertiary);font-size:12px}.agy-member-activity-time{color:var(--dsw-alias-label-tertiary);font-size:11px;white-space:nowrap}.agy-timeline,.agy-post{min-width:0}
@media(max-width:680px){.agy-member-activity{grid-template-columns:minmax(0,1fr) auto}.agy-member-activity>.agy-field-label{grid-column:1/-1}.agy-member-activity-time{font-size:9px}.agy-tabs{width:100%}.agy-tab{flex:1;min-width:0;justify-content:center;padding:6px 7px}.agy-tabs .agy-icon{display:none}}
/* 会话视图：浅米色页面、白色单列卡片流，组件色全部来自 DSH 主题 token。 */
.agy-avatar{display:inline-block;flex:0 0 auto;overflow:hidden;border-radius:7px;vertical-align:middle;background:var(--dsw-alias-label-primary)}
.agy-avatar>svg{display:block;width:100%;height:100%;shape-rendering:crispEdges}
.agy-avatar.is-exited{filter:grayscale(1);opacity:.62;border:1px dashed var(--dsw-alias-border-l1);border-radius:7px}
.agy-session{position:relative;height:auto;max-width:none;margin:0;padding:0;background:var(--dsw-alias-bg-base);overflow:visible}
.agy-session-scroll{height:auto;overflow:visible;overscroll-behavior:auto;scroll-behavior:auto}
.agy-session-inner{display:flex;flex-direction:column;width:100%;max-width:1000px;min-height:auto;margin:0 auto}
.agy-session-toolbar{position:sticky;top:0;z-index:12;display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:58px;padding:0 24px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.agy-session-toolbar .agy-tabs{display:flex;align-self:stretch;gap:26px;min-width:0;margin:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}
.agy-session-toolbar .agy-tab{position:relative;align-self:stretch;min-height:56px;padding:0 1px;border:0;border-bottom:2px solid transparent;border-radius:0;background:transparent;box-shadow:none;color:var(--dsw-alias-label-secondary);font-weight:500}
.agy-session-toolbar .agy-tab:hover{background:transparent;color:var(--dsw-alias-label-primary)}
.agy-session-toolbar .agy-tab.is-active{border-bottom-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary);font-weight:700}
.agy-session-toolbar .agy-tab-count{min-width:19px;padding:1px 5px;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:600}
.agy-live-note{display:inline-flex;flex:0 0 auto;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:13px;white-space:nowrap}
.agy-live-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.agy-live-note.is-live{color:var(--dsw-alias-label-primary)}
.agy-live-note.is-live .agy-live-dot{background:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}
.agy-session-content{flex:1;margin:0 20px 20px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform);overflow:visible}
.agy-session-content>.agy-alert,.agy-session-content>.agy-status{margin:16px 20px 0}
.agy-overview{padding:28px}
.agy-goal-section{padding-bottom:24px}
.agy-goal-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
.agy-section-kicker{margin:0 0 8px;color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:600;letter-spacing:.08em}
.agy-overview .agy-title{margin:0;color:var(--dsw-alias-label-primary);font-size:26px;font-weight:700;line-height:1.35;overflow-wrap:anywhere}
.agy-overview .agy-objective{max-width:780px;margin:12px 0 0;color:var(--dsw-alias-label-secondary);font-size:14px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
.agy-overview .agy-objective.clamped{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.agy-link{padding:0;border:0;background:transparent;color:var(--dsw-alias-state-business-primary);cursor:pointer;font:inherit}
.agy-overview-next{margin:12px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px}
.agy-goal-section .agy-confirm{margin-top:14px}
.agy-completion{margin:0 0 28px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 22%,var(--dsw-alias-border-l1));border-radius:var(--dsw-radius-md,12px);background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 5%,var(--dsw-alias-bg-module-platform));overflow:hidden}
.agy-completion>summary{display:flex;align-items:center;gap:9px;padding:13px 16px;cursor:pointer;list-style:none;color:var(--dsw-alias-label-primary);font-size:14px}
.agy-completion>summary::-webkit-details-marker,.agy-exited-group>summary::-webkit-details-marker{display:none}
.agy-completion>summary>svg{margin-left:auto;transition:transform .16s}
.agy-completion[open]>summary>svg{transform:rotate(180deg)}
.agy-completion-check{display:grid;width:20px;height:20px;place-items:center;border-radius:50%;background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-bg-module-platform);font-size:13px}
.agy-completion-details{padding:0 16px 12px 45px;color:var(--dsw-alias-label-secondary);font-size:13px}
.agy-completion-details>div{display:flex;justify-content:space-between;gap:12px;padding:5px 0}
.agy-overview-section{margin-top:26px}
.agy-section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.agy-section-head h2{margin:0;color:var(--dsw-alias-label-primary);font-size:15px;font-weight:650}
.agy-workline-list{display:grid;gap:10px}
.agy-workline-card{border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform);overflow:hidden}
.agy-workline-main{display:grid;grid-template-columns:8px 32px minmax(0,1fr) auto 104px 28px;align-items:center;gap:12px;padding:14px}
.agy-workline-dot{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-label-secondary)}
.agy-workline-card[data-state="working"] .agy-workline-dot{background:var(--dsw-alias-state-business-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary) 14%,transparent)}
.agy-workline-card.is-complete .agy-workline-dot{background:var(--dsw-alias-state-business-primary)}
.agy-workline-copy{min-width:0}
.agy-workline-title{overflow:hidden;color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600;text-overflow:ellipsis;white-space:nowrap}
.agy-workline-acceptance{margin-top:5px;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:13px;text-overflow:ellipsis;white-space:nowrap}
.agy-workline-progress{display:flex;align-items:center;gap:7px;color:var(--dsw-alias-label-secondary);font-size:12px;font-variant-numeric:tabular-nums}
.agy-workline-progress-track{width:64px;height:5px;border-radius:5px;background:var(--dsw-alias-interactive-bg-hover);overflow:hidden}
.agy-workline-progress-track>span{display:block;height:100%;border-radius:inherit;background:var(--dsw-alias-state-business-primary)}
.agy-workline-expand{display:inline-grid;min-width:28px;min-height:28px;place-items:center;padding:4px;overflow:hidden}
.agy-workline-expand>span:last-child:not(.agy-icon){display:none}
.agy-workline-expand[aria-expanded="true"] svg{transform:rotate(180deg)}
.agy-workline-details{padding:12px 16px 14px 66px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}
.agy-workline-details p{margin:0 0 8px;white-space:pre-wrap;overflow-wrap:anywhere}
.agy-team-card{display:flex;align-items:center;gap:14px;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform)}
.agy-team-copy{min-width:0;flex:1}
.agy-team-name{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:650}
.agy-team-copy p{margin:5px 0 0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.55;overflow-wrap:anywhere}
.agy-team-stats{display:flex;flex-direction:column;align-items:flex-end;color:var(--dsw-alias-label-secondary);font-size:12px}
.agy-team-stats strong{color:var(--dsw-alias-state-business-primary);font-size:18px;font-variant-numeric:tabular-nums}
.agy-discussion-panel{padding:0 28px 22px}
.agy-discussion-panel>.agy-filterbar{position:sticky;top:var(--agy-sticky-tabs,58px);z-index:4;display:flex;align-items:center;gap:10px;margin:0;padding:18px 0 14px;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);border-radius:0;background:var(--dsw-alias-bg-module-platform);box-shadow:none}
.agy-discussion-panel .agy-search{flex:1;min-width:0;margin:0}
.agy-discussion-panel .agy-search>input{width:100%;min-height:36px;padding-left:34px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.agy-discussion-panel .agy-search-icon{left:11px}
.agy-member-filter{flex:0 0 158px}
.agy-member-filter select{width:100%;min-height:36px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary)}
.agy-filter-count{flex:0 0 auto;color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}
.agy-discussion-list{display:block}
.agy-post,.agy-post.agy-panel{position:relative;margin:0;padding:22px 0;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);border-radius:0;background:transparent;box-shadow:none;outline:none}
.agy-post:last-child{border-bottom:0}
.agy-post.is-highlight{background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 7%,transparent);box-shadow:-3px 0 0 var(--dsw-alias-state-business-primary)}
.agy-post-head{display:grid;grid-template-columns:32px minmax(0,1fr) auto;align-items:center;gap:11px;min-width:0}
.agy-post-route{display:flex;align-items:center;flex-wrap:wrap;gap:5px;min-width:0;font-size:14px}
.agy-post-author{overflow:hidden;color:var(--dsw-alias-label-primary);font-weight:700;text-overflow:ellipsis;white-space:nowrap}
.agy-post-arrow{color:var(--dsw-alias-label-secondary)}
.agy-post-recipient button{max-width:180px;padding:0;border:0;background:transparent;color:var(--dsw-alias-state-business-primary);cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agy-post-recipient button:hover{text-decoration:underline}
.agy-post-id{color:var(--dsw-alias-label-secondary);font-size:12px;font-variant-numeric:tabular-nums;white-space:nowrap}
.agy-post-body{margin:12px 0 0 43px;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.72;overflow-wrap:anywhere}
.agy-post-body p{margin:0 0 10px;white-space:pre-wrap}
.agy-post-body p:last-child{margin-bottom:0}
.agy-post-body blockquote{margin:10px 0;padding:10px 12px;border-left:3px solid var(--dsw-alias-border-l1);border-radius:0 7px 7px 0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary)}
.agy-post-body blockquote p{margin:0}
.agy-post-body ul{display:grid;gap:5px;margin:8px 0;padding:0;list-style:none}
.agy-post-body li{position:relative;padding-left:16px}
.agy-post-body li::before{position:absolute;left:2px;content:"•";color:var(--dsw-alias-label-secondary)}
.agy-inline-code{padding:2px 5px;border-radius:4px;background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-mono,monospace);font-size:.9em;white-space:break-spaces}
.agy-post-expand{margin-top:9px;font-size:13px}
.agy-mark{border-radius:2px;background:color-mix(in srgb,var(--dsw-alias-state-business-primary) 20%,transparent);color:inherit}
.agy-timeline-tail{display:flex;align-items:center;justify-content:center;gap:12px;padding:16px 0 0;color:var(--dsw-alias-label-secondary);font-size:12px}
.agy-latest-button{position:fixed;right:28px;bottom:32px;z-index:8;display:flex;align-items:center;gap:8px;min-height:36px;padding:7px 13px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary) 30%,var(--dsw-alias-border-l1));border-radius:var(--dsw-radius-xl,20px);background:var(--dsw-alias-bg-module-platform);box-shadow:0 5px 18px color-mix(in srgb,var(--dsw-alias-label-primary) 12%,transparent);color:var(--dsw-alias-state-business-primary);cursor:pointer;font-size:13px;font-weight:600}
.agy-unread-badge{display:grid;min-width:18px;height:18px;place-items:center;padding:0 5px;border-radius:9px;background:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-bg-module-platform);font-size:11px}
.agy-member-directory{padding:22px 28px}
.agy-member-searchbar{display:flex;align-items:center;gap:10px;margin-bottom:20px}
.agy-member-searchbar .agy-search{flex:1;min-width:0;margin:0}
.agy-member-searchbar .agy-search>input{width:100%;min-height:38px;padding-left:34px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.agy-member-grid.directory-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:0}
.agy-member-card.agy-directory-card{display:block;padding:17px 2px;border:0;border-bottom:1px solid var(--dsw-alias-border-l1);border-radius:0;background:transparent;box-shadow:none}
.agy-member-card.agy-directory-card.is-coordinator{margin-bottom:16px;padding:20px;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-base)}
.agy-directory-card .agy-member-head{display:grid;grid-template-columns:minmax(0,1fr) auto 28px;align-items:center;gap:12px}
.agy-member-identity{display:flex;flex:1;align-items:center;gap:12px;min-width:0}
.agy-member-copy{min-width:0}
.agy-member-name{display:flex;align-items:center;flex-wrap:wrap;gap:7px;color:var(--dsw-alias-label-primary);font-size:14px;font-weight:650}
.agy-member-role{color:var(--dsw-alias-label-secondary);font-size:13px;font-weight:500}
.agy-member-summary{margin-top:5px;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:13px;text-overflow:ellipsis;white-space:nowrap}
.agy-member-side{display:flex;flex-direction:column;align-items:flex-end;gap:5px;min-width:0}
.agy-member-model{max-width:230px;overflow:hidden;color:var(--dsw-alias-label-secondary);font-family:var(--dsw-font-mono,monospace);font-size:12px;text-overflow:ellipsis;white-space:nowrap}
.agy-member-activity{color:var(--dsw-alias-label-secondary);font-size:12px}
.agy-member-expand{display:inline-grid;min-width:28px;min-height:28px;place-items:center;padding:4px;overflow:hidden;font-size:0}
.agy-member-expand>span:last-child:not(.agy-icon){display:none}
.agy-member-expand[aria-expanded="true"] svg{transform:rotate(180deg)}
.agy-member-details{display:grid;gap:12px;margin-top:16px;padding:14px;border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-base)}
.agy-member-details h3{margin:0 0 5px;color:var(--dsw-alias-label-primary);font-size:13px}
.agy-member-details p{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
.agy-member-actions{display:flex;flex-wrap:wrap;gap:7px}
.agy-exited-group{margin-top:18px;border-top:1px solid var(--dsw-alias-border-l1)}
.agy-exited-group>summary{display:flex;align-items:center;gap:7px;padding:16px 2px 8px;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:13px;list-style:none}
.agy-exited-group[open]>summary>svg{transform:rotate(180deg)}
.agy-exited-group .agy-member-card{opacity:.8}
.agy-graph-view{padding:20px 24px 24px}
.agy-graph-card{position:relative;border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-module-platform);overflow:hidden}
.agy-replay-player{display:flex;align-items:center;gap:7px;padding:12px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.agy-replay-player .agy-btn{min-width:30px;padding:5px}
.agy-replay-player .agy-btn>span:last-child:not(.agy-icon){display:none}
.agy-replay-range{flex:1;min-width:80px;height:4px;margin:0 7px;accent-color:var(--dsw-alias-label-primary);cursor:pointer}
.agy-replay-live,.agy-replay-player>.agy-live-note{display:flex;align-items:center;gap:5px;margin-left:6px;color:var(--dsw-alias-label-secondary);font-size:12px;white-space:nowrap}
.agy-replay-live.is-live,.agy-replay-player>.agy-live-note.is-live{color:var(--dsw-alias-state-business-primary)}
.agy-replay-status-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.agy-replay-status{color:var(--dsw-alias-label-secondary);font-size:12px;font-variant-numeric:tabular-nums}
.agy-graph-modes{display:flex;padding:2px;border-radius:7px;background:var(--dsw-alias-bg-base)}
.agy-graph-modes .agy-btn{border:0;box-shadow:none}
.agy-graph-modes .agy-btn.is-active{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}
.agy-replay-options{display:flex;align-items:center;gap:9px;padding:9px 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.agy-replay-options label{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-label-secondary);font-size:12px}
.agy-replay-options select{min-height:28px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);font-size:12px}
.agy-graph-canvas{position:relative;max-height:650px;overflow:auto;background:var(--dsw-alias-bg-module-platform)}
.agy-honeycomb{display:block;margin:0 auto;max-width:none;transition:width .15s}
.agy-graph-tools{position:absolute;right:12px;top:12px;z-index:3;display:flex;gap:3px;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:color-mix(in srgb,var(--dsw-alias-bg-module-platform) 92%,transparent)}
.agy-graph-tools .agy-btn{min-width:28px;padding:4px}
.agy-graph-tools .agy-btn>span:last-child:not(.agy-icon){display:none}
.agy-graph-node{cursor:pointer;outline:none}
.agy-graph-node .agy-hex-surface{fill:var(--dsw-alias-bg-module-platform);stroke:var(--dsw-alias-border-l1);stroke-width:1.5;vector-effect:non-scaling-stroke}
.agy-graph-node:hover .agy-hex-surface,.agy-graph-node:focus .agy-hex-surface{stroke:var(--dsw-alias-state-business-primary);stroke-width:2}
.agy-graph-node.is-complete .agy-hex-surface{stroke:var(--dsw-alias-state-business-primary);fill:color-mix(in srgb,var(--dsw-alias-state-business-primary) 4%,var(--dsw-alias-bg-module-platform))}
.agy-hex-title{fill:var(--dsw-alias-label-primary);font-size:14px;font-weight:650;text-anchor:middle}
.agy-hex-progress{fill:var(--dsw-alias-label-secondary);font-size:12px;text-anchor:middle}
.agy-hex-avatar-grid{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:5px;width:100%;height:100%}
.agy-hex-avatar-grid .agy-avatar{border-radius:5px}
.agy-graph-edge{fill:none;stroke:var(--dsw-alias-border-l1);stroke-width:1.5;vector-effect:non-scaling-stroke}
.agy-graph-edge.is-complete{stroke:var(--dsw-alias-state-business-primary)}
.agy-graph-edge.is-fresh{stroke-width:2.5}
.agy-graph-edge.kind-waiting{stroke-dasharray:5 5}
.agy-graph-legend{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:20px;padding:11px 14px;border-top:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-size:12px}
.agy-graph-legend>span{display:flex;align-items:center;gap:6px}
.agy-legend-line{display:inline-block;width:25px;height:0;border-top:2px solid var(--dsw-alias-label-secondary)}
.agy-legend-line.is-done{border-color:var(--dsw-alias-state-business-primary)}
.agy-legend-line.is-fresh{border-top-width:3px}
.agy-legend-line.is-waiting{border-top-style:dashed}
.agy-graph-card.is-fullscreen{position:fixed;inset:0;z-index:10000;border:0;border-radius:0;background:var(--dsw-alias-bg-module-platform);overflow:auto}
.agy-graph-card.is-fullscreen .agy-graph-canvas{max-height:none;min-height:calc(100vh - 190px)}
@media (max-width:700px){
 .agy-session-toolbar{min-height:52px;padding:0 14px;gap:8px;overflow:hidden}
 .agy-session-toolbar .agy-tabs{gap:17px;overflow-x:auto;scrollbar-width:none}
 .agy-session-toolbar .agy-tab{min-height:50px;font-size:13px;white-space:nowrap}
 .agy-session-toolbar .agy-tab-icon{display:none}
 .agy-live-note{font-size:12px}
 .agy-session-content{margin:0 10px 10px;border-radius:9px}
 .agy-overview{padding:20px 16px}
 .agy-overview .agy-title{font-size:22px}
 .agy-goal-heading{gap:10px}
 .agy-goal-heading .agy-btn{flex:0 0 auto}
 .agy-workline-main{grid-template-columns:8px 28px minmax(0,1fr) auto 26px;gap:9px;padding:12px 10px}
 .agy-workline-main>.agy-avatar{width:28px!important;height:28px!important}
 .agy-workline-progress{grid-column:3/5;grid-row:2}
 .agy-workline-expand{grid-column:5;grid-row:1/3}
 .agy-workline-main>.agy-badge{grid-column:4;grid-row:1}
 .agy-workline-details{padding-left:47px}
 .agy-team-card{align-items:flex-start;padding:13px}
 .agy-team-stats{display:none}
 .agy-discussion-panel{padding:0 16px 18px}
 .agy-discussion-panel>.agy-filterbar{flex-wrap:wrap;gap:8px;padding-top:14px}
 .agy-discussion-panel .agy-search{flex-basis:100%}
 .agy-member-filter{flex:1}
 .agy-post-head{grid-template-columns:30px minmax(0,1fr);gap:9px}
 .agy-post-head .agy-avatar{width:30px!important;height:30px!important}
 .agy-post-id{grid-column:2;margin-top:-4px}
 .agy-post-body{margin-left:39px;font-size:14px}
 .agy-member-directory{padding:16px}
 .agy-directory-card .agy-member-head{grid-template-columns:minmax(0,1fr) 28px;gap:8px}
 .agy-member-side{grid-column:1;grid-row:2;flex-direction:row;align-items:center;margin-left:44px}
 .agy-member-expand{grid-column:2;grid-row:1/3}
 .agy-member-model{max-width:190px}
 .agy-graph-view{padding:12px}
 .agy-replay-player{flex-wrap:wrap;padding:10px}
 .agy-replay-range{order:2;flex-basis:100%;margin:6px 3px 2px}
 .agy-replay-live,.agy-replay-player>.agy-live-note{margin-left:auto}
 .agy-replay-status-row{align-items:flex-start;flex-direction:column;gap:8px}
 .agy-replay-options{flex-wrap:wrap}
 .agy-graph-legend{gap:10px;font-size:11px}
 .agy-latest-button{right:18px;bottom:24px}
}
@media (max-width:390px){
 .agy-session-toolbar{padding:0 10px}
 .agy-session-toolbar .agy-tabs{gap:13px}
 .agy-live-note .agy-live-dot{width:6px;height:6px}
 .agy-session-content{margin:0 6px 6px}
 .agy-workline-main>.agy-badge{display:none}
 .agy-workline-progress{grid-column:3/5}
 .agy-member-model{max-width:155px}
}
/* 新版会话页对旧版组件的精确覆盖，避免边框、网格和像素头像互相污染。 */
.agy-session-scroll{padding:0}.agy-session-inner{gap:0}.agy-session-toolbar{flex-direction:row;align-items:center}
.agy-session-toolbar .agy-tab[aria-selected=true]{border-bottom-color:var(--dsw-alias-label-primary);border-radius:0;background:transparent;box-shadow:none;color:var(--dsw-alias-label-primary);font-weight:700}
.agy-session-toolbar .agy-tab{flex:0 0 auto}
.agy-post{display:block}.agy-post:before{display:none!important}.agy-post-body{padding:0;border:0;border-radius:0;background:transparent;box-shadow:none}
.agy-graph-card{padding:0}.agy-graph-scroll{overflow:visible;border:0;border-radius:0}.agy-session .agy-honeycomb{min-width:0;height:auto}
.agy-replay-buttons{display:flex;align-items:center;gap:4px}.agy-replay-buttons button,.agy-graph-tools button{display:inline-grid;min-width:30px;min-height:30px;place-items:center;padding:4px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);cursor:pointer}.agy-replay-buttons button:disabled{opacity:.4;cursor:not-allowed}
.agy-graph-modes .agy-segment[aria-pressed=true]{background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-primary);box-shadow:0 1px 3px color-mix(in srgb,var(--dsw-alias-label-primary) 10%,transparent)}
.agy-live-note.is-live,.agy-live-note.is-live .agy-live-dot{color:var(--dsw-alias-state-success-primary)}.agy-live-note.is-live .agy-live-dot{background:var(--dsw-alias-state-success-primary)}
.agy-completion-check,.agy-workline-card.is-complete .agy-workline-dot{background:var(--dsw-alias-state-success-primary)}.agy-workline-progress-track>span{background:var(--dsw-alias-state-success-primary)}
.agy-graph-edge.is-complete,.agy-graph-node.is-complete .agy-hex-surface{stroke:var(--dsw-alias-state-success-primary)}.agy-legend-line.is-done{border-color:var(--dsw-alias-state-success-primary)}
.agy-avatar-exited{filter:grayscale(1);opacity:.62;border:1px dashed var(--dsw-alias-border-l1)}
.agy-filter-icon{display:grid;flex:0 0 30px;min-height:36px;place-items:center;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.agy-hex-edge.kind-report{stroke:var(--dsw-alias-state-success-primary)}.agy-hex-edge.kind-review{stroke:var(--dsw-alias-state-business-primary)}.agy-hex-edge.kind-brief,.agy-hex-edge.kind-goal{stroke:var(--dsw-alias-label-secondary)}.agy-hex-edge.kind-finish{stroke:var(--dsw-alias-state-success-primary)}
.agy-graph-legend .complete{color:var(--dsw-alias-state-success-primary)}.agy-graph-legend .fresh{color:var(--dsw-alias-state-business-primary)}
  /* 会话页最终视觉校正：消息双列、六边形内容与响应式播放器。 */
  .agy-session-scroll{background:var(--dsw-alias-bg-base)}
  .agy-post{display:grid;grid-template-columns:36px minmax(0,1fr);column-gap:14px;row-gap:10px;align-items:start}
  .agy-post-avatar{grid-column:1;grid-row:1 / span 2;width:36px;height:36px}
  .agy-post-avatar .agy-avatar{width:36px;height:36px;border-radius:9px}
  .agy-post-head{grid-column:2;display:flex;align-items:center;gap:8px;min-width:0}
  .agy-post-route{display:flex;align-items:center;gap:7px;min-width:0;flex-wrap:wrap}
  .agy-post-author,.agy-post-to button{appearance:none;border:0;background:transparent;padding:0;margin:0;min-width:0;box-shadow:none;font:inherit;line-height:1.4;cursor:pointer}
  .agy-post-author{font-weight:700;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
  .agy-post-to{display:flex;align-items:center;gap:4px;min-width:0;color:var(--dsw-alias-state-business-primary);flex-wrap:wrap}
  .agy-post-to button{color:inherit;overflow-wrap:anywhere}
  .agy-post-author:hover,.agy-post-to button:hover{text-decoration:underline}
  .agy-post-arrow{flex:none;color:var(--dsw-alias-label-tertiary)}
  .agy-post-meta{margin-left:auto;flex:none;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-tertiary)}
  .agy-post-body{grid-column:2;min-width:0;line-height:1.75;overflow-wrap:anywhere}
  .agy-post-body p{margin:0 0 8px}.agy-post-body p:last-child{margin-bottom:0}
  .agy-post-body blockquote{margin:8px 0;padding:9px 12px;border-left:3px solid var(--dsw-alias-border-l3);border-radius:4px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary)}
  .agy-post-body code{padding:2px 5px;border-radius:4px;background:var(--dsw-alias-bg-base);font-family:var(--dsw-mono-font,monospace);font-size:.92em}
  .agy-post-body ul{margin:6px 0;padding-left:20px;list-style:none}.agy-post-body li{position:relative;padding-left:4px}.agy-post-body li::before{content:"•";position:absolute;left:-14px}
  .agy-completion>summary{list-style:none}.agy-completion>summary::-webkit-details-marker{display:none}
  .agy-completion>summary>svg{margin-left:auto;transition:transform .15s}.agy-completion[open]>summary>svg{transform:rotate(180deg)}
  .agy-completion strong{display:flex;align-items:center;gap:8px}.agy-completion-check{color:var(--dsw-alias-state-success-primary);font-weight:800}
  .agy-filterbar{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(150px,220px) auto;align-items:center;gap:10px}
  .agy-search{position:relative;min-width:0}.agy-search input{width:100%;box-sizing:border-box;padding-left:34px}
  .agy-search-icon{position:absolute;left:11px;top:50%;transform:translateY(-50%);display:grid;place-items:center;pointer-events:none;color:var(--dsw-alias-label-tertiary)}
  .agy-filter-icon{display:grid;place-items:center;color:var(--dsw-alias-label-secondary)}
  .agy-member-filter{min-width:0}.agy-member-filter select{width:100%;min-width:0}
  .agy-filter-count{white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-tertiary)}
  .agy-hex-shape{fill:var(--dsw-alias-bg-module-platform);stroke:var(--dsw-alias-border-l2);stroke-width:1.4}
  .agy-graph-node.is-complete .agy-hex-shape{fill:color-mix(in srgb,var(--dsw-alias-bg-module-platform) 94%,var(--dsw-alias-state-success-primary));stroke:var(--dsw-alias-state-success-primary)}
  .agy-hex-node.coordinator .agy-hex-shape{fill:color-mix(in srgb,var(--dsw-alias-bg-module-platform) 90%,var(--dsw-alias-state-business-primary));stroke:var(--dsw-alias-state-business-primary);stroke-width:1.8}
  .agy-graph-node:hover .agy-hex-shape,.agy-graph-node:focus-visible .agy-hex-shape{stroke:var(--dsw-alias-state-business-primary);stroke-width:2.5}
  .agy-hex-content{width:100%;height:100%;box-sizing:border-box;padding:5px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-align:center;overflow:hidden;color:var(--dsw-alias-label-primary)}
  .agy-hex-avatars{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px;max-width:100%;max-height:54px;overflow:hidden}
  .agy-hex-avatars .agy-avatar{flex:none;box-shadow:0 0 0 1px var(--dsw-alias-bg-module-platform)}
  .agy-hex-title{width:100%;font-size:12px;line-height:1.25;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .agy-hex-title.second{font-weight:500}.agy-hex-progress-text{width:100%;font-size:11px;line-height:1.25;color:var(--dsw-alias-label-secondary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .agy-hex-progress{width:70%;height:4px;border-radius:3px;overflow:hidden;background:var(--dsw-alias-bg-base)}.agy-hex-progress>span{display:block;height:100%;background:var(--dsw-alias-state-success-primary)}
  .agy-hex-edge{stroke:var(--dsw-alias-border-l3)}.agy-hex-edge.kind-report{stroke:var(--dsw-alias-state-business-primary)}.agy-hex-edge.kind-review{stroke:var(--dsw-alias-state-business-primary);stroke-dasharray:5 4}.agy-hex-edge.is-fresh{stroke-width:2.2}.agy-hex-edge.is-complete{stroke:var(--dsw-alias-state-success-primary)}
  .agy-exited-group>summary{list-style:none;display:flex;align-items:center;gap:6px;cursor:pointer}.agy-exited-group>summary::-webkit-details-marker{display:none}.agy-exited-group[open]>summary>svg{transform:rotate(180deg)}
  @media (max-width:560px){
    .agy-filterbar{grid-template-columns:auto minmax(0,1fr) auto;gap:8px}.agy-filterbar .agy-search{grid-column:1/-1}
    .agy-post{grid-template-columns:32px minmax(0,1fr);column-gap:10px}.agy-post-avatar,.agy-post-avatar .agy-avatar{width:32px;height:32px}
    .agy-post-head{align-items:flex-start;flex-wrap:wrap;gap:4px 7px}.agy-post-meta{margin-left:0;width:100%}
    .agy-replay-player{flex-wrap:wrap}.agy-replay-buttons{flex:none}.agy-replay-range{order:3;flex-basis:100%;min-width:0}.agy-replay-player>.agy-live-note{margin-left:auto}
    .agy-graph-canvas{max-height:560px}.agy-graph-tools{top:8px;right:8px}
  }
  /* 会话面板结构（0.4.2「宿主滚动 + 吸顶页签」）：面板自己不再兜住滚动。
     真机链路（app.asar → dsh-client-ui-conversation/ConversationRoot.module.css）：
       .root{display:flex;flex-direction:column;height:100%} [data-phase=active]{overflow:hidden}
       → .body{display:flex;flex:1;flex-direction:column;min-height:0}
       → .scrollBody{display:flex;flex:1;flex-direction:column;min-height:0;overflow-y:auto}
       → div[data-slot=conversation.session]{display:contents}
       → .viewArea{display:flex;flex:1 0 auto;flex-direction:column;min-height:auto}
       → 本面板
     也就是说：真正滚动的是宿主的 .scrollBody，而 .viewArea 在 active 阶段高度由内容决定，
     并不把确定高度传给面板。0.4.1 的「面板固定高度 + 内层 .agy-session-scroll 自滚」因此
     退化成「内层是 scroll container 但没有溢出的高度」，再加上 overscroll-behavior:contain，
     滚轮被这个不可滚的 scroller 整个吞掉——真机上就是「点了讨论板滚轮失效」，而离线固定
     视口 harness 里内层真的能滚，所以一直是绿的。现在改成：
       · 面板 height:auto、全部 overflow:visible，内容随宿主一起长高；
       · 页签行 position:sticky;top:0 吸顶（祖先链上没有 transform/filter/will-change，
         .agy-session-content 也保持 overflow:visible，否则 sticky 会以它为滚动盒而失效）。
         已核对宿主的 ConversationRoot.module.css：.root / .body / .scrollBody / .viewArea
         都没有 transform / filter / will-change / contain，只有旁边的 .composerSeat 带
         will-change:transform（兄弟节点，不在吸顶元素的祖先链上），所以 sticky 在真机成立。
       · 滚轮直接驱动宿主容器，不再存在「内层没高度可滚」的死区。
     两种宿主形态都成立：
       (a) 宿主是固定高度 overflow:auto 容器（真机现状）→ sticky 相对 .scrollBody 吸顶，
           scrollToLatest 滚的是那个祖先；
       (b) 宿主是普通文档流（无 overflow 祖先）→ 滚轮驱动 window，sticky 相对视口吸顶，
           scrollToLatest 滚 window。 */
  .agy-session{--agy-sticky-tabs:58px;position:relative;display:block;height:auto;max-height:none;margin:0;padding:0;background:var(--dsw-alias-bg-base);overflow:visible}
  .agy-session-header{position:sticky;top:0;z-index:20;flex:none;background:var(--dsw-alias-bg-base);border-bottom:1px solid var(--dsw-alias-border-l1)}
  .agy-session-header>.agy-session-toolbar{position:static;width:100%;border-bottom:0;background:var(--dsw-alias-bg-base)}
  .agy-session-body{position:relative;display:block;flex:none;overflow:visible}
  .agy-session-stage{position:relative;display:block;flex:none;overflow:visible}
  .agy-session-scroll{height:auto;flex:none;overflow:visible;overscroll-behavior:auto;scroll-behavior:auto;background:var(--dsw-alias-bg-base)}
  .agy-session-inner{display:flex;flex-direction:column;width:100%;max-width:1000px;min-height:auto;margin:0 auto}
  .agy-session-content{flex:0 0 auto;overflow:visible}
  .agy-session .agy-graph{max-height:none}
  .agy-session .agy-graph-canvas{max-height:none}
  .agy-composer-wrap{flex:none}
  /* 「最新 ↓」必须固定在视口上：面板现在随宿主一起滚，absolute 会跟着内容滚出屏幕。
     宿主会把 composer 座位高度发布成 --dsh-composer-height，浮按钮要抬到输入栏之上。 */
  .agy-latest-button{position:fixed;right:24px;bottom:calc(var(--dsh-composer-height,0px) + 16px);z-index:9}
  /* 六边形节点：圆形头像（1 人 70% 短边 / 2 人并排 / 3+ 网格、绝不叠放），标题与进度固定在六边形下方 8px。 */
  .agy-hex-content{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:0;padding:0;overflow:visible;text-align:center;color:var(--dsw-alias-label-primary)}
  .agy-hex-face{display:flex;flex:none;align-items:center;justify-content:center;width:100%}
  .agy-hex-avatars{position:relative;display:block;flex:none;max-width:none;max-height:none;overflow:visible;margin:0 auto}
  .agy-hex-avatar{position:absolute;display:block;line-height:0;border-radius:50%}
  .agy-hex-avatars .agy-avatar{flex:none;border-radius:50%;box-shadow:0 0 0 2px var(--dsw-alias-bg-module-platform);background:var(--dsw-alias-label-primary)}
  .agy-hex-label{display:flex;flex-direction:column;align-items:center;gap:2px;width:100%;overflow:hidden;padding-top:8px}
  .agy-hex-label>.agy-hex-title,.agy-hex-label>.agy-hex-progress-text{padding:0 2px;max-width:100%}
  .agy-hex-label.dense{gap:1px}
  .agy-hex-label.dense>.agy-hex-title{font-size:11px}
  .agy-hex-label.dense>.agy-hex-title,.agy-hex-label.dense>.agy-hex-progress-text{font-size:11px;line-height:1.2}
  .agy-hex-label .agy-hex-progress{width:70%;margin-top:3px}
  /* 全屏关系图：铺满视口，画布吃满剩余高度，六边形网格按视口重新计算。 */
  .agy-graph-card.is-fullscreen,.agy-graph-card:fullscreen{position:fixed;inset:0;display:flex;flex-direction:column;width:100vw;height:100vh;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;z-index:10000;overflow:hidden;background:var(--dsw-alias-bg-module-platform)}
  .agy-graph-card.is-fullscreen>.agy-replay-player,.agy-graph-card.is-fullscreen>.agy-replay-status-row,.agy-graph-card.is-fullscreen>.agy-replay-options,.agy-graph-card.is-fullscreen>.agy-graph-legend{flex:0 0 auto;background:var(--dsw-alias-bg-module-platform)}
  .agy-graph-card.is-fullscreen>.agy-graph-canvas{flex:1 1 auto;min-height:0;max-height:none;overflow:auto}
  .agy-graph-card.is-fullscreen .agy-graph-scroll{width:100%;height:100%}
  .agy-graph-card.is-fullscreen .agy-honeycomb{max-width:none;max-height:none;min-width:0;height:100%}
  @media (max-width:700px){
    /* 页签行 52px 时吸顶过滤条也要跟着抬到 52px；必须写在基础规则之后，
       否则同优先级的 58px 会反超，过滤条下面就漏出内容缝。 */
    .agy-session{--agy-sticky-tabs:52px}
    .agy-latest-button{right:14px;bottom:14px}
    .agy-hex-label>.agy-hex-title{font-size:11px}
  }
@media(prefers-reduced-motion:reduce){.agy-swarm *{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
`

function createComponents(React, t, remoteCall) {
  const h = React.createElement
  const { useState, useEffect, useMemo, useRef, useCallback, useId } = React

  const settingsDraftStore = { current: null }
  const configurationDirty = (draft, baseline) => Boolean(draft && baseline && stableJson(cleanConfig(draft)) !== stableJson(cleanConfig(baseline)))
  const REQUEST_TIMEOUT_MS = Object.freeze({ config: 15000, options: 20000, saveConfig: 15000 })
  const EMPTY_OPTIONS = Object.freeze({ taskTypes: [], roles: [], teamTemplates: [], providers: [] })

  function withTimeout(promise, timeoutMs) {
    if (typeof setTimeout !== `function`) return Promise.resolve(promise)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const error = new Error(`state.timeout`)
        error.code = `AGY_TIMEOUT`
        error.timeoutMs = timeoutMs
        reject(error)
      }, timeoutMs)
      Promise.resolve(promise).then(value => { clearTimeout(timer); resolve(value) }, error => { clearTimeout(timer); reject(error) })
    })
  }

  function displayError(error) {
    if (error?.code === `AGY_TIMEOUT` || error?.message === `state.timeout`) return t(`state.timeout`, { value: Math.round((error.timeoutMs ?? REQUEST_TIMEOUT_MS.config) / 1000) })
    const message = error?.message || String(error)
    return message === `validation.malformed` ? t(`validation.malformed`) : message
  }

  function Icon({ name, size = 16 }) {
    const common = { width: size, height: size, viewBox: `0 0 24 24`, fill: `none`, stroke: `currentColor`, strokeWidth: 1.8, strokeLinecap: `round`, strokeLinejoin: `round`, className: `agy-icon`, 'aria-hidden': true }
    const paths = {
      plus: [`M12 5v14`, `M5 12h14`], trash: [`M4 7h16`, `M9 7V4h6v3`, `M7 7l1 13h8l1-13`, `M10 11v5`, `M14 11v5`],
      up: [`M6 15l6-6 6 6`], down: [`M6 9l6 6 6-6`], left: [`M15 18l-6-6 6-6`], right: [`M9 18l6-6-6-6`], chevron: [`M6 9l6 6 6-6`],
      send: [`M22 2L11 13`, `M22 2l-7 20-4-9-9-4 20-7z`], edit: [`M12 20h9`, `M16.5 3.5a2.1 2.1 0 013 3L8 18l-4 1 1-4L16.5 3.5z`],
      close: [`M18 6L6 18`, `M6 6l12 12`], check: [`M20 6L9 17l-5-5`], stop: [`M7 7h10v10H7z`],
      users: [`M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2`, `M9 11a4 4 0 100-8 4 4 0 000 8z`, `M22 21v-2a4 4 0 00-3-3.87`, `M16 3.13a4 4 0 010 7.75`],
      message: [`M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4v8z`],
      graph: [`M6 9a3 3 0 100-6 3 3 0 000 6z`, `M18 21a3 3 0 100-6 3 3 0 000 6z`, `M18 9a3 3 0 100-6 3 3 0 000 6z`, `M8.5 7.5l7 0`, `M7.5 11l8 5`],
      alert: [`M12 9v4`, `M12 17h.01`, `M10.3 3.7L2.2 18a2 2 0 001.7 3h16.2a2 2 0 001.7-3L13.7 3.7a2 2 0 00-3.4 0z`],
      target: [`M12 22a10 10 0 100-20 10 10 0 000 20z`, `M12 18a6 6 0 100-12 6 6 0 000 12z`, `M12 14a2 2 0 100-4 2 2 0 000 4z`],
      clock: [`M12 22a10 10 0 100-20 10 10 0 000 20z`, `M12 6v6l4 2`], play: [`M8 5l11 7-11 7V5z`], pause: [`M9 5v14`, `M15 5v14`],
      reset: [`M3 12a9 9 0 109-9 9 9 0 00-7 3.3L3 8`, `M3 3v5h5`], network: [`M12 5v4`, `M5 19v-4h14v4`, `M5 15l7-6 7 6`, `M12 2h.01`, `M5 20h.01`, `M19 20h.01`],
      expand: [`M8 3H3v5`, `M16 3h5v5`, `M8 21H3v-5`, `M16 21h5v-5`], honeycomb: [`M8 3h8l4 7-4 7H8l-4-7 4-7z`], filter: [`M4 5h16`, `M7 12h10`, `M10 19h4`],
    }
    if (name === `search`) return h(`svg`, common, h(`circle`, { cx: 11, cy: 11, r: 7 }), h(`path`, { d: `M20 20l-4-4` }))
    return h(`svg`, common, ...(paths[name] ?? paths.message).map((d, index) => h(`path`, { d, key: index })))
  }

  function Button({ children, icon, variant = ``, size = ``, busy = false, disabled = false, className = ``, buttonRef, ...props }) {
    return h(`button`, { ref: buttonRef, type: `button`, className: `agy-btn ${variant} ${size} ${className}`.trim(), disabled: disabled || busy, ...props, 'aria-busy': busy || undefined },
      busy ? h(`span`, { className: `agy-spinner`, 'aria-hidden': true }) : icon ? h(Icon, { name: icon, size: size === `small` ? 13 : 15 }) : null,
      children !== undefined && h(`span`, null, children))
  }

  function Badge({ children, tone = ``, className = ``, ...props }) {
    return h(`span`, { ...props, className: `agy-badge ${tone} ${className}`.trim() }, children)
  }

  function Style() { return h(`style`, null, CSS) }

  function useScopedDraft(scope) {
    const [draft, setDraft] = useState(() => ({ scope, value: `` }))
    const scopedValue = Object.is(draft.scope, scope) ? draft.value : ``
    const setValue = next => setDraft(current => {
      const currentValue = Object.is(current.scope, scope) ? current.value : ``
      return { scope, value: typeof next === `function` ? next(currentValue) : next }
    })
    useEffect(() => { setDraft(current => Object.is(current.scope, scope) ? current : { scope, value: `` }) }, [scope])
    return [scopedValue, setValue]
  }

  function Switch({ checked, onChange, label, disabled = false }) {
    return h(`button`, { type: `button`, className: `agy-switch`, role: `switch`, 'aria-checked': checked, 'aria-label': label, disabled, onClick: () => onChange(!checked) },
      h(`span`, { className: `agy-switch-track`, 'aria-hidden': true }, h(`span`, { className: `agy-switch-thumb` })), h(`span`, { className: `agy-sr` }, label))
  }

  function fieldDomId(path) { return `agy-field-${String(path || `field`).replace(/[^a-zA-Z0-9_-]/g, `-`)}` }

  function Field({ label, hint, error, full = false, path = ``, children }) {
    const autoId = useId().replaceAll(`:`, ``)
    const inputId = path ? fieldDomId(path) : `${autoId}-input`
    const controlId = children.props.id || inputId
    const hintId = `${inputId}-hint`, errorId = `${inputId}-error`
    const descriptions = [children.props[`aria-describedby`], hint ? hintId : ``, error ? errorId : ``].filter(Boolean).join(` `) || undefined
    const control = React.cloneElement(children, { id: controlId, 'data-field-path': path || undefined,
      'aria-invalid': error ? true : children.props[`aria-invalid`], 'aria-describedby': descriptions,
      'aria-errormessage': error ? errorId : undefined })
    return h(`div`, { className: `agy-field${full ? ` full` : ``}` },
      h(`label`, { className: `agy-field-label`, htmlFor: controlId }, label), control,
      hint ? h(`span`, { id: hintId, className: `agy-field-hint` }, hint) : null,
      error ? h(`span`, { id: errorId, className: `agy-field-error`, role: `alert` }, error) : null)
  }

  function KeywordInput({ value, onChange, error, id, 'aria-describedby': describedBy, 'aria-errormessage': errorMessage, 'data-field-path': path }) {
    const serialized = value.join(`, `)
    const [raw, setRaw] = useState(serialized)
    const lastSerialized = useRef(serialized)
    useEffect(() => {
      if (serialized !== lastSerialized.current) {
        lastSerialized.current = serialized
        setRaw(serialized)
      }
    }, [serialized])
    return h(`div`, { className: `agy-keyword-wrap` },
      h(`input`, {
        id, 'data-field-path': path, 'aria-describedby': describedBy, 'aria-errormessage': errorMessage,
        value: raw, placeholder: t(`rule.keywords.placeholder`), 'aria-invalid': Boolean(error),
        onChange: event => {
          const nextRaw = event.target.value
          setRaw(nextRaw)
          const keywords = parseKeywords(nextRaw)
          lastSerialized.current = keywords.join(`, `)
          onChange(keywords)
        },
        onBlur: () => { lastSerialized.current = serialized; setRaw(serialized) },
      }),
      h(`div`, { className: `agy-keyword-preview`, 'aria-hidden': `true` }, value.map(keyword => h(`span`, { className: `agy-keyword-chip`, key: keyword }, keyword))))
  }

  function EmptyState({ icon = `network`, title, children, action }) {
    return h(`div`, { className: `agy-empty` }, h(`div`, { className: `agy-empty-icon` }, h(Icon, { name: icon, size: 22 })),
      h(`div`, { className: `agy-empty-title` }, title), children && h(`div`, { className: `agy-empty-body` }, children), action)
  }

  function Alert({ title, children, onRetry, neutral = false }) {
    return h(`div`, { className: `agy-alert${neutral ? ` neutral` : ``}`, role: neutral ? `status` : `alert` }, h(Icon, { name: neutral ? `message` : `alert`, size: 17 }),
      h(`div`, { className: `agy-alert-body` }, title && h(`div`, { className: `agy-alert-title` }, title), h(`div`, { className: `agy-alert-text` }, children)),
      onRetry && h(Button, { size: `small`, onClick: onRetry }, t(`action.retry`)))
  }

  function ConfirmBar({ label, confirmLabel, onConfirm, busy = false, onCancel, triggerRef }) {
    useEffect(() => () => {
      const trigger = triggerRef?.current
      if (trigger?.isConnected) trigger.focus()
    }, [triggerRef])
    return h(`div`, { className: `agy-confirm`, role: `alertdialog`, 'aria-label': label, onKeyDown: event => {
      if (event.key === `Escape`) { event.preventDefault(); event.stopPropagation(); onCancel() }
    } },
    h(`span`, null, label),
    h(Button, { size: `small`, variant: `danger`, busy, onClick: onConfirm }, confirmLabel),
    h(Button, { size: `small`, disabled: busy, autoFocus: true, onClick: onCancel }, t(`action.cancel`)))
  }

  function Tabs({ items, value, onChange, label }) {
    const refs = useRef([])
    const id = useId().replaceAll(`:`, ``)
    const select = (index, focus = false) => {
      onChange(items[index].id)
      if (focus) refs.current[index]?.focus()
    }
    return h(`div`, { className: `agy-tabs`, role: `tablist`, 'aria-label': label }, items.map((item, index) => h(`button`, {
      key: item.id, id: `${id}-${item.id}`, ref: element => { refs.current[index] = element }, type: `button`, role: `tab`,
      'aria-selected': value === item.id, tabIndex: value === item.id ? 0 : -1, className: `agy-tab`, onClick: () => select(index),
      onKeyDown: event => {
        let next
        if (event.key === `ArrowRight`) next = (index + 1) % items.length
        else if (event.key === `ArrowLeft`) next = (index + items.length - 1) % items.length
        else if (event.key === `Home`) next = 0
        else if (event.key === `End`) next = items.length - 1
        else return
        event.preventDefault()
        select(next, true)
      },
    }, item.icon && h(Icon, { name: item.icon, size: 14 }), h(`span`, null, item.label), item.count !== undefined && h(`span`, { className: `agy-tab-count` }, item.count))))
  }

  function issueMessage(issue) { return t(`validation.${issue.code}`, { value: issue.value, path: issueTarget(issue.path) }) }
  function issueTarget(path) {
    if (path === `quietMs`) return t(`settings.quietMs`)
    if (/\.workers\.\d+\./.test(path)) {
      if (/\.name$/.test(path)) return t(`worker.name`)
      if (/\.brief$/.test(path)) return t(`worker.brief`)
      if (/\.provider$/.test(path)) return t(`worker.provider`)
      if (/\.model$/.test(path)) return t(`worker.model`)
      if (/\.reasoningEffort$/.test(path)) return t(`worker.reasoningEffort`)
      if (/\.group$/.test(path)) return t(`worker.group`)
      if (/\.cwd$/.test(path)) return t(`worker.cwd`)
    }
    if (/^rules\.\d+\.name$/.test(path)) return t(`rule.name`)
    if (/^rules\.\d+\.keywords$/.test(path)) return t(`rule.keywords`)
    return t(`rule.workers`)
  }
  function issueLabel(issue) { return `${issueTarget(issue.path)}: ${issueMessage(issue)}` }

  function choiceNavigationIndex(event, index, length) {
    if (!length) return -1
    if ([`ArrowRight`, `ArrowDown`].includes(event.key)) return (index + 1) % length
    if ([`ArrowLeft`, `ArrowUp`].includes(event.key)) return (index + length - 1) % length
    if (event.key === `Home`) return 0
    if (event.key === `End`) return length - 1
    return -1
  }

  function TaskTypePicker({ options, selected, onChange, labelledBy }) {
    const hintId = useId(), refs = useRef([])
    const selectedIndex = options.findIndex(option => selected.includes(option.id))
    const focusIndex = selectedIndex < 0 ? 0 : selectedIndex
    return h(`fieldset`, { className: `agy-choice-group`, 'aria-labelledby': labelledBy, 'aria-describedby': hintId },
      h(`p`, { id: hintId, className: `agy-field-hint` }, t(`settings.taskTypes.hint`)),
      h(`div`, { className: `agy-choice-grid tasks` }, options.map((option, index) => {
        const active = selected.includes(option.id)
        return h(`button`, { key: option.id, ref: element => { refs.current[index] = element }, type: `button`, className: `agy-choice-card`, 'aria-pressed': active,
          tabIndex: index === focusIndex ? 0 : -1,
          onClick: () => onChange(active ? selected.filter(id => id !== option.id) : [...selected, option.id]),
          onKeyDown: event => {
            const next = choiceNavigationIndex(event, index, options.length)
            if (next < 0) return
            event.preventDefault(); refs.current[next]?.focus()
          } },
        h(`span`, { className: `agy-choice-check`, 'aria-hidden': true }, active ? `✓` : ``),
        h(`span`, { className: `agy-choice-title` }, option.label),
        h(`span`, { className: `agy-choice-description` }, option.description),
        h(`span`, { className: `agy-choice-keywords` }, option.keywords.join(` · `)))
      })))
  }

  function TemplatePicker({ options, roles, selected, taskTypes, onChange, labelledBy }) {
    const hintId = useId(), refs = useRef([])
    const ordered = [...options].sort((left, right) => Number(right.taskTypes.some(id => taskTypes.includes(id))) - Number(left.taskTypes.some(id => taskTypes.includes(id))))
    const selectedIndex = ordered.findIndex(option => option.id === selected)
    const focusIndex = selectedIndex < 0 ? 0 : selectedIndex
    const select = (index, focus = false) => {
      onChange(ordered[index].id)
      if (focus) refs.current[index]?.focus()
    }
    return h(`fieldset`, { className: `agy-choice-group`, 'aria-labelledby': labelledBy, 'aria-describedby': hintId },
      h(`p`, { id: hintId, className: `agy-field-hint` }, t(`settings.template.hint`)),
      h(`div`, { className: `agy-choice-grid templates`, role: `radiogroup` }, ordered.map((option, index) => {
        const active = selected === option.id
        const recommended = option.taskTypes.some(id => taskTypes.includes(id))
        return h(`button`, { key: option.id, ref: element => { refs.current[index] = element }, type: `button`, className: `agy-choice-card template`, role: `radio`, 'aria-checked': active,
          tabIndex: index === focusIndex ? 0 : -1, onClick: () => select(index),
          onKeyDown: event => {
            const next = choiceNavigationIndex(event, index, ordered.length)
            if (next < 0) return
            event.preventDefault(); select(next, true)
          } },
        h(`span`, { className: `agy-choice-title-row` }, h(`span`, { className: `agy-choice-title` }, option.label),
          recommended ? h(Badge, { tone: `primary` }, t(`template.recommended`)) : null),
        h(`span`, { className: `agy-choice-description` }, option.description),
        h(`span`, { className: `agy-template-roles` }, option.roles.map(roleId => roles.find(role => role.id === roleId)?.label ?? roleId).join(` → `)))
      })))
  }

  function RouteSelect({ label, value, onChange, children, hint, error, warning, busy = false, disabled = false, path = `` }) {
    const id = useId()
    const inputId = path ? fieldDomId(path) : `${id}-input`, labelId = `${id}-label`, hintId = `${id}-hint`, errorId = `${id}-error`, warningId = `${id}-warning`
    const descriptions = [hint ? hintId : ``, error ? errorId : ``, warning ? warningId : ``].filter(Boolean).join(` `) || undefined
    return h(`div`, { className: `agy-field` },
      h(`label`, { id: labelId, className: `agy-field-label`, htmlFor: inputId }, label),
      h(`select`, { id: inputId, 'data-field-path': path || undefined, value, onChange: event => onChange(event.target.value), disabled,
        'aria-labelledby': labelId, 'aria-describedby': descriptions, 'aria-invalid': Boolean(error), 'aria-errormessage': error ? errorId : undefined, 'aria-busy': busy }, children),
      hint ? h(`span`, { id: hintId, className: `agy-field-hint` }, hint) : null,
      warning ? h(`span`, { id: warningId, className: `agy-field-warning` }, warning) : null,
      error ? h(`span`, { id: errorId, className: `agy-field-error`, role: `alert` }, error) : null)
  }

  function RouteFields({ value, onChange, providers, catalog, loadModels, loadModelInfo, pathPrefix = ``, errorFor = () => null }) {
    const provider = value.provider, model = value.model, effort = value.reasoningEffort
    useEffect(() => { if (provider) loadModels(provider) }, [provider, loadModels])
    const infoKey = provider && model ? `${provider}\0${model}` : ``
    useEffect(() => { if (infoKey) loadModelInfo(provider, model) }, [infoKey, loadModelInfo])
    const modelState = catalog.models[provider] ?? {}
    const infoState = catalog.info[infoKey] ?? {}
    const models = modelState.data ?? [], efforts = infoState.data?.efforts ?? []
    const providerMissing = Boolean(provider && !providers.some(item => item.id === provider))
    const modelListed = models.some(item => item.id === model)
    const modelMissing = Boolean(model && modelState.status === `ready` && !modelListed)
    const effortListed = efforts.some(item => item.id === effort)
    const effortMissing = Boolean(effort && infoState.status === `ready` && !effortListed)
    const providerHint = providerMissing ? t(`catalog.unavailableProvider`) : ``
    const modelHint = modelMissing ? t(`catalog.unavailableModel`) : modelState.status === `ready` && !models.length ? t(`catalog.modelsEmpty`) : ``
    const effortHint = effortMissing ? t(`catalog.unavailableEffort`) : infoState.status === `ready` && !efforts.length ? t(`catalog.noEffort`) : ``
    return h(`div`, { className: `agy-route-fields` },
      h(RouteSelect, { label: t(`worker.provider`), path: `${pathPrefix}provider`, value: provider, error: errorFor(`${pathPrefix}provider`), warning: providerHint,
        onChange: next => onChange({ provider: next, model: ``, reasoningEffort: `` }) },
      h(`option`, { value: `` }, t(`catalog.selectProvider`)),
      providerMissing ? h(`option`, { value: provider }, t(`catalog.unavailable`, { value: provider })) : null,
      providers.map(item => h(`option`, { key: item.id, value: item.id }, item.name === item.id ? item.name : `${item.name} — ${item.id}`))),
      h(RouteSelect, { label: t(`worker.model`), path: `${pathPrefix}model`, value: model, busy: modelState.status === `loading`, disabled: !provider || modelState.status === `loading`,
        error: errorFor(`${pathPrefix}model`), warning: modelHint, hint: modelState.status === `loading` ? t(`catalog.loading`) : undefined,
        onChange: next => onChange({ provider, model: next, reasoningEffort: `` }) },
      h(`option`, { value: `` }, t(`catalog.selectModel`)),
      model && !modelListed ? h(`option`, { value: model }, t(modelMissing ? `catalog.unavailable` : `catalog.unverified`, { value: model })) : null,
      models.map(item => h(`option`, { key: item.id, value: item.id, title: item.description }, item.name === item.id ? item.id : `${item.name} — ${item.id}`))),
      h(RouteSelect, { label: t(`worker.reasoningEffort`), path: `${pathPrefix}reasoningEffort`, value: effort, busy: infoState.status === `loading`, disabled: !model,
        error: errorFor(`${pathPrefix}reasoningEffort`), warning: effortHint, hint: infoState.status === `loading` ? t(`catalog.loading`) : undefined,
        onChange: next => onChange({ provider, model, reasoningEffort: next }) },
      h(`option`, { value: `` }, `${t(`catalog.modelDefault`)}${infoState.data?.defaultEffort ? ` · ${infoState.data.defaultEffort}` : ``}`),
      effort && !effortListed ? h(`option`, { value: effort }, t(effortMissing ? `catalog.unavailable` : `catalog.unverified`, { value: effort })) : null,
      efforts.map(item => h(`option`, { key: item.id, value: item.id, title: item.description }, item.name === item.id ? item.id : `${item.name} — ${item.id}`))),
      modelState.status === `error` ? h(`div`, { className: `agy-catalog-status`, role: `alert` },
        h(`span`, null, `${t(`catalog.error`)}: ${modelState.error}`), h(Button, { size: `small`, onClick: () => loadModels(provider, true) }, t(`action.retry`))) : null,
      infoState.status === `error` ? h(`div`, { className: `agy-catalog-status`, role: `alert` },
        h(`span`, null, `${t(`catalog.error`)}: ${infoState.error}${effort ? ` ${t(`catalog.keepRoute`)}` : ``}`),
        h(Button, { size: `small`, onClick: () => loadModelInfo(provider, model, true) }, t(`action.retry`))) : null)
  }

  function WorkerCard({ worker, pathPrefix, roles, allNames, providers, catalog, loadModels, loadModelInfo, errorFor, onChange, onDelete }) {
    const role = roles.find(item => item.id === worker.role)
    const roleMissing = worker.role && !role
    const modelState = catalog.models[worker.provider] ?? {}
    const infoState = catalog.info[`${worker.provider}\0${worker.model}`] ?? {}
    const routeUnavailable = Boolean(worker.provider && !providers.some(item => item.id === worker.provider) ||
      worker.model && modelState.status === `ready` && !modelState.data?.some(item => item.id === worker.model) ||
      worker.reasoningEffort && infoState.status === `ready` && !infoState.data?.efforts?.some(item => item.id === worker.reasoningEffort))
    return h(`article`, { className: `agy-worker`, 'aria-label': `${t(`worker.role`)}: ${role?.label || worker.name || t(`worker.untitled`)}` },
      h(`div`, { className: `agy-worker-head` },
        h(Avatar, { name: role?.label || worker.name, role: `worker`, small: true }),
        h(`div`, { className: `agy-worker-identity` },
          h(`div`, { className: `agy-worker-name-row` }, h(`h3`, { className: `agy-worker-name` }, role?.label || t(`worker.untitled`)),
            h(Badge, null, `@${worker.name || `…`}`), routeUnavailable ? h(Badge, { tone: `error` }, t(`catalog.unavailableShort`)) : null),
          h(`div`, { className: `agy-worker-model` }, worker.model ? `${worker.provider} / ${worker.model}${worker.reasoningEffort ? ` · ${worker.reasoningEffort}` : ` · ${t(`catalog.modelDefault`)}`}` : t(`worker.routeNotSet`))),
        h(`label`, { className: `agy-role-select` }, h(`span`, { className: `agy-sr` }, t(`worker.role`)),
          h(`select`, { value: worker.role, onChange: event => {
            const nextRole = roles.find(item => item.id === event.target.value)
            onChange(nextRole ? withWorkerRole(worker, nextRole, allNames.filter(name => name !== worker.name)) : { ...worker, role: `` })
          }, 'aria-label': `${t(`worker.role`)}: ${role?.label || worker.name || t(`worker.untitled`)}` },
          h(`option`, { value: `` }, t(`worker.role.custom`)),
          roleMissing ? h(`option`, { value: worker.role }, t(`catalog.unavailable`, { value: worker.role })) : null,
          roles.map(item => h(`option`, { key: item.id, value: item.id }, item.label)))),
        h(Button, { variant: `ghost`, size: `small`, className: `icon-only`, icon: `trash`, onClick: onDelete, 'aria-label': `${t(`worker.delete`)}: ${role?.label || worker.name || t(`worker.untitled`)}`, title: t(`worker.delete`) })),
      h(`details`, { className: `agy-worker-details` },
        h(`summary`, null, h(`span`, null, t(`settings.advanced`)), h(`span`, { className: `agy-details-summary` }, t(`worker.routeOverride`))),
        h(`div`, { className: `agy-worker-details-body` },
          h(RouteFields, { value: worker, onChange: route => onChange({ ...worker, ...route }), providers, catalog, loadModels, loadModelInfo, pathPrefix, errorFor }),
          role ? h(`div`, { className: `agy-role-reset` }, h(`span`, { className: `agy-field-hint` }, t(`worker.resetRole.hint`)),
            h(Button, { size: `small`, icon: `reset`, onClick: () => onChange(withWorkerRole(worker, role, allNames.filter(name => name !== worker.name), true)) }, t(`worker.resetRole`))) : null,
          h(`div`, { className: `agy-form-grid` },
            h(Field, { label: t(`worker.name`), path: `${pathPrefix}name`, error: errorFor(`${pathPrefix}name`), hint: t(`validation.alias`) },
              h(`input`, { value: worker.name, onChange: event => onChange({ ...worker, name: event.target.value }), placeholder: t(`worker.name.placeholder`) })),
            h(Field, { label: t(`worker.group`), path: `${pathPrefix}group`, error: errorFor(`${pathPrefix}group`), hint: `group` },
              h(`input`, { value: worker.group, onChange: event => onChange({ ...worker, group: event.target.value }), placeholder: t(`worker.group.placeholder`) })),
            h(Field, { label: t(`worker.brief`), path: `${pathPrefix}brief`, error: errorFor(`${pathPrefix}brief`), full: true },
              h(`textarea`, { value: worker.brief, onChange: event => onChange({ ...worker, brief: event.target.value }), placeholder: t(`worker.brief.placeholder`), rows: 3 })),
            h(Field, { label: t(`worker.cwd`), path: `${pathPrefix}cwd`, error: errorFor(`${pathPrefix}cwd`), full: true },
              h(`input`, { value: worker.cwd, onChange: event => onChange({ ...worker, cwd: event.target.value }), placeholder: t(`worker.cwd.placeholder`) }))))))
  }

  function RuleEditor({ rule, index, total, options, allNames, providers, catalog, loadModels, loadModelInfo, errorFor, onChange, onMove, onDelete }) {
    const shared = commonWorkerRoute(rule.workers)
    const routeKey = stableJson(rule.workers.map(worker => firstWorkerRoute([worker])))
    const [teamRouteDraft, setTeamRouteDraft] = useState({ key: routeKey, value: shared.route })
    const teamRoute = teamRouteDraft.key === routeKey ? teamRouteDraft.value : shared.route
    const setTeamRoute = value => setTeamRouteDraft({ key: routeKey, value })
    const taskHeadingId = useId(), titleId = useId()
    const ruleName = rule.name || t(`rule.custom`)
    const routeSummary = shared.mixed ? t(`settings.defaultModel.mixed`) : shared.route.provider || shared.route.model ?
      `${shared.route.provider || `—`} / ${shared.route.model || `—`}${shared.route.reasoningEffort ? ` · ${shared.route.reasoningEffort}` : ``}` : t(`worker.routeNotSet`)
    const updateWorker = (workerIndex, worker) => onChange({ ...rule, workers: rule.workers.map((item, index) => index === workerIndex ? worker : item) })
    const addRole = roleId => {
      const role = options.roles.find(item => item.id === roleId)
      if (!role) return
      const route = teamRoute
      onChange({ ...rule, workers: [...rule.workers, createWorker(role, route, allNames)] })
    }
    return h(`details`, { className: `agy-card agy-rule`, id: `agy-rule-${rule.id}`, 'data-disabled': !rule.enabled, 'aria-labelledby': titleId, open: true },
      h(`summary`, { className: `agy-rule-head` },
        h(`div`, { className: `agy-rule-heading` },
          h(`span`, { className: `agy-rule-index` }, t(`rule.number`, { value: index + 1 })),
          h(`div`, { className: `agy-rule-title-block` },
            h(`div`, { className: `agy-rule-title-row` }, h(`h2`, { className: `agy-rule-name`, id: titleId, tabIndex: -1, title: ruleName }, ruleName),
              !rule.taskTypes.length ? h(Badge, { tone: `neutral` }, t(`rule.custom`)) : null),
            h(`div`, { className: `agy-rule-summary` }, h(`span`, null, t(`settings.members.count`, { value: rule.workers.length })),
              h(`span`, { className: `agy-rule-route`, title: routeSummary }, routeSummary)))),
        h(`div`, { className: `agy-rule-controls`, onClick: event => event.stopPropagation() },
          h(Switch, { checked: rule.enabled, onChange: enabled => onChange({ ...rule, enabled }), label: `${t(`rule.enable`)}: ${ruleName}` }),
          h(`div`, { className: `agy-rule-actions`, role: `group`, 'aria-label': `${t(`rule.actions`)}: ${ruleName}` },
            h(Button, { variant: `ghost`, size: `small`, className: `icon-only`, icon: `up`, disabled: index === 0, onClick: () => onMove(-1), 'aria-label': `${t(`rule.moveUp`)}: ${ruleName}`, title: t(`rule.moveUp`) }),
            h(Button, { variant: `ghost`, size: `small`, className: `icon-only`, icon: `down`, disabled: index === total - 1, onClick: () => onMove(1), 'aria-label': `${t(`rule.moveDown`)}: ${ruleName}`, title: t(`rule.moveDown`) }),
            h(Button, { variant: `ghost`, size: `small`, className: `icon-only danger`, icon: `trash`, onClick: onDelete, 'aria-label': `${t(`rule.delete`)}: ${ruleName}`, title: t(`rule.delete`) })))),
      h(`div`, { className: `agy-rule-body` },
        h(`section`, null, h(`h3`, { id: taskHeadingId, className: `agy-subsection-title` }, t(`rule.tasks`)),
          h(TaskTypePicker, { options: options.taskTypes, selected: rule.taskTypes, labelledBy: taskHeadingId,
            onChange: taskIds => onChange(updateRuleTaskTypes(rule, taskIds, options.taskTypes)) })),
        h(`div`, { className: `agy-generated-match` }, h(`span`, null, `${t(`rule.match`)}: ${t(rule.match === `all` ? `rule.match.all` : `rule.match.any`)}`),
          h(`div`, { className: `agy-keyword-preview` }, rule.keywords.map(keyword => h(`span`, { key: keyword, className: `agy-keyword-chip` }, keyword)))),
        h(`section`, { className: `agy-team-route` }, h(`div`, { className: `agy-team-route-head` },
          h(`div`, null, h(`h3`, { className: `agy-subsection-title` }, t(`settings.defaultModel`)), h(`p`, { className: `agy-field-hint` }, t(`settings.defaultModel.ruleHint`))),
          h(Button, { size: `small`, disabled: !teamRoute.provider || !teamRoute.model || !rule.workers.length,
            onClick: () => onChange({ ...rule, workers: rule.workers.map(worker => ({ ...worker, ...teamRoute })) }) }, t(`settings.defaultModel.apply`))),
          shared.mixed ? h(Alert, { title: t(`settings.defaultModel.mixed`), neutral: true }, t(`settings.defaultModel.mixedHint`)) : null,
          h(RouteFields, { value: teamRoute, onChange: setTeamRoute, providers, catalog, loadModels, loadModelInfo })),
        h(`div`, { className: `agy-worker-area` }, h(`div`, { className: `agy-section-head` },
          h(`div`, { className: `agy-section-title-wrap` }, h(`h3`, { className: `agy-section-title` }, t(`rule.workers`)), h(Badge, { tone: `primary` }, rule.workers.length)),
          h(`label`, { className: `agy-role-add` }, h(`span`, { className: `agy-sr` }, t(`worker.addRole`)),
            h(`select`, { value: ``, onChange: event => addRole(event.target.value), 'aria-label': `${t(`worker.addRole`)}: ${ruleName}` },
              h(`option`, { value: `` }, t(`worker.addRole`)), options.roles.map(role => h(`option`, { key: role.id, value: role.id }, role.label))))),
          h(`div`, { className: `agy-worker-list` }, rule.workers.map((worker, workerIndex) => h(WorkerCard, { key: workerIndex, worker,
            pathPrefix: `rules.${index}.workers.${workerIndex}.`, roles: options.roles, allNames, providers, catalog, loadModels, loadModelInfo, errorFor,
            onChange: next => updateWorker(workerIndex, next), onDelete: () => onChange({ ...rule, workers: rule.workers.filter((_, index) => index !== workerIndex) }) })))),
        h(`details`, { className: `agy-advanced` }, h(`summary`, null, t(`settings.advanced`)),
          h(`div`, { className: `agy-advanced-body` },
            h(`div`, { className: `agy-form-grid` },
              h(Field, { label: t(`rule.name`), path: `rules.${index}.name`, error: errorFor(`rules.${index}.name`) },
                h(`input`, { value: rule.name, onChange: event => onChange({ ...rule, name: event.target.value }), placeholder: t(`rule.name.placeholder`) })),
              h(Field, { label: t(`rule.match`), hint: t(`rule.match.hint`) },
                h(`select`, { value: rule.match, onChange: event => onChange({ ...rule, match: event.target.value }) },
                  h(`option`, { value: `any` }, t(`rule.match.any`)), h(`option`, { value: `all` }, t(`rule.match.all`))))),
            h(Field, { label: t(`rule.keywords`), path: `rules.${index}.keywords`, hint: t(`rule.keywords.hint`), error: errorFor(`rules.${index}.keywords`), full: true },
              h(KeywordInput, { value: rule.keywords, onChange: keywords => onChange({ ...rule, keywords }), error: errorFor(`rules.${index}.keywords`) }))))))
  }

  function SettingsPage() {
    const language = t(`settings.locale`) === `en` ? `en` : `zh`
    const [initialSession] = useState(() => settingsDraftStore.current)
    const [draft, setDraftState] = useState(() => initialSession?.draft ?? null)
    const [baseline, setBaselineState] = useState(() => initialSession?.baseline ?? null)
    const [optionSource, setOptionSource] = useState(null), [loadState, setLoadState] = useState(`loading`), [loadError, setLoadError] = useState(``)
    const [optionsState, setOptionsState] = useState(`loading`), [optionsError, setOptionsError] = useState(``)
    const options = useMemo(() => optionSource ? prepareOptions(optionSource, language) : null, [optionSource, language])
    const [saving, setSaving] = useState(false), [saved, setSaved] = useState(``), [saveError, setSaveError] = useState(``)
    const [restoredNotice, setRestoredNotice] = useState(Boolean(initialSession))
    const [errors, setErrors] = useState([]), [catalog, setCatalog] = useState({ models: {}, info: {} }), [editorVersion, setEditorVersion] = useState(0)
    const [builderTasks, setBuilderTasks] = useState([]), [builderTemplate, setBuilderTemplate] = useState(``)
    const [builderRoute, setBuilderRoute] = useState({ provider: ``, model: ``, reasoningEffort: `` }), [addedTeam, setAddedTeam] = useState(null)
    const requests = useRef({ models: new Map(), info: new Map() })
    const loadRequest = useRef(0), optionsRequest = useRef(0), saveRequest = useRef(0)
    const languageRef = useRef(language), optionsRef = useRef(null), draftRef = useRef(initialSession?.draft ?? null), baselineRef = useRef(initialSession?.baseline ?? null)
    const revision = useRef(initialSession?.revision ?? 0), lastAdded = useRef(null)
    const setBaseline = next => { baselineRef.current = next; setBaselineState(next) }
    languageRef.current = language
    optionsRef.current = options
    const taskHeadingId = useId(), templateHeadingId = useId()

    const loadModels = useCallback((provider, force = false) => {
      if (!provider) return Promise.resolve()
      if (!force && requests.current.models.has(provider)) return requests.current.models.get(provider)
      setCatalog(current => ({ ...current, models: { ...current.models, [provider]: { status: `loading`, data: current.models[provider]?.data ?? [] } } }))
      const promise = remoteCall(`models`, { provider }).then(result => {
        if (!isPlainObject(result) || result.provider !== provider || !Array.isArray(result.models)) throw new Error(t(`validation.malformed`))
        const data = result.models.map(model => ({ id: text(model?.id), name: text(model?.name ?? model?.id), description: text(model?.description) }))
        if (data.some(model => !model.id)) throw new Error(t(`validation.malformed`))
        if (requests.current.models.get(provider) === promise) setCatalog(current => ({ ...current, models: { ...current.models, [provider]: { status: `ready`, data } } }))
        return data
      }).catch(error => {
        if (requests.current.models.get(provider) === promise) setCatalog(current => ({ ...current, models: { ...current.models,
          [provider]: { status: `error`, data: current.models[provider]?.data ?? [], error: error.message || String(error) } } }))
        return []
      })
      requests.current.models.set(provider, promise)
      return promise
    }, [])

    const loadModelInfo = useCallback((provider, model, force = false) => {
      if (!provider || !model) return Promise.resolve()
      const key = `${provider}\0${model}`
      if (!force && requests.current.info.has(key)) return requests.current.info.get(key)
      setCatalog(current => ({ ...current, info: { ...current.info, [key]: { status: `loading`, data: current.info[key]?.data } } }))
      const promise = remoteCall(`modelInfo`, { provider, model }).then(result => {
        if (!isPlainObject(result) || !Array.isArray(result.efforts)) throw new Error(t(`validation.malformed`))
        const data = { efforts: result.efforts.map(effort => ({ id: text(effort?.id), name: text(effort?.name ?? effort?.id), description: text(effort?.description) })),
          defaultEffort: text(result.defaultEffort) }
        if (data.efforts.some(effort => !effort.id)) throw new Error(t(`validation.malformed`))
        if (requests.current.info.get(key) === promise) setCatalog(current => ({ ...current, info: { ...current.info, [key]: { status: `ready`, data } } }))
        return data
      }).catch(error => {
        if (requests.current.info.get(key) === promise) setCatalog(current => ({ ...current, info: { ...current.info,
          [key]: { status: `error`, data: current.info[key]?.data, error: error.message || String(error) } } }))
        return null
      })
      requests.current.info.set(key, promise)
      return promise
    }, [])

    const loadOptions = useCallback(async () => {
      const request = ++optionsRequest.current
      setOptionsState(`loading`); setOptionsError(``)
      try {
        const result = await withTimeout(remoteCall(`options`, {}), REQUEST_TIMEOUT_MS.options)
        const nextOptions = prepareOptions(result, languageRef.current)
        if (request !== optionsRequest.current) return
        optionsRef.current = nextOptions
        setOptionSource(result)
        setOptionsState(`ready`)
        const currentDraft = draftRef.current, currentBaseline = baselineRef.current
        if (currentDraft && currentBaseline && !configurationDirty(currentDraft, currentBaseline)) {
          const nextDraft = withConfigurationMetadata(currentDraft, nextOptions)
          const nextBaseline = withConfigurationMetadata(currentBaseline, nextOptions)
          draftRef.current = nextDraft; setDraftState(nextDraft); setBaseline(nextBaseline)
        }
      } catch (error) {
        if (request === optionsRequest.current) { setOptionsState(`error`); setOptionsError(displayError(error)) }
      }
    }, [])

    const load = useCallback(async () => {
      const request = ++loadRequest.current
      setLoadState(`loading`); setLoadError(``); setSaveError(``); setErrors([]); setAddedTeam(null)
      const configPromise = withTimeout(remoteCall(`config`, {}), REQUEST_TIMEOUT_MS.config)
      void loadOptions()
      try {
        const configResult = await configPromise
        if (!isPlainObject(configResult) || !isPlainObject(configResult.config)) throw new Error(t(`validation.malformed`))
        const nextConfig = optionsRef.current ? withConfigurationMetadata(configResult.config, optionsRef.current) : normalizeConfig(configResult.config)
        if (request !== loadRequest.current) return
        if (draftRef.current === null) {
          setBaseline(nextConfig); draftRef.current = nextConfig; setDraftState(nextConfig); setEditorVersion(value => value + 1)
        } else if (baselineRef.current === null) setBaseline(nextConfig)
        setLoadState(`ready`); setSaved(``)
      } catch (error) {
        if (request !== loadRequest.current) return
        setLoadState(`error`); setLoadError(displayError(error))
      }
    }, [loadOptions])
    useEffect(() => {
      void load()
      return () => {
        loadRequest.current += 1; optionsRequest.current += 1; saveRequest.current += 1
        settingsDraftStore.current = configurationDirty(draftRef.current, baselineRef.current) ? {
          draft: draftRef.current, baseline: baselineRef.current, revision: revision.current,
        } : null
      }
    }, [load])

    const dirty = configurationDirty(draft, baseline)
    const errorFor = path => {
      const issue = errors.find(item => item.path === path)
      return issue ? issueMessage(issue) : undefined
    }
    const allNames = draft?.rules.flatMap(rule => rule.workers.map(worker => worker.name)) ?? []
    const selectedTemplate = options?.teamTemplates.find(template => template.id === builderTemplate)
    const selectionKey = selectedTemplate ? teamSelectionKey(builderTasks, selectedTemplate) : ``
    const remembered = lastAdded.current?.key === selectionKey ? draft?.rules.find(rule => rule.id === lastAdded.current.id) : null
    const matchingTeam = selectedTemplate && draft ? remembered || findMatchingTeam(draft.rules, builderTasks, selectedTemplate) : null
    const builderReady = Boolean(builderTasks.length && selectedTemplate && (matchingTeam || builderRoute.provider && builderRoute.model))

    const updateDraft = updater => {
      const current = draftRef.current
      if (!current) return null
      const next = typeof updater === `function` ? updater(current) : updater
      if (!next || next === current) return current
      revision.current += 1; draftRef.current = next; setDraftState(next); setSaved(``); setAddedTeam(null); setRestoredNotice(false)
      return next
    }
    const updateRule = (index, rule) => updateDraft(current => ({ ...current, rules: current.rules.map((item, itemIndex) => itemIndex === index ? rule : item) }))
    const moveRule = (index, offset) => updateDraft(current => ({ ...current, rules: moveItem(current.rules, index, index + offset) }))
    const deleteRule = index => updateDraft(current => ({ ...current, rules: current.rules.filter((_, itemIndex) => itemIndex !== index) }))
    const focusTeam = id => {
      if (typeof document === `undefined`) return
      const focus = () => {
        const section = document.getElementById(`agy-rule-${id}`)
        if (section) section.open = true
        section?.scrollIntoView({ block: `center`, behavior: `smooth` })
        section?.querySelector(`.agy-rule-name`)?.focus({ preventScroll: true })
      }
      if (typeof requestAnimationFrame === `function`) requestAnimationFrame(focus); else focus()
    }
    const addTeam = () => {
      if (!builderReady) return
      const current = draftRef.current
      const tracked = lastAdded.current?.key === selectionKey ? current.rules.find(rule => rule.id === lastAdded.current.id) : null
      const result = tracked ? { config: current, rule: tracked, added: false } : addTeamRule(current, builderTasks, selectedTemplate, options, builderRoute)
      lastAdded.current = { key: selectionKey, id: result.rule.id }
      if (result.added) { updateDraft(result.config); setErrors([]) }
      setAddedTeam({ name: result.rule.name, existing: !result.added }); focusTeam(result.rule.id)
    }
    const save = async () => {
      const snapshot = draftRef.current
      if (!snapshot) return
      const nextErrors = validateConfig(snapshot)
      const request = ++saveRequest.current, startRevision = revision.current
      setErrors(nextErrors); setSaveError(``); setSaved(``)
      if (nextErrors.length) return
      setSaving(true)
      try {
        const result = await withTimeout(remoteCall(`saveConfig`, { config: cleanConfig(snapshot) }), REQUEST_TIMEOUT_MS.saveConfig)
        if (request !== saveRequest.current) return
        if (!isPlainObject(result) || !isPlainObject(result.config)) throw new Error(t(`validation.malformed`))
        const next = withConfigurationMetadata(result.config, options ?? EMPTY_OPTIONS)
        setBaseline(next); setRestoredNotice(false)
        if (revision.current === startRevision) {
          draftRef.current = next; setDraftState(next); setSaved(`saved`); settingsDraftStore.current = null
        } else {
          setSaved(`savedNewer`)
          settingsDraftStore.current = configurationDirty(draftRef.current, next) ? { draft: draftRef.current, baseline: next, revision: revision.current } : null
        }
      } catch (error) {
        if (request === saveRequest.current) setSaveError(displayError(error))
      } finally { if (request === saveRequest.current) setSaving(false) }
    }
    const reset = () => {
      if (dirty && typeof globalThis.confirm === `function` && !globalThis.confirm(t(`action.reset.confirm`))) return
      saveRequest.current += 1; setSaving(false); lastAdded.current = null; settingsDraftStore.current = null; setRestoredNotice(false)
      updateDraft(normalizeConfig(baseline)); setErrors([]); setSaveError(``); setSaved(``); setAddedTeam(null); setEditorVersion(value => value + 1)
    }
    const focusError = path => {
      if (typeof document === `undefined`) return
      const element = document.querySelector(`[data-field-path="${String(path).replace(/"/g, ``)}"]`)
      if (element) {
        let parent = element.parentElement
        while (parent) { if (parent.tagName === `DETAILS`) parent.open = true; parent = parent.parentElement }
        element.scrollIntoView({ block: `center`, behavior: `smooth` }); element.focus({ preventScroll: true }); return
      }
      const match = /^rules\.(\d+)\./.exec(path), rule = match ? draftRef.current?.rules[Number(match[1])] : null
      if (rule) focusTeam(rule.id)
    }
    useEffect(() => { if (errors.length) focusError(errors[0].path) }, [errors])
    useEffect(() => {
      if (!dirty || typeof window === `undefined`) return
      const guard = event => { event.preventDefault(); event.returnValue = `` }
      window.addEventListener(`beforeunload`, guard)
      return () => window.removeEventListener(`beforeunload`, guard)
    }, [dirty])

    const editorOptions = options ?? EMPTY_OPTIONS
    return h(`div`, { className: `agy-swarm agy-settings` }, h(Style),
      h(`div`, { className: `agy-settings-head` }, h(`div`, null,
        h(`h1`, { className: `agy-settings-title` }, t(`settings.title`)), h(`p`, { className: `agy-settings-intro` }, t(`settings.intro`)))),
      restoredNotice && dirty ? h(`div`, { className: `agy-status`, role: `status` }, t(`state.restored`)) : null,
      loadState === `loading` && !draft ? h(`div`, { className: `agy-settings-loading`, role: `status` }, h(`span`, { className: `agy-spinner` }), t(`state.loading`)) : null,
      loadState === `error` ? h(Alert, { title: t(`state.loadError`), onRetry: load }, loadError) : null,
      draft && options?.providerError ? h(Alert, { title: t(`catalog.providersError`), onRetry: optionsState === `loading` ? undefined : loadOptions },
        `${options.providerError} ${t(`catalog.keepWorking`)}${optionsState === `loading` ? ` ${t(`state.loading`)}` : ``}`) : null,
      draft ? h(`div`, { className: `agy-settings-stack` },
        h(`section`, { className: `agy-card agy-general`, 'aria-label': t(`settings.general`) }, h(`div`, { className: `agy-toggle-copy` },
          h(`div`, { className: `agy-toggle-title` }, t(`settings.autoAssign`)), h(`p`, { className: `agy-toggle-description` }, t(`settings.autoAssign.hint`))),
          h(Switch, { checked: draft.autoAssign, onChange: autoAssign => updateDraft(current => ({ ...current, autoAssign })), label: t(`settings.autoAssign`) })),
        optionsState === `error` ? h(Alert, { title: t(`settings.optionsError`), onRetry: loadOptions }, `${optionsError} ${t(`catalog.keepWorking`)}`) : null,
        optionsState === `loading` ? h(`div`, { className: `agy-settings-inline-status`, role: `status` }, h(`span`, { className: `agy-spinner`, 'aria-hidden': true }), t(`settings.optionsLoading`)) : null,
        h(`section`, { className: `agy-card agy-builder`, 'aria-label': t(`settings.builder`), 'aria-busy': optionsState === `loading` },
          h(`div`, { className: `agy-builder-head` }, h(`h2`, null, t(`settings.builder`)), h(`p`, null, t(`settings.builder.hint`))),
          h(`section`, { className: `agy-builder-step` }, h(`h3`, { id: taskHeadingId }, t(`settings.step.tasks`)),
            h(TaskTypePicker, { options: editorOptions.taskTypes, selected: builderTasks, labelledBy: taskHeadingId, onChange: setBuilderTasks })),
          h(`section`, { className: `agy-builder-step` }, h(`h3`, { id: templateHeadingId }, t(`settings.step.template`)),
            h(TemplatePicker, { options: editorOptions.teamTemplates, roles: editorOptions.roles, selected: builderTemplate, taskTypes: builderTasks, labelledBy: templateHeadingId, onChange: setBuilderTemplate })),
          h(`section`, { className: `agy-builder-step` }, h(`h3`, null, t(`settings.step.model`)),
            h(`p`, { className: `agy-field-hint` }, t(`settings.defaultModel.hint`)),
            h(RouteFields, { value: builderRoute, onChange: setBuilderRoute, providers: editorOptions.providers, catalog, loadModels, loadModelInfo })),
          h(`div`, { className: `agy-builder-footer` }, h(`span`, { className: `agy-field-hint` }, matchingTeam ? t(`settings.existingRule.hint`) : t(`settings.createRule.hint`)),
            h(Button, { variant: `primary`, icon: matchingTeam ? `right` : `plus`, disabled: !builderReady, onClick: addTeam }, t(matchingTeam ? `settings.viewRule` : `settings.createRule`))),
          addedTeam ? h(`div`, { className: `agy-status`, role: `status` }, t(addedTeam.existing ? `settings.teamExists` : `settings.teamAdded`, { value: addedTeam.name })) : null),
        h(`section`, { 'aria-label': t(`settings.teams`) }, h(`div`, { className: `agy-section-head` },
          h(`div`, null, h(`div`, { className: `agy-section-title-wrap` }, h(`h2`, { className: `agy-section-title` }, t(`settings.teams`)),
            h(Badge, { tone: `primary` }, t(`settings.rules.count`, { value: draft.rules.length }))),
            h(`p`, { className: `agy-section-subtitle` }, t(`settings.teams.hint`))),
          h(Button, { size: `small`, icon: `plus`, onClick: () => updateDraft(current => ({ ...current, rules: [...current.rules, createRule()] })) }, t(`settings.addBlankRule`))),
          !draft.rules.length ? h(`div`, { className: `agy-card` }, h(EmptyState, { title: t(`settings.emptyRules`) }, t(`settings.emptyRules.hint`))) : null,
          h(`div`, { className: `agy-settings-stack` }, draft.rules.map((rule, index) => h(RuleEditor, { key: `${rule.id}-${editorVersion}`, rule, index, total: draft.rules.length,
            options: editorOptions, allNames, providers: editorOptions.providers, catalog, loadModels, loadModelInfo, errorFor,
            onChange: next => updateRule(index, next), onMove: offset => moveRule(index, offset), onDelete: () => deleteRule(index) })))),
        h(`details`, { className: `agy-card agy-advanced` }, h(`summary`, null, t(`settings.globalAdvanced`)),
          h(`div`, { className: `agy-advanced-body` }, h(Field, { label: t(`settings.quietMs`), path: `quietMs`, hint: t(`settings.quietMs.hint`), error: errorFor(`quietMs`) },
            h(`input`, { type: `number`, min: 0, max: 3600000, step: 1, value: draft.quietMs,
              onChange: event => updateDraft(current => ({ ...current, quietMs: event.target.value === `` ? `` : event.target.valueAsNumber })) })))),
        saveError ? h(Alert, { title: t(`state.saveError`) }, saveError) : null,
        errors.length ? h(Alert, { title: t(`state.validation`, { value: errors.length }) }, h(`ul`, { className: `agy-error-summary` }, errors.slice(0, 12).map((error, index) => h(`li`, { key: `${error.path}-${index}` },
          h(`button`, { type: `button`, className: `agy-error-link`, onClick: () => focusError(error.path) }, issueLabel(error)))))) : null,
        saved ? h(`div`, { className: `agy-status`, role: `status` }, t(saved === `savedNewer` ? `state.savedNewer` : `state.saved`)) : null,
        h(`div`, { className: `agy-savebar`, role: `region`, 'aria-label': t(`settings.actions`) }, h(`div`, { className: `agy-savebar-state`, role: `status` },
          dirty ? h(`span`, { className: `agy-dirty-dot`, 'aria-hidden': true }) : null, dirty ? t(`state.dirty`) : t(`state.clean`)),
          h(`div`, { className: `agy-settings-actions`, role: `group`, 'aria-label': t(`settings.actions`) }, h(Button, { icon: `reset`, disabled: saving || !dirty, onClick: reset }, t(`action.reset`)),
            h(Button, { variant: `primary`, busy: saving, disabled: loadState !== `ready` || !dirty, onClick: save }, saving ? t(`action.saving`) : t(`action.save`))))) : null)
  }

  function Avatar({ name, role = `worker`, small = false, exited = false, size }) {
    const coordinator = role === `coordinator` || name === `coordinator`
    const seed = coordinator ? 0 : avatarSeedOf(name)
    const pixels = Number.isFinite(size) && size > 0 ? Math.round(size) : size || (small ? 24 : coordinator ? 48 : 32)
    return h(`span`, {
      className: `agy-avatar${small ? ` small` : ``}${coordinator ? ` coordinator` : ``}${exited ? ` agy-avatar-exited` : ``}`,
      title: `@${name}`,
      style: { '--agy-avatar-size': `${pixels}px`, ...(Number.isFinite(size) && size > 0 ? { width: `${pixels}px`, height: `${pixels}px` } : {}) },
      dangerouslySetInnerHTML: { __html: avatarSvg(seed, { coordinator, exited, size: pixels }) },
    })
  }

  function Highlight({ value, query }) {
    const source = String(value ?? ``)
    const needle = query.trim()
    if (!needle) return source
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, `\\$&`)
    const parts = source.split(new RegExp(`(${escaped})`, `ig`))
    return parts.map((part, index) => part.toLocaleLowerCase() === needle.toLocaleLowerCase() ? h(`mark`, { key: index }, part) : part)
  }

  function InlineText({ value, query }) {
    const parts = String(value ?? ``).split(/(`[^`\n]+`)/g)
    return parts.map((part, index) => part.length > 1 && part.startsWith('`') && part.endsWith('`')
      ? h(`code`, { className: `agy-inline-code`, key: index }, part.slice(1, -1))
      : h(Highlight, { value: part, query, key: index }))
  }

  function MessageText({ value, query }) {
    const lines = String(value ?? ``).split(/\r?\n/)
    return h(`div`, { className: `agy-post-text` }, lines.map((line, index) => {
      if (!line.trim()) return null
      if (/^\s*>/.test(line)) return h(`blockquote`, { className: `agy-post-quote`, key: index }, h(InlineText, { value: line.replace(/^\s*>\s?/, ``), query }))
      if (/^\s*(?:[-*•])\s+/.test(line)) return h(`div`, { className: `agy-post-list-item`, key: index },
        h(`span`, { className: `agy-post-bullet`, 'aria-hidden': true }, `•`), h(`span`, null, h(InlineText, { value: line.replace(/^\s*(?:[-*•])\s+/, ``), query })))
      return h(`p`, { className: `agy-post-paragraph`, key: index }, h(InlineText, { value: line, query }))
    }))
  }

  function PostCard({ post, board, query, highlight, onMember }) {
    const [expanded, setExpanded] = useState(false)
    const member = board.members.find(item => item.name === post.from)
    const long = post.text.length > 700
    const shown = long && !expanded ? `${post.text.slice(0, 700)}…` : post.text
    let time = post.at
    try { time = new Intl.DateTimeFormat(undefined, { month: `short`, day: `numeric`, hour: `2-digit`, minute: `2-digit` }).format(new Date(post.at)) } catch {}
    return h(`article`, { className: `agy-post`, id: `agy-post-${board.id}-${post.no}`, tabIndex: -1,
      'data-highlight': highlight, 'data-kind': post.kind, 'aria-label': `#${post.no} @${post.from}` },
      h(Avatar, { name: post.from, role: member?.role ?? post.from }),
      h(`div`, { className: `agy-post-body` },
        h(`div`, { className: `agy-post-head` },
          h(`div`, { className: `agy-post-route` },
            h(`button`, { type: `button`, className: `agy-post-author`, onClick: () => onMember?.(post.from) }, `@${post.from}`),
            h(`span`, { className: `agy-post-arrow`, 'aria-hidden': true }, `→`),
            h(`span`, { className: `agy-post-recipients` }, post.to.length
              ? post.to.map(name => h(`button`, { type: `button`, className: `agy-recipient`, key: name, onClick: () => onMember?.(name) }, `@${name}`))
              : h(`span`, { className: `agy-post-public` }, t(`post.public`)))),
          h(`div`, { className: `agy-post-meta` }, h(`span`, { className: `agy-post-no` }, `#${post.no}`), h(`span`, { 'aria-hidden': true }, ` · `),
            h(`time`, { className: `agy-post-time`, dateTime: post.at, title: post.at }, time))),
        h(MessageText, { value: shown, query }),
        long && h(Button, { size: `small`, variant: `ghost`, className: `agy-post-expand`, onClick: () => setExpanded(value => !value) }, expanded ? t(`post.collapse`) : t(`post.expand`))))
  }

  function Timeline({ board, posts, query, onMember, highlight, limit, onMore, emptyAction }) {
    if (!posts.length) return h(EmptyState, { icon: `message`, title: t(`timeline.empty`), action: emptyAction }, t(`timeline.empty.hint`))
    return h(`div`, { className: `agy-discussion-list` }, posts.length > limit && h(`div`, { className: `agy-show-more` }, h(Button, { size: `small`, onClick: onMore }, t(`timeline.showMore`, { value: Math.min(40, posts.length - limit) }))),
      h(`div`, { className: `agy-timeline` }, posts.slice(-limit).map(post => h(PostCard, { key: post.no, post, board, query, highlight: highlight === post.no, onMember }))))
  }

  function MemberCard({ member, board, readOnly = false, busyKey, onTell, onRevise, onRemove, onOpenPost, onFilter, directory = false }) {
    const [editing, setEditing] = useState(false)
    const [brief, setBrief] = useState(member.brief)
    const [expanded, setExpanded] = useState(false)
    const [detailsOpen, setDetailsOpen] = useState(!directory)
    const [confirming, setConfirming] = useState(false)
    const removeTriggerRef = useRef(null)
    useEffect(() => { if (!editing) setBrief(member.brief) }, [member.brief, editing])
    const busy = action => busyKey === `${action}-${member.name}`
    const active = board.phase === `active` && member.state !== `killed`
    const canDirect = active && member.started && [`worker`, `verifier`].includes(member.role)
    const canRevise = active && member.role === `worker`
    const canRemove = active && [`worker`, `verifier`].includes(member.role)
    const long = member.brief.length > 300
    const routeLabel = member.route ? `${member.route.provider} / ${member.route.model}${member.route.reasoningEffort ? ` · ${member.route.reasoningEffort}` : ``}` : ``
    const assignment = [...board.posts].reverse().find(post => post.to.includes(member.name) && [`goal`, `brief`].includes(post.kind))
    const assignmentText = assignment ? `${t(`kind.${assignment.kind}`)} · ${assignment.text.replace(/\s+/g, ` `).trim()}` : ``
    const activity = [...board.posts].reverse().find(post => post.from === member.name)
    const activityText = activity ? `${t(`kind.${activity.kind}`)} · ${activity.text.replace(/\s+/g, ` `).trim()}` : ``
    const summary = member.brief.replace(/\s+/g, ` `).trim() || t(`member.noSummary`)
    let activityTime = activity?.at ?? ``
    try { if (activity) activityTime = new Intl.DateTimeFormat(undefined, { month: `short`, day: `numeric`, hour: `2-digit`, minute: `2-digit` }).format(new Date(activity.at)) } catch {}
    const saveBrief = async () => {
      if (!brief.trim()) return
      const result = await onRevise(member.name, brief)
      if (result?.ok) setEditing(false)
    }
    const details = h(React.Fragment, null,
      h(`div`, { className: `agy-member-meta` }, member.group && h(Badge, { title: `@${member.group}` }, `@${member.group}`), member.reviewer && h(Badge, { title: t(`member.reviewer`, { value: member.reviewer }) }, t(`member.reviewer`, { value: member.reviewer })), member.cwd && h(Badge, { className: `agy-member-path`, title: member.cwd }, member.cwd)),
      h(`div`, null, h(`div`, { className: `agy-field-label` }, t(`member.brief`)), h(`p`, { className: `agy-member-brief${long && !expanded ? ` clamped` : ``}` }, member.brief),
        long && h(`button`, { type: `button`, className: `agy-link`, onClick: () => setExpanded(value => !value) }, expanded ? t(`session.collapse`) : t(`session.expand`))),
      h(`div`, { className: `agy-member-activity` }, h(`span`, { className: `agy-field-label` }, t(`member.assignment`)),
        assignment ? h(`button`, { type: `button`, className: `agy-link agy-member-activity-link`, title: assignment.text, onClick: () => onOpenPost?.(assignment.no) }, `#${assignment.no} · ${assignmentText}`) : h(`span`, { className: `agy-member-activity-empty` }, t(`member.assignment.none`))),
      h(`div`, { className: `agy-member-activity` }, h(`span`, { className: `agy-field-label` }, t(`member.latestPost`)),
        activity ? h(`button`, { type: `button`, className: `agy-link agy-member-activity-link`, title: activity.text, onClick: () => onOpenPost?.(activity.no) }, `#${activity.no} · ${activityText}`) : h(`span`, { className: `agy-member-activity-empty` }, t(`member.latestPost.none`)),
        activity && h(`time`, { className: `agy-member-activity-time`, dateTime: activity.at, title: activity.at }, activityTime)),
      member.fault && h(`div`, { className: `agy-member-fault`, role: `alert` }, h(`strong`, null, `${t(`member.fault`)}: `), member.fault),
      h(`div`, { className: `agy-member-report` }, member.role === `worker` || member.report ? (member.report ? h(`button`, { type: `button`, className: `agy-link`, onClick: () => onOpenPost?.(member.report) }, t(`member.report`, { value: member.report })) : h(`span`, null, t(`member.noReport`))) : h(`span`, null, t(`role.${member.role}`)),
        member.verdict && h(Badge, { tone: member.verdict === `pass` ? `primary` : member.verdict === `changes` ? `error` : `neutral` }, t(`verdict.${member.verdict}`))),
      h(`div`, { className: `agy-member-actions`, role: `group`, 'aria-label': t(`member.actions`, { value: member.name }) }, h(Button, { size: `small`, variant: `ghost`, icon: `message`, onClick: () => onFilter?.(member.name) }, t(`member.filter`)),
        !readOnly && canDirect && h(Button, { size: `small`, icon: `send`, onClick: () => onTell(member.name) }, t(`member.tell`)),
        !readOnly && canRevise && h(Button, { size: `small`, icon: `edit`, disabled: editing, onClick: () => { setBrief(member.brief); setEditing(true); setConfirming(false); setDetailsOpen(true) } }, t(`member.revise`)),
        !readOnly && canRemove && h(Button, { buttonRef: removeTriggerRef, size: `small`, icon: `trash`, variant: `danger`, disabled: confirming, onClick: () => { setConfirming(true); setEditing(false); setDetailsOpen(true) } }, t(`member.remove`))))
    return h(`article`, { className: `agy-card agy-member-card${directory ? ` directory agy-directory-card` : ``}${member.role === `coordinator` ? ` coordinator-card is-coordinator` : ``}`, 'data-state': member.state, 'data-role': member.role },
      h(`div`, { className: `agy-member-head` },
        directory
          ? h(`div`, { className: `agy-member-identity` }, h(Avatar, { name: member.name, role: member.role, exited: member.state === `killed` }),
              h(`div`, { className: `agy-member-copy` }, h(`div`, { className: `agy-member-name-row` }, h(`span`, { className: `agy-member-name`, title: `@${member.name}` }, `@${member.name}`), h(Badge, { title: t(`role.${member.role}`) }, t(`role.${member.role}`))),
                h(`div`, { className: `agy-member-summary`, title: summary }, summary)))
          : h(React.Fragment, null, h(Avatar, { name: member.name, role: member.role, exited: member.state === `killed` }),
              h(`div`, { className: `agy-member-identity` }, h(`div`, { className: `agy-member-name-row` }, h(`span`, { className: `agy-member-name`, title: `@${member.name}` }, `@${member.name}`), h(Badge, { title: t(`role.${member.role}`) }, t(`role.${member.role}`))),
                h(`div`, { className: `agy-member-summary`, title: summary }, summary))),
        h(`div`, { className: `agy-member-side` }, h(`div`, { className: `agy-member-model`, title: routeLabel || t(member.started ? `member.started` : `member.notStarted`) },
          member.route?.model || t(member.started ? `member.started` : `member.notStarted`), activity ? ` · #${activity.no}` : ``, member.pendingRoute && ` · ${t(`member.routePending`)}`),
          h(Badge, { tone: member.state === `working` ? `primary` : member.state === `killed` ? `error` : `neutral`, className: `agy-member-state` }, t(`member.${member.state}`))),
        directory && h(Button, { size: `small`, variant: `ghost`, className: `agy-member-expand`, icon: `chevron`, 'aria-expanded': detailsOpen, onClick: () => setDetailsOpen(value => !value) }, t(detailsOpen ? `session.collapse` : `session.expand`))),
      directory && !detailsOpen ? null : details,
      editing && h(`div`, { className: `agy-edit-box` }, h(Field, { label: t(`member.revise.label`) }, h(`textarea`, { value: brief, rows: 6, maxLength: 10000, autoFocus: true, onChange: event => setBrief(event.target.value), onKeyDown: event => { if (event.key === `Escape`) { setEditing(false); setBrief(member.brief) } } })),
        h(`div`, { className: `agy-edit-actions` }, h(Button, { size: `small`, disabled: busy(`revise`), onClick: () => { setEditing(false); setBrief(member.brief) } }, t(`action.cancel`)),
          h(Button, { size: `small`, variant: `primary`, icon: `send`, busy: busy(`revise`), disabled: !brief.trim(), onClick: saveBrief }, t(`member.revise.save`)))),
      confirming && h(ConfirmBar, { label: t(`member.remove.confirm`, { value: member.name }), confirmLabel: t(`member.remove.yes`), busy: busy(`remove`), triggerRef: removeTriggerRef,
        onCancel: () => setConfirming(false), onConfirm: async () => { const result = await onRemove(member.name); if (result?.ok) setConfirming(false) } }))
  }

  function edgePath(edge) {
    const { source, target } = edge
    const bend = Math.max(30, Math.abs(target.y - source.y) * .42)
    return `M ${source.x} ${source.y + (target.y > source.y ? 29 : -29)} C ${source.x} ${source.y + (target.y > source.y ? bend : -bend)}, ${target.x} ${target.y - (target.y > source.y ? bend : -bend)}, ${target.x} ${target.y + (target.y > source.y ? -29 : 29)}`
  }

  function HoneycombNode({ node, onSelect }) {
    const coordinator = node.kind === `coordinator`
    const member = node.member || node.members[0]
    const titleLines = coordinator ? [t(`role.coordinator`), ``] : worklineTitleLines(node.title)
    const hexWidth = node.rx * 2
    const hexHeight = node.ry * 2
    // 头像一律圆形、绝不叠放：1 人 70% 短边，2 人并排，3 人以上网格，全部落在六边形内。
    const avatars = hexAvatarLayout(node.rx, node.ry, node.members.length)
    const labelHeight = Number.isFinite(node.labelHeight) ? node.labelHeight : Math.min(60, Math.max(34, Math.round(hexHeight * 0.26)))
    // 标签区 < 56px 时只放一行标题（仍保留进度条），避免文字被裁切。
    const dense = labelHeight < 56
    const activate = () => onSelect?.(node.id)
    return h(`g`, { className: `agy-graph-node agy-hex-node ${coordinator ? `coordinator` : `task`}${node.passed ? ` is-complete` : ``}`,
      'data-role': coordinator ? `coordinator` : member?.role, 'data-state': member?.state, 'data-node-id': node.id,
      role: `button`, tabIndex: 0, 'aria-label': coordinator ? t(`role.coordinator`) : `@${node.id}`,
      onClick: activate, onKeyDown: event => { if (event.key === `Enter` || event.key === ` `) { event.preventDefault(); activate() } } },
      h(`title`, null, coordinator ? t(`role.coordinator`) : `${node.id}\n${node.brief}`),
      h(`polygon`, { className: `agy-hex-shape`, points: hexPoints(node.x, node.y, node.rx, node.ry) }),
      h(`foreignObject`, { x: node.x - node.rx, y: node.y - node.ry, width: hexWidth, height: hexHeight + labelHeight, className: `agy-hex-foreign` },
        h(`div`, { className: `agy-hex-content` },
          h(`div`, { className: `agy-hex-face`, style: { height: `${hexHeight}px` } },
          h(`div`, { className: `agy-hex-avatars`, style: { width: `${Math.round(avatars.width)}px`, height: `${Math.round(avatars.height)}px` } },
            node.members.map((item, index) => {
              const position = avatars.positions[index] || { x: 0, y: 0 }
              return h(`span`, { key: item.id || item.name, className: `agy-hex-avatar`,
                style: { left: `${Math.round(avatars.width / 2 + position.x - avatars.size / 2)}px`, top: `${Math.round(avatars.height / 2 + position.y - avatars.size / 2)}px` } },
                h(Avatar, { name: item.name, role: item.role, exited: item.state === `killed`, size: avatars.size }))
            }))),
          h(`div`, { className: `agy-hex-label${dense ? ` dense` : ``}`, style: { height: `${labelHeight}px` } },
            h(`div`, { className: `agy-hex-title` }, titleLines[0]), titleLines[1] && !dense && h(`div`, { className: `agy-hex-title second` }, titleLines[1]),
            coordinator
              ? h(`div`, { className: `agy-hex-progress-text` }, t(`graph.completed`, { done: node.completed, total: node.total }))
              : h(React.Fragment, null,
                  h(`div`, { className: `agy-hex-progress-text` }, `${node.done}/${node.total} · ${node.passed ? t(`workline.complete`) : t(`member.${member?.state || `waiting`}`)}`),
                  h(`div`, { className: `agy-hex-progress`, 'aria-hidden': true }, h(`span`, { style: { width: `${node.done / node.total * 100}%` } })))))))
  }

  function GraphView({ board, onSelect, replay = true }) {
    const postCount = board.posts.length
    const [cursor, setCursor] = useState(postCount)
    const [mode, setMode] = useState(`honeycomb`)
    const cursorRef = useRef(postCount)
    const previousPostCount = useRef(postCount)
    const [playing, setPlaying] = useState(false)
    const [speed, setSpeed] = useState(1)
    const [uniform, setUniform] = useState(true)
    const [zoom, setZoom] = useState(1)
    const [compact, setCompact] = useState(() => typeof window !== `undefined` && window.innerWidth < 640)
    const [canvasBox, setCanvasBox] = useState({ width: 0, height: 0 })
    const [fallbackFullscreen, setFallbackFullscreen] = useState(false)
    const [nativeFullscreen, setNativeFullscreen] = useState(false)
    const cardRef = useRef(null)
    const canvasRef = useRef(null)
    const marker = `agy-arrow-${useId().replaceAll(`:`, ``)}`
    useEffect(() => {
      cursorRef.current = board.posts.length; previousPostCount.current = board.posts.length
      setCursor(board.posts.length); setPlaying(false); setZoom(1); setFallbackFullscreen(false); setMode(`honeycomb`)
    }, [board.id])
    useEffect(() => { cursorRef.current = cursor }, [cursor])
    useEffect(() => {
      const wasLive = cursorRef.current >= previousPostCount.current
      if (wasLive) { cursorRef.current = postCount; setCursor(postCount) }
      else if (cursorRef.current > postCount) { cursorRef.current = postCount; setCursor(postCount) }
      previousPostCount.current = postCount
    }, [postCount])
    useEffect(() => {
      if (!replay || !playing) return
      if (cursor >= postCount) { setPlaying(false); return }
      const current = board.posts[cursor]
      const next = board.posts[cursor + 1]
      const elapsed = current && next ? Date.parse(next.at) - Date.parse(current.at) : 0
      const interval = uniform || !Number.isFinite(elapsed) ? 700 : Math.max(180, Math.min(4000, elapsed))
      const timer = setTimeout(() => setCursor(value => Math.min(postCount, value + 1)), interval / speed)
      return () => clearTimeout(timer)
    }, [replay, playing, cursor, postCount, board.posts, speed, uniform])
    useEffect(() => {
      if (typeof document === `undefined`) return
      const change = () => setNativeFullscreen(document.fullscreenElement === cardRef.current)
      document.addEventListener(`fullscreenchange`, change)
      return () => document.removeEventListener(`fullscreenchange`, change)
    }, [])
    // Esc 退出全屏后按钮状态必须同步：原生全屏由 fullscreenchange 兜底，CSS 全屏在此收尾。
    useEffect(() => {
      if (!fallbackFullscreen || typeof document === `undefined`) return
      const onKeyDown = event => { if (event.key === `Escape`) { event.stopPropagation(); setFallbackFullscreen(false) } }
      document.addEventListener(`keydown`, onKeyDown)
      return () => document.removeEventListener(`keydown`, onKeyDown)
    }, [fallbackFullscreen])
    useEffect(() => {
      const element = cardRef.current
      if (!element || typeof ResizeObserver === `undefined`) return
      const measure = () => {
        const card = cardRef.current
        const canvas = canvasRef.current
        if (card && card.clientWidth > 0) setCompact(card.clientWidth < 640)
        if (!canvas) return
        const width = Math.round(canvas.clientWidth)
        const height = Math.round(canvas.clientHeight)
        if (width < 1 || height < 1) return
        setCanvasBox(current => current.width === width && current.height === height ? current : { width, height })
      }
      const observer = new ResizeObserver(measure)
      observer.observe(element)
      if (canvasRef.current) observer.observe(canvasRef.current)
      measure()
      return () => observer.disconnect()
    }, [])
    const position = replay ? cursor : postCount
    const fullscreen = nativeFullscreen || fallbackFullscreen
    const model = useMemo(() => buildHoneycomb(board, position, { compact, box: fullscreen ? canvasBox : null }),
      [board, position, compact, fullscreen, canvasBox.width, canvasBox.height])
    const mentionEdges = useMemo(() => buildMentionEdges(board, model, position), [board, model, position])
    const visibleEdges = mode === `mentions` ? mentionEdges : model.edges
    const status = replayStatus(board.posts, position)
    const live = position === postCount
    const seek = value => {
      const next = Math.max(0, Math.min(postCount, value))
      cursorRef.current = next; setPlaying(false); setCursor(next)
    }
    const togglePlay = () => {
      if (!postCount) return
      if (!playing && cursor >= postCount) { cursorRef.current = 0; setCursor(0) }
      setPlaying(value => !value)
    }
    const toggleFullscreen = async () => {
      if (fallbackFullscreen) { setFallbackFullscreen(false); return }
      if (nativeFullscreen && typeof document !== `undefined`) { await document.exitFullscreen?.(); return }
      const element = cardRef.current
      if (element?.requestFullscreen) {
        try { await element.requestFullscreen(); return } catch { /* 宿主禁用原生全屏时回落到 CSS 覆盖层 */ }
      }
      setFallbackFullscreen(true)
    }
    let time = ``
    if (status.current) {
      time = status.current.at
      try { time = new Intl.DateTimeFormat(undefined, { month: `short`, day: `numeric`, hour: `2-digit`, minute: `2-digit` }).format(new Date(status.current.at)) } catch {}
    }
    if (!board.members.length) return h(EmptyState, { icon: `graph`, title: t(`graph.empty`) })
    return h(`div`, { className: `agy-card agy-graph-card${fullscreen ? ` is-fullscreen` : ``}`, ref: cardRef },
      replay && h(React.Fragment, null,
        h(`div`, { className: `agy-replay-player` },
          h(`div`, { className: `agy-replay-buttons`, role: `group`, 'aria-label': t(`graph.player`) },
            h(`button`, { type: `button`, disabled: !cursor, title: t(`graph.first`), 'aria-label': t(`graph.first`), onClick: () => seek(0) }, `|◀`),
            h(`button`, { type: `button`, disabled: !cursor, title: t(`graph.previous`), 'aria-label': t(`graph.previous`), onClick: () => seek(cursor - 1) }, `◀`),
            h(`button`, { type: `button`, className: `agy-replay-play`, disabled: !postCount, title: t(playing ? `graph.pause` : `graph.play`), 'aria-label': t(playing ? `graph.pause` : `graph.play`), onClick: togglePlay }, h(Icon, { name: playing ? `pause` : `play`, size: 16 })),
            h(`button`, { type: `button`, disabled: cursor >= postCount, title: t(`graph.next`), 'aria-label': t(`graph.next`), onClick: () => seek(cursor + 1) }, `▶`),
            h(`button`, { type: `button`, disabled: cursor >= postCount, title: t(`graph.last`), 'aria-label': t(`graph.last`), onClick: () => seek(postCount) }, `▶|`)),
          h(`input`, { className: `agy-replay-range`, type: `range`, min: 0, max: postCount, step: 1, value: position, 'aria-label': t(`graph.position`),
            'aria-valuetext': `${position} / ${postCount}`, onChange: event => seek(Number(event.target.value)) }),
          h(`span`, { className: `agy-live-note${live && board.phase === `active` ? ` is-live` : ``}` }, h(`span`, { className: `agy-live-dot` }), live && board.phase === `active` ? t(`live.active`) : t(`live.ended`))),
        h(`div`, { className: `agy-replay-status-row` },
          h(`div`, { className: `agy-replay-status`, role: `status` }, `${status.position} of ${status.total} · ${status.current ? `#${status.current.no} at ${time}` : `#0`} (+${status.deltaSeconds}s)`),
          h(`div`, { className: `agy-segmented agy-graph-modes`, role: `group`, 'aria-label': t(`graph.mode`) },
            h(`button`, { type: `button`, className: `agy-segment`, 'aria-pressed': mode === `honeycomb`, onClick: () => setMode(`honeycomb`) }, t(`graph.honeycomb`)),
            h(`button`, { type: `button`, className: `agy-segment`, 'aria-pressed': mode === `mentions`, onClick: () => setMode(`mentions`) }, t(`graph.mentions`)))),
        h(`div`, { className: `agy-replay-options` },
          h(`label`, null, h(`span`, { className: `agy-sr` }, t(`graph.timing`)), h(`select`, { value: uniform ? `uniform` : `actual`, 'aria-label': t(`graph.timing`), onChange: event => setUniform(event.target.value === `uniform`) },
            h(`option`, { value: `uniform` }, t(`graph.uniform`)), h(`option`, { value: `actual` }, t(`graph.actual`)))),
          h(`label`, null, h(`span`, { className: `agy-sr` }, t(`graph.speed`)), h(`select`, { value: String(speed), 'aria-label': t(`graph.speed`), onChange: event => setSpeed(Number(event.target.value)) },
            [.5, 1, 2, 4].map(value => h(`option`, { key: value, value: String(value) }, `${value}×`)))))),
      h(`div`, { className: `agy-graph-canvas`, ref: canvasRef },
        h(`div`, { className: `agy-graph-tools`, role: `group`, 'aria-label': t(`graph.viewTools`) },
          h(`button`, { type: `button`, disabled: zoom <= .7, title: t(`graph.zoomOut`), 'aria-label': t(`graph.zoomOut`), onClick: () => setZoom(value => Math.max(.7, Number((value - .1).toFixed(1)))) }, `−`),
          h(`button`, { type: `button`, disabled: zoom >= 1.8, title: t(`graph.zoomIn`), 'aria-label': t(`graph.zoomIn`), onClick: () => setZoom(value => Math.min(1.8, Number((value + .1).toFixed(1)))) }, `＋`),
          h(`button`, { type: `button`, title: t(fullscreen ? `graph.exitFullscreen` : `graph.fullscreen`), 'aria-label': t(fullscreen ? `graph.exitFullscreen` : `graph.fullscreen`), onClick: toggleFullscreen }, h(Icon, { name: `expand`, size: 16 }))),
        h(`div`, { className: `agy-graph-scroll` }, h(`svg`, { className: `agy-graph agy-honeycomb`, viewBox: `0 0 ${model.width} ${model.height}`, role: `img`, 'aria-label': t(mode === `mentions` ? `graph.mentions` : `graph.honeycomb`),
          preserveAspectRatio: `xMidYMid meet`, style: fullscreen ? { width: `${zoom * 100}%`, height: `100%` } : { width: `${zoom * 100}%` } },
          h(`title`, null, board.title), h(`defs`, null, h(`marker`, { id: marker, viewBox: `0 0 10 10`, refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: `auto` }, h(`path`, { d: `M 0 0 L 10 5 L 0 10 z`, fill: `context-stroke` }))),
          visibleEdges.map(edge => h(`path`, { key: edge.id, className: `agy-graph-edge agy-hex-edge kind-${edge.kind}${edge.complete ? ` is-complete` : ``}${edge.fresh ? ` is-fresh` : ``}`, d: edge.path, markerEnd: `url(#${marker})` }, h(`title`, null, edge.label || `@coordinator → @${edge.id} · ${t(`kind.${edge.kind}`)}`))),
          h(HoneycombNode, { node: model.coordinator, onSelect }), model.tasks.map(node => h(HoneycombNode, { key: node.id, node, onSelect }))))),
      h(`div`, { className: `agy-graph-legend` }, h(`span`, { className: `complete` }, `—— ${t(`graph.legend.complete`)}`), h(`span`, { className: `fresh` }, `—— ${t(`graph.legend.fresh`)}`), h(`span`, { className: `waiting` }, `---→ ${t(`graph.legend.waiting`)}`)))
  }

  function Filters({ board, query, setQuery, member, setMember, count }) {
    return h(`div`, { className: `agy-card agy-filterbar` }, h(`div`, { className: `agy-search` }, h(`label`, { className: `agy-sr` }, t(`filter.search`)),
      h(`input`, { type: `search`, value: query, placeholder: t(`filter.search.placeholder`), onChange: event => setQuery(event.target.value) }), h(`span`, { className: `agy-search-icon` }, h(Icon, { name: `search`, size: 15 }))),
      h(`button`, { type: `button`, className: `agy-filter-icon`, title: t(`filter.member`), 'aria-label': t(`filter.member`), onClick: event => event.currentTarget.nextElementSibling?.querySelector(`select`)?.focus() }, h(Icon, { name: `filter`, size: 16 })),
      h(`label`, { className: `agy-member-filter` }, h(`span`, { className: `agy-sr` }, t(`filter.member`)), h(`select`, { value: member, onChange: event => setMember(event.target.value) }, h(`option`, { value: `` }, t(`filter.member`)), board.members.map(item => h(`option`, { key: item.id, value: item.name }, `@${item.name} · ${t(`role.${item.role}`)}`)))),
      h(`span`, { className: `agy-filter-count` }, t(`filter.results`, { value: count })), (query || member) && h(Button, { size: `small`, variant: `ghost`, icon: `close`, onClick: () => { setQuery(``); setMember(``) } }, t(`filter.clear`)))
  }

  function Composer({ board, run, busyKey, mode, setMode, target, setTarget, focusSignal }) {
    const [value, setValue] = useScopedDraft(board.id)
    const [sendError, setSendError] = useState(``)
    const textareaRef = useRef(null)
    const targets = board.members.filter(member => member.started && [`worker`, `verifier`].includes(member.role) && member.state !== `killed`)
    useEffect(() => { if (focusSignal) textareaRef.current?.focus() }, [focusSignal])
    useEffect(() => { if (mode === `tell` && !targets.some(member => member.name === target)) setTarget(targets[0]?.name ?? ``) }, [board, mode, target])
    const insert = name => {
      setValue(current => `${current}${current && !/\s$/.test(current) ? ` ` : ``}@${name} `)
      textareaRef.current?.focus()
    }
    const send = async () => {
      if (!value.trim() || (mode === `tell` && !target)) return
      const endpoint = mode === `public` ? `post` : `tell`
      const args = mode === `public` ? { text: value } : { name: target, text: value }
      setSendError(``)
      const result = await run(`${mode}-composer`, endpoint, args, mode === `public` ? t(`composer.public.success`) : t(`composer.direct.success`, { value: target }))
      if (result?.ok) setValue(``)
      else setSendError(result?.message || result?.error?.message || t(`error.generic`))
    }
    return h(`div`, { className: `agy-composer-wrap` }, h(`div`, { className: `agy-composer` },
      h(`div`, { className: `agy-composer-top` }, h(`div`, { className: `agy-segmented`, role: `group`, 'aria-label': t(`composer.public`) },
        h(`button`, { type: `button`, className: `agy-segment`, 'aria-pressed': mode === `public`, onClick: () => setMode(`public`) }, t(`composer.public`)),
        h(`button`, { type: `button`, className: `agy-segment`, 'aria-pressed': mode === `tell`, onClick: () => setMode(`tell`) }, t(`composer.direct`))),
        mode === `tell` && h(`label`, { className: `agy-target` }, h(`span`, { className: `agy-sr` }, t(`composer.target`)), h(`select`, { value: target, disabled: !targets.length, onChange: event => setTarget(event.target.value) },
          !targets.length && h(`option`, { value: `` }, t(`composer.noTarget`)), targets.map(member => h(`option`, { value: member.name, key: member.id }, `@${member.name} · ${t(`role.${member.role}`)}`))))),
      mode === `public` && h(`div`, { className: `agy-mentions` }, h(`span`, { className: `agy-mentions-label` }, t(`composer.mentions`)),
        [`lead`, `all`, ...board.members.filter(member => ![`coordinator`, `monitor`].includes(member.role) && member.state !== `killed`).map(member => member.name)].map(name => h(`button`, { type: `button`, className: `agy-mention`, key: name, onClick: () => insert(name) }, `@${name}`))),
      mode === `tell` && !targets.length && h(`div`, { className: `agy-field-hint` }, t(`composer.noTarget`)),
      h(`div`, { className: `agy-composer-input` }, h(`label`, { className: `agy-sr` }, mode === `public` ? t(`composer.public`) : t(`composer.direct`)),
        h(`textarea`, { ref: textareaRef, value, rows: 2, maxLength: 50000, 'aria-invalid': Boolean(sendError), placeholder: t(`composer.placeholder.${mode === `public` ? `public` : `direct`}`), onChange: event => setValue(event.target.value), onKeyDown: event => { if (event.key === `Enter` && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void send() } } }),
        h(Button, { variant: `primary`, icon: `send`, className: `agy-composer-send`, busy: busyKey === `${mode}-composer`, disabled: !value.trim() || (mode === `tell` && !target), onClick: send }, busyKey === `${mode}-composer` ? t(`composer.sending`) : t(mode === `public` ? `composer.send` : `composer.send.direct`))),
      sendError ? h(Alert, { title: t(`composer.error`) }, `${sendError} ${t(`composer.draftKept`)}`) : null,
      h(`div`, { className: `agy-composer-foot` }, h(`span`, null, t(`composer.shortcut`)), h(`span`, null, value.length))))
  }

  function StartBoard({ sessionId, run, busyKey, error }) {
    const [objective, setObjective] = useScopedDraft(sessionId)
    const start = async () => {
      if (!objective.trim()) return
      const result = await run(`start`, `start`, { objective: objective.trim() }, value => value?.mode === `auto` ? t(`start.auto`) : value?.mode === `followup` ? t(`start.followup`) : t(`start.success`))
      if (result?.ok) setObjective(``)
    }
    return h(`div`, { className: `agy-swarm agy-start` }, h(Style), h(`div`, { className: `agy-start-card` }, h(`div`, { className: `agy-start-icon` }, h(Icon, { name: `network`, size: 25 })),
      h(`h1`, { className: `agy-start-title` }, t(`start.title`)), h(`p`, { className: `agy-start-hint` }, t(`start.hint`)), h(`p`, { className: `agy-session-entry-hint` }, t(`session.entryHint`)),
      !sessionId && h(Alert, { title: t(`start.error`) }, t(`session.unavailable`)), error && h(Alert, { title: t(`start.error`) }, error),
      h(Field, { label: t(`start.label`) }, h(`textarea`, { value: objective, rows: 6, maxLength: 50000, autoFocus: true, disabled: !sessionId || busyKey === `start`, placeholder: t(`start.placeholder`), onChange: event => setObjective(event.target.value), onKeyDown: event => { if (event.key === `Enter` && (event.ctrlKey || event.metaKey)) { event.preventDefault(); void start() } } })),
      h(`div`, { className: `agy-start-actions` }, h(`span`, { className: `agy-start-command` }, t(`start.command`)), h(Button, { variant: `primary`, icon: `network`, busy: busyKey === `start`, disabled: !sessionId || !objective.trim(), onClick: start }, busyKey === `start` ? t(`start.starting`) : t(`start.action`)))))
  }

  function WorklineCard({ member, onOpenPost }) {
    const [expanded, setExpanded] = useState(false)
    const line = worklineFor(member)
    const status = line.passed ? `pass` : member.state
    return h(`article`, { className: `agy-workline-card${line.passed ? ` is-complete` : ``}`, 'data-state': status, 'data-member': member.name },
      h(`div`, { className: `agy-workline-main` },
        h(`span`, { className: `agy-workline-dot`, 'aria-hidden': true }),
        h(Avatar, { name: member.name, role: member.role, small: true }),
        h(`div`, { className: `agy-workline-copy` }, h(`div`, { className: `agy-workline-title`, title: line.title }, line.title),
          h(`div`, { className: `agy-workline-acceptance`, title: line.acceptance }, line.acceptance)),
        h(Badge, { tone: line.passed ? `primary` : `neutral` }, line.passed ? t(`workline.complete`) : t(`member.${member.state}`)),
        h(`div`, { className: `agy-workline-progress`, 'aria-label': t(`workline.progress`, { done: line.done, total: line.total }) },
          h(`span`, { className: `agy-workline-progress-value` }, `${line.done}/${line.total}`),
          h(`span`, { className: `agy-workline-progress-track` }, h(`span`, { style: { width: `${line.done / line.total * 100}%` } }))),
        h(Button, { size: `small`, variant: `ghost`, icon: `chevron`, className: `agy-workline-expand`, 'aria-expanded': expanded, onClick: () => setExpanded(value => !value) }, t(expanded ? `session.collapse` : `session.expand`))),
      expanded && h(`div`, { className: `agy-workline-details` }, h(`p`, null, line.brief || t(`member.noSummary`)),
        line.latest && h(Button, { size: `small`, variant: `ghost`, icon: `right`, onClick: () => onOpenPost?.(line.latest.no) }, t(`workline.latest`, { value: line.latest.no }))))
  }

  function SessionPage({ sessionId, useProjection }) {
    const board = useProjection(`agySwarm`)
    const [tab, setTab] = useState(`overview`)
    const [query, setQuery] = useState(``)
    const [member, setMember] = useState(``)
    const [memberQuery, setMemberQuery] = useState(``)
    const [limit, setLimit] = useState(60)
    const [busyKey, setBusyKey] = useState(``)
    const [error, setError] = useState(null)
    const [notice, setNotice] = useState(null)
    const [confirmStop, setConfirmStop] = useState(false)
    const [expandedObjective, setExpandedObjective] = useState(false)
    const [composerMode, setComposerMode] = useState(`public`)
    const [composerTarget, setComposerTarget] = useState(``)
    const [focusSignal, setFocusSignal] = useState(0)
    const [highlight, setHighlight] = useState(null)
    const [showLatest, setShowLatest] = useState(false)
    const [unread, setUnread] = useState(0)
    const stopTriggerRef = useRef(null)
    const scrollRef = useRef(null)
    const followRef = useRef(true)
    const previousPostCount = useRef(board?.posts.length ?? 0)
    useEffect(() => {
      setTab(`overview`); setQuery(``); setMember(``); setMemberQuery(``); setLimit(60); setBusyKey(``); setError(null); setNotice(null)
      setConfirmStop(false); setExpandedObjective(false); setComposerMode(`public`); setComposerTarget(``); setFocusSignal(0); setHighlight(null)
      setShowLatest(false); setUnread(0); followRef.current = true; previousPostCount.current = board?.posts.length ?? 0
    }, [sessionId])
    useEffect(() => { setLimit(60) }, [query, member])
    useEffect(() => { if (!notice) return; const timer = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(timer) }, [notice])
    const run = useCallback(async (key, endpoint, args, success) => {
      if (!sessionId) { setError(t(`session.unavailable`)); return { ok: false } }
      setBusyKey(key); setError(null); setNotice(null)
      try {
        const value = await remoteCall(endpoint, { sessionId, ...args })
        setNotice(typeof success === `function` ? success(value) : success || null)
        return { ok: true, value }
      } catch (cause) {
        const message = cause?.message || String(cause)
        if (!key.endsWith(`-composer`)) setError(message)
        return { ok: false, error: cause, message }
      } finally { setBusyKey(current => current === key ? `` : current) }
    }, [sessionId])
    const scrollToLatest = (behavior = `instant`) => {
      followRef.current = true; setShowLatest(false); setUnread(0)
      const scroll = () => scrollTimelineToLatest(scrollRef.current, behavior)
      if (typeof requestAnimationFrame === `function`) requestAnimationFrame(scroll); else scroll()
    }
    const changeTab = next => { setTab(next); if (next === `messages`) setHighlight(null) }
    const updateQuery = value => { setQuery(value); setHighlight(null) }
    const updateMember = value => { setMember(value); setHighlight(null) }
    const openPost = no => {
      const index = board?.posts.findIndex(post => post.no === no) ?? -1
      followRef.current = false
      setTab(`messages`); setQuery(``); setMember(``)
      setLimit(index < 0 ? 60 : Math.max(60, (board?.posts.length ?? 0) - index)); setHighlight(no)
    }
    useEffect(() => {
      if (tab !== `messages` || highlight !== null || !board) return
      followRef.current = true; setShowLatest(false); setUnread(0)
      const scroll = () => scrollTimelineToLatest(scrollRef.current, `instant`)
      if (typeof requestAnimationFrame === `function`) { const frame = requestAnimationFrame(scroll); return () => cancelAnimationFrame(frame) }
      scroll()
    }, [tab, board?.id, query, member])
    useEffect(() => {
      if (tab !== `messages` || highlight !== null) return undefined
      const element = scrollRef.current
      // 滚动器可能是宿主的 .scrollBody，也可能是 window；订阅目标由 timelineScrollTarget
      // 统一决定，所以「用户上滚 → 停止跟随」在两种宿主形态下都成立。
      const target = timelineScrollTarget(element)
      if (!target) return undefined
      const onScroll = () => {
        const atBottom = timelineFollowsLatest(element)
        followRef.current = atBottom; setShowLatest(!atBottom)
        if (atBottom) setUnread(0)
      }
      target.addEventListener(`scroll`, onScroll, { passive: true })
      onScroll()
      return () => target.removeEventListener(`scroll`, onScroll)
    }, [tab, board?.id, board?.posts.length, query, member, highlight])
    useEffect(() => {
      const count = board?.posts.length ?? 0
      const previous = previousPostCount.current
      const added = Math.max(0, count - previous)
      previousPostCount.current = count
      if (!added || tab !== `messages` || highlight !== null) return
      if (followRef.current) scrollToLatest()
      else { setUnread(value => value + added); setShowLatest(true) }
    }, [board?.posts.length])
    useEffect(() => {
      if (tab !== `messages` || highlight === null || !board) return
      const locate = () => {
        const element = document.getElementById(`agy-post-${board.id}-${highlight}`)
        element?.scrollIntoView({ block: `center`, behavior: `smooth` }); element?.focus({ preventScroll: true })
      }
      if (typeof requestAnimationFrame === `function`) { const frame = requestAnimationFrame(locate); return () => cancelAnimationFrame(frame) }
      locate()
    }, [tab, highlight, board?.id])
    if (board === undefined) return h(`div`, { className: `agy-swarm agy-start`, 'aria-busy': true, 'aria-label': t(`session.loading`) }, h(Style), h(`div`, { className: `agy-start-card` }, h(`div`, { className: `agy-skeleton` }), h(`p`, { className: `agy-start-hint` }, t(`session.loading`))))
    if (board === null) return h(StartBoard, { key: `start-${sessionId ?? `none`}`, sessionId, run, busyKey, error })
    const stats = boardStats(board)
    const posts = filterPosts(board, query, member)
    const active = board.phase === `active`
    const selectMember = name => { setMember(name); setTab(`messages`); setHighlight(null) }
    const tell = name => { setComposerMode(`tell`); setComposerTarget(name); setTab(`messages`); setFocusSignal(value => value + 1) }
    const clearFilters = h(Button, { size: `small`, onClick: () => { updateQuery(``); updateMember(``) } }, t(`filter.clear`))
    const hasWorkers = board.members.some(item => item.role === `worker`)
    const liveWorkers = board.members.filter(item => item.role === `worker` && item.state !== `killed`)
    const reviewWorker = liveWorkers.find(item => item.report > 0 && item.verdict === `pending`)
    const changesWorker = liveWorkers.find(item => item.verdict === `changes`)
    const workingMember = board.members.find(item => item.state === `working`)
    const nextAction = !active ? t(`session.next.archived`) : !liveWorkers.length ? t(`session.next.addWorker`) :
      changesWorker ? t(`session.next.revise`, { value: changesWorker.name }) : reviewWorker ? t(`session.next.review`, { value: reviewWorker.reviewer || `coordinator` }) :
      workingMember ? t(`session.next.working`, { value: workingMember.name }) : t(`session.next.start`, { value: liveWorkers[0].name })
    const normalizedMemberQuery = memberQuery.trim().toLocaleLowerCase()
    const directoryMembers = board.members.filter(item => !normalizedMemberQuery || [item.name, t(`role.${item.role}`), item.brief, item.route?.model]
      .some(value => String(value || ``).toLocaleLowerCase().includes(normalizedMemberQuery)))
    const renderMember = item => h(MemberCard, { key: `member-${sessionId ?? `none`}-${board.id}-${item.id}`, member: item, board, busyKey, directory: true,
      onTell: tell, onRevise: (name, brief) => run(`revise-${name}`, `revise`, { name, brief }, t(`member.revise.success`, { value: name })),
      onRemove: name => run(`remove-${name}`, `removeMember`, { name }, t(`member.remove.success`, { value: name })),
      onOpenPost: openPost, onFilter: selectMember })
    const memberCards = directoryMembers.map(renderMember)
    const coordinatorCards = directoryMembers.filter(item => item.role === `coordinator`).map(renderMember)
    const activeMemberCards = directoryMembers.filter(item => item.role !== `coordinator` && item.state !== `killed`).map(renderMember)
    const exitedMemberCards = directoryMembers.filter(item => item.state === `killed`).map(renderMember)
    return h(`div`, { className: `agy-swarm agy-session`, 'data-tab': tab }, h(Style),
      h(`div`, { className: `agy-session-header` },
        h(`div`, { className: `agy-session-toolbar` }, h(Tabs, { label: t(`view.overview.label`), value: tab, onChange: changeTab, items: [
          { id: `overview`, label: t(`view.overview`), icon: `network` }, { id: `messages`, label: t(`view.messages`), icon: `message`, count: board.posts.length },
          { id: `members`, label: t(`view.members`), icon: `users`, count: board.members.length }, { id: `graph`, label: t(`view.graph`), icon: `graph` },
        ] }), h(`span`, { className: `agy-live-note${active ? ` is-live` : ``}` }, h(`span`, { className: `agy-live-dot` }), t(active ? `live.active` : `live.ended`)))),
      h(`div`, { className: `agy-session-body` },
        h(`div`, { className: `agy-session-stage` },
          // 这个节点只是「解析滚动器的锚点」：它自己不滚动（overflow:visible），
          // 滚轮交给宿主容器；滚动监听由一个 effect 挂在真正吃滚轮的目标上。
          h(`div`, { className: `agy-session-scroll`, ref: scrollRef }, h(`div`, { className: `agy-session-inner` },
          h(`div`, { className: `agy-session-content` },
            error && h(Alert, { title: t(`start.error`) }, error), notice && h(`div`, { className: `agy-status`, role: `status` }, notice), !active && h(Alert, { neutral: true }, t(`phase.archived`)),
            tab === `overview` && h(`div`, { className: `agy-overview` },
              h(`section`, { className: `agy-goal-section` }, h(`div`, { className: `agy-goal-heading` }, h(`div`, null,
                h(`p`, { className: `agy-section-kicker` }, t(`overview.goal`)), h(`h1`, { className: `agy-title`, title: board.title }, board.title)),
                active && h(Button, { buttonRef: stopTriggerRef, size: `small`, variant: `danger`, icon: `stop`, disabled: Boolean(busyKey), onClick: () => setConfirmStop(true) }, t(`session.stop`))),
                h(`p`, { className: `agy-objective${!expandedObjective ? ` clamped` : ``}` }, board.objective),
                board.objective.length > 140 && h(`button`, { type: `button`, className: `agy-link`, onClick: () => setExpandedObjective(value => !value) }, expandedObjective ? t(`session.collapse`) : t(`session.expand`)),
                h(`p`, { className: `agy-overview-next` }, `${t(`session.next`)}：${nextAction}`),
                confirmStop && active && h(ConfirmBar, { label: t(`session.stop.confirm`), confirmLabel: t(`session.stop.yes`), busy: busyKey === `stop`, triggerRef: stopTriggerRef,
                  onCancel: () => setConfirmStop(false), onConfirm: async () => { const result = await run(`stop`, `stop`, {}, t(`stop.success`)); if (result.ok) setConfirmStop(false) } })),
              h(`details`, { className: `agy-completion` }, h(`summary`, null,
                h(`strong`, null, h(`span`, { className: `agy-completion-check`, 'aria-hidden': true }, `✓`), t(`overview.completed`, { done: stats.passed, total: liveWorkers.length })), h(Icon, { name: `chevron`, size: 16 })),
                h(`div`, { className: `agy-completion-details` }, liveWorkers.map(item => h(`div`, { key: item.id }, h(`span`, null, `@${item.name}`), h(`span`, null, t(item.verdict === `pass` ? `workline.complete` : `member.${item.state}`)))))),
              h(`section`, { className: `agy-overview-section` }, h(`div`, { className: `agy-section-head` }, h(`h2`, null, t(`overview.worklines`)), h(Badge, null, liveWorkers.length)),
                liveWorkers.length ? h(`div`, { className: `agy-workline-list` }, liveWorkers.map(item => h(WorklineCard, { key: item.id, member: item, onOpenPost: openPost }))) : h(EmptyState, { icon: `network`, title: t(`members.noWorkers`) }, t(`members.noWorkers.hint`))),
              h(`section`, { className: `agy-overview-section` }, h(`div`, { className: `agy-section-head` }, h(`h2`, null, t(`overview.team`)), h(Button, { size: `small`, variant: `ghost`, onClick: () => changeTab(`members`) }, t(`members.showAll`))),
                h(`div`, { className: `agy-team-card` }, h(Avatar, { name: `coordinator`, role: `coordinator` }),
                  h(`div`, { className: `agy-team-copy` }, h(`div`, { className: `agy-team-name` }, `@coordinator · ${t(`role.coordinator`)}`),
                    h(`p`, null, board.members.find(item => item.role === `coordinator`)?.brief || t(`overview.team.summary`, { members: stats.members, workers: liveWorkers.length, passed: stats.passed }))),
                  h(`div`, { className: `agy-team-stats` }, h(`strong`, null, `${stats.passed}/${liveWorkers.length}`), h(`span`, null, t(`overview.worklines`)))))),
            tab === `messages` && h(`section`, { className: `agy-discussion-panel` },
              h(Filters, { board, query, setQuery: updateQuery, member, setMember: updateMember, count: posts.length }),
              h(Timeline, { board, posts, query, onMember: selectMember, highlight, limit, onMore: () => setLimit(value => value + 40), emptyAction: clearFilters })),
            tab === `members` && h(`section`, { className: `agy-member-directory` },
              h(`div`, { className: `agy-member-searchbar` }, h(`div`, { className: `agy-search` }, h(`label`, { className: `agy-sr` }, t(`members.search`)),
                h(`input`, { type: `search`, value: memberQuery, placeholder: t(`members.search.placeholder`), onChange: event => setMemberQuery(event.target.value) }), h(`span`, { className: `agy-search-icon` }, h(Icon, { name: `search`, size: 15 }))),
                memberQuery && h(Button, { size: `small`, variant: `ghost`, icon: `close`, onClick: () => setMemberQuery(``) }, t(`filter.clear`))),
              memberCards.length ? h(React.Fragment, null, coordinatorCards, h(`div`, { className: `agy-member-grid directory-grid` }, activeMemberCards),
                exitedMemberCards.length > 0 && h(`details`, { className: `agy-exited-group` }, h(`summary`, null, h(Icon, { name: `chevron`, size: 15 }), t(`members.exited`, { value: exitedMemberCards.length })),
                  h(`div`, { className: `agy-member-grid directory-grid` }, exitedMemberCards)))
                : h(EmptyState, { icon: `users`, title: hasWorkers ? t(`members.empty`) : t(`members.noWorkers`), action: memberQuery && h(Button, { size: `small`, onClick: () => setMemberQuery(``) }, t(`filter.clear`)) }, t(`members.noWorkers.hint`))),
            tab === `graph` && h(`div`, { className: `agy-graph-view` }, h(GraphView, { board, onSelect: selectMember }))))),
          tab === `messages` && showLatest && h(`button`, { type: `button`, className: `agy-latest-button`, onClick: () => scrollToLatest(`smooth`) },
            h(`span`, null, t(`timeline.latestButton`)), unread > 0 && h(`span`, { className: `agy-unread-badge`, 'aria-label': t(`timeline.unread`, { value: unread }) }, unread))),
          active && tab === `messages` && h(Composer, { key: `composer-${sessionId ?? `none`}-${board.id}`, board, run, busyKey, mode: composerMode, setMode: setComposerMode, target: composerTarget, setTarget: setComposerTarget, focusSignal })))
  }

  function LegacyBoard({ board }) {
    const [tab, setTab] = useState(`messages`)
    const [query, setQuery] = useState(``)
    const [member, setMember] = useState(``)
    const [replay, setReplay] = useState(null)
    useEffect(() => { setReplay(null); setQuery(``); setMember(``) }, [board.id])
    useEffect(() => {
      if (!replay?.playing) return
      const timer = setInterval(() => setReplay(current => {
        if (!current) return null
        if (current.index >= board.posts.length) return { ...current, playing: false }
        return { ...current, index: current.index + 1 }
      }), 700)
      return () => clearInterval(timer)
    }, [replay?.playing, board.posts.length])
    const shown = replay ? { ...board, posts: board.posts.slice(0, replay.index) } : board
    const posts = filterPosts(shown, query, member)
    const selectMember = name => { setMember(name); setTab(`messages`) }
    return h(`div`, { className: `agy-swarm agy-compact` }, h(Style), h(`div`, { className: `agy-compact-head` }, h(`div`, null, h(`div`, { className: `agy-compact-title` }, board.title), h(`div`, { className: `agy-compact-objective` }, board.objective)), h(Badge, { tone: board.phase === `active` ? `primary` : `neutral` }, t(`phase.${board.phase}`))),
      h(Tabs, { label: t(`view.overview.label`), value: tab, onChange: setTab, items: [{ id: `messages`, label: t(`view.messages`), icon: `message`, count: board.posts.length }, { id: `members`, label: t(`view.members`), icon: `users`, count: board.members.length }, { id: `graph`, label: t(`view.graph`), icon: `graph` }] }),
      replay && h(`div`, { className: `agy-replay` }, h(Button, { size: `small`, icon: replay.playing ? `pause` : `play`, onClick: () => setReplay(current => ({ ...current, playing: !current.playing })) }, t(replay.playing ? `legacy.pause` : `legacy.play`)),
        h(`input`, { type: `range`, min: 0, max: board.posts.length, value: replay.index, 'aria-label': t(`legacy.position`), onChange: event => setReplay({ index: Number(event.target.value), playing: false }) }),
        h(Badge, null, `${replay.index}/${board.posts.length}`), h(Button, { size: `small`, variant: `ghost`, onClick: () => setReplay(null) }, t(`legacy.exitReplay`))),
      tab === `messages` && h(React.Fragment, null, h(`div`, { className: `agy-panel-head` }, h(`span`, { className: `agy-live-note` }, h(`span`, { className: `agy-live-dot` }), replay ? t(`legacy.position`) : t(`legacy.follow`)),
        !replay && h(Button, { size: `small`, variant: `ghost`, icon: `play`, onClick: () => setReplay({ index: Math.min(1, board.posts.length), playing: false }) }, t(`legacy.replay`))),
        h(Filters, { board, query, setQuery, member, setMember, count: posts.length }), h(Timeline, { board: shown, posts, query, onMember: selectMember, limit: 80, onMore: () => {}, emptyAction: h(Button, { size: `small`, onClick: () => { setQuery(``); setMember(``) } }, t(`filter.clear`)) })),
      tab === `members` && h(`div`, { className: `agy-member-grid` }, board.members.map(item => h(MemberCard, { key: item.id, member: item, board, readOnly: true, onOpenPost: no => { setTab(`messages`); setQuery(`#${no}`) }, onFilter: selectMember }))),
      tab === `graph` && h(GraphView, { board: shown, onSelect: selectMember, replay: false }))
  }

  function LivePanel({ useProjection }) {
    const board = useProjection(`agySwarm`)
    return board ? h(LegacyBoard, { board }) : null
  }

  function CommandView({ node, content, useProjection }) {
    const board = useProjection(`agySwarm`)
    const value = node?.outcome?.text ?? content ?? `/swarm …`
    if (board && commandMatchesBoard(value, board)) return h(LegacyBoard, { board })
    return h(`pre`, { className: `agy-swarm agy-command`, role: node?.outcome?.kind === `error` ? `alert` : undefined }, h(Style), String(value ?? ``))
  }

  // 「启用鲸群协作」：与 DSH 内置「启用智能体团队协作」放在同一个模型与推理等级菜单里。
  // 这一行只负责显示和保存开关；自动建队由 Host 在 user/message 上完成。
  function ModeRow(props) {
    const child = props.useSession(snapshot => Boolean(snapshot?.subagent))
    const listed = props.useSessions(state => state?.byId?.[props.sessionId]?.origin === `subagent`)
    if (child || listed) return null
    return h(ModeRowRoot, props)
  }

  function ModeRowRoot({ useProjection, locked, reportFailure, setAutoMode, t }) {
    const mode = useProjection(`agySwarmMode`)
    const [pending, setPending] = useState(false)
    const [failure, setFailure] = useState(``)
    if (mode === undefined) return null
    const select = enabled => {
      if (pending || locked) return
      setPending(true)
      setFailure(``)
      Promise.resolve().then(() => setAutoMode(enabled)).catch(error => {
        const message = error instanceof Error ? error.message : String(error)
        setFailure(message)
        if (typeof reportFailure === `function`) reportFailure(t(`mode.failed`, { message }))
      }).finally(() => setPending(false))
    }
    return h(React.Fragment, null,
      h(Style),
      h(`div`, { className: `agy-mode-row` },
        h(`span`, { className: `agy-mode-label`, title: t(`mode.description`) }, t(`mode.label`)),
        h(Switch, { checked: mode.enabled === true, onChange: select, label: t(`mode.label`), disabled: Boolean(locked) || pending })),
      failure ? h(`span`, { className: `agy-sr`, role: `status` }, failure) : null)
  }

  return { SettingsPage, SessionPage, LivePanel, CommandView, ModeRow }
}

function SettingsIcon({ size = 20, active = false }) {
  const React = require(`react`)
  return React.createElement(`svg`, { width: size, height: size, viewBox: `0 0 24 24`, fill: `none`, stroke: `currentColor`,
    strokeWidth: active ? 2.1 : 1.8, strokeLinecap: `round`, strokeLinejoin: `round`, 'aria-hidden': true },
    React.createElement(`circle`, { cx: 12, cy: 5, r: 2.5 }), React.createElement(`circle`, { cx: 5, cy: 18, r: 2.5 }),
    React.createElement(`circle`, { cx: 19, cy: 18, r: 2.5 }), React.createElement(`path`, { d: `M10.9 7.2 6.1 15.7M13.1 7.2l4.8 8.5M7.5 18h9` }))
}

function apply(ctx) {
  const React = require(`react`)
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), `agy-swarm: dictionaries`)
  const t = ctx.locale.bind(NS)
  const descriptors = descriptorsFor(PACKAGE, ENDPOINTS)
  let mounting
  const remoteCall = async (endpoint, args) => {
    if (!ENDPOINTS.includes(endpoint)) throw new Error(`Unknown swarm endpoint: ${endpoint}`)
    if (!mounting) mounting = Promise.resolve(ctx.remote.$mount({ package: PACKAGE, descriptors })).then(() => {
      const remote = ctx.get(`remote.${PACKAGE}`)
      if (!remote) throw new Error(t(`error.remoteMissing`))
      return remote
    }).catch(error => { mounting = undefined; throw error })
    const remote = await mounting
    if (typeof remote[endpoint] !== `function`) throw new Error(`${t(`error.remoteMissing`)} (${endpoint})`)
    return unwrapRemoteResult(await remote[endpoint](args))
  }
  const { SettingsPage, SessionPage, LivePanel, CommandView, ModeRow } = createComponents(React, t, remoteCall)
  ctx.slots.inject(`settings.section`, () => ctx.slots.register({ name: `settings.section`, id: `agy-swarm`, order: 12, label: () => t(`settings.tab`), locale: NS }, SettingsPage))
  ctx.slots.inject(`settings.section.icon`, () => ctx.slots.register({ name: `settings.section.icon`, id: `agy-swarm`, order: 12 }, SettingsIcon))
  ctx.slots.inject(`conversation.view`, () => ctx.slots.register({ name: `conversation.view`, id: `agy-swarm`, order: 20, label: () => t(`tab`), locale: NS }, SessionPage))
  ctx.slots.inject(`conversation.session.header.actions.subagent.footer`, () => ctx.slots.register({ name: `conversation.session.header.actions.subagent.footer`, id: `agy-swarm-live`, order: 10 }, LivePanel))
  ctx.slots.inject(`conversation.session.panel.section`, () => ctx.slots.register({ name: `conversation.session.panel.section`, id: `agy-swarm-panel`, order: 260 }, LivePanel))
  ctx.slots.inject(`conversation.chat.commandview`, () => ctx.slots.register({ name: `conversation.chat.commandview`, key: `swarm` }, CommandView))
  ctx.slots.inject(`conversation.input.model.options`, () => ctx.slots.register({
    name: `conversation.input.model.options`, id: `agy-swarm-mode`, locale: NS,
    inject: sessionId => ({ setAutoMode: enabled => remoteCall(`setMode`, { sessionId, enabled }) }),
  }, ModeRow))
}

const inject = [`slots`, `locale`, `remote`]
exports.apply = apply
exports.inject = inject
return module.exports;
}});
