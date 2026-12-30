import Foundation

precondition(StudioOrigin.entry.absoluteString == "https://www.sewsiness.com/app")
for value in [
    "https://www.sewsiness.com/app", "https://www.sewsiness.com:443/studio",
    "https://WWW.SEWSINESS.COM/app", "https://www.sewsiness.com/academy"
] {
    precondition(StudioOrigin.isStudio(URL(string: value)!), value)
}
for value in [
    "https://pilot.sewsiness.com/app", "http://www.sewsiness.com/app",
    "https://www.sewsiness.com:8443/app", "https://www.sewsiness.com.attacker.test/app",
    "https://www.sewsiness.com@attacker.test/app", "https://guest@www.sewsiness.com/app",
    "file:///tmp/index.html", "javascript:alert(1)"
] {
    precondition(!StudioOrigin.isStudio(URL(string: value)!), value)
}
precondition(StudioOrigin.isFileFromStudio(URL(string: "blob:https://www.sewsiness.com/fixture")!))
precondition(!StudioOrigin.isFileFromStudio(URL(string: "blob:https://pilot.sewsiness.com/fixture")!))
precondition(StudioOrigin.isExternalLink(URL(string: "https://wa.me/123")!))
precondition(!StudioOrigin.isExternalLink(URL(string: "file:///tmp/fixture")!))
print("Live Studio origin, downloads and external navigation checks passed")
