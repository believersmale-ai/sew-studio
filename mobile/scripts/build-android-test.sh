#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export APP_URL=https://www.sewsiness.com/app
export SEW_NATIVE_PROTOTYPE=1 SEW_NATIVE_PILOT=0

# This target is never a release. Leave the config's production gate intact.
node --test tests/config.test.cjs tests/secure-session.test.mjs
cp ../public/atelier-login.jpg prototype/atelier-login.jpg
cp ../public/icon-512.png prototype/brand-icon.png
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

( cd android && bash gradlew --no-daemon assembleDebug )
mkdir -p apk-output
apk=apk-output/Sewsiness-Android-testing.apk
cp android/app/build/outputs/apk/debug/app-debug.apk "$apk"
python3 scripts/verify-android-test-apk.py "$apk"

sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${sdk:?Set ANDROID_HOME or ANDROID_SDK_ROOT to the Android SDK.}"
build_tools="$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -n 1)"
test -x "$build_tools/apksigner"
test -x "$build_tools/aapt"
"$build_tools/apksigner" verify "$apk"
badging="$("$build_tools/aapt" dump badging "$apk")"
if [[ "$badging" != *"package: name='com.sewsiness.app.testing'"* ]]; then
  echo "Unexpected Android test package ID." >&2
  exit 1
fi
( cd apk-output && sha256sum Sewsiness-Android-testing.apk > SHA256SUMS )
