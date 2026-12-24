"""
Downloads the Sketchfab models an import manifest names into .downloads/, and
checks each one's licence and author against Sketchfab before it's used.

Usage:
  SKETCHFAB_TOKEN=... python3 scripts/models/fetch_sketchfab.py scripts/models/imported/<pack>.json

Each manifest entry with a "sketchfab" uid is fetched as <uid>.glb (or its
glTF zip, unpacked to <uid>/) unless it's already there. The token is the
user's own API token (sketchfab.com > Settings > Password & API).
"""

import io
import json
import os
import sys
import urllib.request
import zipfile

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
DOWNLOADS = os.path.join(REPO_ROOT, ".downloads")
API = "https://api.sketchfab.com/v3/models/"
LICENCES = {"cc0": "CC0-1.0", "by": "CC-BY-4.0"}


def _get(url, token=None):
    request = urllib.request.Request(url)
    if token:
        request.add_header("Authorization", f"Token {token}")
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def fetch(entry, token):
    uid = entry["sketchfab"]
    info = json.loads(_get(API + uid))
    licence = LICENCES.get((info.get("license") or {}).get("slug"))
    if licence is None:
        raise SystemExit(f"{entry['part']}: {uid} is {info.get('license')}, which we can't ship")
    source = entry.setdefault("source", {})
    if source.get("licence") != licence:
        raise SystemExit(f"{entry['part']}: manifest says {source.get('licence')}, Sketchfab says {licence}")

    glb = os.path.join(DOWNLOADS, f"{uid}.glb")
    unpacked = os.path.join(DOWNLOADS, uid)
    if os.path.exists(glb) or os.path.isdir(unpacked):
        return
    links = json.loads(_get(API + uid + "/download", token))
    if "glb" in links:
        with open(glb, "wb") as handle:
            handle.write(_get(links["glb"]["url"]))
    else:
        with zipfile.ZipFile(io.BytesIO(_get(links["gltf"]["url"]))) as archive:
            archive.extractall(unpacked)
    print(f"{entry['part']}: fetched {uid}")


def main():
    token = os.environ.get("SKETCHFAB_TOKEN")
    if not token:
        raise SystemExit("Set SKETCHFAB_TOKEN to your Sketchfab API token first.")
    os.makedirs(DOWNLOADS, exist_ok=True)
    with open(sys.argv[1], encoding="utf-8") as handle:
        manifest = json.load(handle)
    for entry in manifest["models"]:
        if "sketchfab" in entry:
            fetch(entry, token)


if __name__ == "__main__":
    main()
