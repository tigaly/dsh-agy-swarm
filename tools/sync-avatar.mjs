#!/usr/bin/env node
// 把 lib/avatar.js 的纯实现同步进 lib/client.js 的 __AGY_AVATAR_START__ / __AGY_AVATAR_END__ 区块。
//
// client.js 是手写的单文件客户端，头像实现以「同一份源码复制两份」的方式内嵌（文件头注释也这么写）。
// 改头像时只改 lib/avatar.js，然后跑这个脚本同步，避免两份实现漂移。
//
//   node tools/sync-avatar.mjs            # 只检查，不同步（不一致时退出码 1）
//   node tools/sync-avatar.mjs --write    # 真的写回 lib/client.js
//   node tools/sync-avatar.mjs --file D:\path\to\client.js --write
//
// 只替换两个标记之间的内容，标记本身与区块外的代码一行不动。

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const START = '// __AGY_AVATAR_START__';
const END = '// __AGY_AVATAR_END__';

function parseArgs(argv) {
  const options = { write: false, file: resolve('lib/client.js'), source: resolve('lib/avatar.js') };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '-h' || argument === '--help') {
      console.log('用法: node tools/sync-avatar.mjs [--write] [--file lib/client.js] [--source lib/avatar.js]');
      process.exit(0);
    }
    if (argument === '--write') { options.write = true; continue; }
    const [flag, inline] = argument.split(/=(.*)/s, 2);
    const value = () => (inline !== undefined ? inline : argv[++index]);
    if (flag === '--file') options.file = resolve(value());
    else if (flag === '--source') options.source = resolve(value());
    else throw new Error(`未知参数: ${argument}`);
  }
  return options;
}

/** 取 lib/avatar.js 里 export 之前的全部源码，就是需要内嵌的那份实现。 */
export function pureBlockOf(source) {
  const exportIndex = source.lastIndexOf('export {');
  if (exportIndex < 0) throw new Error('lib/avatar.js 里找不到 `export {`，无法确定内嵌区块的结尾。');
  const block = source.slice(0, exportIndex).replace(/\s+$/, '');
  for (const needle of ['const AVATAR_VARIANTS', 'function avatarSeedOf', 'function avatarSvg']) {
    if (!block.includes(needle)) throw new Error(`lib/avatar.js 的区块缺少 ${needle}，拒绝同步。`);
  }
  return block;
}

export function spliceBlock(clientSource, block) {
  const startIndex = clientSource.indexOf(START);
  const endIndex = clientSource.indexOf(END);
  if (startIndex < 0 || endIndex < 0) throw new Error(`client.js 里找不到 ${START} / ${END} 标记。`);
  if (endIndex < startIndex) throw new Error('client.js 的标记顺序反了。');
  // 统一用 LF 写入：提交进 git 的 blob 就是 LF，这样在 CRLF 检出（core.autocrlf=true）上
  // 写回也不会产生整块换行差异。比较时两侧都归一化，避免换行把门禁判红。
  const normalized = block.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const head = clientSource.slice(0, startIndex + START.length);
  const tail = clientSource.slice(endIndex);
  return `${head}\n${normalized}\n${tail}`;
}

/** 比较时忽略换行差异：CRLF 检出与 LF 提交内容应当视为一致。 */
export function sameContent(left, right) {
  return left.replace(/\r\n/g, '\n').replace(/\r/g, '\n') === right.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export async function syncAvatar({ write = false, file, source } = {}) {
  const sourcePath = source || resolve('lib/avatar.js');
  const clientPath = file || resolve('lib/client.js');
  const [sourceText, clientText] = await Promise.all([
    readFile(sourcePath, 'utf8'),
    readFile(clientPath, 'utf8'),
  ]);
  const block = pureBlockOf(sourceText);
  const next = spliceBlock(clientText, block);
  const changed = !sameContent(next, clientText);
  if (changed && write) {
    await writeFile(clientPath, next, 'utf8');
  }
  return { changed, block, before: clientText, after: next };
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]).endsWith('sync-avatar.mjs');

if (invokedDirectly) {
  try {
    const options = parseArgs(process.argv.slice(2));
    const result = await syncAvatar(options);
    if (!result.changed) {
      console.log('client.js 的头像区块已经和 lib/avatar.js 一致。');
    } else if (options.write) {
      console.log(`已同步：lib/client.js 的头像区块写入 ${Buffer.byteLength(result.block)} 字节。`);
    } else {
      console.error('client.js 的头像区块与 lib/avatar.js 不一致。加 --write 同步。');
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`同步失败：${error.message}`);
    process.exitCode = 1;
  }
}
