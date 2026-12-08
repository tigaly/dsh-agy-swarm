#!/usr/bin/env node
// 兼容任务说明中的 preview.mjs 入口，并把宽/高与页签名转换为 render.mjs 参数。
import { main } from './render.mjs';

const args = process.argv.slice(2);
const translated = [];
let width = '';
let height = '';
for (let index = 0; index < args.length; index += 1) {
  const argument = args[index];
  const [flag, inline] = argument.split(/=(.*)/s, 2);
  const value = () => inline ?? args[++index];
  if (flag === '--width') width = value();
  else if (flag === '--height') height = value();
  else if (flag === '--page' && ['overview', 'messages', 'members'].includes(inline ?? args[index + 1])) {
    translated.push('--page', 'session', '--tab', value());
  } else translated.push(argument);
}
if (width || height) translated.push('--viewport', `${width || 800}x${height || 800}`);
await main(translated);
