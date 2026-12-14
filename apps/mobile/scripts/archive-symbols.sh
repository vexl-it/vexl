#!/usr/bin/env bash
# Run from apps/mobile on the release worker. Never publish symbols with the app.
set -euo pipefail
case "${EAS_BUILD_PROFILE:-}" in
  development-simulator|build-and-maestro-test) exit 0 ;;
esac
if [[ -z "${DIAGNOSTICS_BUCKET_URL:-}" ]]; then
  echo "No private diagnostics bucket configured, skipping symbol upload." >&2
  exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/symbols"
case "$1" in
  ios)
    archive=$(find "$HOME/Library/Developer/Xcode/Archives" -name '*.xcarchive' -type d | sort | tail -1)
    cp -R "$archive/dSYMs" "$work/symbols/"
    binary=("$archive"/Products/Applications/*.app/main.jsbundle)
    map=ios/main.jsbundle.map
    ;;
  android)
    binary=(android/app/build/generated/assets/react/release/index.android.bundle android/app/build/generated/assets/createBundleReleaseJsAndAssets/index.android.bundle)
    if [[ ! -f "${binary[0]}" ]]; then binary=("${binary[1]}"); fi
    map=android/app/build/generated/sourcemaps/react/release/index.android.bundle.map
    cp -R android/app/build/intermediates/merged_native_libs/release/mergeReleaseNativeLibs/out/lib "$work/symbols/"
    ;;
  ota)
    cp dist/_expo/static/js/{ios,android}/*.map "$work/symbols/"
    ;;
  *) exit 1 ;;
esac
if [[ "$1" != ota ]]; then
  # The RN Hermes composition step can drop the debugId field from the map.
  id=$(node -p "require('fs').readFileSync(process.argv[1]).toString('latin1').match(/vexl-symbols-([a-f0-9-]{36})/)[1]" "${binary[0]}")
  cp "$map" "$work/symbols/$id.map"
fi
tar czf "$work/archive.tar.gz" -C "$work/symbols" .
key=$(node -p "require('crypto').randomUUID()")
curl --silent --show-error --fail --proto '=https' --aws-sigv4 "aws:amz:${DIAGNOSTICS_REGION:?}:s3" \
  --config - --upload-file "$work/archive.tar.gz" "${DIAGNOSTICS_BUCKET_URL%/}/$key.tar.gz" <<AUTH
user = "${DIAGNOSTICS_ACCESS_KEY:?}:${DIAGNOSTICS_SECRET_KEY:?}"
AUTH
