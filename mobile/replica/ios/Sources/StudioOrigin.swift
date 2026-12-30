import Foundation

enum StudioOrigin {
    static let host = "www.sewsiness.com"
    static let entry = URL(string: "https://www.sewsiness.com/app")!

    static func isStudio(_ url: URL) -> Bool {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return false }
        return parts.scheme?.lowercased() == "https" && parts.host?.lowercased() == host
            && (parts.port == nil || parts.port == 443) && parts.user == nil && parts.password == nil
    }

    static func isExternalLink(_ url: URL) -> Bool {
        switch url.scheme?.lowercased() {
        case "https": return url.host != nil && url.user == nil && url.password == nil
        case "tel", "mailto", "whatsapp": return true
        default: return false
        }
    }

    static func isFileFromStudio(_ url: URL) -> Bool {
        if isStudio(url) { return true }
        guard url.scheme?.lowercased() == "blob",
              let source = URL(string: String(url.absoluteString.dropFirst("blob:".count))) else { return false }
        return isStudio(source)
    }
}
