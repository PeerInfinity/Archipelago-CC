#!/usr/bin/env python3
"""A player's copy of the repository folder, for tests that run the documented commands as a player does.

    python scripts/test/player_folder.py <new folder>

The top-level files are copied, the folders linked, and what the commands write to (`custom_worlds/`, `Players/`,
`output/`, `logs/`, the presets) is the copy's own. So Archipelago finds a .apworld where a player puts it, and the
real tree is neither written to nor seen by another test. `host.yaml` sets only what a run without ROM files needs.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
#: Made in the copy, never linked: what the commands write to.
OWN = ('custom_worlds', 'Players', 'output', 'logs', 'frontend')
#: Without `skip_required_files` a first run asks for each game's ROM file and waits.
HOST_YAML = 'json_tools:\n  skip_required_files: true\n  update_frontend_presets: false\n'


def make_player_folder(home: Path) -> Path:
    """Make the copy at `home`, which must not exist yet."""
    home.mkdir(parents=True)
    for entry in ROOT.iterdir():
        if entry.name in OWN or entry.name.startswith('.') or entry.name == 'host.yaml':
            continue
        if entry.is_dir():
            (home / entry.name).symlink_to(entry, target_is_directory=True)
        elif entry.suffix in ('.py', '.txt', '.yaml'):
            shutil.copy(entry, home / entry.name)
    for name in OWN:
        (home / name).mkdir()
    (home / 'host.yaml').write_text(HOST_YAML, encoding='utf-8')
    for entry in (ROOT / 'frontend').iterdir():
        if entry.name != 'presets':
            (home / 'frontend' / entry.name).symlink_to(entry, target_is_directory=entry.is_dir())
    return home


if __name__ == '__main__':
    if len(sys.argv) != 2 or sys.argv[1].startswith('-'):
        sys.exit(__doc__)
    print(make_player_folder(Path(sys.argv[1]).resolve()))
