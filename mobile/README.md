# Sewsiness mobile development

The existing remote Capacitor wrapper remains development-only. The separate standalone prototype bundles a local studio renderer, with scoped native APIs and a synthetic test path; it does not load the public website. Native production releases remain blocked until the connected bundled client, signed packaging and physical devices are verified. See [native architecture and release gates](docs/native-architecture.md).

## Local preparation

Use Node 22 and install dependencies in `mobile`. Set `APP_URL=https://www.sewsiness.com/app`. Before syncing run `npm run artwork:prepare` to bundle the official artwork in both local shells and prepare the native launcher source. Generate the platform project with `npx cap add android` or `npx cap add ios` if absent, then run the corresponding sync script and `npm run assets:generate -- --android` or `--ios` for the matching platform. Run `node native/refine-launch-artwork.cjs --android` or `--ios` after asset generation for the matching platform. It preserves launcher icons and refines only splash artwork. On Android run `node native/android/apply-launch-theme.cjs` afterwards to apply the same launch identity on newer system splash screens. Android requires the Android SDK and Java; iOS requires macOS and Xcode.

## CI

The iOS simulator workflow produces an unsigned development artifact. The Android release bundle workflow is intentionally blocked by the native release guard. Do not bypass it or distribute development wrappers as production apps. Keep signing keys and credentials out of the repository.

The existing website and Railway database are unchanged. Offline fallback screens do not provide offline access to studio records.
