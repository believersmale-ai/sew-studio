#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# Generate an opaque Apple icon from the existing, official artwork.
mkdir -p Assets.xcassets/AppIcon.appiconset
icon="$(mktemp -d)"
trap 'rm -rf "$icon"' EXIT
sips -s format jpeg ../../../public/brand/sewsiness-logo.png --out "$icon/opaque.jpg" >/dev/null
sips -s format png "$icon/opaque.jpg" --out Assets.xcassets/AppIcon.appiconset/AppIcon.png >/dev/null
xcodegen generate --spec project.yml
