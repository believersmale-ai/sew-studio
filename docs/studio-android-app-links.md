# Sewsiness Studio Android App Links release checklist

The link shared with owners is **https://www.sewsiness.com/app**. A verified Android App Link can open the signed app on a supported Android device if it is installed and link handling is enabled. Otherwise the same link opens Studio in the browser. Do not add a browser redirect to an APK, a custom scheme, or an automatic installation prompt.

## Keep testing and release separate

- The existing internal APK uses `com.sewsiness.replica.testing.v2`. Keep its existing signing identity for owner-only updates; do not register that package or its certificate against the production website, send it in a welcome email, or label it a customer release.
- Customer builds use `com.sewsiness.replica` and the owner's stable protected release signing key; use the actual signing certificate of the APK distributed to users, not an upload key. If Google Play signs the final deliverable, use the Play app-signing certificate. Keep private keys and passwords out of the repo and chat. Preserve the existing web sign-in and sessions.
- Native manifest should match exactly `www.sewsiness.com/app` and use `android:autoVerify="true"` for web URL intent filters. Do not match the main site, wildcard hosts, path prefixes, shop links, query-dependent public pages, or other portals. Handle only the exact path at runtime, reject untrusted or ambiguous inputs, ignore incoming query and fragment data, and load only the trusted HTTPS Studio URL. If the manifest includes the exact HTTP variant for Android compatibility, upgrade it immediately to HTTPS without fetching or forwarding anything over HTTP.

## Enable only after signing and review

1. Verify package, version and APK signatures with the Android SDK and compare the release certificate to the approved signing record.
2. In the controlled production environment, set `SEWSINESS_ANDROID_RELEASE_CERT_SHA256` to the colon-delimited, 32-byte SHA-256 digest of the approved customer signing certificate. Comma-separated digests support deliberate release signing rotation only. The route does not publish any association without valid configuration.
3. Check that `https://www.sewsiness.com/.well-known/assetlinks.json` returns **200 application/json directly over HTTPS**, with that exact package and fingerprint, no redirects or authentication. Neither the test APK nor sign-in itself validates Android's device-side association.
4. Install a signed release on physical Android. On Android 12+, verify domain status with `adb shell pm verify-app-links --re-verify com.sewsiness.replica` and `adb shell pm get-app-links com.sewsiness.replica`. Wait for the verifier, then tap the HTTPS link from a message or Notes, both logged out and logged in. Check a cold app and already-open app, public homepage, wrong host, sibling paths and browser fallback without the app. Check relevant older Android versions and any work-profile restrictions. Do not assume a link typed in the browser address bar will trigger app routing.
5. Only after the owner approves customer distribution, add the existing HTTPS Studio link and separately approved installer/Play link to the welcome email. Do not attach or publish the internal APK.

References: [Add Android App Links filters](https://developer.android.com/training/app-links/add-applinks), [Digital Asset Links configuration](https://developer.android.com/training/app-links/configure-assetlinks), and [Android device verification](https://developer.android.com/training/app-links/verify-android-applinks).
