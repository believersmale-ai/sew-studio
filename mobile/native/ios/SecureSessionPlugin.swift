import Foundation
import Capacitor
import Security

@objc(SecureSessionPlugin)
public class SecureSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SecureSessionPlugin"
    public let jsName = "SecureSession"
    public let pluginMethods: [CAPPluginMethod] = [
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
    @objc public func write(_ call: CAPPluginCall) {
        queue.async {
            guard let token = call.getString("token"), self.valid(token) else {
                call.reject("Invalid refresh credential"); return
            }
            let attributes: [String: Any] = [
                kSecValueData as String: Data(token.utf8),
                kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            ]
            var status = SecItemUpdate(self.query as CFDictionary, attributes as CFDictionary)
            if status == errSecItemNotFound {
                status = SecItemAdd(self.query.merging(attributes) { _, new in new } as CFDictionary, nil)
            }
            if status == errSecSuccess { call.resolve() }
            else { call.reject("Secure storage write failed") }
        }
    }
    @objc public func read(_ call: CAPPluginCall) {
        queue.async {
            var request = self.query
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
