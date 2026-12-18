#!/usr/bin/env bash
# Run from apps/mobile on the release worker. Never publish symbols with the app.
set -euo pipefail
case "${EAS_BUILD_PROFILE:-}" in
  development-simulator|build-and-maestro-test) exit 0 ;;
  production|productionApk)
    : "${DIAGNOSTICS_BUCKET_URL:?Missing private symbol bucket}"
    : "${DIAGNOSTICS_REGION:?Missing symbol bucket region}"
    : "${DIAGNOSTICS_ACCESS_KEY:?Missing symbol upload credentials}"
    : "${DIAGNOSTICS_SECRET_KEY:?Missing symbol upload credentials}"
    ;;
esac
if [[ "$1" == preflight ]]; then exit 0; fi
if [[ -z "${DIAGNOSTICS_BUCKET_URL:-}" ]]; then
  echo "WARNING: No private diagnostics bucket configured. Skipping symbol upload." >&2
  exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/symbols"
# Hermes composition can drop the debugId from the map. Use the ID actually
# embedded in the shipped bundle and reject conflicting or empty maps.
archive_map() {
  node - "$1" "$2" "$work/symbols" <<'JS'
const {readFileSync, copyFileSync} = require('node:fs')
const [binary, path, output] = process.argv.slice(2)
const id = readFileSync(binary, 'latin1').match(/vexl-symbols-([a-f0-9-]{36})/)?.[1]
const map = JSON.parse(readFileSync(path, 'utf8'))
if (!id || !map.mappings || !map.sources?.length || (map.debugId && map.debugId !== id))
  throw new Error(`Invalid or mismatched diagnostics symbols for ${binary}`)
copyFileSync(path, `${output}/${id}.map`)
console.log(`Prepared diagnostics map ${id} for ${binary}`)
JS
}

case "$1" in
  ios)
    archive=$(find "$HOME/Library/Developer/Xcode/Archives" -name '*.xcarchive' -type d | sort | tail -1)
    cp -R "$archive/dSYMs" "$work/symbols/"
    binary=("$archive"/Products/Applications/*.app/main.jsbundle)
    archive_map "${binary[0]}" ios/main.jsbundle.map
    ;;
  android)
    binary=(android/app/build/generated/assets/react/release/index.android.bundle android/app/build/generated/assets/createBundleReleaseJsAndAssets/index.android.bundle)
    if [[ ! -f "${binary[0]}" ]]; then binary=("${binary[1]}"); fi
    archive_map "${binary[0]}" android/app/build/generated/sourcemaps/react/release/index.android.bundle.map
    cp -R android/app/build/intermediates/merged_native_libs/release/mergeReleaseNativeLibs/out/lib "$work/symbols/"
    ;;
  ota)
    for map in dist/_expo/static/js/{ios,android}/*.hbc.map; do
      archive_map "${map%.map}" "$map"
    done
    ;;
  *) exit 1 ;;
esac
tar czf "$work/archive.tar.gz" -C "$work/symbols" .
key=$(node -p "require('crypto').randomUUID()")
status=$(curl --silent --show-error --fail --max-time 180 --output /dev/null --write-out '%{http_code}' --proto '=https' --aws-sigv4 "aws:amz:${DIAGNOSTICS_REGION:?}:s3" \
  --config - --upload-file "$work/archive.tar.gz" "${DIAGNOSTICS_BUCKET_URL%/}/$key.tar.gz" <<AUTH
user = "${DIAGNOSTICS_ACCESS_KEY:?}:${DIAGNOSTICS_SECRET_KEY:?}"
AUTH
)
if [[ "$status" != 2?? ]]; then
  echo "Symbol upload returned HTTP $status" >&2
  exit 1
fi
echo "Uploaded private diagnostics archive $key.tar.gz"
