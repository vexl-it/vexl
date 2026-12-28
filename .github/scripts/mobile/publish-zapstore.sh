#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=.github/scripts/mobile/apk.sh
source "$(dirname "$0")/apk.sh"
: "${SIGN_WITH:?Missing Zapstore signing key}"
export -n SIGN_WITH
verify_apk
release=$(gh api "$repo/releases/tags/$tag")
jq -e '.draft == false' >/dev/null <<< "$release" || fail "GitHub release must be published"
verify_release
verify_asset

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl --fail --location --silent --show-error --retry 3 \
  https://github.com/zapstore/zsp/releases/download/v0.4.17/zsp-0.4.17-linux-amd64 \
  --output "$tmp/zsp"
echo "3f241da6a5dc7a85fe851d3b42b77790b651bd36c7029382a701262bda832d20  $tmp/zsp" | sha256sum -c -
chmod +x "$tmp/zsp"

ln -s "$PWD/apps/mobile/assets" "$tmp/assets"
ln -s "$(realpath "$APK_PATH")" "$tmp/$asset"
node .github/scripts/mobile/changelog.mjs zapstore > "$tmp/notes.md"
{
  cat apps/mobile/zapstore.yaml
  echo "release_source: ./$asset"
  echo "release_notes: ./notes.md"
} > "$tmp/zapstore.yaml"

cd "$tmp"
SIGN_WITH="$SIGN_WITH" GITHUB_TOKEN="$GH_TOKEN" ./zsp publish --quiet zapstore.yaml
