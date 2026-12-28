#!/usr/bin/env bash
set -euo pipefail
app=$(jq -er .submit.production.ios.ascAppId apps/mobile/eas.json)
check_group() {
  local group
  group=$(jq -er .id .github/mobile-beta.json)
  [[ $group != "${TESTFLIGHT_GROUP_ID:?}" ]] || return 1
  asc api GET "/v1/apps/$app/betaGroups" --query 'limit=200' \
    --query 'fields[betaGroups]=isInternalGroup,hasAccessToAllBuilds,publicLinkEnabled' |
    jq -er --arg id "$group" \
      --arg czChampions '41b9871b-96be-478a-a555-3827ca0585bf' \
      --arg vexlDevs '44b5be5c-ab50-4b88-bba1-cc341213a53f' '
      def allowed_other_group:
        .attributes as $a |
        $a.hasAccessToAllBuilds == false or
        ($a.isInternalGroup == false and $a.hasAccessToAllBuilds == null) or
        (.id == $vexlDevs and $a.isInternalGroup == true and $a.hasAccessToAllBuilds == true);
      if .links.next or any(.data[]; .id != $id and (allowed_other_group | not))
      then error("Check automatic distribution on other TestFlight groups")
      else .data[] | select(.id == $id) | .attributes |
        if .isInternalGroup == true then "internal"
        elif .isInternalGroup == false and
          (.publicLinkEnabled == false or ($id == $czChampions and .publicLinkEnabled == true))
        then "external"
        else error("Only CZ champions may use a public TestFlight link for beta") end
      end'
}

if [[ $1 == check-group ]]; then
  check_group
  exit
fi

selector=(--app "$app" --platform IOS --version "$VERSION")
build=("${selector[@]}" --build-number "$VERSION_CODE")

lookup() {
  asc api GET "/v1/apps/$app/appStoreVersions" --query 'filter[platform]=IOS' \
    --query "filter[versionString]=$VERSION" --query 'include=build,alternativeDistributionPackage' \
    --query 'fields[appStoreVersions]=reviewType,build,alternativeDistributionPackage,appVersionState' \
    --query 'fields[builds]=version'
}

case "$1" in
  testflight|beta)
    if [[ $1 == beta ]]; then
      audience=$(check_group)
      group=$(jq -er .id .github/mobile-beta.json)
    else
      audience=external
      group=${TESTFLIGHT_GROUP_ID:?}
    fi
    flags=(--group "$group")
    if [[ $audience == external ]]; then flags+=(--submit --confirm); fi
    asc builds wait "${build[@]}" --timeout 40m --fail-on-invalid
    localized=$(node "$(dirname "$0")/changelog.mjs" ios "$1")
    while read -r locale; do
      body=$(jq -er --arg lang "$locale" '.[] | select(.language == $lang) | .text' <<< "$localized")
      action=create
      notes=$(asc builds test-notes list "${build[@]}" --locale "$locale")
      if jq -e '.data | length > 0' <<< "$notes" >/dev/null; then
        action=update
      fi
      asc builds test-notes "$action" "${build[@]}" --locale "$locale" --whats-new "$body"
    done < <(jq -r '.[].language' <<< "$localized")
    asc builds add-groups "${build[@]}" "${flags[@]}"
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
