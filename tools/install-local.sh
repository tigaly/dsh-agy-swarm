#!/usr/bin/env bash
# 把当前工作区打包并安装到 DSH profile，带备份与失败回滚。
#
#   ./tools/install-local.sh                 # 安装到 desktop profile
#   PROFILE=web ./tools/install-local.sh     # 安装到 web profile
#
# 安装后必须重启 DSH 才会加载新的 host / client 代码（插件在进程启动时读取）。
# 改名迁移（dsh-agy-swarm -> @tigaly/dsh-whale-pod）也由这里完成：删旧依赖键、换 bundle 名单、
# 把 profile override 行的 name 改成新包名；旧 board 与配置（id: agy-swarm）保持不动。
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
PROFILE="${PROFILE:-desktop}"
DSH_HOME_POSIX="$(cygpath -u "$DSH_HOME" 2>/dev/null || echo "$DSH_HOME")"
PROFILE_DIR="$DSH_HOME_POSIX/profiles/$PROFILE"
BACKUP_ROOT="$DSH_HOME_POSIX/backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
RUN_BACKUP="$BACKUP_ROOT/install-$STAMP"

# MSYS 路径不能直接交给原生 Node 的 require；先 cd，再用相对路径读 manifest。
PKG_ID="$(cd "$REPO_DIR" && node -p "require('./package.json').name")"
LEGACY_IDS="dsh-agy-swarm"
SAFE_ID="${PKG_ID//\//-}"
SAFE_ID="${SAFE_ID//@/}"
TARGET="$PROFILE_DIR/node_modules/$PKG_ID"
MANIFEST="$PROFILE_DIR/package.json"
PROFILE_PATCH="$PROFILE_DIR/cordis.patch.yml"
PROFILE_LOCK="$PROFILE_DIR/pnpm-lock.yaml"

[[ -d "$PROFILE_DIR" ]] || { echo "profile 目录不存在: $PROFILE_DIR" >&2; exit 1; }
[[ -d "$PROFILE_DIR/node_modules" ]] || { echo "profile 没有 node_modules: $PROFILE_DIR/node_modules" >&2; exit 1; }

restore() {
  local rc=$?
  if [[ $rc -ne 0 ]]; then
    echo "!! 安装失败（rc=$rc），回滚 profile 与旧安装" >&2
    for pair in "$MANIFEST" "$PROFILE_PATCH" "$PROFILE_LOCK"; do
      [[ -f "$RUN_BACKUP/$(basename "$pair")" ]] && cp -a "$RUN_BACKUP/$(basename "$pair")" "$pair"
    done
    rm -rf "$TARGET"
    [[ -d "$RUN_BACKUP/old-install" ]] && mv "$RUN_BACKUP/old-install" "$TARGET"
    echo "   已回滚；备份保留在 $RUN_BACKUP" >&2
  fi
}

echo "== 1/5 校验源码"
cd "$REPO_DIR"
node --check lib/client.js
node --check lib/typert.host.js
node --check index.js
npm test --silent

echo "== 2/5 打包到发布目录"
RELEASE_DIR="${RELEASE_DIR:-$REPO_DIR/dist}"
mkdir -p "$RELEASE_DIR"
PKG_NAME="$(npm pack --silent --pack-destination "$RELEASE_DIR" | tail -1)"
PKG_PATH="$RELEASE_DIR/$PKG_NAME"
echo "   $PKG_PATH"

echo "== 3/5 备份现有安装与 profile 文件"
mkdir -p "$RUN_BACKUP"
for pair in "$MANIFEST" "$PROFILE_PATCH" "$PROFILE_LOCK"; do
  [[ -f "$pair" ]] && cp -a "$pair" "$RUN_BACKUP/$(basename "$pair")"
done
if [[ -d "$TARGET" ]]; then
  mv "$TARGET" "$RUN_BACKUP/old-install"
  echo "   旧安装 -> $RUN_BACKUP/old-install"
else
  echo "   无现有安装，跳过旧包备份"
fi
trap restore EXIT

echo "== 4/5 解包并同步 profile 身份"
mkdir -p "$TARGET"
tar -xzf "$PKG_PATH" --strip-components=1 -C "$TARGET"
node "$REPO_DIR/tools/install-profile.mjs" \
  "$TARGET" "$MANIFEST" "$PROFILE_PATCH" "file:$(cygpath -w "$PKG_PATH")" "$PKG_ID" "$LEGACY_IDS"

trap - EXIT

echo "== 5/5 完成"
echo "下一步：重启 DSH（插件在进程启动时加载），重启后到 设置 → 鲸群 检查配置页，"
echo "在任意会话的「对话 | 轨迹」右侧点「鲸群」页签检查会话面板。"
echo "回滚：DSH 退出后执行"
echo "  rm -rf '$TARGET'"
echo "  for f in package.json cordis.patch.yml pnpm-lock.yaml; do cp -a '$RUN_BACKUP/'\$f '$PROFILE_DIR'/\$f; done"
echo "  [[ -d '$RUN_BACKUP/old-install' ]] && mv '$RUN_BACKUP/old-install' '$TARGET'"
