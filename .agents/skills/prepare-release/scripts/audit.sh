#!/usr/bin/env bash
set -euo pipefail

case "$1" in
  next|rebuild|beta-next|beta-rebuild|promote) ;;
  *) echo 'Expected a mobile release mode' >&2; exit 1 ;;
esac
main=$(git rev-parse --verify "${2:-origin/main}^{commit}")
end=$main
beta=$(git log -1 --format=%H "$main" -- .github/mobile-beta.json)
if [[ $1 == promote ]]; then
  end=${beta:?No beta commit found}
  git show "$end:.github/mobile-beta.json" |
    jq -e --arg code "${3:?Provide the beta code}" '.platform == "both" and (.code | tostring) == $code' >/dev/null
fi
base=$(git describe --tags --match 'v[0-9]*.[0-9]*.[0-9]*_[0-9]*' --abbrev=0 "$end")
if [[ ! $base =~ ^v[0-9]+\.[0-9]+\.[0-9]+_[0-9]+$ ]]; then
  echo 'Cannot identify previous mobile release' >&2
  exit 1
fi
printf 'Production baseline %s\nAudited source_sha %s\nPrevious beta %s\n' "$base" "$end" "$beta"
git show "$end:apps/mobile/CHANGELOG.md" | awk '/^## / {show = ($0 == "## [Unreleased]")} show'
git log --reverse --format='%h %s' "$base..$end"
git diff --stat "$base" "$end" -- apps/mobile packages
