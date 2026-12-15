#!/usr/bin/env python3
"""
CLI tool to bulk install APWorlds from silasary's index.

Usage:
    python scripts/install_apworlds.py                    # List available worlds (filtered by spreadsheet status)
    python scripts/install_apworlds.py --install-all      # Install all available worlds matching status filter
    python scripts/install_apworlds.py --install actraiser zelda3  # Install specific worlds
    python scripts/install_apworlds.py --status Stable Unstable    # Filter by spreadsheet status
    python scripts/install_apworlds.py --no-status-filter          # Disable status filtering (show all)
    python scripts/install_apworlds.py --install-all --allowlist   # What CI installs: the allowlisted apworlds only
"""

import argparse
import json
import sys
import os
from pathlib import Path

# Add the root directory to the path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scripts.lib.ci_apworld_list import ApworldListError, ci_apworld_ids, download_pin, load_allowlist, load_pins, unready_ids

SCRIPT_DIR = Path(__file__).parent
DATA_DIR = SCRIPT_DIR / "data"
MAPPING_FILE = DATA_DIR / "apworld-spreadsheet-mapping.json"
DOWNLOAD_URLS_FILE = DATA_DIR / "apworld-download-urls.json"

# Status values considered "working" by default
DEFAULT_STATUSES = ["Stable"]

# All valid status values from the spreadsheet
VALID_STATUSES = [
    "Stable",
    "Unstable",
    "In Review",
    "Merged",
    "APWorld Only",
    "Broken on Main"
]


def load_mapping():
    """Load the spreadsheet-to-apworld mapping file."""
    if not MAPPING_FILE.exists():
        return None
    with open(MAPPING_FILE) as f:
        return json.load(f)


def get_apworld_ids_by_status(mapping, statuses):
    """Get set of apworld IDs matching given statuses."""
    if mapping is None:
        return None
    result = set()
    for game_name, info in mapping.get("matched", {}).items():
        if info["status"] in statuses:
            result.add(info["apworld_id"].lower())
    return result

def install_world_silent(world, repositories):
    """Install a world without showing a messagebox."""
    from worlds.LauncherComponents import _install_apworld

    path = repositories.download_remote_world(world["latest_version"])
    _install_apworld(path)


def select_install_all(apworlds, bundled, matches_status_filter, include_after_dark, include_manuals, allowlist):
    """The worlds --install-all installs. An allowlisted after_dark world passes because it is named on the
    allowlist; every other one still needs --include-after-dark."""
    allowed = allowlist or {}
    selected = []
    for world in apworlds:
        latest = world['latest_version']
        if world['installed'] or latest is None or world['sort'] == bundled or not matches_status_filter(world):
            continue
        if world.get('after_dark') and not include_after_dark and latest.id.lower() not in allowed:
            continue
        if world['title'].lower().startswith('manual_') and not include_manuals:
            continue
        selected.append(world)
    return selected


def install_pins(pins, dry_run):
    """Install the pinned apworlds. Returns (failures as (game, reason), whether a file was not the pinned one)."""
    import tempfile

    failed = []
    refused = False
    for pin in pins:
        print(f"[pinned] {pin['game']} ({pin['version']}, {pin['host']})...", end=" ", flush=True)
        if dry_run:
            print("(dry run)")
            continue
        try:
            with tempfile.TemporaryDirectory() as tmp:
                path = download_pin(pin, tmp)
                from worlds.LauncherComponents import _install_apworld
                _install_apworld(str(path))
            print("OK")
        except Exception as e:
            print(f"FAILED: {e}")
            failed.append((pin['game'], str(e)))
            refused = refused or isinstance(e, ApworldListError)
    return failed, refused


def save_download_urls(apworlds, pins=()):
    """Save download URLs for all available apworlds to a JSON file.

    This allows other scripts (like test-all-ut-fuzz.py) to look up download
    URLs without needing to refresh repositories again.
    """
    from datetime import datetime, timezone

    urls = {}
    for world in apworlds:
        latest = world.get('latest_version')
        if latest and hasattr(latest, 'id') and hasattr(latest, 'download_url'):
            try:
                world_id = latest.id.lower()
                download_url = latest.download_url
                if download_url:
                    urls[world_id] = {
                        'download_url': download_url,
                        'title': world.get('title', ''),
                        'world_version': getattr(latest, 'world_version', ''),
                    }
            except Exception:
                # Skip if we can't get the download URL
                pass

    for pin in pins:
        urls[pin['apworld_id']] = {
            'download_url': pin['url'],
            'title': pin['game'],
            'world_version': pin['version'],
        }

    output = {
        'metadata': {
            'created': datetime.now(timezone.utc).isoformat(),
            'total_urls': len(urls),
        },
        'urls': urls
    }

    DOWNLOAD_URLS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(DOWNLOAD_URLS_FILE, 'w') as f:
        json.dump(output, f, indent=2)

    print(f"Saved {len(urls)} download URLs to {DOWNLOAD_URLS_FILE}")


def main():
    parser = argparse.ArgumentParser(description="Bulk install APWorlds from remote repositories")
    parser.add_argument("--install-all", action="store_true", help="Install all available (non-installed) worlds matching status filter")
    parser.add_argument("--install", nargs="+", metavar="WORLD", help="Install specific worlds by ID (e.g., actraiser, zelda3)")
    parser.add_argument("--list", action="store_true", help="List all available worlds")
    parser.add_argument("--list-installed", action="store_true", help="List installed worlds")
    parser.add_argument("--include-after-dark", action="store_true", help="Include 'After Dark' (18+) worlds")
    parser.add_argument("--include-manuals", action="store_true", help="Include Manual worlds")
    parser.add_argument("--dry-run", action="store_true", help="Show what would be installed without installing")
    parser.add_argument(
        "--status",
        nargs="+",
        default=DEFAULT_STATUSES,
        help=f"Filter by spreadsheet status. Valid: {', '.join(VALID_STATUSES)}, or 'all'. Default: {', '.join(DEFAULT_STATUSES)}"
    )
    parser.add_argument(
        "--no-status-filter",
        action="store_true",
        help="Disable status filtering (show/install all available worlds)"
    )
    parser.add_argument(
        "--allowlist",
        action="store_true",
        help="Only the apworlds of scripts/data/ci-apworld-allowlist.json, the pinned ones from their pins (what CI installs)"
    )
    args = parser.parse_args()

    allowlist = None
    pins = []
    if args.allowlist:
        if args.install or args.no_status_filter or "all" in args.status:
            parser.error("--allowlist needs a status filter and does not combine with --install")
        try:
            allowlist = load_allowlist()
            pins = load_pins(allowlist)
        except ApworldListError as e:
            print(f"Error: {e}")
            return 1

    # Handle status filtering
    if args.no_status_filter:
        status_filter = None
        statuses = []
    elif args.status == ["all"] or "all" in args.status:
        status_filter = None
        statuses = VALID_STATUSES
    else:
        # Validate statuses
        invalid = [s for s in args.status if s not in VALID_STATUSES]
        if invalid:
            print(f"Error: Invalid status values: {invalid}")
            print(f"Valid values: {', '.join(VALID_STATUSES)}, or 'all'")
            return 1
        statuses = args.status
        # Load mapping and get allowed IDs
        mapping = load_mapping()
        if mapping is None and allowlist is not None:
            print(f"Error: --allowlist needs the mapping file: {MAPPING_FILE}")
            return 1
        elif mapping is None:
            print(f"Warning: Mapping file not found: {MAPPING_FILE}")
            print("Status filtering disabled. Use --no-status-filter to suppress this warning.")
            status_filter = None
        else:
            status_filter = get_apworld_ids_by_status(mapping, statuses)
            if allowlist is not None:
                status_filter = ci_apworld_ids(mapping, allowlist, statuses)
                pins = [pin for pin in pins if pin["apworld_id"] in status_filter]

    # Import after path setup
    from worlds.apworld_manager.world_manager import (
        repositories, refresh_apworld_table, SortStages
    )
    from worlds.apworld_manager import RepoWorld

    # Configure settings for what to show
    if args.include_after_dark or allowlist is not None:  # listed here, filtered by select_install_all
        RepoWorld.settings.show_after_dark = True
    if args.include_manuals:
        RepoWorld.settings.show_manuals = True

    # Print status filter info
    if status_filter is not None:
        print(f"Status filter: {', '.join(statuses)} ({len(status_filter)} apworlds)")
    elif statuses:
        print(f"Status filter: {', '.join(statuses)} (no filtering)")
    else:
        print("Status filter: disabled")

    print("Loading repositories...")
    repositories.load_repos_from_settings()
    print("Refreshing world list...")
    repositories.refresh()

    apworlds = refresh_apworld_table()

    # A pin never installs a world the index flags unready
    unready = unready_ids(repositories.packages_by_id_version)
    for pin in pins:
        if pin["apworld_id"] in unready:
            print(f"Warning: pinned but flagged unready in the index, not installed: {pin['game']}")
    pins = [pin for pin in pins if pin["apworld_id"] not in unready]

    # Save download URLs for use by other scripts
    save_download_urls(apworlds, pins)

    def matches_status_filter(world):
        """Check if a world matches the status filter."""
        if status_filter is None:
            return True
        latest = world.get('latest_version')
        if not latest:
            return False
        return latest.id.lower() in status_filter

    if args.list_installed:
        print("\n=== Installed APWorlds (custom_worlds/) ===")
        installed = [w for w in apworlds if w['installed']]
        for world in sorted(installed, key=lambda x: x['title'].lower()):
            version = world.get('installed_version', '?')
            print(f"  {world['title']} (v{version})")
        print(f"Total: {len(installed)} apworlds")

        # Also show bundled worlds
        from worlds import AutoWorld
        bundled = []
        for name, world in AutoWorld.AutoWorldRegister.world_types.items():
            if not world.zip_path:  # Unpacked = bundled
                bundled.append(name)
        print(f"\n=== Bundled Worlds (worlds/) ===")
        for name in sorted(bundled, key=str.lower):
            print(f"  {name}")
        print(f"Total: {len(bundled)} bundled")
        return

    if args.list or (not args.install_all and not args.install):
        print("\n=== Available Worlds (not installed) ===")
        available = [w for w in apworlds
                     if not w['installed']
                     and w['sort'] not in (SortStages.BUNDLED,)
                     and matches_status_filter(w)]
        filtered_out = 0
        if status_filter is not None:
            all_available = [w for w in apworlds if not w['installed'] and w['sort'] not in (SortStages.BUNDLED,)]
            filtered_out = len(all_available) - len(available)

        for world in sorted(available, key=lambda x: x['title'].lower()):
            latest = world.get('latest_version')
            version = latest.world_version if latest else '?'
            flags = []
            if world.get('after_dark'):
                flags.append("18+")
            if world['title'].lower().startswith('manual_'):
                flags.append("manual")
            flag_str = f" [{', '.join(flags)}]" if flags else ""
            # Get the world ID from latest_version
            world_id = latest.id if latest else "?"
            print(f"  {world_id}: {world['title']} (v{version}){flag_str}")
        print(f"\nTotal: {len(available)} available", end="")
        if filtered_out > 0:
            print(f" ({filtered_out} filtered out by status)")
        else:
            print()

        # Also show worlds with updates
        updates = [w for w in apworlds if w['installed'] and w['update_available']]
        if updates:
            print("\n=== Updates Available ===")
            for world in sorted(updates, key=lambda x: x['title'].lower()):
                latest = world.get('latest_version')
                old_ver = world.get('installed_version', '?')
                new_ver = latest.world_version if latest else '?'
                print(f"  {world['title']}: {old_ver} -> {new_ver}")
        return

    # Determine which worlds to install
    to_install = []

    if args.install_all:
        to_install = select_install_all(
            apworlds, SortStages.BUNDLED, matches_status_filter,
            args.include_after_dark, args.include_manuals, allowlist)
        if allowlist is not None:
            # A pinned id installs from the pin, also when the index lists it
            pinned_ids = {pin["apworld_id"] for pin in pins}
            to_install = [w for w in to_install if w['latest_version'].id.lower() not in pinned_ids]
            found = pinned_ids | {w['latest_version'].id.lower() for w in apworlds if w['latest_version']}
            for apworld_id in sorted(set(allowlist) - found):
                print(f"Warning: allowlisted but not available: {allowlist[apworld_id]['game']} ({apworld_id})")

    elif args.install:
        requested = set(name.lower() for name in args.install)
        for world in apworlds:
            latest = world.get('latest_version')
            if latest and latest.id.lower() in requested:
                to_install.append(world)
                requested.discard(latest.id.lower())

        if requested:
            print(f"Warning: Could not find worlds: {', '.join(requested)}")

    if not to_install and not pins:
        print("No worlds to install.")
        return

    print(f"\n{'Would install' if args.dry_run else 'Installing'} {len(to_install)} worlds:\n")

    success = 0
    failed = []

    for i, world in enumerate(sorted(to_install, key=lambda x: x['title'].lower()), 1):
        latest = world['latest_version']
        print(f"[{i}/{len(to_install)}] {world['title']} (v{latest.world_version})...", end=" ", flush=True)

        if args.dry_run:
            print("(dry run)")
            success += 1
            continue

        try:
            install_world_silent(world, repositories)
            print("OK")
            success += 1
        except Exception as e:
            print(f"FAILED: {e}")
            failed.append((world['title'], str(e)))

    pin_failures, pin_refused = install_pins(pins, args.dry_run)
    success += len(pins) - len(pin_failures)
    failed.extend(pin_failures)

    print(f"\nDone: {success} installed, {len(failed)} failed")

    if failed:
        print("\nFailed installations:")
        for name, error in failed:
            print(f"  {name}: {error}")

    # A pinned file that is not the pinned one stops the run; a download or install error is reported, as before.
    return 1 if pin_refused else 0


if __name__ == "__main__":
    sys.exit(main())
