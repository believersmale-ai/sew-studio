#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${sdk:?Set ANDROID_HOME or ANDROID_SDK_ROOT.}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
test -x "$tools/aapt2" && test -x "$tools/apksigner" && test -f "$platform" || {
  echo "Install Android SDK Platform 35 and Build Tools 35.0.0." >&2; exit 1;
}
version="${ANDROID_REPLICA_VERSION_CODE:-1}"
[[ "$version" =~ ^[1-9][0-9]{0,9}$ ]] && (( version <= 2100000000 )) || { echo "Invalid Android version code." >&2; exit 1; }
kind="${ANDROID_REPLICA_BUILD:-internal}"
case "$kind" in
  internal) package=com.sewsiness.replica.testing; output=Sewsiness-Studio-Android-testing.apk ;;
  pilot)
    package=com.sewsiness.replica; output=Sewsiness-Studio-Android-pilot.apk
    : "${ANDROID_REPLICA_KEYSTORE_BASE64:?A stable pilot signing key is required.}"
    : "${ANDROID_REPLICA_STORE_PASSWORD:?Missing pilot keystore password.}"
    : "${ANDROID_REPLICA_KEY_ALIAS:?Missing pilot key alias.}"
    : "${ANDROID_REPLICA_KEY_PASSWORD:?Missing pilot key password.}" ;;
  *) echo "Unknown Android build kind." >&2; exit 1 ;;
esac

tmp="$(mktemp -d "${RUNNER_TEMP:-/tmp}/sewsiness-replica.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/res/drawable-nodpi" "$tmp/classes" "$tmp/tests" "$tmp/dex"
cp -R res/values "$tmp/res/"
cp ../../../public/icon-512.png "$tmp/res/drawable-nodpi/sewsiness_icon.png"

javac -d "$tmp/tests" src/com/sewsiness/replica/StudioOrigin.java tests/StudioOriginTest.java
java -cp "$tmp/tests" com.sewsiness.replica.StudioOriginTest
"$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/resources.zip"
"$tools/aapt2" link -I "$platform" -o "$tmp/unsigned.apk" --manifest AndroidManifest.xml \
  --java "$tmp" --custom-package com.sewsiness.replica --rename-manifest-package "$package" \
  --min-sdk-version 23 --target-sdk-version 35 --version-code "$version" --version-name "1.0.$version-$kind" "$tmp/resources.zip"
javac --release 8 -classpath "$platform" -d "$tmp/classes" "$tmp/com/sewsiness/replica/R.java" src/com/sewsiness/replica/*.java
jar cf "$tmp/classes.jar" -C "$tmp/classes" .
"$tools/d8" --release --min-api 23 --lib "$platform" --output "$tmp/dex" "$tmp/classes.jar"
zip -q -j -0 "$tmp/unsigned.apk" "$tmp/dex/classes.dex"
"$tools/zipalign" -f -P 16 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"

if [ "$kind" = "internal" ]; then
  # Stable on this workstation only. Never use this identity for a customer build.
  debug_key="${REPLICA_DEBUG_KEYSTORE:-${ANDROID_USER_HOME:-$HOME/.android}/sewsiness-replica-test.keystore}"
  mkdir -p "$(dirname "$debug_key")"
  if [ ! -f "$debug_key" ]; then
    keytool -genkeypair -noprompt -keystore "$debug_key" -storepass android -keypass android \
      -alias sewsiness-testing -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Sewsiness Android Testing,O=Internal'
    chmod 600 "$debug_key"
  fi
  "$tools/apksigner" sign --ks "$debug_key" --ks-key-alias sewsiness-testing --ks-pass pass:android --key-pass pass:android --out "$tmp/signed.apk" "$tmp/aligned.apk"
else
  umask 077
  printf '%s' "$ANDROID_REPLICA_KEYSTORE_BASE64" | base64 -d > "$tmp/pilot.keystore"
  "$tools/apksigner" sign --ks "$tmp/pilot.keystore" --ks-key-alias "$ANDROID_REPLICA_KEY_ALIAS" \
    --ks-pass env:ANDROID_REPLICA_STORE_PASSWORD --key-pass env:ANDROID_REPLICA_KEY_PASSWORD --out "$tmp/signed.apk" "$tmp/aligned.apk"
fi
"$tools/apksigner" verify "$tmp/signed.apk"
badging="$("$tools/aapt" dump badging "$tmp/signed.apk")"
[[ "$badging" == *"package: name='$package'"* ]] || { echo "Unexpected Android application ID." >&2; exit 1; }
[[ "$badging" == *"launchable-activity: name='com.sewsiness.replica.StudioActivity'"* ]] || { echo "Unexpected Android launcher." >&2; exit 1; }
mkdir -p dist
cp "$tmp/signed.apk" "dist/$output"
( cd dist && sha256sum "$output" > "$output.sha256" )
printf 'Verified %s (%s)\n' "$output" "$package"
