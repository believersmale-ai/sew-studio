"""Mark the generated Android package as testing or an isolated pilot."""
from pathlib import Path
import os
import re
import xml.etree.ElementTree as ET

code = os.environ.get("ANDROID_TEST_VERSION_CODE", "1")
if not re.fullmatch(r"[1-9][0-9]{0,9}", code) or int(code) > 2_100_000_000:
    raise SystemExit("ANDROID_TEST_VERSION_CODE must be a valid Android version code.")

pilot = os.environ.get("SEW_NATIVE_PILOT") == "1"
build_type = "release" if pilot else "debug"
suffix = "pilot" if pilot else "testing"
label = "Sewsiness Pilot" if pilot else "Sewsiness Testing"

gradle = Path("android/app/build.gradle")
text = gradle.read_text()
marker = "// Sewsiness local Android test packaging"
if marker in text:
    text = text.split(marker, 1)[0]
if not re.search(r'applicationId\s*["\']com\.sewsiness\.app["\']', text):
    raise SystemExit("Unexpected generated Android app ID.")
gradle.write_text(text.rstrip() + f"""

{marker}
android {{
    defaultConfig {{
        versionCode {code}
        versionName "1.0.{code}-{suffix}"
    }}
    buildTypes {{
        {build_type} {{
            applicationIdSuffix ".{suffix}"
        }}
    }}
}}
""")

strings = Path("android/app/src/main/res/values/strings.xml")
tree = ET.parse(strings)
for key in ("app_name", "title_activity_main"):
    item = tree.find(f"./string[@name='{key}']")
    if item is None:
        raise SystemExit(f"Missing generated label: {key}")
    item.text = label
tree.write(strings, encoding="utf-8", xml_declaration=True)
