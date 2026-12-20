#!/usr/bin/env python3
"""Fail an apworld test run in which a game has no result.

Compares the .apworld files a run installed with the rows of its results file, by file path rather than by
game name: a game whose names disagree is dropped exactly because a name lookup misses it. Reports, by name:

- not installed: on the CI allowlist, but its .apworld was not installed;
- no result: installed, but the results file has no row for it.

Either one exits 1, and so does an absent or empty folder of installed apworlds. A game on the template
exclude list is printed with its reason and is not a failure. Whether a game PASSED is not checked here.
"""

import argparse
import json
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))

from scripts.lib import ci_apworld_list as lists  # noqa: E402
from scripts.lib.test_utils import load_template_exclude_list  # noqa: E402


def read_json(path):
    """The parsed file, or {} when it does not exist."""
    path = Path(path)
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}


def installed_files(custom_worlds):
    folder = Path(custom_worlds)
    return sorted(path.name for path in folder.glob("*.apworld")) if folder.is_dir() else []


def rows_by_file(results):
    """{apworld file name: template name} for every row that records its apworld."""
    found = {}
    for template, row in results.get("results", {}).items():
        path = (row.get("world_info") or {}).get("apworld_path")
        if path:
            found[Path(path).name] = template
    return found


def find_problems(installed, results, mapping, allowlist, pins, excluded):
    """Return (not_installed, no_result, skipped, error_only), each a list of printable lines.

    `excluded` is {template name: reason}. `mapping` is world-mapping-unofficial.json; it only supplies names,
    so a game that is missing from it is still reported, by its file name.
    """
    stem_of_pin = {pin["apworld_id"]: Path(urlparse(pin["url"]).path).stem for pin in pins}
    # The installer names a file after the apworld id; a pinned file keeps its published name
    game_of_file = {f"{stem_of_pin.get(apworld_id, apworld_id)}.apworld".lower(): entry["game"]
                    for apworld_id, entry in allowlist.items()}
    template_of_file = {Path(info["apworld_path"]).name: info.get("template_file")
                        for info in mapping.values() if info.get("apworld_path")}
    present = {name.lower() for name in installed}
    not_installed = [f"{game} ({name})" for name, game in sorted(game_of_file.items()) if name not in present]

    rows = results.get("results", {})
    tested = rows_by_file(results)
    no_result, skipped = [], []
    for name in installed:
        template = template_of_file.get(name)
        if name in tested or template in rows:
            continue
        label = f"{game_of_file.get(name.lower(), template or name)} ({name})"
        if template in excluded:
            skipped.append(f"{label}: {excluded[template]}")
        else:
            no_result.append(label)
    error_only = [f"{template}: {row['error']}" for template, row in sorted(rows.items())
                  if row.get("error") and not row.get("world_info")]
    return not_installed, no_result, skipped, error_only


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--custom-worlds", required=True, help="Folder with the .apworld files the run installed")
    parser.add_argument("--results", required=True, help="The run's combined test-results.json")
    parser.add_argument("--mapping", default=str(ROOT / "scripts" / "data" / "world-mapping-unofficial.json"))
    parser.add_argument("--ignore-exclude-list", action="store_true",
                        help="The run tested the excluded games too (permanent exclusions still apply)")
    parser.add_argument("--kept-old-results", action="store_true",
                        help="The run started from an earlier run's results file, so a row may be an old one")
    args = parser.parse_args(argv)

    installed = installed_files(args.custom_worlds)
    if not installed:
        print(f"::error::No installed apworlds found in {args.custom_worlds}: cannot tell which games are missing")
        return 1

    test_type = "permanent" if args.ignore_exclude_list else "main"
    excluded = {item["name"]: item["reason"]
                for item in load_template_exclude_list(include_reasons=True, test_type=test_type)}
    allowlist = lists.load_allowlist()
    not_installed, no_result, skipped, error_only = find_problems(
        installed, read_json(args.results), read_json(args.mapping), allowlist, lists.load_pins(allowlist), excluded)

    print(f"{len(installed)} apworlds installed, {len(allowlist)} on the allowlist")
    if args.kept_old_results:
        print("::warning::This run started from an earlier run's results: an old row can hide a game that is missing now")
    for line in skipped:
        print(f"Excluded: {line}")
    for line in error_only:
        print(f"Error only, no test ran: {line}")
    for line in not_installed:
        print(f"::error::Not installed: {line}")
    for line in no_result:
        print(f"::error::No result: {line}")
    if not_installed or no_result:
        return 1
    print("Every installed apworld has a result.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
