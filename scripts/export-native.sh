#!/usr/bin/env bash
# Build the static MODE site and copy it into mobile/web for the iOS app.
#   scripts/export-native.sh
# Output: .next-export (Next static export) -> mobile/web (bundled by
# mobile/plugins/withWebBundle.js). No Netlify involved.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf .next-export
MODE_STATIC_EXPORT=1 npx next build
test -f .next-export/index.html
rm -rf mobile/web
cp -R .next-export mobile/web
# Source maps are not needed on device.
find mobile/web -name '*.map' -delete
echo "mobile/web: $(find mobile/web -type f | wc -l) files, $(du -sh mobile/web | cut -f1)"
