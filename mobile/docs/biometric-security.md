# Native biometric authentication

Status: design and acceptance criteria only; not enabled.

- Preserve com.sewsiness.app and the existing server authentication and tenant authorization.
- Require successful password authentication before opt-in. Biometrics must be optional and device-local.
- Use iOS LocalAuthentication with Keychain access control and Android BiometricPrompt with Android Keystore-backed keys. Never store passwords, raw biometric data or reusable session secrets in localStorage.
- Require a valid server session after unlock; expired or revoked sessions must return to normal sign-in. Biometrics cannot extend the existing inactivity timeout.
- Clear device credentials on logout, account change and opt-out. Require re-enrolment after biometric set changes where supported.
- Keep privileged native bridge methods unavailable to arbitrary remote pages. Establish a reviewed trusted-origin and native-shell architecture before exposing credential operations.
- Protect sensitive content in app-switcher snapshots; do not rely on a web overlay alone.
- Provide accessible password fallback for cancellation, unavailable hardware and lockout.
- Validate on physical iOS and Android devices: enrolment, cancellation, background/resume, expired session, revoked account, tenant switch, offline logout, changed biometric enrolment and lost device.
- Do not advertise biometric sign-in until these tests pass and the native implementation is reviewed.
