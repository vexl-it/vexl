"""Extract only the files named in the approved Apple distribution manifest."""

import json
import os
import re
import shutil
import sys
from datetime import date
from pathlib import Path
from zipfile import ZipFile


def extract(archive, destination, version, code):
    with ZipFile(archive) as package:
        [manifest] = [p for p in package.namelist() if Path(p).name == "manifest.json"]
        prefix = manifest.removesuffix("manifest.json")
        data = json.loads(package.read(manifest))
        if (
            data["bundleId"] != "it.vexl.next"
            or str(data["appleItemId"]) != "6448051657"
            or data["shortVersionString"] != version
            or str(data["bundleVersion"]) != code
            or data.get("isLaunchProhibited")
        ):
            raise ValueError("Unexpected alternative distribution package")

        files = ["manifest.json", "signature"]
        for asset in data["variants"] + data.get("deltas", []):
            path = asset["assetPath"]
            if not re.fullmatch(r"(variant|delta)/[0-9a-fA-F-]{36}\.ipa", path):
                raise ValueError("Unexpected package asset path")
            files.append(path)

        for name in files:
            target = destination / name
            target.parent.mkdir(parents=True, exist_ok=True)
            with package.open(prefix + name) as source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
            if not target.stat().st_size:
                raise ValueError("Empty package file")
        return data


def update(catalog, data, version, code, url, notes):
    [app] = [a for a in catalog["apps"] if a["bundleIdentifier"] == "it.vexl.next"]
    latest = app["versions"][0]
    if int(latest["buildVersion"]) >= int(code):
        raise ValueError("Catalog already contains this or a newer build")
    app["versions"].insert(0, {
        "version": version,
        "buildVersion": code,
        "marketingVersion": f"{version} ({code})",
        "date": date.today().isoformat(),
        "size": max(v["variantDetails"]["compressedSize"] for v in data["variants"]),
        "downloadURL": url,
        "localizedDescription": notes.strip(),
        "minOSVersion": data["minimumSystemVersions"]["ios"],
        "appPermissions": latest["appPermissions"],
    })


if __name__ == "__main__":
    version, code = os.environ["VERSION"], os.environ["VERSION_CODE"]
    data = extract("package.zip", Path("adp"), version, code)
    path = Path(sys.argv[1])
    source = path.read_text()
    catalog = json.loads(source)
    update(catalog, data, version, code, os.environ["PUBLIC_URL"],
           Path(".github/mobile-release.md").read_text())
    # Preserve the other apps' formatting and verify that only our entry changed.
    app = next(a for a in catalog["apps"] if a["bundleIdentifier"] == "it.vexl.next")
    entry = json.dumps(app["versions"][0], indent=2, ensure_ascii=False)
    first = source.index('"versions": [', source.index('"bundleIdentifier": "it.vexl.next"'))
    start = source.index("{", first)
    result = source[:start] + entry.replace("\n", "\n        ") + ",\n        " + source[start:]
    if json.loads(result) != catalog:
        raise ValueError("Unexpected catalog structure")
    path.write_text(result)
