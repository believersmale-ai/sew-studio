"""Verify that the testing artifact actually packages local app content."""
import json
from pathlib import Path
from sys import argv
from zipfile import ZipFile

pilot = len(argv) > 2 and argv[2] == "pilot"
expected_web_dir = "pilot-client" if pilot else "prototype"
with ZipFile(Path(argv[1])) as apk:
    required = {
        "assets/public/index.html",
        "assets/public/startup.js",
        "assets/public/auth-ui.js",
        "assets/public/session-client.js",
        "assets/public/device-session.js",
        "assets/public/atelier-login.jpg",
        "assets/public/brand-icon.png",
        "assets/public/brand-wordmark.png",
        "assets/public/brand-emblem.png",
        "assets/public/operational-ui.js",
        "assets/public/offline-ui.js",
        "assets/public/platform.js",
        "assets/public/session-idle.js",
        "assets/public/workspace-model.js",
    }
    empty_or_missing = [name for name in sorted(required) if name not in apk.namelist() or not apk.getinfo(name).file_size]
    if empty_or_missing:
        raise SystemExit("Missing packaged native app assets: " + ", ".join(empty_or_missing))
    config = json.loads(apk.read("assets/capacitor.config.json"))
    server = config.get("server", {})
    if "url" in server or server.get("allowNavigation") != [] or config.get("webDir") != expected_web_dir:
        raise SystemExit("The APK is not using the bundled local client.")
    if config.get("android", {}).get("allowMixedContent") is not False:
        raise SystemExit("The APK must block mixed content.")
    if config.get("appId") != "com.sewsiness.app":
        raise SystemExit("Unexpected base application identity.")
    index = apk.read("assets/public/index.html")
    if b'id="login"' not in index or b"http-equiv=\"Refresh\"" in index:
        raise SystemExit("Expected the bundled sign-in screen, not a webpage redirect.")
    if pilot:
        expected = b"https://pilot.sewsiness.com"
        for member in ("index.html","startup.js","auth-ui.js","session-client.js","platform.js"):
            data = apk.read("assets/public/" + member)
            if expected not in data or b"https://www.sewsiness.com" in data:
                raise SystemExit("Pilot client is not isolated from production.")
print("Verified local startup, native sign-in assets and no remote WebView origin.")
