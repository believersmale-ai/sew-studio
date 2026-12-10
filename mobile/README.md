# Sewsiness mobile development

The Capacitor wrapper is for Android and iOS development testing only. It opens the dedicated HTTPS application at `/app`. Production native releases are intentionally blocked until a reviewed bundled client is implemented. See [native architecture and release gates](docs/native-architecture.md).

## Local preparation

Use Node 22 and install dependencies in `mobile`. Set `APP_URL=https://www.sewsiness.com/app`. Before syncing, copy `../public/atelier-login.jpg` to `www/atelier-login.jpg` and `../public/icon-512.png` to `www/brand-icon.png`. Generate the platform project with `npx cap add android` or `npx cap add ios` if absent, then run the corresponding sync script. Android requires the Android SDK and Java; iOS requires macOS and Xcode.

## CI

The iOS simulator workflow produces an unsigned development artifact. The Android release bundle workflow is intentionally blocked by the native release guard. Do not bypass it or distribute development wrappers as production apps. Keep signing keys and credentials out of the repository.

The existing website and Railway database are unchanged. Offline fallback screens do not provide offline access to studio records.
