#!/usr/bin/env bash
# Fail if an APK asks for network access, or for storage, photos, camera, microphone, location or contacts.
set -euo pipefail
apk="$1"
aapt2="$(ls -d "${ANDROID_HOME:-$HOME/Android/Sdk}"/build-tools/*/ | sort -V | tail -1)aapt2"
perms="$("$aapt2" dump permissions "$apk" | grep '^uses-permission' || true)"
banned="$(printf '%s\n' "$perms" | grep -E 'INTERNET|NETWORK_STATE|EXTERNAL_STORAGE|READ_MEDIA|CAMERA|RECORD_AUDIO|ACCESS_(FINE|COARSE|BACKGROUND)_LOCATION|READ_CONTACTS|WRITE_CONTACTS' || true)"
if [ -n "$banned" ]; then
  echo "Unexpected permissions in $apk:" >&2
  echo "$banned" >&2
  exit 1
fi
echo "Permissions in $apk:"
printf '%s\n' "$perms"
echo "OK: $apk requests no network, storage, camera, microphone, location or contacts access."
