#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${IOS_PILOT_TEAM_ID:?Set the verified Apple Developer team ID in the ios-pilot environment.}"
: "${IOS_PILOT_CERTIFICATE_BASE64:?Missing iOS pilot distribution certificate.}"
: "${IOS_PILOT_CERTIFICATE_PASSWORD:?Missing iOS pilot certificate password.}"
: "${IOS_PILOT_PROFILE_BASE64:?Missing iOS pilot App Store Connect provisioning profile.}"
[[ "$IOS_PILOT_TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Invalid Apple team ID." >&2; exit 1; }
export APP_URL=https://www.sewsiness.com/app SEW_NATIVE_PROTOTYPE=1 SEW_NATIVE_PILOT=1
bundle_id=com.sewsiness.app.pilot
bash scripts/check-pilot-api.sh capacitor://localhost
node scripts/prepare-pilot.mjs
if [ ! -d ios ]; then npx --no-install cap add ios; fi
npx --no-install cap sync ios
mkdir -p assets
cp ../public/icon-512.png assets/icon-only.png
npx --no-install capacitor-assets generate --ios --iconBackgroundColor '#580F2B' --iconBackgroundColorDark '#580F2B' --splashBackgroundColor '#580F2B' --splashBackgroundColorDark '#580F2B'
ruby native/ios/install.rb
plist=ios/App/App/Info.plist
/usr/libexec/PlistBuddy -c 'Set :CFBundleDisplayName Sewsiness Pilot' "$plist" || /usr/libexec/PlistBuddy -c 'Add :CFBundleDisplayName string Sewsiness Pilot' "$plist"
/usr/libexec/PlistBuddy -c 'Set :NSFaceIDUsageDescription Unlock your Sewsiness session securely using Face ID.' "$plist" || /usr/libexec/PlistBuddy -c 'Add :NSFaceIDUsageDescription string Unlock your Sewsiness session securely using Face ID.' "$plist"

umask 077
temp="$(mktemp -d "${RUNNER_TEMP:-/tmp}/sewsiness-ios-pilot.XXXXXX")"
kc="$temp/pilot.keychain-db"
profile_path=""
trap 'if [ -n "$profile_path" ]; then rm -f "$profile_path"; fi; security delete-keychain "$kc" >/dev/null 2>&1 || true; rm -rf "$temp"' EXIT
printf '%s' "$IOS_PILOT_CERTIFICATE_BASE64" | base64 -D > "$temp/pilot.p12"
printf '%s' "$IOS_PILOT_PROFILE_BASE64" | base64 -D > "$temp/pilot.mobileprovision"
security cms -D -i "$temp/pilot.mobileprovision" > "$temp/profile.plist"
python3 - "$temp/profile.plist" "$IOS_PILOT_TEAM_ID" "$bundle_id" <<'PY'
from datetime import datetime
import plistlib,sys
data=plistlib.load(open(sys.argv[1],"rb"))
entitlements=data.get("Entitlements",{})
if not (sys.argv[2] in data.get("TeamIdentifier",[])
    and entitlements.get("application-identifier")==sys.argv[2]+"."+sys.argv[3]
    and entitlements.get("get-task-allow") is False
    and not data.get("ProvisionedDevices") and not data.get("ProvisionsAllDevices")
    and data["ExpirationDate"] > datetime.utcnow()):
    raise SystemExit("An unexpired App Store Connect profile for the pilot bundle ID is required.")
PY
uuid=$(/usr/libexec/PlistBuddy -c 'Print :UUID' "$temp/profile.plist")
name=$(/usr/libexec/PlistBuddy -c 'Print :Name' "$temp/profile.plist")
[[ "$uuid" =~ ^[a-fA-F0-9-]{36}$ ]] || exit 1
profile_dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profile_dir"
profile_path="$profile_dir/$uuid.mobileprovision"
if [ -e "$profile_path" ]; then profile_path=""; echo "A provisioning profile with this ID is already installed; use a clean runner." >&2; exit 1; fi
cp "$temp/pilot.mobileprovision" "$profile_path"
kc_password="$(openssl rand -hex 24)"
security create-keychain -p "$kc_password" "$kc"
security set-keychain-settings -lut 7200 "$kc"
security unlock-keychain -p "$kc_password" "$kc"
security import "$temp/pilot.p12" -k "$kc" -P "$IOS_PILOT_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$kc_password" "$kc" >/dev/null
security list-keychains -d user -s "$kc"
rm -f "$temp/pilot.p12"
project=(-project ios/App/App.xcodeproj)
if [ -d ios/App/App.xcworkspace ]; then project=(-workspace ios/App/App.xcworkspace); fi
xcodebuild "${project[@]}" -scheme App -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$temp/SewsinessPilot.xcarchive" \
  DEVELOPMENT_TEAM="$IOS_PILOT_TEAM_ID" PRODUCT_BUNDLE_IDENTIFIER="$bundle_id" TARGETED_DEVICE_FAMILY="1,2" \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY="Apple Distribution" PROVISIONING_PROFILE_SPECIFIER="$name" \
  CURRENT_PROJECT_VERSION="${GITHUB_RUN_NUMBER:-1}" archive
python3 - "$temp/ExportOptions.plist" "$IOS_PILOT_TEAM_ID" "$bundle_id" "$name" <<'PY'
import plistlib,sys
with open(sys.argv[1],"wb") as output:
    plistlib.dump({"method":"app-store-connect","signingStyle":"manual","signingCertificate":"Apple Distribution",
      "teamID":sys.argv[2],"provisioningProfiles":{sys.argv[3]:sys.argv[4]},"manageAppVersionAndBuildNumber":False},output)
PY
xcodebuild -exportArchive -archivePath "$temp/SewsinessPilot.xcarchive" -exportOptionsPlist "$temp/ExportOptions.plist" -exportPath "$temp/export"
ipa="$(find "$temp/export" -maxdepth 1 -name '*.ipa' -print -quit)"
test -n "$ipa"
unzip -q "$ipa" -d "$temp/verify"
app="$(find "$temp/verify/Payload" -maxdepth 1 -name '*.app' -print -quit)"
test -n "$app"
codesign --verify --deep --strict "$app"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")" = "$bundle_id"
mkdir -p ios-pilot-output
cp "$ipa" ios-pilot-output/Sewsiness-iPhone-iPad-pilot.ipa
( cd ios-pilot-output && shasum -a 256 Sewsiness-iPhone-iPad-pilot.ipa > SHA256SUMS )
