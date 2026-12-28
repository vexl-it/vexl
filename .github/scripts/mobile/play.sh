#!/usr/bin/env bash
set -euo pipefail

# Only touch the approved build number, even if a newer internal build exists.
api() {
  curl --fail-with-body --silent --show-error -H "Authorization: Bearer $PLAY_TOKEN" \
    -H 'Content-Type: application/json' "$@"
}
mode=${1:-production}
[[ $mode == production || $mode == beta ]]
notes=$(node "$(dirname "$0")/changelog.mjs" android "$mode")
edits=https://androidpublisher.googleapis.com/androidpublisher/v3/applications/it.vexl.next/edits
edit=$(api -d '{}' "$edits" | jq -er .id)
base="$edits/$edit"
internal=$(api "$base/tracks/internal")
if [[ $mode == beta ]]; then
  payload=$(jq -e --arg code "$VERSION_CODE" --argjson notes "$notes" '
    def target: .status == "completed" and .versionCodes == [$code];
    select(.track == "internal" and ([.releases[]? | select(target)] | length) == 1) |
    (.releases[] | select(target) | .releaseNotes) = $notes' <<< "$internal")
  api -X PUT -d "$payload" "$base/tracks/internal" >/dev/null
  api -X POST "$base:commit?changesNotSentForReview=true&changesInReviewBehavior=ERROR_IF_IN_REVIEW" >/dev/null
  exit
fi
production=$(api "$base/tracks/production")
if jq -e --arg code "$VERSION_CODE" \
  'any(.releases[]?; .status == "completed" and any(.versionCodes[]; . == $code))' <<< "$production" >/dev/null; then
  echo "Already on the production track"
  exit 0
fi
jq -e --argjson code "$VERSION_CODE" '
  all(.releases[]?; .status == "completed" and all(.versionCodes[]; tonumber < $code))
' <<< "$production" >/dev/null || { echo "Conflicting production rollout"; exit 1; }
jq -e --arg code "$VERSION_CODE" \
  'any(.releases[]?; .status == "completed" and .versionCodes == [$code])' <<< "$internal" >/dev/null
payload=$(jq -n --arg code "$VERSION_CODE" --argjson notes "$notes" '
  {track:"production", releases:[{status:"completed",versionCodes:[$code],releaseNotes:$notes}]}')
api -X PUT -d "$payload" "$base/tracks/production" >/dev/null
api -X POST "$base:commit?changesInReviewBehavior=ERROR_IF_IN_REVIEW" >/dev/null
