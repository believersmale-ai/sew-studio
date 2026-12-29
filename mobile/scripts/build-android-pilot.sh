#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_PILOT_KEYSTORE_BASE64:?Missing pilot-only Android keystore.}"
: "${ANDROID_PILOT_STORE_PASSWORD:?Missing pilot Android keystore password.}"
: "${ANDROID_PILOT_KEY_ALIAS:?Missing pilot Android key alias.}"
: "${ANDROID_PILOT_KEY_PASSWORD:?Missing pilot Android key password.}"
export APP_URL=https://www.sewsiness.com/app SEW_NATIVE_PROTOTYPE=1 SEW_NATIVE_PILOT=1
bash scripts/check-pilot-api.sh https://localhost
node scripts/prepare-pilot.mjs
if [ ! -d android ]; then npx --no-install cap add android; fi
npx --no-install cap sync android
mkdir -p assets
cp ../public/icon-512.png assets/icon-only.png
npx --no-install capacitor-assets generate --android --iconBackgroundColor '#580F2B' --iconBackgroundColorDark '#580F2B' --splashBackgroundColor '#580F2B' --splashBackgroundColorDark '#580F2B'
target=android/app/src/main/java/com/sewsiness/app
test -f "$target/MainActivity.java"
cp native/android/{SecureSessionPlugin,MainActivity,BiometricCipher}.java "$target/"
python3 native/android/install-permissions.py
python3 scripts/prepare-android-test.py
( cd android && bash gradlew --no-daemon assembleRelease )

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${sdk:?Set ANDROID_HOME or ANDROID_SDK_ROOT to the Android SDK.}"
tools="$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
umask 077
temp="$(mktemp -d "${RUNNER_TEMP:-/tmp}/sewsiness-android-pilot.XXXXXX")"
trap 'rm -rf "$temp"' EXIT
printf '%s' "$ANDROID_PILOT_KEYSTORE_BASE64" | base64 -d > "$temp/pilot.keystore"
mkdir -p android-pilot-output
apk=android-pilot-output/Sewsiness-Android-pilot.apk
"$tools/zipalign" -f -P 16 4 android/app/build/outputs/apk/release/app-release-unsigned.apk "$temp/aligned.apk"
"$tools/apksigner" sign --ks "$temp/pilot.keystore" --ks-key-alias "$ANDROID_PILOT_KEY_ALIAS" \
  --ks-pass env:ANDROID_PILOT_STORE_PASSWORD --key-pass env:ANDROID_PILOT_KEY_PASSWORD --out "$apk" "$temp/aligned.apk"
"$tools/apksigner" verify "$apk"
python3 scripts/verify-android-test-apk.py "$apk" pilot
badging="$("$tools/aapt" dump badging "$apk")"
[[ "$badging" == *"package: name='com.sewsiness.app.pilot'"* ]] || { echo "Unexpected pilot package ID." >&2; exit 1; }
( cd android-pilot-output && sha256sum Sewsiness-Android-pilot.apk > SHA256SUMS )
