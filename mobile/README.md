# Sewsiness mobile: Android testing

The existing remote Capacitor wrapper remains development-only. The separate standalone prototype bundles a local studio renderer, with scoped native APIs and a synthetic test path; it does not load the public website. Native production releases remain blocked until the connected bundled client, signed packaging and physical devices are verified. See [native architecture and release gates](docs/native-architecture.md).

The separate Android testing app installs alongside Sewsiness as **Sewsiness Testing** (`com.sewsiness.app.testing`). Its sign-in and mobile screens are bundled in the APK. It does not open the public website or the desktop app at startup. It needs an internet connection to a Sewsiness server where native authentication has been enabled and validated.

## Build an Android testing APK

Use Node 22 and install dependencies in `mobile`. Set `APP_URL=https://www.sewsiness.com/app`. Before syncing run `npm run artwork:prepare` to bundle the official artwork in both local shells and prepare the native launcher source. Generate the platform project with `npx cap add android` or `npx cap add ios` if absent, then run the corresponding sync script and `npm run assets:generate -- --android` or `--ios` for the matching platform. Run `node native/refine-launch-artwork.cjs --android` or `--ios` after asset generation for the matching platform. It preserves launcher icons and refines only splash artwork. On Android run `node native/android/apply-launch-theme.cjs` afterwards to apply the same launch identity on newer system splash screens. Android requires the Android SDK and Java; iOS requires macOS and Xcode.

1. In GitHub, open **Actions → Build Sewsiness Android testing APK → Run workflow** on the branch containing this workflow.
2. Leave the emulator smoke test enabled. It installs the APK, disconnects the emulator network and opens the bundled sign-in screen. No account credentials are used.
3. From the successful run, download **Sewsiness-Android-testing**, extract **Sewsiness-Android-testing.apk**, and use the included **SHA256SUMS** to confirm the file. Install it on an Android test device. Do not distribute it as a release: debug signatures can differ between runners, so a newer testing APK may require uninstalling the old testing copy first.

For a local build, use Node 22, Java 21, Python 3 and the Android SDK (including the generated Gradle project's compile SDK and a compatible Build Tools version). In `mobile` run `npm ci`, then `bash scripts/build-android-test.sh`. Gradle creates a debug APK; the script verifies the package, signature and bundled assets before writing `apk-output/`.

## Test scope and production release

The bundled app currently covers studio sign-in, dashboard, the customer roster and profiles, quick measurements, and viewing orders. Studio registration, freelancer access, and remaining modules are not implemented in this client; existing website links are optional handoffs for those functions. The desktop experience is unchanged.

Use a staged native-auth backend and a disposable owner account for end-to-end device testing before rolling out production authentication. The native health endpoint only verifies connectivity; it does not prove sign-in is enabled. The iOS simulator workflow builds separately, and its status cannot block this Android-only workflow.

The Android bundle workflow still has the production release guard. Do not disable it or publish the debug APK as a customer release. Complete the [native architecture and release gates](docs/native-architecture.md), including physical-device login, session and role tests, before signing and distributing a production APK or Play Store bundle. Keep the production signing key in controlled storage and never in Git or chat. A production release requires its own approval.

## Invite customers to the isolated pilot

Both pilot builds use the same fixed, separately deployed API, **https://pilot.sewsiness.com**, and no production fallback. Before distributing anything, provide this domain with TLS, deploy the native API to a separate environment and database, enable native sign-in there only, and validate test studio sign-in on both device families. Use sample data. The pilot workflows stop if the endpoint is not ready.

| Platform | Manual workflow | Customer receives |
| --- | --- | --- |
| Android | **Build signed Android pilot APK** | `Sewsiness-Android-pilot.apk` (separate pilot package) |
| iPhone and iPad | **Archive signed iPhone and iPad pilot** | TestFlight invitation after uploading the signed pilot archive to App Store Connect and completing Apple's external beta review |

Set up separate, restricted GitHub environments **android-pilot** and **ios-pilot** and require deployment approval in their settings. Do not paste signing material into a chat or repository. For Android, use a pilot-only signing key and keep it for updates to the pilot app. Add `ANDROID_PILOT_KEYSTORE_BASE64`, `ANDROID_PILOT_STORE_PASSWORD`, `ANDROID_PILOT_KEY_ALIAS`, and `ANDROID_PILOT_KEY_PASSWORD` to the Android pilot environment.

For Apple, register the pilot app and bundle ID `com.sewsiness.app.pilot` under your Apple Developer team. Add the Apple team ID as `IOS_PILOT_TEAM_ID` and the corresponding Apple Distribution certificate and App Store Connect profile as `IOS_PILOT_CERTIFICATE_BASE64`, `IOS_PILOT_CERTIFICATE_PASSWORD`, and `IOS_PILOT_PROFILE_BASE64` in the iOS pilot environment. Upload the signed IPA to the pilot app record via Apple's supported upload tools; create the external TestFlight group and submit the build for beta review. Share the approved TestFlight invitation, not the IPA. Neither workflow automatically publishes a release, invites testers, or changes the desktop site.
