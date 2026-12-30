# Sewsiness Studio for iPhone and iPad
The startup URL is **https://www.sewsiness.com/app**. TestFlight is only the
distribution channel. It does not change the server, studio permissions,
records, or account credentials. The app has its own persistent login session
with the same web authentication and brings no second database or native API.
Changes made from this app affect live studio data.

## GitHub validation
The iOS workflow checks the origin rules and compiles for the iOS simulator.
It needs no Apple secrets and does not create an installable device build or
upload to Apple. On a Mac with Xcode 26 or later and XcodeGen, run
`bash mobile/replica/ios/prepare.sh` and open the generated project.

## TestFlight
1. The Apple Developer account holder must register the app and confirm the
   bundle identifier `com.sewsiness.studio` in their team, or choose the correct
   existing identifier before signing. Do not store signing material in Git.
2. Use the Apple team in Xcode, archive for a real iOS device and upload to
   the matching App Store Connect record. The first build for external
   customers is subject to TestFlight review. App review may require native
   utility beyond a website wrapper; describe the app accurately.
3. Before inviting customers, start with internal testers. Sign in on a real
   iPhone and iPad with a permitted test studio. Compare an existing order,
   verify forms and the common studio workflows, and test photo/file picker,
   downloads and share/print options, embedded academy media, payment handoffs,
   and landscape/iPad multitasking. Do not test money movement on live
   customer records. Web-only flows that do not work on device are release
   blockers, not reasons to enable a second auth backend.
