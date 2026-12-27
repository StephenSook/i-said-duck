"""Run from apps/ios after xcodegen. Check Xcode's own build setting expansion."""
import json
import plistlib
import subprocess
from pathlib import Path

for configuration in ("Debug", "Release"):
    for site in ("", "https://rooms.example.org"):
        output = subprocess.check_output([
            "xcodebuild", "-project", "ISaidDuck.xcodeproj", "-target", "ISaidDuck",
            "-configuration", configuration, "-showBuildSettings", "-json", f"DUCK_SITE={site}",
        ])
        (target,) = [row for row in json.loads(output) if row["target"] == "ISaidDuck"]
        settings = target["buildSettings"]
        entitlements = settings.get("CODE_SIGN_ENTITLEMENTS", "")
        if not site:
            if entitlements or settings.get("DUCK_HOST"):
                raise SystemExit("The offline app must have no associated domain.")
        else:
            host = settings["DUCK_HOST"]
            with Path(entitlements).open("rb") as file:
                domains = plistlib.load(file)["com.apple.developer.associated-domains"]
            if [item.replace("$(DUCK_HOST)", host) for item in domains] != ["applinks:rooms.example.org"]:
                raise SystemExit("The associated domain must match the site.")
        print(configuration, "online" if site else "offline", "OK")
