#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
api=35
image="system-images;android-${api};google_apis;x86_64"
avd=SewsinessTest
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${sdk:?Set ANDROID_HOME or ANDROID_SDK_ROOT to the Android SDK.}"
export PATH="$sdk/platform-tools:$sdk/emulator:$sdk/cmdline-tools/latest/bin:$PATH"
if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
  echo "Android emulator hardware acceleration is unavailable on this runner." >&2
  exit 1
fi
sdkmanager --install "emulator" "platform-tools" "$image"
printf 'no\n' | avdmanager create avd --force --name "$avd" --package "$image"
emulator -avd "$avd" -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect > "${RUNNER_TEMP:-/tmp}/sewsiness-emulator.log" 2>&1 &
pid=$!
trap 'adb emu kill >/dev/null 2>&1 || true; kill "$pid" >/dev/null 2>&1 || true' EXIT
timeout 180 adb wait-for-device
for i in $(seq 1 60); do
  if [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; then break; fi
  sleep 2
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1
adb shell input keyevent 82
adb shell svc wifi disable
adb shell svc data disable
adb install apk-output/Sewsiness-Android-testing.apk
adb shell am start -W -n com.sewsiness.app.testing/com.sewsiness.app.MainActivity
for i in $(seq 1 12); do
  if timeout 15 adb shell uiautomator dump /sdcard/sewsiness-smoke.xml >/dev/null 2>&1; then
    ui="$(adb shell cat /sdcard/sewsiness-smoke.xml)"
    if [[ "$ui" == *com.sewsiness.app.testing* && "$ui" == *"Email address"* && "$ui" == *"Sign in"* ]]; then
      echo "Installed APK opens bundled studio sign-in with networking disabled."
      exit 0
    fi
  fi
  sleep 2
done
echo "The installed app did not show the local secure sign-in screen offline." >&2
exit 1
