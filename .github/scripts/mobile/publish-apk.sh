#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=.github/scripts/mobile/apk.sh
source "$(dirname "$0")/apk.sh"
verify_apk

# The by-tag endpoint excludes drafts. Resume only an unambiguous draft.
release=$(gh api "$repo/releases?per_page=100" --paginate --slurp |
  jq -c --arg tag "$tag" '[.[][] | select(.tag_name == $tag)] |
    if length > 1 then error("Duplicate releases") else first end')

if [[ $release == null ]]; then
  release=$(gh api "$repo/releases" -f tag_name="$tag" -f target_commitish="$SOURCE_SHA" \
    -f name="Vexl $VERSION" -F body="@$NOTES_PATH" -F draft=true)
fi
verify_release
if [[ $(jq '.draft' <<< "$release") == false ]]; then
  verify_asset
  echo "$tag is already published."
  exit 0
fi

id=$(jq -er '.id' <<< "$release")
if [[ $(jq '.assets | length' <<< "$release") == 0 ]]; then
  gh release upload "$tag" "$APK_PATH" --repo "$GITHUB_REPOSITORY"
  release=$(gh api "$repo/releases/$id")
  verify_release
fi
verify_asset

# GitHub ignores target_commitish when a tag already exists.
gh api "$repo/git/matching-refs/tags/$tag" |
  jq -e --arg ref "refs/tags/$tag" --arg sha "$SOURCE_SHA" \
    'all(.[]; .ref != $ref or .object.sha == $sha)' >/dev/null || fail "Conflicting release tag"

release=$(gh api "$repo/releases/$id" -X PATCH -F draft=false)
verify_release
verify_asset
jq -er 'select(.draft == false) | .html_url' <<< "$release"
