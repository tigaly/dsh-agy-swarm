#!/usr/bin/env bash
# 把当前工作区打包并安装到 DSH profile，带备份与回滚。
#
#   ./tools/install-local.sh                 # 安装到 desktop profile
#   PROFILE=web ./tools/install-local.sh     # 安装到 web profile
#
# 安装后必须重启 DSH 才会加载新的 host / client 代码（插件在进程启动时读取）。
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
PROFILE="${PROFILE:-desktop}"
PROFILE_DIR="$(cygpath -u "$DSH_HOME" 2>/dev/null || echo "$DSH_HOME")/profiles/$PROFILE"
TARGET="$PROFILE_DIR/node_modules/dsh-agy-swarm"
BACKUP_ROOT="$(cygpath -u "$DSH_HOME" 2>/dev/null || echo "$DSH_HOME")/backups"
STAMP="$(date +%Y%m%d-%H%M%S)"

[[ -d "$(dirname "$TARGET")" ]] || { echo "profile 目录不存在: $(dirname "$TARGET")" >&2; exit 1; }

echo "== 1/5 校验源码"
cd "$REPO_DIR"
node --check lib/client.js
node --check lib/typert.host.js
node --check index.js
npm test --silent

echo "== 2/5 打包到发布目录"
RELEASE_DIR="${RELEASE_DIR:-/n/pi-tmp/swarm-release}"
mkdir -p "$RELEASE_DIR"
PKG_NAME="$(npm pack --silent --pack-destination "$RELEASE_DIR" | tail -1)"
PKG_PATH="$RELEASE_DIR/$PKG_NAME"
echo "   $PKG_PATH"

if [[ -d "$TARGET" ]]; then
  echo "== 3/5 备份现有安装"
  mkdir -p "$BACKUP_ROOT"
  mv "$TARGET" "$BACKUP_ROOT/dsh-agy-swarm-$STAMP"
  echo "   $BACKUP_ROOT/dsh-agy-swarm-$STAMP"
else
  echo "== 3/5 无现有安装，跳过备份"
fi

echo "== 4/5 解包到 profile 并固定 manifest"
mkdir -p "$TARGET"
tar -xzf "$PKG_PATH" --strip-components=1 -C "$TARGET"
node -e "
  const fs = require('fs');
  const [dir, manifestPath, spec] = process.argv.slice(1);
  const pkg = JSON.parse(fs.readFileSync(dir + '/package.json', 'utf8'));
  for (const rel of ['lib/client.js', 'lib/avatar.js', 'lib/typert.host.js', 'index.js', 'src/service.js', 'src/runtime.js']) {
    if (!fs.existsSync(dir + '/' + rel)) throw new Error('缺文件: ' + rel);
  }
  // DSH 每次启动都会按 profile manifest 重新 npm install；不钉住这里，重启后会被旧 tgz 覆盖。
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.dependencies = manifest.dependencies || {};
  manifest.dependencies['dsh-agy-swarm'] = spec;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log('   已安装', pkg.name + '@' + pkg.version, '→', spec);
" "$TARGET" "$PROFILE_DIR/package.json" "file:$(cygpath -w "$PKG_PATH")"

echo "== 5/5 完成"
echo "下一步：重启 DSH（插件在进程启动时加载），重启后到 设置 → 鲸群 检查配置页，"
echo "在任意会话的「对话 | 轨迹」右侧点「鲸群」页签检查会话面板。"
echo "回滚：rm -rf '$TARGET' && mv '$BACKUP_ROOT/dsh-agy-swarm-$STAMP' '$TARGET'"
