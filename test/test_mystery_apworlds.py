"""The mystery cases with no world directory, as a player uses them: build the case's .apworld from its committed
rules.json with the documented command, leave it in `custom_worlds/`, and generate a two-player game from it.

The commands are `scripts/data/mystery-apworlds.json`, run as written in a player's copy of the repository folder
(`scripts/test/player_folder.py`). The guide, `docs/json/user/mystery-multiworld.md`, must show the same ones.

Each case must fill, and its Victory must be on the goal question. (`--victory-location` pins it there. A package built
with `--canonical-seed` and without that flag puts Victory in the item pool, and solving the case then does not win.)
"""
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

from scripts.test.player_folder import make_player_folder

ROOT = Path(__file__).resolve().parent.parent
TABLE = json.loads((ROOT / 'scripts/data/mystery-apworlds.json').read_text(encoding='utf-8'))
CASES = {case['game']: case for case in TABLE['cases']}
#: The generation of the documented command, at a fixed seed (a player's is random).
SEED = 5

pytestmark = pytest.mark.skipif(sys.platform == 'win32', reason='the copied folder needs symbolic links')


def _run(command, cwd):
    args = shlex.split(command)
    assert args[0] == 'python', command
    env = {k: v for k, v in os.environ.items() if k != 'DISPLAY'}
    done = subprocess.run([sys.executable, *args[1:]], cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                          capture_output=True, text=True, timeout=120)
    assert done.returncode == 0, f'{command}\n{(done.stdout + done.stderr)[-3000:]}'
    return done.stdout + done.stderr


@pytest.fixture
def folder(tmp_path):
    return make_player_folder(tmp_path / 'Archipelago')


def _multidata(folder):
    from MultiServer import Context
    archives = list((folder / 'output').glob('AP_*.zip'))
    assert len(archives) == 1, archives
    with zipfile.ZipFile(archives[0]) as zf:
        name = next(n for n in zf.namelist() if n.endswith('.archipelago'))
        return Context.decompress(zf.read(name))


def test_the_five_cases_without_a_world_directory():
    """Every case preset is either built here or a committed package, under one name."""
    recipes = json.loads((ROOT / 'scripts/data/worldgen-package-recipes.json').read_text(encoding='utf-8'))['packages']
    packaged = {r['source']: r['game_name'] for r in recipes.values() if 'action_nodes_' in r['source']}
    assert packaged == {'frontend/presets/action_nodes_last_tide/AP_1/AP_1_rules.json': 'Mystery - The Last Tide'}
    cases = set()
    for path in (ROOT / 'frontend/presets').glob('action_nodes_*/AP_*/AP_*_rules.json'):
        doc = json.loads(path.read_text(encoding='utf-8'))
        if (doc['world']['1'].get('slot_data') or {}).get('mystery'):
            cases.add(path.relative_to(ROOT).as_posix())
    assert cases == {c['rules'] for c in TABLE['cases']} | set(packaged)
    assert len(TABLE['cases']) == 5


def test_the_guide_shows_these_commands_and_each_cases_checks():
    guide = (ROOT / 'docs/json/user/mystery-multiworld.md').read_text(encoding='utf-8')
    commands = [line for line in guide.splitlines() if line.startswith('python ')]
    assert [c for c in commands if 'world_generator' in c] == [TABLE['build'].format(**c) for c in TABLE['cases']]
    assert [c for c in commands if 'Generate.py' in c] == [TABLE['generate']]

    recipes = json.loads((ROOT / 'scripts/data/worldgen-package-recipes.json').read_text(encoding='utf-8'))['packages']
    sources = {c['game']: (c['rules'], True) for c in TABLE['cases']}
    sources.update({r['game_name']: (r['source'], False) for r in recipes.values()
                    if r['game_name'].startswith('Mystery - ')})
    expected = {}
    for game, (rules, built) in sources.items():
        doc = json.loads((ROOT / rules).read_text(encoding='utf-8'))
        (regions,) = doc['regions'].values()
        # A location with no id is an event inside the world, not a check.
        checks = [loc for region in regions.values() for loc in region.get('locations', []) if loc.get('id') is not None]
        expected[game] = (len(checks), built)
    rows = re.findall(r'^\| `(Mystery - [^`]+)` \| (\d+) \| (.+) \|$', guide, re.M)
    assert {game: (int(n), world.startswith('you build it')) for game, n, world in rows} == expected
    assert len(rows) == 7


@pytest.mark.parametrize('game', sorted(CASES))
def test_the_documented_commands_make_a_two_player_game(folder, game):
    case = CASES[game]
    rules = folder / case['rules']
    rules.parent.mkdir(parents=True)
    shutil.copy(ROOT / case['rules'], rules)

    _run(TABLE['build'].format(**case), folder)
    assert [p.name for p in (folder / 'custom_worlds').iterdir()] == [case['apworld']]
    assert not list((ROOT / 'worlds').glob(case['apworld'].split('.')[0])), 'the game must come from the .apworld'

    # The guide's folder. `Players/`, the default, stays empty: a run that looked there would find no player.
    players = folder / 'MysteryPlayers'
    players.mkdir()
    (players / 'one.yaml').write_text('name: Friend\ngame: APQuest\nAPQuest: {}\n', encoding='utf-8')
    (players / 'two.yaml').write_text(json.dumps({'name': 'Detective', 'game': game, game: {}}), encoding='utf-8')
    assert not list((folder / 'Players').iterdir())
    _run(f"{TABLE['generate']} --seed {SEED}", folder)

    multidata = _multidata(folder)
    (slot,) = [s for s, info in multidata['slot_info'].items() if info.name == 'Detective']
    assert multidata['slot_info'][slot].game == game
    names = multidata['datapackage'][game]
    item_id = names['item_name_to_id']['Victory']
    location_of = {i: n for n, i in names['location_name_to_id'].items()}
    victory = [(player, location) for player, locations in multidata['locations'].items()
               for location, (item, owner, _flags) in locations.items() if owner == slot and item == item_id]
    mystery = multidata['slot_data'][slot]['mystery']
    assert [player for player, _ in victory] == [slot], 'Victory is in the case itself'
    assert mystery['locations'].get(location_of[victory[0][1]]) == mystery['goal'], 'and on its goal question'
    # As a client receives it, in JSON: the server's file holds every list as a tuple.
    sent = json.loads(json.dumps(multidata['slot_data'][slot]['worldgen_rules']['doc']))
    source = json.loads(rules.read_text(encoding='utf-8'))
    (regions,) = sent['regions'].values()
    (goal,) = [loc for region in regions.values() for loc in region['locations'] if loc['name'] == location_of[victory[0][1]]]
    assert goal.get('pinned') is True, 'the .apworld was built with --victory-location'
    assert sent['action_nodes'] == source['action_nodes'], "the client loads the case from the server's data"
