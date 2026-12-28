#!/usr/bin/env bash
set -euo pipefail

if [[ $PROFILE == staging && $PLATFORM != ios ]]; then
  mkdir -p credentials
  trap 'rm -f credentials/google.json' EXIT
  (umask 077; printf '%s' "${GOOGLE_SERVICE_ACCOUNT:?}" > credentials/google.json)
fi
unset GOOGLE_SERVICE_ACCOUNT

if [[ $PROFILE == production* ]]; then export ENV_PRESET=prod; else export ENV_PRESET=stage; fi
config=$(pnpm exec expo config --json)
version=$(jq -er .version <<< "$config")
code=$(jq -er '.android.versionCode | tostring' <<< "$config")
[[ $(jq -er .ios.buildNumber <<< "$config") == "$code" ]]

build() {
  local target=$1 os=$2 result="$RUNNER_TEMP/$1-$2.json"
  shift 2
  eas build --platform "$os" --profile "$target" --non-interactive --wait --json "$@" > "$result"
  jq -e --arg platform "$os" --arg sha "$(git rev-parse HEAD)" --arg profile "$target" --arg version "$version" --arg code "$code" '
    ([.[].platform] | sort) == (if $platform == "all" then ["ANDROID","IOS"] else [$platform | ascii_upcase] end)
    and all(.[];
      .status == "FINISHED" and .gitCommitHash == $sha and .buildProfile == $profile and
      .appVersion == $version and .appBuildVersion == $code)
  ' "$result" >/dev/null
  jq -r '.[] | "- EAS \(.platform) \(.buildProfile) · \(.id) · \(.appVersion) (\(.appBuildVersion))"' "$result" >> "$GITHUB_STEP_SUMMARY"
  if [[ $target == *Apk ]]; then
    local apk="$RUNNER_TEMP/vexl-${target%Apk}-${version}_${code}.apk"
    curl --fail --location --retry 3 --silent --show-error "$(jq -er '.[0].artifacts.buildUrl' "$result")" -o "$apk"
    echo "apk=$apk" >> "$GITHUB_OUTPUT"
  fi
}

case "$PROFILE" in
  staging)
    build staging "$PLATFORM" --auto-submit
    if [[ ${INCLUDE_STAGING_APK:-false} == true ]]; then
      build stagingApk android
    fi
    ;;
  stagingApk|productionApk) build "$PROFILE" android ;;
  production)
    jq -e --arg os "$PLATFORM" '.submit.production |
      if $os == "android" then .android.track == "internal"
      elif $os == "ios" then (.ios.groups // [] | length) == 0
      else false end' eas.json >/dev/null
    build production "$PLATFORM" --auto-submit
    ;;
  *) exit 1 ;;
esac
