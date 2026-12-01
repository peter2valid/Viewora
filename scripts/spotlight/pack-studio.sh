#!/usr/bin/env bash
# Packs Spotlight Studio into one stand-alone zip for a Windows computer (runs
# in Ubuntu/WSL there): the Studio, its setup, the 360 viewer it shows (from
# this app's node_modules, so no app install is needed) and two double-click
# files. Run it again after changing the Studio and send the new zip.
#
#   scripts/spotlight/pack-studio.sh [out.zip]
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$(cd "$HERE/../.." && pwd)"
OUT="$(realpath -m "${1:-$APP/../Spotlight-Studio-Windows.zip}")"
NM="$APP/node_modules"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
ROOT="$TMP/Spotlight Studio"
S="$ROOT/studio"
mkdir -p "$S/vendor/three/build" "$S/vendor/@photo-sphere-viewer/core" "$S/vendor/@photo-sphere-viewer/markers-plugin"

cp "$HERE"/{studio,studio.py,studio.html,spotlight.py,setup.sh,requirements.txt,README.md} "$S/"
cp "$NM"/three/build/{three.module.js,three.core.js} "$S/vendor/three/build/"
cp "$NM"/three/LICENSE "$S/vendor/three/"
for p in core markers-plugin; do
  cp "$NM/@photo-sphere-viewer/$p"/{index.module.js,index.css,LICENSE} "$S/vendor/@photo-sphere-viewer/$p/" 2>/dev/null \
    || cp "$NM/@photo-sphere-viewer/$p"/{index.module.js,index.css} "$S/vendor/@photo-sphere-viewer/$p/"
done

# Windows files need CRLF line endings; the Studio's own files stay LF.
for f in "$HERE/windows/"*; do
  sed 's/\r$//; s/$/\r/' "$f" > "$ROOT/$(basename "$f")"
done

rm -f "$OUT"
(cd "$TMP" && zip -qr -X "$OUT" "Spotlight Studio")
echo "Wrote $OUT ($(du -h "$OUT" | cut -f1))"
