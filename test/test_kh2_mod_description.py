"""Two outputs of one Kingdom Hearts 2 seed, made at different times, describe the mod in the same words. The time goes
into the name of the mod's file only (docs/json/upstream-bugs/kh2/timestamp-in-mod-description.md)."""
from datetime import datetime, timezone
import zipfile

import yaml

from test.general import setup_multiworld
from worlds import AutoWorldRegister
from worlds.kh2 import KH2World, OpenKH


def make_mod(monkeypatch, folder, second):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 1, 2, 3, 4, second, tzinfo=timezone.utc)

    monkeypatch.setattr(OpenKH, "datetime", Clock)
    monkeypatch.setitem(AutoWorldRegister.world_types, KH2World.game, KH2World)  # conftest.py takes it out
    multiworld = setup_multiworld(KH2World, seed=1)
    for number, location in enumerate(multiworld.get_unfilled_locations(1)):
        location.item = multiworld.worlds[1].create_item(multiworld.itempool[number % len(multiworld.itempool)].name)
    folder.mkdir()
    OpenKH.patch_kh2(multiworld.worlds[1], str(folder))
    file, = folder.iterdir()
    with zipfile.ZipFile(file) as mod:
        name, = (name for name in mod.namelist() if name.endswith("mod.yml"))
        return file.name, yaml.safe_load(mod.read(name)), multiworld.worlds[1].mod_yml


def test_the_time_is_in_the_file_name_only(tmp_path, monkeypatch):
    first, second = (make_mod(monkeypatch, tmp_path / str(n), n) for n in (5, 6))
    assert "02Jan2026-030405" in first[0] and "02Jan2026-030406" in second[0]
    assert first[1:] == second[1:] and first[1] == first[2]
    assert " - Player 1. Have fun! \nCredit to" in first[1]["description"]
    assert first[1]["assets"]
