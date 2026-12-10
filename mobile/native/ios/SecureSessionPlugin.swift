import Foundation
import Capacitor
import Security
import LocalAuthentication

@objc(SecureSessionPlugin)
public class SecureSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SecureSessionPlugin"
    public let jsName = "SecureSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "biometricAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]
    private let queue = DispatchQueue(label: "com.sewsiness.secure-session")
    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.sewsiness.native.session",
         kSecAttrAccount as String: "refresh.v1",
         kSecAttrSynchronizable as String: false]
    }
    private func valid(_ token: String) -> Bool {
        token.utf8.count == 47 && token.range(of: "^snr_[A-Za-z0-9_-]{43}$", options: .regularExpression) != nil
    }
    @objc public func biometricAvailability(_ call: CAPPluginCall) {
        let context = LAContext()
        var error: NSError?
        let available = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        call.resolve(["available": available, "type": available ? (context.biometryType == .faceID ? "face" : "fingerprint") : "none"])
    }
    @objc public func write(_ call: CAPPluginCall) {
        queue.async {
            guard let token = call.getString("token"), self.valid(token) else {
                call.reject("Invalid refresh credential"); return
            }
            // Biometric enrollment must be explicitly requested after password sign-in.
            // Existing access-control policy is preserved on ordinary token rotation.
            if call.getBool("enableBiometrics") == true {
                var error: Unmanaged<CFError>?
                let context = LAContext()
                guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil),
                      let control = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, &error) else {
                    call.reject("Biometric protection unavailable"); return
                }
                // Enrollment follows a fresh password login and credential clearance.
                // Never attempt to change an existing item's access-control policy.
                context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Enable biometric protection for Sewsiness") { success, _ in
                    self.queue.async {
                        guard success else { call.reject("Biometric enrollment cancelled"); return }
                        let attributes: [String: Any] = [
                            kSecValueData as String: Data(token.utf8),
                            kSecAttrAccessControl as String: control
                        ]
                        let status = SecItemAdd(self.query.merging(attributes) { _, new in new } as CFDictionary, nil)
                        if status == errSecSuccess { call.resolve() }
                        else { call.reject("Biometric enrollment failed") }
                    }
                }
                return
            }
            let attributes: [String: Any] = [kSecValueData as String: Data(token.utf8)]
            var status = SecItemUpdate(self.query as CFDictionary, attributes as CFDictionary)
            if status == errSecItemNotFound {
                status = SecItemAdd(self.query.merging(attributes.merging([kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]) { _, new in new }) { _, new in new } as CFDictionary, nil)
            }
            if status == errSecSuccess { call.resolve() }
            else { call.reject("Secure storage write failed") }
        }
    }
    @objc public func read(_ call: CAPPluginCall) {
        queue.async {
            var request = self.query
            let context = LAContext()
            context.localizedReason = "Unlock your Sewsiness session"
            request[kSecUseAuthenticationContext as String] = context
            request[kSecReturnData as String] = true
            request[kSecMatchLimit as String] = kSecMatchLimitOne
            var result: CFTypeRef?
            let status = SecItemCopyMatching(request as CFDictionary, &result)
            if status == errSecItemNotFound { call.resolve(); return }
            guard status == errSecSuccess, let data = result as? Data,
                  let token = String(data: data, encoding: .utf8), self.valid(token) else {
                call.reject("Secure storage read failed"); return
            }
            call.resolve(["token": token])
        }
    }
    @objc public func clear(_ call: CAPPluginCall) {
        queue.async {
            let status = SecItemDelete(self.query as CFDictionary)
            if status == errSecSuccess || status == errSecItemNotFound { call.resolve() }
            else { call.reject("Secure storage clear failed") }
        }
    }
}
