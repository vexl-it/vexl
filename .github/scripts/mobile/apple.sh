#!/usr/bin/env bash
set -euo pipefail
app=$(jq -er .submit.production.ios.ascAppId apps/mobile/eas.json)
selector=(--app "$app" --platform IOS --version "$VERSION")
build=("${selector[@]}" --build-number "$VERSION_CODE")

lookup() {
  asc api GET "/v1/apps/$app/appStoreVersions" --query 'filter[platform]=IOS' \
    --query "filter[versionString]=$VERSION" --query 'include=build,alternativeDistributionPackage' \
    --query 'fields[appStoreVersions]=reviewType,build,alternativeDistributionPackage,appVersionState' \
    --query 'fields[builds]=version'
}

case "$1" in
  testflight)
    asc builds wait "${build[@]}" --timeout 40m --fail-on-invalid
    action=create
    notes=$(asc builds test-notes list "${build[@]}" --locale en-US)
    if jq -e '.data | length > 0' <<< "$notes" >/dev/null; then
      action=update
    fi
    asc builds test-notes "$action" "${build[@]}" --locale en-US --whats-new "$(tail -n +3 .github/mobile-release.md)"
    asc builds add-groups "${build[@]}" --group "${TESTFLIGHT_GROUP_ID:?}" --submit --confirm
    ;;
  notarize)
    asc versions create "${selector[@]}" --review-type NOTARIZATION --if-exists skip
    lookup | jq -e '
      (.data | length) == 1 and .data[0].attributes.reviewType == "NOTARIZATION"' >/dev/null
    asc review submit "${build[@]}" --wait --timeout 40m --confirm
    ;;
  package)
    result=$(lookup)
    if jq -e '(.data | length) == 0 or (.included // [] | length) == 0' <<< "$result" >/dev/null; then
      echo "Waiting for the notarization submission"
      exit 0
    fi
    jq -e --arg code "$VERSION_CODE" '
      (.data | length) == 1 and .data[0].attributes.reviewType == "NOTARIZATION" and
      any(.included[]?; .type == "builds" and .attributes.version == $code)
    ' <<< "$result" >/dev/null
    id=$(jq -r '.data[0].relationships.alternativeDistributionPackage.data.id // empty' <<< "$result")
    if [[ -z "$id" ]]; then
      echo "Waiting for Apple to issue an alternative distribution package"
      exit 0
    fi
    [[ $id =~ ^[[:xdigit:]-]{36}$ ]]
    echo "package=$id" >> "$GITHUB_OUTPUT"
    ;;
  *) exit 1 ;;
esac
