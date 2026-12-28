#!/usr/bin/env bash
set -euo pipefail

# Only promote the version EAS just submitted. Never pick the newest internal build.
api() {
  curl --fail-with-body --silent --show-error -H "Authorization: Bearer $PLAY_TOKEN" \
    -H 'Content-Type: application/json' "$@"
}
edits=https://androidpublisher.googleapis.com/androidpublisher/v3/applications/it.vexl.next/edits
edit=$(api -d '{}' "$edits" | jq -er .id)
base="$edits/$edit"
production=$(api "$base/tracks/production")
if jq -e --arg code "$VERSION_CODE" 'any(.releases[]?.versionCodes[]; . == $code)' <<< "$production" >/dev/null; then
  echo "Already on the production track"
  exit 0
fi
jq -e --argjson code "$VERSION_CODE" '
  all(.releases[]?; .status == "completed" and all(.versionCodes[]; tonumber < $code))
' <<< "$production" >/dev/null || { echo "Conflicting production rollout"; exit 1; }
api "$base/tracks/internal" | jq -e --arg code "$VERSION_CODE" \
  'any(.releases[]?; .status == "completed" and .versionCodes == [$code])' >/dev/null
payload=$(jq -n --arg code "$VERSION_CODE" --rawfile notes .github/mobile-release.md '
  {track:"production", releases:[{status:"completed",versionCodes:[$code],
    releaseNotes:[{language:"en-US",text:($notes | split("\n")[2:] | join("\n") | rtrimstr("\n"))}]}]}')
api -X PUT -d "$payload" "$base/tracks/production" >/dev/null
api -X POST "$base:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW" >/dev/null
