#!/usr/bin/env bash
# Shared by the GitHub and Zapstore release jobs.

fail() {
  echo "::error::$*" >&2
  exit 1
}

tag="v${VERSION}_${VERSION_CODE}"
asset="vexl-production-${VERSION}_${VERSION_CODE}.apk"
repo="repos/$GITHUB_REPOSITORY"
release=

verify_apk() {
  [[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && $VERSION_CODE =~ ^[0-9]+$ ]] || fail "Invalid release version"
  [[ ${APK_PATH##*/} == "$asset" && -s $APK_PATH ]] || fail "Expected $asset"
  [[ $SIGNER_SHA256 =~ ^[[:xdigit:]]{64}$ ]] || fail "Set MOBILE_APK_SIGNER_SHA256 to the production certificate digest"
  grep -q '[^[:space:]]' "$NOTES_PATH" || fail "Empty release notes"

  local tools certs signer badging
  tools=$(printf '%s\n' "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
  certs=$("$tools/apksigner" verify --print-certs "$APK_PATH")
  # Build Tools 37 reports a signer per signature scheme (e.g. V3.0 Signer:).
  signer=$(sed -nE 's/^(V[0-9.]+ )?Signer( #[0-9]+|:) certificate SHA-256 digest: //p' <<< "$certs" | sort -u)
  [[ $signer == "$(tr 'A-F' 'a-f' <<< "$SIGNER_SHA256")" ]] || fail "Unexpected APK signing certificate"

  badging=$("$tools/aapt2" dump badging "$APK_PATH")
  [[ $badging == "package: name='it.vexl.next' versionCode='$VERSION_CODE' versionName='$VERSION'"* ]] ||
    fail "Unexpected APK package or version"
  digest="sha256:$(sha256sum "$APK_PATH" | cut -d' ' -f1)"
}

verify_release() {
  jq -e --arg tag "$tag" --arg sha "$GITHUB_SHA" --rawfile notes "$NOTES_PATH" '
    def normalized: gsub("\r\n"; "\n") | rtrimstr("\n");
    .tag_name == $tag and .target_commitish == $sha and .prerelease == false and
    (.body | normalized) == ($notes | normalized)
  ' >/dev/null <<< "$release" || fail "Release $tag does not match the approved commit and notes"

  if [[ $(jq '.draft' <<< "$release") == false ]]; then
    local actual
    actual=$(gh api "$repo/git/ref/tags/$tag" --jq '.object.sha')
    [[ $actual == "$GITHUB_SHA" ]] || fail "Published tag points at a different commit"
  fi
}

verify_asset() {
  jq -e --arg name "$asset" --arg digest "$digest" '
    (.assets | length) == 1 and .assets[0].name == $name and
    .assets[0].state == "uploaded" and .assets[0].digest == $digest
  ' >/dev/null <<< "$release" || fail "GitHub release assets do not match the verified APK"
}
