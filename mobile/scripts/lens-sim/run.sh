#!/usr/bin/env bash
# Build 32: drives mobile/src/NativeLens.tsx through the camera-open sequence against a simulated VisionCamera
# (mock-vc.js: configure/start/preview timings, permissions, recorder), no device needed.
#   bash mobile/scripts/lens-sim/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="${TMPDIR:-/tmp}/mode-lens-sim"
mkdir -p "$WORK"
if [ ! -d "$WORK/node_modules/react-test-renderer" ]; then
  (cd "$WORK" && npm init -y >/dev/null && npm i --silent react@19.2.3 react-test-renderer@19.2.3 esbuild@0.25)
fi
cp "$HERE"/mock-*.js "$HERE"/test.mjs "$WORK"/
"$WORK/node_modules/.bin/esbuild" "$HERE/entry.ts" --bundle --format=esm --platform=node --external:react \
  --alias:react-native="$WORK/mock-rn.js" --alias:react-native-vision-camera="$WORK/mock-vc.js" \
  --alias:expo-file-system="$WORK/mock-fs.js" --outfile="$WORK/lens.bundle.mjs" --log-level=warning
cd "$WORK" && node test.mjs 2>&1 | grep -v "not configured to support act"
