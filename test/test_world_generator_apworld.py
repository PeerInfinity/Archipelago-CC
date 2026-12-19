"""world_generator.apworld — the .apworld the CLI and the browser build.

The frontend's apworld editor runs ``build_apworld`` inside Pyodide, where
nothing but the standard library exists, so the stdlib-only test here is what
catches a generator change that would only fail in the browser.
"""

import json
import re
import shutil
import subprocess
import sys
import textwrap
import zipfile
from io import BytesIO
from pathlib import Path

import pytest

from world_generator import WorldGenerator
from world_generator.apworld import (
    APWORLD_COMPATIBLE_VERSION, APWORLD_CONTAINER_VERSION, build_apworld, stamp_container_version,
)

ROOT = Path(__file__).resolve().parent.parent


def _a_preset_rules_file() -> Path:
    found = sorted((ROOT / "frontend" / "presets" / "adventure").glob("AP_*/AP_*_rules.json"))
    if not found:
        pytest.skip("no adventure preset to build from")
    return found[0]


def _entries(data: bytes) -> dict:
    with zipfile.ZipFile(BytesIO(data)) as zf:
        return {name: zf.read(name) for name in zf.namelist()}


def test_archive_is_named_and_rooted_by_its_game_directory():
    built = build_apworld(_a_preset_rules_file())
    assert built["file_name"] == f"{built['game_directory']}.apworld"
    entries = _entries(built["data"])
    assert entries, "empty archive"
    assert all(name.startswith(built["game_directory"] + "/") for name in entries)
    assert f"{built['game_directory']}/__init__.py" in entries
    assert not any("__pycache__" in name or name.endswith(".pyc") for name in entries)


def test_manifest_is_stamped_and_contents_match_a_plain_generate(tmp_path):
    rules = _a_preset_rules_file()
    built = build_apworld(rules)
    gd = built["game_directory"]

    world_dir = tmp_path / gd
    WorldGenerator(str(rules), output_dir=str(world_dir), force=True).generate()

    entries = _entries(built["data"])
    on_disk = {
        f"{gd}/{p.relative_to(world_dir).as_posix()}": p.read_bytes()
        for p in world_dir.rglob("*") if p.is_file() and "__pycache__" not in p.parts
    }
    assert set(entries) == set(on_disk)

    manifest_name = f"{gd}/archipelago.json"
    packed = json.loads(entries.pop(manifest_name))
    source = json.loads(on_disk.pop(manifest_name))
    assert "compatible_version" not in source and "version" not in source
    assert packed == {**source, "version": APWORLD_CONTAINER_VERSION,
                      "compatible_version": APWORLD_COMPATIBLE_VERSION}
    assert entries == on_disk


def test_game_name_override_renames_the_directory_and_the_game():
    built = build_apworld(_a_preset_rules_file(), game_name="Adventure Apworld Test")
    assert built["game_name"] == "Adventure Apworld Test"
    assert built["game_directory"] == "adventure_apworld_test"
    manifest = json.loads(_entries(built["data"])["adventure_apworld_test/archipelago.json"])
    assert manifest["game"] == "Adventure Apworld Test"


def test_builds_with_only_the_standard_library(tmp_path):
    """A copy of the package alone, in an isolated interpreter (-I: no site
    packages, no cwd on the path) — the same situation as Pyodide."""
    shutil.copytree(ROOT / "world_generator", tmp_path / "world_generator",
                    ignore=shutil.ignore_patterns("__pycache__"))
    script = textwrap.dedent(f"""
        import sys
        sys.path.insert(0, {str(tmp_path)!r})
        from world_generator.apworld import build_apworld
        built = build_apworld({str(_a_preset_rules_file())!r})
        print(built["file_name"], len(built["data"]))
    """)
    result = subprocess.run([sys.executable, "-I", "-c", script],
                            capture_output=True, text=True, cwd=tmp_path, timeout=120)
    assert result.returncode == 0, result.stderr[-3000:]
    assert result.stdout.strip().endswith(tuple("0123456789"))


# A minimal hand-written rules.json: no world_attributes block, which an export
# always carries. The generator used to crash on it ("cannot access local
# variable 'shop_wrapper_section'") because the template's two shop sections
# were only assigned inside the world_attributes branch.
_HAND_WRITTEN_RULES = {
    "schema_version": 3,
    "game_name": "Tiny Mod",
    "game_directory": "tiny_mod",
    "archipelago_version": "0.0.0",
    "generation_seed": 1,
    "player_names": {"1": "Player1"},
    "regions": {"1": {
        "Menu": {"name": "Menu", "locations": [], "exits": [
            {"name": "Enter Village", "connected_region": "Village", "access_rule": {"rule": "True_"}}]},
        "Village": {"name": "Village", "exits": [
            {"name": "Cave Door", "connected_region": "Cave",
             "access_rule": {"rule": "Has", "args": {"item_name": "Lantern"}}}],
            "locations": [
                {"name": "Village Chest", "id": 1, "access_rule": {"rule": "True_"}},
                {"name": "Blacksmith Reward", "id": 2,
                 "access_rule": {"rule": "Has", "args": {"item_name": "Iron Ore"}}}]},
        "Cave": {"name": "Cave", "exits": [], "locations": [
            {"name": "Cave Chest", "id": 3, "access_rule": {"rule": "True_"}},
            {"name": "Cave Boss", "id": 4, "access_rule": {"rule": "Has", "args": {"item_name": "Sword"}}},
            {"name": "Victory", "id": None, "access_rule": {"rule": "Has", "args": {"item_name": "Sword"}},
             "item": {"name": "Victory", "player": 1, "advancement": True, "type": "None"},
             "locked": True, "event": True}]},
    }},
    "start_regions": {"1": {"default": ["Menu"], "available": []}},
    "items": {"1": {
        name: {"name": name, "id": i, "groups": [], "classification": cls, "type": None, "max_count": 1}
        for i, (name, cls) in enumerate([("Lantern", "progression"), ("Iron Ore", "progression"),
                                         ("Sword", "progression"), ("Gold", "filler")], start=1)
    } | {"Victory": {"name": "Victory", "id": None, "groups": [], "classification": "progression",
                     "type": "Event", "max_count": 1}}},
    "item_groups": {"1": []},
    "itempool_counts": {"1": {"Lantern": 1, "Iron Ore": 1, "Sword": 1, "Gold": 1}},
    "world": {"1": {"game": "Tiny Mod"}},
    "game_info": {"1": {"completion_condition": {"rule": "Has", "args": {"item_name": "Victory"}}}},
}


def test_builds_a_hand_written_rules_file_without_world_attributes(tmp_path):
    assert "world_attributes" not in _HAND_WRITTEN_RULES
    rules = tmp_path / "rules.json"
    rules.write_text(json.dumps(_HAND_WRITTEN_RULES))
    built = build_apworld(rules)
    assert built["file_name"] == "tiny_mod.apworld"
    init_source = _entries(built["data"])["tiny_mod/__init__.py"].decode()
    compile(init_source, "tiny_mod/__init__.py", "exec")
    assert "_ShopWrapper" not in init_source


#: A made-up one-slot document whose one helper call has no body (rule-node R2c's subject since the yachtdice preset
#: was removed, js-helpers-removal 2026-11-29). The in-app row apworld-build-lossy-toggle opens the same file.
LOSSY_FIXTURE = ROOT / "frontend" / "modules" / "apworldEditor" / "fixtures" / "lossy_helper_without_body_rules.json"


def _bodiless_helpers(doc: dict) -> set:
    """The helper names the document calls (``_original_ast_type: helper``) with no body in ``helpers``."""
    called = set()

    def walk(node):
        if isinstance(node, dict):
            if node.get("_original_ast_type") == "helper":
                called.add(node["rule"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)
    walk(doc["regions"])
    bodies = {name for per_player in (doc.get("helpers") or {}).values() for name in per_player}
    return called - bodies


def test_strict_is_the_default_and_lossy_returns_its_record():
    """rule-node R2c: the browser's lossy toggle is ``build_apworld(lossy=True)``, and the
    record it shows the user is the one ``build_apworld`` returns."""
    from world_generator._unknown_kind import UnknownHelperNameError
    doc = json.loads(LOSSY_FIXTURE.read_text())
    helpers = _bodiless_helpers(doc)
    assert len(helpers) == 1, helpers  # the premise: exactly one helper with no body
    (helper,) = helpers
    with pytest.raises(UnknownHelperNameError,
                       match=f"{re.escape(repr(helper))}.*game {re.escape(repr(doc['game_name']))}"):
        build_apworld(LOSSY_FIXTURE)
    built = build_apworld(LOSSY_FIXTURE, lossy=True)
    record = built["lossy_placeholders"]
    assert set(record) == {f"rule_builder helper:helper {helper}"}
    assert all(isinstance(n, int) and n > 0 for n in record.values())
    assert "True_()" in _entries(built["data"])[f"{built['game_directory']}/Rules.py"].decode()
    assert build_apworld(_a_preset_rules_file())["lossy_placeholders"] == {}


def test_the_stamp_is_upstreams_and_the_installer_copy_agrees():
    """Our packers stamp what upstream's own packer stamps, and the installer's copy of the constants
    (it ships as an apworld and cannot import world_generator) says the same."""
    from worlds.Files import APWorldContainer
    from worlds.json_tools_installer.installer import extractor

    container = APWorldContainer()
    container.game = "X"
    upstream = container.get_manifest()
    ours = json.loads(stamp_container_version(json.dumps({"game": "X"}).encode()))
    assert {k: ours[k] for k in ("version", "compatible_version")} == \
        {k: upstream[k] for k in ("version", "compatible_version")}
    assert (extractor.APWORLD_CONTAINER_VERSION, extractor.APWORLD_COMPATIBLE_VERSION) == \
        (APWORLD_CONTAINER_VERSION, APWORLD_COMPATIBLE_VERSION)
    installer = json.loads(extractor.stamp_container_version(json.dumps({"game": "X"}).encode()))
    assert installer == ours


def test_the_command_passes_victory_location_to_the_apworld(tmp_path):
    """`--apworld --victory-location`, the command itself: the goal location is pinned with the flag and not without."""
    doc = json.loads((ROOT / 'frontend/presets/action_nodes_last_tide/AP_1/AP_1_rules.json').read_text(encoding='utf-8'))
    (goal,) = [loc['name'] for region in doc['regions']['1'].values() for loc in region['locations']
               if loc['item']['name'] == 'Victory']
    pinned = {}
    for name, flag in (('with', ['--victory-location']), ('without', [])):
        subprocess.run([sys.executable, '-m', 'world_generator', 'frontend/presets/action_nodes_last_tide/AP_1/AP_1_rules.json',
                        '--apworld', str(tmp_path / name), '--game-name', 'Pin Test', *flag],
                       cwd=ROOT, check=True, capture_output=True, stdin=subprocess.DEVNULL, timeout=120)
        (built,) = (tmp_path / name).iterdir()
        entries = _entries(built.read_bytes())
        sent = json.loads(next(v for k, v in entries.items() if k.endswith('/_worldgen_rules.json')))['doc']
        (line,) = [ln for ln in next(v for k, v in entries.items() if k.endswith('/Locations.py')).decode().splitlines()
                   if ln.strip().startswith(json.dumps(goal) + ':')]
        (location,) = [loc for region in sent['regions']['1'].values() for loc in region['locations'] if loc['name'] == goal]
        pinned[name] = ('"pinned": True' in line, location.get('pinned', False))
    assert pinned == {'with': (True, True), 'without': (False, False)}


def _command(*args, cwd=ROOT):
    """Run `python -m world_generator` and return what it printed."""
    return subprocess.run([sys.executable, '-m', 'world_generator', *map(str, args)], cwd=cwd, check=True, text=True,
                          capture_output=True, stdin=subprocess.DEVNULL, timeout=120).stdout


#: Each substituted name of _HAND_WRITTEN_RULES: an item in rules and the pool, a location, a region an exit leads to.
_SUBSTITUTIONS = {"items": {"Lantern": "Brass Lantern"}, "locations": {"Cave Chest": "Chest behind the Falls"},
                  "regions": {"Cave": "Cave of Echoes"}}


def _rules_with_substitutions(path: Path) -> Path:
    doc = json.loads(json.dumps(_HAND_WRITTEN_RULES))
    doc["world"]["1"]["name_substitutions"] = _SUBSTITUTIONS
    path.write_text(json.dumps(doc))
    return path


def test_the_command_passes_name_substitutions_to_the_apworld(tmp_path):
    """`--apworld --apply-name-substitutions`: every packed file is the directory build's, the embedded rules document
    carries the new names, and without the flag the old names stay."""
    rules = _rules_with_substitutions(tmp_path / "rules.json")
    built = {}
    for name, flag in (("with", ["--apply-name-substitutions"]), ("without", [])):
        _command(rules, "--apworld", tmp_path / name, *flag)
        packed = _entries((tmp_path / name / "tiny_mod.apworld").read_bytes())
        directory = tmp_path / f"{name}_dir" / "tiny_mod"
        _command(rules, "-o", directory, *flag)
        on_disk = {f"tiny_mod/{p.relative_to(directory).as_posix()}": p.read_bytes()
                   for p in directory.rglob("*") if p.is_file()}
        packed.pop("tiny_mod/archipelago.json"), on_disk.pop("tiny_mod/archipelago.json")  # stamped in the archive
        built[name] = packed
        assert sorted(k for k in {*packed, *on_disk} if packed.get(k) != on_disk.get(k)) == [], name

    def names(entries):
        doc = json.loads(entries["tiny_mod/_worldgen_rules.json"])["doc"]
        regions = doc["regions"]["1"]
        return {"items": set(doc["items"]["1"]), "regions": set(regions),
                "locations": {loc["name"] for region in regions.values() for loc in region["locations"]}}

    sources = {"items": "Items.py", "locations": "Locations.py", "regions": "Regions.py"}
    for kind, mapping in _SUBSTITUTIONS.items():
        for old, new in mapping.items():
            for build, present, absent in (("with", new, old), ("without", old, new)):
                source = built[build][f"tiny_mod/{sources[kind]}"].decode()
                assert (present in names(built[build])[kind], absent in names(built[build])[kind]) == (True, False), \
                    (build, kind, "embedded rules document")
                assert (f'"{present}"' in source, f'"{absent}"' in source) == (True, False), (build, sources[kind])


def test_a_dry_run_names_the_apworld_and_writes_nothing(tmp_path):
    """`--apworld --dry-run`: the path and size the real run then writes; no file, and no directory made."""
    rules = _rules_with_substitutions(tmp_path / "rules.json")
    out = tmp_path / "new" / "folder"
    before = sorted(tmp_path.rglob("*"))
    printed = _command(rules, "--apworld", out, "--dry-run")
    assert sorted(tmp_path.rglob("*")) == before == [rules]

    written = _command(rules, "--apworld", out)
    (archive,) = out.iterdir()
    assert written == f"Wrote {archive} ({archive.stat().st_size} bytes)\n"
    assert printed == written.replace("Wrote", "Would write")

    # Over an existing file too: it keeps its bytes.
    archive.write_bytes(b"older")
    _command(rules, "--apworld", out, "--dry-run")
    assert archive.read_bytes() == b"older"
