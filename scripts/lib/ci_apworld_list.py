"""The apworlds the CI apworld workflows install.

Two tracked files drive it:

- `scripts/data/ci-apworld-allowlist.json`: the games CI may install (game, apworld_id, basis).
- `scripts/data/ci-apworld-pins.json`: the allowlisted apworlds that the community index cannot install
  (one packed under a name the installer refuses, say), each with one https URL, its host, the version and the file's sha256.

`install_apworlds.py --allowlist` installs the allowlisted ids that the spreadsheet mapping marks with a
requested status, from the index, then the pinned files. A pinned file whose bytes do not match its sha256
is refused by name and nothing is written.
"""

import hashlib
import json
import re
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
ALLOWLIST_FILE = DATA_DIR / "ci-apworld-allowlist.json"
PINS_FILE = DATA_DIR / "ci-apworld-pins.json"

# The only hosts a pinned apworld may come from. Adding one is a reviewed change: read its terms first.
ALLOWED_PIN_HOSTS = frozenset({"github.com"})

PIN_FIELDS = ("game", "apworld_id", "host", "url", "version", "sha256")


class ApworldListError(Exception):
    """A list that is malformed, or a pinned file that is not the pinned one."""


def load_allowlist(path=ALLOWLIST_FILE):
    """Return {apworld_id: entry}, refusing duplicates and unknown basis groups."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    groups = data["basis_groups"]
    result = {}
    for entry in data["apworlds"]:
        apworld_id = entry["apworld_id"]
        if apworld_id != apworld_id.lower():
            raise ApworldListError(f"{entry['game']}: apworld_id {apworld_id!r} is not lower case")
        if apworld_id in result:
            raise ApworldListError(f"{entry['game']}: apworld_id {apworld_id!r} is listed twice")
        if entry["basis"] not in groups:
            raise ApworldListError(f"{entry['game']}: unknown basis {entry['basis']!r}")
        result[apworld_id] = entry
    return result


def check_pin(pin, allowlist):
    """Refuse, by name, a pin that is incomplete, off the host list or not on the allowlist."""
    name = pin.get("game") or pin.get("apworld_id") or "unnamed pin"
    missing = [field for field in PIN_FIELDS if not pin.get(field)]
    if missing:
        raise ApworldListError(f"{name}: the pin has no {', '.join(missing)}")
    if pin["apworld_id"] not in allowlist:
        raise ApworldListError(f"{name}: {pin['apworld_id']!r} is pinned but not on the allowlist")
    if not re.fullmatch(r"[0-9a-f]{64}", pin["sha256"]):
        raise ApworldListError(f"{name}: sha256 is not 64 lower-case hex digits")
    url = urlparse(pin["url"])
    if not url.path.endswith(".apworld"):
        raise ApworldListError(f"{name}: the URL does not name an .apworld file")
    if url.scheme != "https":
        raise ApworldListError(f"{name}: the URL is not https")
    if pin["host"] not in ALLOWED_PIN_HOSTS or url.netloc != pin["host"]:
        raise ApworldListError(f"{name}: host {url.netloc!r} (declared {pin['host']!r}) is not an allowed host")


def load_pins(allowlist, path=PINS_FILE):
    """Return the checked pins."""
    pins = json.loads(Path(path).read_text(encoding="utf-8"))["apworlds"]
    for pin in pins:
        check_pin(pin, allowlist)
    ids = [pin["apworld_id"] for pin in pins]
    if len(ids) != len(set(ids)):
        raise ApworldListError("an apworld is pinned twice")
    return pins


def fetch_url(url):
    request = urllib.request.Request(url, headers={"User-Agent": "apworld-ci-install/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def download_pin(pin, target_dir, fetch=fetch_url):
    """Download one checked pin to target_dir and return its path. Writes nothing on a hash mismatch."""
    content = fetch(pin["url"])
    actual = hashlib.sha256(content).hexdigest()
    if actual != pin["sha256"]:
        raise ApworldListError(
            f"{pin['game']}: sha256 mismatch for {pin['url']}: pinned {pin['sha256']}, downloaded {actual}")
    # The published file name: the installer requires it to contain the packed folder's name
    target = Path(target_dir) / Path(urlparse(pin["url"]).path).name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(content)
    return target


def unready_ids(packages_by_id_version):
    """The ids whose newest index version is flagged unready (the versions apworld_manager itself hides)."""
    return {apworld_id for apworld_id, versions in packages_by_id_version.items()
            if versions and max(versions.values(), key=lambda v: v.version_tuple).unready}


def ci_apworld_ids(mapping, allowlist, statuses=("Stable",)):
    """The allowlisted ids whose spreadsheet status is one of `statuses`."""
    by_status = {info["apworld_id"].lower() for info in mapping["matched"].values() if info["status"] in statuses}
    return by_status & set(allowlist)
