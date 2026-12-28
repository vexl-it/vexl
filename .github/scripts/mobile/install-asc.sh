#!/usr/bin/env bash
set -euo pipefail
cd "$RUNNER_TEMP"
curl -fsSL --retry 3 https://github.com/rudrankriyam/App-Store-Connect-CLI/releases/download/7.23.0/asc_7.23.0_linux_amd64 -o asc
echo '9b7ec83f43cfe885e6b8a9a03ad1000feb502df0daba785622df618663199ec6  asc' | sha256sum -c -
chmod +x asc
echo "$RUNNER_TEMP" >> "$GITHUB_PATH"
echo 'ASC_TELEMETRY_DISABLED=1' >> "$GITHUB_ENV"
