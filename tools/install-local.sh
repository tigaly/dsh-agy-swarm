#!/usr/bin/env bash
# Run on the machine owning the stopped DSH profile, from a source checkout with dev dependencies.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROFILE="${PROFILE:-desktop}"
[[ "$PROFILE" =~ ^[A-Za-z0-9_-]+$ ]] || { echo "Invalid profile name: $PROFILE" >&2; exit 1; }
DSH_HOME="${DSH_HOME:-$HOME/.dsh}"
export DSH_HOME
PROFILE_HOME="$DSH_HOME"
if command -v cygpath >/dev/null; then PROFILE_HOME="$(cygpath -u "$DSH_HOME")"; fi
PROFILE_DIR="$PROFILE_HOME/profiles/$PROFILE"
MANIFEST="$PROFILE_DIR/package.json"
PATCH="$PROFILE_DIR/cordis.patch.yml"
LOCK="$PROFILE_DIR/pnpm-lock.yaml"
[[ -f "$MANIFEST" ]] || { echo "Missing profile manifest: $MANIFEST" >&2; exit 1; }
command -v dsh >/dev/null || { echo 'DSH CLI required on the installation machine.' >&2; exit 1; }

cd "$REPO_DIR"
npm test --silent
RELEASE_DIR="${RELEASE_DIR:-$REPO_DIR/dist}"
mkdir -p "$RELEASE_DIR" "$PROFILE_HOME/backups"
# Keep each file: dependency immutable, including when re-installing the same candidate version.
PACK_DIR="$(mktemp -d "$RELEASE_DIR/install-XXXXXXXX")"
PKG_NAME="$(npm pack --silent --ignore-scripts --pack-destination "$PACK_DIR" | tail -1)"
PKG_PATH="$(node -p 'require("node:path").resolve(process.argv[1])' "$PACK_DIR/$PKG_NAME")"
PKG_ID="$(node -p "require('./package.json').name")"

RUN_BACKUP="$(mktemp -d "$PROFILE_HOME/backups/install-$PROFILE-XXXXXXXX")"
for path in "$MANIFEST" "$PATCH" "$LOCK"; do
  if [[ -f "$path" ]]; then cp -p "$path" "$RUN_BACKUP/$(basename "$path")"; fi
done
echo "Profile backup: $RUN_BACKUP"
install_started=0
restore() {
  local rc=$?
  trap - EXIT
  if [[ $rc -ne 0 ]]; then
    echo "Installation failed; restoring profile from $RUN_BACKUP" >&2
    for path in "$MANIFEST" "$PATCH" "$LOCK"; do
      if [[ -f "$RUN_BACKUP/$(basename "$path")" ]]; then
        cp -p "$RUN_BACKUP/$(basename "$path")" "$path" || { echo "Could not restore $path" >&2; exit "$rc"; }
      fi
    done
    if [[ $install_started -eq 0 ]]; then exit "$rc"; fi
    if [[ -f "$RUN_BACKUP/pnpm-lock.yaml" ]]; then
      dsh plugin --profile "$PROFILE" install --frozen-lockfile || echo 'Dependency restore failed; keep the profile stopped and inspect the backup.' >&2
    else
      if [[ -f "$LOCK" ]]; then rm -- "$LOCK"; fi
      dsh plugin --profile "$PROFILE" install --no-frozen-lockfile || echo 'Dependency restore failed; inspect the backup.' >&2
    fi
  fi
  exit "$rc"
}
trap restore EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
node tools/install-profile.mjs "$REPO_DIR" "$MANIFEST" "$PATCH" "file:$PKG_PATH" "$PKG_ID" dsh-agy-swarm
install_started=1
dsh plugin --profile "$PROFILE" install --no-frozen-lockfile
# Validate the resolved package identity, not just the manifest we edited.
node -e 'const fs = require("node:fs"); const path = require("node:path"); const [profile, name] = process.argv.slice(1); const manifest = JSON.parse(fs.readFileSync(path.join(profile, "node_modules", name, "package.json"))); if (manifest.name !== name || manifest.version !== require("./package.json").version) throw Error("Unexpected installed package: " + manifest.name + "@" + manifest.version)' "$PROFILE_DIR" "$PKG_ID"
trap - EXIT
echo "Installed $PKG_ID from $PKG_PATH. Before restart, check dsh --profile $PROFILE --dump-config and compare your effective settings."
