# Sewsiness Studio in an Android app window

The launcher opens `https://www.sewsiness.com/studio` directly inside the installed Android app. If signed out, it shows the Studio sign-in form without a public landing page. Tapped public website links open in the device browser; account recovery and signed-in Academy pages still use the first-party session. It uses the existing web sign-in and the existing server-side studio, permissions and data. There is no separate native sign-in service, database, data import, or desktop change. Sign in separately on each device using the same account. The app needs internet access, just like the web app.

This Android shell does not use a Capacitor bridge or inject a JavaScript interface into the web app. It accepts only the exact studio HTTPS origin in its main window, does not allow mixed content or file URLs, and sends tapped external HTTPS links to the browser. The site still controls access, cookies and logout. WebView-specific flows such as file uploads and printing should be checked on a physical device before a customer rollout.

## Build

Use JDK 21, Android SDK Platform 35, and Build Tools 35.0.0. Run `bash mobile/replica/android/build.sh` from the checkout or use **Actions → Build Android live studio replica**. Internal and customer-pilot builds have separate application IDs and can install side by side. Neither path publishes a release or emails customers.

- **Internal:** the debug-signed APK is for a first install and sign-in test.
- **Pilot:** configure protected GitHub environment `android-replica-pilot` with the stable pilot signing key and the four `ANDROID_REPLICA_KEYSTORE_BASE64`, `ANDROID_REPLICA_STORE_PASSWORD`, `ANDROID_REPLICA_KEY_ALIAS`, and `ANDROID_REPLICA_KEY_PASSWORD` secrets. Use the same key for updates. Never commit the key or share it in chat.
- Before inviting testers, install on a physical Android device, sign in with a permitted test account, compare its studio and a known record with the browser, check sign-out, and try the flows the pilot needs (including a file upload if applicable). No database migration is required.

iPhone and iPad distribution is separate. This Android APK cannot be installed on Apple devices.
