from pathlib import Path
import xml.etree.ElementTree as ET

path = Path("android/app/src/main/AndroidManifest.xml")
namespace = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", namespace)
tree = ET.parse(path)
root = tree.getroot()
name = f"{{{namespace}}}name"
permission = "android.permission.USE_BIOMETRIC"
if not any(node.get(name) == permission for node in root.findall("uses-permission")):
    root.insert(0, ET.Element("uses-permission", {name: permission}))
    tree.write(path, encoding="utf-8", xml_declaration=True)
