#!/usr/bin/env bash
# Fail if an APK asks for network access.
set -euo pipefail
apk="$1"
aapt2="$(ls -d "${ANDROID_HOME:-$HOME/Android/Sdk}"/build-tools/*/ | sort -V | tail -1)aapt2"
perms="$("$aapt2" dump permissions "$apk" | grep '^uses-permission' | grep -E 'INTERNET|NETWORK_STATE' || true)"
if [ -n "$perms" ]; then
  echo "Unexpected permissions in $apk:" >&2
  echo "$perms" >&2
  exit 1
fi
echo "OK: $apk requests no network access."
