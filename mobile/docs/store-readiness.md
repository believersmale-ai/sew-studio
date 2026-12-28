# Store release readiness (review only)

**Production release is still blocked.** This is a development milestone, not a generated Google Play or App Store release. The existing remote WebView is a development wrapper only. The standalone prototype bundles its startup and authenticated session UI, but does not yet contain the complete studio workroom. The native API routes exist behind the `SEW_NATIVE_AUTH_ENABLED=1` gate; this candidate neither activates nor exercises those live endpoints. The current production release guard must block both remote wrapper and prototype.

## Current and upcoming platform requirements (checked 28 December 2026)

- Android: Google Play currently requires new/updated ordinary apps to target API 36 (Android 16). Capacitor's supported path is 8.x for API 36; its official migration guide specifies Android SDK 36, Java 21 recommended, AGP 8.13.0 and Gradle 8.14.3. See [target-API policy](https://developer.android.com/google/play/requirements/target-sdk) and [Capacitor 8 migration](https://capacitorjs.com/docs/updating/8-0).
- Android roadmap: Google's November 2026 announcement sets foldable screenshots and baseline adaptive support from April 2027, and target API 37 from August 2027. Verify current dates when actually submitting. See [adaptive quality milestones](https://developer.android.com/blog/posts/google-play-adaptive-quality-standards).
- iOS: minimum upload SDK requirements since April 2026 are Xcode 26 or later and the iOS 26 SDK or later. Apple's current roadmap says from April 2027 use iOS/iPadOS 27 SDK and target iOS 15+. Verify on release day. See [current SDK requirements](https://developer.apple.com/support/upcoming-requirements/requirement-20260428a/) and [submission roadmap](https://developer.apple.com/app-store/submitting/).

## Development-only Android API 36 validation

A separate, pinned Capacitor 8 candidate in `mobile/api36` avoids changing current Capacitor 7 debug/legacy work. The workflow **Validate Android API 36 prototype (development only)** installs the SDK, regenerates a local bundled prototype, registers the existing native secure-session bridge, checks generated compile/target API 36 and bundled HTML/brand assets, then builds a debug APK and checks the manifest. It never reads signing credentials, signs a release, uploads artifacts, or publishes. It does not claim full native functionality or physical-device compatibility. It does not replace the existing debug workflow.

Local equivalent on a throwaway Linux checkout with Java 21, Node 22 and Android SDK 36:

```sh
cd mobile
node --test tests/config.test.cjs api36/preflight.test.cjs
node --experimental-default-type=module --test tests/secure-session.test.mjs
cd api36
npm ci --ignore-scripts --no-audit --no-fund
export APP_URL=https://www.sewsiness.com/app SEW_NATIVE_PROTOTYPE=1
node prepare.cjs
npx --no-install cap add android
npx --no-install cap sync android
target=android/app/src/main/java/com/sewsiness/app
cp native/android/SecureSessionPlugin.java native/android/MainActivity.java native/android/BiometricCipher.java "$target/"
python3 native/android/install-permissions.py
node verify-generated.cjs
(cd android && bash gradlew --no-daemon assembleDebug)
"$ANDROID_HOME/build-tools/36.0.0/aapt" dump badging android/app/build/outputs/apk/debug/app-debug.apk
```

Use the existing app ID for package-identity verification in the candidate. Do not install it over an existing client-owned app or distribute it as production software. Do not set release flags to get around the existing guard.

## Final go/no-go checklist

1. **Native feature completeness:** implement/review a bundled, versioned API-driven workroom with studio switching, Orders, Customers, Measurements, Board, Finance, production/quality and role-permitted features; working authentication, account recovery, permissions and academy links. Confirm server session gates, token rotation/revocation, tenant isolation, access expiry and all negative tests. Verify the bridge cannot run in remote HTML; no passwords/auth tokens in plain local storage.
2. **Device verification:** Android phone, tablet and foldable at API 36 and current OS; iPhone and iPad using current SDK; orientation and resize (do not opt out of adaptive support), keyboard, accessibility, text size, contrast, offline recovery, biometric opt-in/cancellation, secure logout, deep links, permission denial, install/update and startup performance. Test safe synthetic accounts only. Debug build success is not device acceptance.
3. **Store privacy/commercial requirements:** documented data map, legal/CEO review including DPC registration, privacy/AI permissions, applicable account deletion, support contact, privacy disclosures, data safety/Apple privacy nutrition labels and required reason APIs; confirm billing and subscription store policies for actual app functionality before any billing activation. Prepare accurate native screenshots from tested builds; no mockups presented as a published app.
4. **Android signing:** after review, approve company-owned Play Console account and application ID, version code/name and signing-key custody. Add a release workflow for the reviewed bundled client only, use protected runner secrets, build and verify signed AAB, run internal testing, validate store data safety/listing; require explicit permission before upload.
5. **iOS signing:** after review, select approved company Apple Developer team and registered bundle ID, verified minimum Xcode/SDK, signing certificate and provisioning profile held by company; add a signed archive/export workflow only for reviewed bundled client, use protected runner secrets and ephemeral signing keychain, verify archive/export on authorized macOS runner. Existing iOS CI is an unsigned simulator build. No signed archive/export workflow is enabled because the full standalone client, sign-off and signing setup are not yet verified. No App Store or TestFlight upload without explicit approval.
6. **Production guard:** future reviewed change may replace the guard only when actual native feature implementation, controlled API enablement, all security and device gates, legal and commercial clearance, exact signed artifact reviews and explicit publication approval are evidenced. No paid services, account signups, keys, uploads or guard bypass are authorized by this draft.
