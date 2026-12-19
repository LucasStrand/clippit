#!/bin/bash
# @raycast.schemaVersion 1
# @raycast.title Clippit
# @raycast.mode silent
# @raycast.packageName Clippit
# @raycast.argument1 { "type": "text", "placeholder": "#note, !g query, !settings", "optional": true }

unset ELECTRON_RUN_AS_NODE
root="$(cd "$(dirname "$0")/../.." && pwd)"
exec "$root/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" "$root" "--clippit-command=${1:-!settings}" >/dev/null 2>&1 &
